import "server-only";
import prisma from "@/lib/prisma";
import { sendWorkflowExecution } from "@/inngest/utils";
import { parseAttendanceEntry, pickEntryFlow, type ActiveEntryOfFlow } from "../lib/entry-rules";
import { flowLog, flowLogError, previewText } from "../lib/flow-log";
import { attendanceFlowsOfTrackingWhere } from "./flow-scope";
import { extractOrderCode } from "@/features/nerp-catalog/utils/format-order";
import { isPhotoOrPdf } from "../lib/nodes";
import { isCampaignReceiptOutsideFlow } from "./campaign-passthrough";
import { isHeldByFlowHandoff } from "@/features/org-defaults/lib/attendance/state";
import { isFlowHeldByConsultant } from "./consultant-hold";
import { loadEntryContact } from "./entry-contact";
import { addToInbox } from "./inbox";
import { claimAttendanceRun, endAttendanceRun, findAttendanceLock, RELEASED_LOCK_FIELDS } from "./lock";

// Quem responde a mensagem do cliente (spec 0139, RF-6 e D-2). Roda antes de a IA ser acionada.

export type AttendanceRouteResult =
  | { handled: false; isHeldByConsultant?: boolean }
  | { handled: true; reason: "in_flow" | "started"; workflowId: string; runId: string };

const NOT_HANDLED: AttendanceRouteResult = { handled: false };

async function loadActiveEntries(trackingId: string): Promise<ActiveEntryOfFlow[]> {
  const startNodes = await prisma.node.findMany({
    where: { type: "ATTENDANCE_START", workflow: attendanceFlowsOfTrackingWhere(trackingId) },
    select: { workflowId: true, data: true, workflow: { select: { name: true } } },
    // Dois públicos restritos que pegam o mesmo contato por etiquetas diferentes: vence o fluxo mais antigo (spec 0154).
    orderBy: { workflow: { createdAt: "asc" } },
  });
  return startNodes
    .map((node) => ({ workflowId: node.workflowId, workflowName: node.workflow.name, entry: parseAttendanceEntry(node.data) }))
    // Disparo e aniversário começam por quem dispara, nunca por mensagem do cliente.
    .filter((flow) => flow.entry.mode !== "BROADCAST" && flow.entry.mode !== "BIRTHDAY");
}

/** Primeira mensagem do contato neste número: só a que acabou de chegar (CB-10). */
async function isFirstInboundOfConversation(conversationId: string): Promise<boolean> {
  const inbound = await prisma.message.findMany({
    where: { conversationId, fromMe: false },
    select: { id: true },
    take: 2,
  });
  return inbound.length <= 1;
}

/**
 * Mensagem de quem já está no fluxo vai para a caixa da execução: o motor a usa como resposta. No bloco Atraso ela não
 * responde nada, e entrar na caixa faria dela a resposta da próxima pergunta, antes de o cliente vê-la.
 */
async function deliverToRun(params: { messageInternalId: string; leadId: string }, lock: { id: string; waitingFor: string | null }): Promise<void> {
  if (lock.waitingFor === "TIME") {
    flowLog("inbound.ignored_during_delay", { lead: params.leadId, run: lock.id });
    return;
  }
  await addToInbox(params.messageInternalId, lock.id);
}

export async function routeInboundToAttendanceFlow(params: {
  trackingId: string;
  leadId: string;
  conversationId: string;
  messageText: string;
  /** Id interno da mensagem já gravada. */
  messageInternalId: string;
}): Promise<AttendanceRouteResult> {
  // 1. Já está dentro de um fluxo: a mensagem é dele (a espera acorda pelo evento da mensagem).
  const logFields = { lead: params.leadId, tracking: params.trackingId, text: previewText(params.messageText) };
  flowLog("inbound", logFields);
  const lock = await findAttendanceLock(params.leadId);
  if (lock) {
    const isStale = !lock.waitingUntil || lock.waitingUntil.getTime() < Date.now();
    if (!isStale) {
      flowLog("inbound.in_flow", { lead: params.leadId, run: lock.id, flow: lock.workflowId, waitFor: lock.waitingFor });
      await deliverToRun(params, lock);
      return { handled: true, reason: "in_flow", workflowId: lock.workflowId, runId: lock.id };
    }
    flowLog("inbound.stale_lock_expired", { lead: params.leadId, run: lock.id });
    await endAttendanceRun(lock.id, "expired");
  }

  // 2 a 4. Palavra-chave, boas-vindas, resposta padrão.
  const flows = await loadActiveEntries(params.trackingId);
  if (flows.length === 0) {
    flowLog("inbound.no_active_flow", logFields);
    return NOT_HANDLED;
  }
  // Cupom de inscrito segue para a campanha da IA do funil, como antes do FlowAstro (spec 0140, D-3).
  if (await isCampaignReceiptOutsideFlow(params)) {
    flowLog("inbound.campaign_receipt", logFields);
    return NOT_HANDLED;
  }
  const hasWelcome = flows.some((flow) => flow.entry.mode === "WELCOME");
  const isFirstInbound = hasWelcome ? await isFirstInboundOfConversation(params.conversationId) : false;
  const contact = await loadEntryContact({ leadId: params.leadId, trackingId: params.trackingId, flows });
  const chosen = pickEntryFlow({ flows, messageText: params.messageText, isFirstInbound, contact });
  if (!chosen) {
    flowLog("inbound.no_entry_match", { ...logFields, flows: flows.map((flow) => `${flow.workflowName}:${flow.entry.mode}`).join(","), firstInbound: isFirstInbound });
    return NOT_HANDLED;
  }
  // Consultor conversando: o fluxo novo não fala por cima dele (CB-19). A checagem do fim do prazo abre o fluxo se ele sumir.
  if (await isFlowHeldByConsultant(params.leadId)) {
    flowLog("inbound.held_by_consultant", { ...logFields, flow: chosen.workflowName });
    return { handled: false, isHeldByConsultant: true };
  }

  // Um fluxo já passou o cliente à equipe e ninguém respondeu: a IA não volta a falar por cima (RF-19).
  if (await isHeldByFlowHandoff(params.leadId)) {
    flowLog("inbound.waiting_for_team", { ...logFields, flow: chosen.workflowName });
    return NOT_HANDLED;
  }

  return startChosenFlow({ ...params, chosen, shouldDeliverOnLostClaim: true });
}

/** Pega a trava e dispara a execução do fluxo escolhido. Sem a execução, a mensagem segue o caminho de antes. */
async function startChosenFlow(params: {
  trackingId: string;
  leadId: string;
  messageText: string;
  messageInternalId: string;
  chosen: ActiveEntryOfFlow;
  /** Mensagem que acabou de chegar vira resposta do fluxo que ganhou a trava; mensagem antiga da espera, não. */
  shouldDeliverOnLostClaim: boolean;
}): Promise<AttendanceRouteResult> {
  const { chosen } = params;
  const runId = await claimAttendanceRun({ workflowId: chosen.workflowId, leadId: params.leadId, entryMode: chosen.entry.mode });
  if (!runId) {
    // Outra mensagem do mesmo contato pegou a trava no mesmo instante (CB-1): o fluxo dela responde.
    const winner = await findAttendanceLock(params.leadId);
    flowLog("inbound.claim_lost", { lead: params.leadId, winnerRun: winner?.id });
    if (winner && params.shouldDeliverOnLostClaim) await deliverToRun(params, winner);
    return winner ? { handled: true, reason: "in_flow", workflowId: winner.workflowId, runId: winner.id } : NOT_HANDLED;
  }

  try {
    await sendWorkflowExecution({
      workflowId: chosen.workflowId,
      triggerType: "ATTENDANCE_START",
      leadId: params.leadId,
      attendanceRunId: runId,
      initialData: { messageText: params.messageText, entryMode: chosen.entry.mode, trackingId: params.trackingId },
    });
  } catch (error) {
    // Sem a execução, ninguém responderia: solta a trava e deixa a mensagem seguir o caminho de antes.
    flowLogError("inbound.dispatch_failed", error, { lead: params.leadId, run: runId });
    await prisma.workflowRun.update({
      where: { id: runId },
      data: { ...RELEASED_LOCK_FIELDS, status: "FAILED", errorMessage: "Falha ao iniciar o fluxo", finishedAt: new Date() },
    });
    return NOT_HANDLED;
  }
  flowLog("flow.started", { lead: params.leadId, run: runId, flow: chosen.workflowName, entry: chosen.entry.mode });
  return { handled: true, reason: "started", workflowId: chosen.workflowId, runId };
}

const HELD_WAIT_MESSAGES_LIMIT = 20;
const SCHEDULED_ENTRY_MODES: ReadonlySet<string> = new Set(["BROADCAST", "BIRTHDAY"]);

/** Aniversário ou disparo: começa por quem dispara e não lê a mensagem do cliente. O modo fica no topo ao reservar e em `trigger` depois que a execução começa. */
function isScheduledEntryRun(initialContext: unknown): boolean {
  if (!initialContext || typeof initialContext !== "object") return false;
  const context = initialContext as { entryMode?: unknown; trigger?: { entryMode?: unknown } | null };
  const entryMode = context.entryMode ?? context.trigger?.entryMode;
  return typeof entryMode === "string" && SCHEDULED_ENTRY_MODES.has(entryMode);
}

/**
 * O consultor segurou o fluxo e sumiu (CB-19): no fim do prazo, a checagem `human_absent` abre o fluxo com as
 * mensagens da espera (desde a que a abriu, depois da última fala dele), com os mesmos filtros da entrada. Palavra-chave vale em
 * qualquer uma (a mais recente primeiro); boas-vindas vale se a espera começou na primeira mensagem do contato.
 * `true` = um fluxo tem ou já teve o lead nesta espera, e a IA fica de fora.
 */
export async function startFlowHeldByConsultant(params: {
  trackingId: string;
  leadId: string;
  conversationId: string;
  lastHumanReplyAt: Date | null;
  anchorMessageId: string;
}): Promise<boolean> {
  const lock = await findAttendanceLock(params.leadId);
  if (lock) {
    // Outro fluxo tem o lead (mesma regra da entrada: a mensagem seria dele). As mensagens da espera não são resposta dele.
    if (lock.waitingUntil && lock.waitingUntil.getTime() >= Date.now()) return true;
    flowLog("held.stale_lock_expired", { lead: params.leadId, run: lock.id });
    await endAttendanceRun(lock.id, "expired");
  }

  const flows = await loadActiveEntries(params.trackingId);
  if (flows.length === 0) return false;
  // A espera começa na mensagem que a abriu: o que veio antes já foi respondido (pela IA ou pela equipe).
  const anchor = await prisma.message.findUnique({ where: { id: params.anchorMessageId }, select: { createdAt: true } });
  if (!anchor) return false;
  const waitStartsAt = params.lastHumanReplyAt && params.lastHumanReplyAt > anchor.createdAt ? params.lastHumanReplyAt : anchor.createdAt;
  // Um fluxo de mensagem já rodou nesta espera (retry deste passo, ou fluxo curto que já terminou): não repete.
  // Aniversário e disparo começam por quem dispara e não respondem o cliente: não contam.
  const flowRunsInWait = await prisma.workflowRun.findMany({
    where: { leadId: params.leadId, triggerType: "ATTENDANCE_START", status: { not: "FAILED" }, startedAt: { gte: waitStartsAt } },
    select: { initialContext: true },
    take: 10,
  });
  if (flowRunsInWait.some((run) => !isScheduledEntryRun(run.initialContext))) return true;

  const waitMessages = await prisma.message.findMany({
    where: { conversationId: params.conversationId, fromMe: false, createdAt: { gte: waitStartsAt } },
    select: { id: true, body: true, mimetype: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: HELD_WAIT_MESSAGES_LIMIT,
  });
  const oldest = waitMessages[waitMessages.length - 1];
  if (!oldest) return false;
  // Pedido do catálogo na espera: quem responde é a venda guiada (spec 0104), não o fluxo.
  if (waitMessages.some((message) => extractOrderCode(message.body ?? ""))) {
    flowLog("held.guided_order", { lead: params.leadId });
    return false;
  }
  // Cupom de inscrito segue para a campanha da IA do funil (spec 0140, D-3), como na entrada.
  const candidates: typeof waitMessages = [];
  for (const message of waitMessages) {
    const isReceipt = isPhotoOrPdf(message.mimetype)
      && (await isCampaignReceiptOutsideFlow({ trackingId: params.trackingId, leadId: params.leadId, messageInternalId: message.id }));
    if (!isReceipt) candidates.push(message);
  }
  const latest = candidates[0];
  if (!latest) return false;

  const contact = await loadEntryContact({ leadId: params.leadId, trackingId: params.trackingId, flows });
  const byKeyword = candidates
    .map((message) => ({ message, flow: pickEntryFlow({ flows, messageText: message.body ?? "", isFirstInbound: false, contact }) }))
    .find((candidate) => candidate.flow?.entry.mode === "KEYWORD");
  let entry: { message: typeof latest; flow: ActiveEntryOfFlow } | null = byKeyword?.flow ? { message: byKeyword.message, flow: byKeyword.flow } : null;
  if (!entry) {
    const hasWelcome = flows.some((flow) => flow.entry.mode === "WELCOME");
    const inboundBeforeWait = hasWelcome
      ? await prisma.message.count({ where: { conversationId: params.conversationId, fromMe: false, createdAt: { lt: oldest.createdAt } } })
      : 1;
    const flow = pickEntryFlow({ flows, messageText: "", isFirstInbound: inboundBeforeWait === 0, contact });
    entry = flow ? { message: latest, flow } : null;
  }
  if (!entry) {
    flowLog("held.no_entry_match", { lead: params.leadId, messages: candidates.length });
    return false;
  }
  flowLog("held.consultant_absent", { lead: params.leadId, flow: entry.flow.workflowName, messages: candidates.length });
  const route = await startChosenFlow({
    trackingId: params.trackingId,
    leadId: params.leadId,
    messageText: entry.message.body ?? "",
    messageInternalId: entry.message.id,
    chosen: entry.flow,
    shouldDeliverOnLostClaim: false,
  });
  return route.handled;
}
