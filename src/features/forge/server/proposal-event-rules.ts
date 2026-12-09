import "server-only";
import prisma from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { trackLeadEvent } from "@/lib/lead-journey/track";
import { NOTIF_TYPES } from "@/features/admin/lib/notification-service";
import { moveLeadToStage } from "@/features/leads/lib/move-lead";
import { addLeadTagsRecord } from "@/features/leads/server/lead-commands";
import { resolveOutboundProvider } from "@/features/tracking-chat/lib/providers";
import { sendLinkToLead } from "@/features/tracking-executions/lib/send-link-to-lead";
import {
  ensureLeadConversation,
  sendTemplateToLead,
  toWorkflowTemplateContent,
} from "@/features/tracking-executions/lib/send-template-to-lead";
import { isLeadWindowOpen } from "@/features/tracking-executions/lib/workflow-outbound";
import { sendTeamNotice } from "@/features/workflows/lib/team-notice";
import { leadPhoneVariants } from "@/utils/format-phone";
import { summarizeProposalTotals } from "../lib/proposal-look";
import { emitForgeEventWebhook } from "./forge-webhooks";
import {
  FORGE_EVENT_META,
  type ContractEventKey,
  renderProposalMessage,
  type ForgeEventKey,
  type ProposalEventVariable,
} from "../lib/proposal-events";

// O que a empresa configurou para cada acontecimento da proposta e do contrato (spec 0175): linha do tempo, coluna,
// tag, aviso à equipe e mensagem ao cliente. Roda depois de gravar, fora de transação; nada aqui desfaz o aceite ou a assinatura.

// O cliente espera esta resposta nas páginas públicas (aceite, abertura, assinatura): um WhatsApp lento não pode
// segurar a página. Passado o limite, a resposta sai e o envio segue no próprio processo.
const EXTERNAL_SENDS_TIME_LIMIT_MS = 5_000;

function waitAtMost(work: Promise<unknown>, timeLimitMs: number): Promise<unknown> {
  return Promise.race([work, new Promise((resolve) => setTimeout(resolve, timeLimitMs))]);
}

const leadSelect = { id: true, name: true, phone: true, trackingId: true } as const;
const responsibleSelect = { id: true, name: true, email: true, image: true } as const;

type EventLead = { id: string; name: string; phone: string | null; trackingId: string };
type EventRule = NonNullable<Awaited<ReturnType<typeof prisma.forgeEventRule.findUnique>>>;

/** Sobre o que o acontecimento fala: a proposta, o contrato ou os dois (contrato gerado no aceite). */
interface ForgeEventSubject {
  organizationId: string;
  organizationName: string;
  responsible: { id: string; name: string; email: string; image: string | null };
  lead: EventLead | null;
  proposal: { id: string; number: number; title: string; publicToken: string; totalLabel: string } | null;
  contract: { id: string; number: number; valueLabel: string; signLink: string } | null;
}

const toCurrency = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Link de assinatura do primeiro signatário (página pública `/contrato/[token]`). */
function toSignLink(signers: unknown): string {
  const list = Array.isArray(signers) ? (signers as Array<{ token?: unknown }>) : [];
  const token = list.find((signer) => typeof signer.token === "string")?.token;
  return typeof token === "string" ? `${resolvePublicOrigin()}/contrato/${token}` : "";
}

const proposalSelect = {
  id: true,
  organizationId: true,
  number: true,
  title: true,
  publicToken: true,
  discount: true,
  discountType: true,
  products: { select: { unitValue: true, quantity: true, discount: true } },
  responsible: { select: responsibleSelect },
  organization: { select: { name: true } },
  client: { select: leadSelect },
} as const;

type LoadedProposal = NonNullable<Awaited<ReturnType<typeof loadProposalRow>>>;

function loadProposalRow(proposalId: string) {
  return prisma.forgeProposal.findUnique({ where: { id: proposalId }, select: proposalSelect });
}

function toProposalPart(proposal: LoadedProposal): NonNullable<ForgeEventSubject["proposal"]> {
  const { total } = summarizeProposalTotals(
    proposal.products.map((line) => ({
      quantity: Number(line.quantity),
      unitValue: Number(line.unitValue),
      discount: Number(line.discount ?? 0),
    })),
    { value: Number(proposal.discount ?? 0), type: proposal.discountType },
  );
  return { id: proposal.id, number: proposal.number, title: proposal.title, publicToken: proposal.publicToken, totalLabel: toCurrency(total) };
}

async function loadProposalSubject(proposalId: string, event: ForgeEventKey): Promise<ForgeEventSubject | null> {
  const proposal = await loadProposalRow(proposalId);
  if (!proposal) return null;
  // No aceite o contrato acabou de nascer: o link de assinatura entra nas mensagens.
  const contract =
    event === "ACCEPTED"
      ? await prisma.forgeContract.findFirst({
          where: { proposalId },
          orderBy: { createdAt: "desc" },
          select: { id: true, number: true, value: true, signers: true },
        })
      : null;
  return {
    organizationId: proposal.organizationId,
    organizationName: proposal.organization.name,
    responsible: proposal.responsible,
    lead: proposal.client,
    proposal: toProposalPart(proposal),
    contract: contract
      ? { id: contract.id, number: contract.number, valueLabel: toCurrency(Number(contract.value)), signLink: toSignLink(contract.signers) }
      : null,
  };
}

async function loadContractSubject(contractId: string): Promise<ForgeEventSubject | null> {
  const contract = await prisma.forgeContract.findUnique({
    where: { id: contractId },
    select: {
      id: true,
      number: true,
      value: true,
      signers: true,
      organizationId: true,
      organization: { select: { name: true } },
      createdBy: { select: responsibleSelect },
      lead: { select: leadSelect },
      proposal: { select: proposalSelect },
    },
  });
  if (!contract) return null;
  return {
    organizationId: contract.organizationId,
    organizationName: contract.organization.name,
    responsible: contract.proposal?.responsible ?? contract.createdBy,
    lead: contract.lead ?? contract.proposal?.client ?? null,
    proposal: contract.proposal ? toProposalPart(contract.proposal) : null,
    contract: { id: contract.id, number: contract.number, valueLabel: toCurrency(Number(contract.value)), signLink: toSignLink(contract.signers) },
  };
}

function toLeadLabel(lead: EventLead | null): string {
  if (!lead) return "Cliente";
  return lead.name && lead.name !== "Sem nome" ? lead.name : (lead.phone ?? "Cliente");
}

function buildVariables(subject: ForgeEventSubject, event: ForgeEventKey, rejectReason: string | null): Record<ProposalEventVariable, string> {
  const leadLabel = toLeadLabel(subject.lead);
  return {
    lead: leadLabel,
    primeiro_nome: leadLabel.split(" ")[0] ?? leadLabel,
    telefone: subject.lead?.phone ?? "",
    proposta: subject.proposal?.title ?? "",
    numero: subject.proposal ? String(subject.proposal.number) : "",
    numero_contrato: subject.contract ? String(subject.contract.number) : "",
    valor: subject.contract?.valueLabel ?? subject.proposal?.totalLabel ?? "",
    evento: FORGE_EVENT_META[event].verb,
    motivo: rejectReason ?? "não informado",
    responsavel: subject.responsible.name,
    empresa: subject.organizationName,
    link_proposta: subject.proposal ? `${resolvePublicOrigin()}/proposta/${subject.proposal.publicToken}` : "",
    link_contrato: subject.contract?.signLink ?? "",
  };
}

/** O que identifica o acontecimento na linha do tempo, nos avisos e nos logs. */
function toEventMetadata(subject: ForgeEventSubject) {
  const isContractOnly = !subject.proposal && subject.contract;
  return {
    proposalId: subject.proposal?.id ?? null,
    contractId: subject.contract?.id ?? null,
    number: isContractOnly ? subject.contract?.number : subject.proposal?.number,
    title: subject.proposal?.title ?? (subject.contract ? `Contrato ${subject.contract.number}` : null),
  };
}

/** Só no funil escolhido (mesma regra da agenda): lead levado para outro funil não volta sozinho. */
async function moveLead(rule: EventRule, lead: EventLead): Promise<void> {
  if (!rule.trackingId || !rule.statusId || lead.trackingId !== rule.trackingId) return;
  await moveLeadToStage({ leadId: lead.id, toTrackingId: rule.trackingId, toStatusId: rule.statusId });
}

async function tagLead(rule: EventRule, lead: EventLead, subject: ForgeEventSubject): Promise<void> {
  if (!rule.tagId) return;
  const tag = await prisma.tag.findFirst({
    where: { id: rule.tagId, organizationId: subject.organizationId, archivedAt: null },
    select: { id: true },
  });
  if (!tag) return;
  // Reaplicar a tag dispararia de novo os fluxos "Lead com Tag" (clique duplo, recusa repetida).
  const alreadyTagged = await prisma.leadTag.findFirst({ where: { leadId: lead.id, tagId: tag.id }, select: { leadId: true } });
  if (alreadyTagged) return;
  await addLeadTagsRecord({ actor: subject.responsible, leadId: lead.id, tagIds: [tag.id] });
}

/** Membros escolhidos; sem nenhum que ainda esteja na empresa, o responsável (CB-2). Nunca quem fez (CB-3). */
async function resolveRecipientIds(rule: EventRule, subject: ForgeEventSubject, actorId: string | null): Promise<string[]> {
  const keepMembers = async (candidates: string[]) => {
    if (candidates.length === 0) return [];
    const members = await prisma.member.findMany({
      where: { organizationId: subject.organizationId, userId: { in: candidates } },
      select: { userId: true },
    });
    const memberIds = new Set(members.map((member) => member.userId));
    return [...new Set(candidates)].filter((userId) => memberIds.has(userId));
  };
  const chosen = await keepMembers(rule.recipientUserIds);
  const recipients = chosen.length > 0 ? chosen : await keepMembers([subject.responsible.id]);
  return recipients.filter((userId) => userId !== actorId);
}

/** Números escolhidos em "Números dos avisos" (RF-16). Número desconectado ou em modo In-Chat conta como não escolhido. */
interface NoticeNumbers {
  teamTrackingId: string | null;
  clientTrackingId: string | null;
}

async function loadNoticeNumbers(organizationId: string): Promise<NoticeNumbers> {
  const settings = await prisma.forgeSettings.findUnique({
    where: { organizationId },
    select: { teamNoticeTrackingId: true, clientNoticeTrackingId: true },
  });
  const candidateIds = [settings?.teamNoticeTrackingId, settings?.clientNoticeTrackingId].filter(
    (trackingId): trackingId is string => Boolean(trackingId),
  );
  const connected = candidateIds.length
    ? await prisma.whatsAppInstance.findMany({
        where: { trackingId: { in: candidateIds }, organizationId, isActive: true, status: "CONNECTED", inChatModeActive: false },
        select: { trackingId: true },
      })
    : [];
  const connectedIds = new Set(connected.map((instance) => instance.trackingId));
  const keepConnected = (trackingId: string | null | undefined) => (trackingId && connectedIds.has(trackingId) ? trackingId : null);
  return {
    teamTrackingId: keepConnected(settings?.teamNoticeTrackingId),
    clientTrackingId: keepConnected(settings?.clientNoticeTrackingId),
  };
}

/**
 * O lead tem uma conversa só (Conversation.leadId é único): se ela existe, a mensagem sai pelo número dela, mesmo que
 * o lead tenha mudado de funil. O número escolhido para o cliente só abre conversa com quem ainda não tem nenhuma.
 */
async function pickClientTrackingId(numbers: NoticeNumbers, lead: EventLead): Promise<string> {
  const conversation = await prisma.conversation.findUnique({ where: { leadId: lead.id }, select: { trackingId: true } });
  return conversation?.trackingId ?? numbers.clientTrackingId ?? lead.trackingId;
}

async function notifyTeam(params: {
  rule: EventRule;
  subject: ForgeEventSubject;
  event: ForgeEventKey;
  variables: Record<ProposalEventVariable, string>;
  actorId: string | null;
  numbers: NoticeNumbers;
}): Promise<void> {
  const { rule, subject, event, variables } = params;
  const recipientIds = await resolveRecipientIds(rule, subject, params.actorId);
  if (recipientIds.length === 0) return;
  const lead = subject.lead;
  const meta = FORGE_EVENT_META[event];
  const body = renderProposalMessage(rule.teamMessage?.trim() || meta.defaultTeamMessage, variables);
  const conversation = lead
    ? await prisma.conversation.findFirst({ where: { leadId: lead.id, trackingId: lead.trackingId }, select: { id: true } })
    : null;
  const forgeTab = FORGE_EVENT_META[event].group === "contract" ? "contracts" : "proposals";
  const actionUrl = conversation ? `/tracking-chat/${conversation.id}` : lead ? `/contatos/${lead.id}` : `/forge?tab=${forgeTab}`;
  // O número escolhido para a equipe; sem ele, o do funil do lead; sem lead, o do funil escolhido na regra.
  const whatsAppTrackingId = params.numbers.teamTrackingId ?? lead?.trackingId ?? rule.trackingId;

  await sendTeamNotice({
    organizationId: subject.organizationId,
    recipientIds,
    type: NOTIF_TYPES.FORGE_PROPOSAL_EVENT,
    appKey: "forge",
    title: `${meta.label} · ${lead ? variables.lead : (toEventMetadata(subject).title ?? "")}`,
    body,
    actionUrl,
    metadata: { ...toEventMetadata(subject), leadId: lead?.id ?? null, event },
    severity: event === "REJECTED" ? "warning" : "info",
    whatsApp:
      rule.notifyByWhatsApp && whatsAppTrackingId
        ? {
            trackingId: whatsAppTrackingId,
            chargeDescription: "Forge — Avisar a equipe",
            blockedPhones: new Set(lead?.phone ? leadPhoneVariants(lead.phone) : []),
          }
        : null,
    byEmail: rule.notifyByEmail,
    logTag: "forge/event-rules",
  });
}

/** Texto se a janela estiver aberta (ou número não oficial); template se fechada; senão, registra o motivo (RF-6). */
async function messageLead(params: {
  rule: EventRule;
  subject: ForgeEventSubject;
  lead: EventLead;
  event: ForgeEventKey;
  variables: Record<ProposalEventVariable, string>;
  numbers: NoticeNumbers;
}): Promise<void> {
  const { rule, subject, lead, event, variables } = params;
  const recordSkip = (detail: string) =>
    trackLeadEvent({
      leadId: lead.id,
      kind: "proposal_message_skipped",
      metadata: { ...toEventMetadata(subject), event, detail },
    });
  if (!lead.phone) {
    await recordSkip("Cliente sem telefone.");
    return;
  }
  const leadPhone = lead.phone;
  let sendTrackingId = lead.trackingId;
  try {
    sendTrackingId = await pickClientTrackingId(params.numbers, lead);
    const resolved = await resolveOutboundProvider(sendTrackingId);
    if (await isLeadWindowOpen(resolved, { leadId: lead.id, trackingId: sendTrackingId })) {
      const defaultText = FORGE_EVENT_META[event].defaultLeadMessage;
      const text = renderProposalMessage(rule.leadMessage?.trim() || defaultText, variables);
      if (!text.trim()) return;
      await ensureLeadConversation(sendTrackingId, { id: lead.id, phone: leadPhone });
      await sendLinkToLead({ leadId: lead.id, trackingId: sendTrackingId, body: text });
      return;
    }
    const template = toWorkflowTemplateContent(rule.leadTemplate, (parameter) => renderProposalMessage(parameter, variables));
    if (!template) {
      await recordSkip("Janela de 24h fechada e nenhum template escolhido.");
      return;
    }
    try {
      await sendTemplateToLead({ leadId: lead.id, trackingId: sendTrackingId, template });
    } catch (templateError) {
      // O template é escolhido na lista de um número oficial: por outro número ele pode não existir ou não estar aprovado.
      const reason = templateError instanceof Error ? templateError.message : "erro desconhecido";
      await recordSkip(`Template "${template.templateName}" não saiu pelo número do envio (confira se ele existe e está aprovado nesse número): ${reason}.`);
    }
  } catch (error) {
    console.warn("[forge/event-rules] mensagem ao cliente falhou", { ...toEventMetadata(subject), event }, error);
    await recordSkip(`Falha ao enviar: ${error instanceof Error ? error.message : "erro desconhecido"}.`);
  }
}

interface ApplyEventOptions {
  /** Quem fez a mudança, quando foi alguém da equipe: não é avisado do próprio ato. */
  actorId?: string | null;
  rejectReason?: string | null;
  /** O link já foi ao cliente por outro caminho ("Enviar ao cliente"): a mensagem da regra não sai de novo. */
  isLinkAlreadySentToLead?: boolean;
}

async function applyForgeEvent(subject: ForgeEventSubject, event: ForgeEventKey, options: ApplyEventOptions): Promise<void> {
  const lead = subject.lead;
  if (lead) {
    await trackLeadEvent({
      leadId: lead.id,
      kind: FORGE_EVENT_META[event].journeyKind,
      actorId: options.actorId ?? null,
      metadata: { ...toEventMetadata(subject), reason: options.rejectReason ?? null },
    });
  }

  const rule = await prisma.forgeEventRule.findUnique({
    where: { organizationId_event: { organizationId: subject.organizationId, event } },
  });
  if (!rule) return;

  if (lead) {
    await moveLead(rule, lead).catch((error: unknown) => console.warn("[forge/event-rules] mover o lead falhou", error));
    await tagLead(rule, lead, subject).catch((error: unknown) => console.warn("[forge/event-rules] tag falhou", error));
  }
  const shouldNotifyTeam = rule.notifyTeam;
  const shouldMessageLead = rule.notifyLead && lead !== null && !options.isLinkAlreadySentToLead;
  if (!shouldNotifyTeam && !shouldMessageLead) return;

  const variables = buildVariables(subject, event, options.rejectReason ?? null);
  const numbers = await loadNoticeNumbers(subject.organizationId);
  const externalSends = Promise.allSettled([
    shouldNotifyTeam ? notifyTeam({ rule, subject, event, variables, actorId: options.actorId ?? null, numbers }) : null,
    shouldMessageLead && lead ? messageLead({ rule, subject, lead, event, variables, numbers }) : null,
  ]);
  await waitAtMost(externalSends, EXTERNAL_SENDS_TIME_LIMIT_MS);
}

/**
 * Aplica um acontecimento da proposta. Chamar uma vez por acontecimento, depois de gravar: quem chama garante a
 * idempotência pelo próprio evento (RNF-5). Best-effort: nunca lança.
 */
export async function applyProposalEvent(params: ApplyEventOptions & { proposalId: string; event: ForgeEventKey }): Promise<void> {
  emitForgeEventWebhook({ subjectId: params.proposalId, event: params.event, actorUserId: params.actorId, rejectReason: params.rejectReason });
  try {
    const subject = await loadProposalSubject(params.proposalId, params.event);
    if (subject) await applyForgeEvent(subject, params.event, params);
  } catch (error) {
    console.warn("[forge/event-rules] regras da proposta falharam", params.proposalId, params.event, error);
  }
}

/** Mesmo contrato do `applyProposalEvent`, para acontecimentos do contrato (gerado, assinado, cancelado). */
export async function applyContractEvent(
  params: { contractId: string; event: ContractEventKey } & Omit<ApplyEventOptions, "rejectReason">,
): Promise<void> {
  emitForgeEventWebhook({ subjectId: params.contractId, event: params.event, actorUserId: params.actorId });
  try {
    const subject = await loadContractSubject(params.contractId);
    if (subject) await applyForgeEvent(subject, params.event, params);
  } catch (error) {
    console.warn("[forge/event-rules] regras do contrato falharam", params.contractId, params.event, error);
  }
}
