/**
 * Engine de execução do Modo Agente IA — DAG executor com fan-out por
 * `Connection.fromOutput`. Substitui o topo-sort linear do
 * `workspace-workflow-executor.ts` quando `Workflow.agentMode = true`.
 *
 * Capacidades:
 *  - Multi-trigger (N nodes de trigger num só workflow)
 *  - Branches condicionais (IF_CONDITION → "true" | "false")
 *  - Switch multi-output (SWITCH_CASE → "case_<X>")
 *  - Loops (LOOP_OVER → "loop" / "done", cap maxIterations)
 *  - AI Decision (Astro escolhe branch baseado em contexto)
 *  - Wait-for-event (sleep até evento Inngest específico)
 *  - Sub-workflows (CALL_WORKFLOW)
 *  - Cap absoluto de 100 node-executions por run (defesa contra loop)
 *  - Persistência de WorkflowRun + WorkflowNodeRun pra auditoria
 *  - Dry-run mode: simula sem disparar side-effects
 *
 * Esta é a função pura que monta a sequência de execução — os SIDE-EFFECTS
 * de cada node-execution (enviar msg, chamar Stripe, etc) são delegados ao
 * `executor-registry.ts` existente (Fase 2 estende com os novos NodeTypes).
 */
import { RESUME_BY_BUTTON_REPLY, chooseButtonReplyOutput, savedButtonReply } from "./button-reply-flow";
import prisma from "@/lib/prisma";
import {
  createInitialContext,
  evaluateConditionGroup,
  getByPath,
  type Condition,
  type WorkflowContext,
} from "./workflow-context";
import { MAX_EXECUTIONS_PER_RUN } from "./cycle-detector";
import { resolveWaitMinutes } from "./wait-duration";
import { isWindowWait, minutesUntilWindowDeadline } from "./window-wait";
import { findLatestSectionSummary } from "@/features/org-defaults/lib/attendance/section";
import { describeAppointmentsForFlow } from "@/features/org-defaults/lib/attendance/appointment-context";
import { isAttendanceStateConfigured } from "@/features/org-defaults/lib/attendance/flag";
import { RELEASED_LOCK_FIELDS, RUNNING_LOCK_MS, waitingUntilFor } from "@/features/attendance-flows/server/lock";
import { NO_REPLY_OUTPUT, resolveReplyDeadline } from "@/features/attendance-flows/lib/nodes";
import { isFlowAstroCondition } from "@/features/attendance-flows/lib/conditions";
import { flowLog } from "@/features/attendance-flows/lib/flow-log";
import { findConversationTrackingId } from "@/features/tracking-chat/lib/lead-channel";

// ─── Types ─────────────────────────────────────────

export type RunWorkflowInput = {
  workflowId: string;
  triggerType: string;
  /** Lead/contexto inicial. Pode vir vazio em workflows org-wide. */
  leadId?: string | null;
  /** Snapshot do payload do evento que disparou o trigger. */
  triggerPayload?: Record<string, unknown>;
  /** Variáveis pré-populadas (passadas pelo caller). */
  initialVars?: Record<string, unknown>;
  /** Se true: simula sem disparar side-effects nem cobrar Stars. */
  dryRun?: boolean;
  /**
   * Simulador do editor (spec 0178): não grava execução nem trava lead, mas, ao contrário do `dryRun`, para nas
   * esperas e devolve o estado. Os executores recebidos são os de simulação; o lead é o fictício de `simulatedLead`.
   */
  simulate?: boolean;
  simulatedLead?: Record<string, unknown>;
  /**
   * Resume de um suspend anterior. Quando o run-workflow encontra um nó
   * WAIT_FOR_EVENT, ele retorna `status: "SUSPENDED"` + `suspendedAt` +
   * `pendingQueue`. O caller (executeWorkflow Inngest) chama
   * `step.waitForEvent` ou `step.sleep` e depois re-invoca runWorkflow
   * passando esses campos pra continuar do ponto.
   */
  /**
   * Começa pela saída de um passo, sem passar por gatilho (spec 0098): o toque numa opção de menu
   * salvo roda só o que está ligado àquela opção.
   */
  startFrom?: { nodeId: string; output: string };
  /** Execução já criada (com a trava do lead) pelo roteador do Fluxo de Atendimento (spec 0139, D-3). */
  attendanceRunId?: string;
  resumeFromRunId?: string;
  resumeQueue?: QueueItem[];
  resumeContext?: WorkflowContext;
  resumeExecutions?: number;
  resumeStars?: number;
};

/**
 * Estado serializável retornado quando o workflow suspende em
 * WAIT_FOR_EVENT. Caller usa pra retomar via `resumeFromRunId`.
 */
/** Item da fila do motor. `buttonReplyIds` marca um menu de botões que volta só para escolher a saída. */
export interface QueueItem {
  nodeId: string;
  buttonReplyIds?: string[];
}

export type SuspendedState = {
  runId: string;
  suspendedAtNodeId: string;
  /**
   * Nome(s) de evento que o WAIT_FOR_EVENT escuta. Engine acorda no PRIMEIRO
   * evento que chegar (race). Pra retrocompat, o caller também aceita
   * `eventName: string` (legacy) — engine sempre serializa como `eventNames`.
   *
   * Casos de uso múltiplos:
   *   - Proposta: ["message-incoming", "proposal-accepted", "proposal-rejected",
   *     "lead-tagged", "lead-status-changed"]
   *   - Contrato: ["contract-signed", "message-incoming", "lead-tagged"]
   */
  eventNames: string[];
  timeoutMinutes: number;
  /** Nodes que ainda precisam ser executados após o resume. */
  pendingQueue: QueueItem[];
  /** Contexto serializado pra reidratar no resume. */
  contextSnapshot: WorkflowContext;
  executions: number;
  starsSpent: number;
  /** Fluxo de Atendimento (spec 0139, D-13): resposta do cliente (evento) ou tempo (agendamento). */
  waitKind?: "INPUT" | "TIME";
};

export type NodeExecutionResult = {
  /** Output do node passado adiante via mergeOutput. */
  output: unknown;
  /** Branch escolhida (IF/SWITCH/LOOP/AI_DECISION). Default "main". */
  chosenOutput?: string;
  /** Stars cobrados (executor de cada node informa). */
  starsSpent?: number;
  /** Status SUCCESS|FAILED|SKIPPED|WAITING. */
  status?: "SUCCESS" | "FAILED" | "SKIPPED" | "WAITING";
  errorMessage?: string;
};

/** Assinatura que cada node-executor deve respeitar. */
export type NodeExecutor = (params: {
  nodeId: string;
  nodeType: string;
  data: Record<string, unknown>;
  context: WorkflowContext;
  dryRun: boolean;
}) => Promise<NodeExecutionResult>;

// ─── Engine ────────────────────────────────────────

const MAX_ATTENDANCE_EXECUTIONS = 300;

const CLIENT_MESSAGE_NODE_TYPES = new Set([
  "SEND_MESSAGE", "SEND_MEDIA", "SEND_VOICE", "ASK_QUESTION", "AI_AGENT",
  "SEND_FORM", "SEND_AGENDA", "SEND_PROPOSAL", "SEND_CONTRACT", "SEND_LINNKER", "SEND_NBOX", "SEND_NASA_ROUTE",
]);

/**
 * O bloco cuja falha pode ter deixado o cliente sem resposta (spec 0139, CB-21): a última mensagem ao cliente que
 * falhou sem uma saída própria para o erro ou, se nenhuma mensagem saiu, o último bloco que falhou. Falha de bloco
 * secundário (etiqueta, webhook) depois de o cliente ser respondido não conta.
 */
export function findUnansweredFailure<Step extends { type: string; status: string }>(log: Step[], hasFailurePath: (step: Step) => boolean): Step | null {
  const lastClientMessage = log.findLast((step) => CLIENT_MESSAGE_NODE_TYPES.has(step.type));
  if (lastClientMessage) return lastClientMessage.status === "FAILED" && !hasFailurePath(lastClientMessage) ? lastClientMessage : null;
  const lastStep = log.at(-1);
  return lastStep?.status === "FAILED" ? lastStep : null;
}

type GraphNode = {
  id: string;
  type: string;
  data: Record<string, unknown>;
};
type GraphEdge = {
  fromNodeId: string;
  toNodeId: string;
  fromOutput: string;
  toInput: string;
};

/**
 * Executor principal. Carrega workflow, encontra triggers que casam com o
 * evento, executa cada caminho do DAG respeitando branches/loops/cycle cap.
 */
export async function runWorkflow(
  input: RunWorkflowInput,
  executors: Map<string, NodeExecutor>,
) {
  const {
    workflowId,
    triggerType,
    leadId,
    triggerPayload,
    initialVars,
    dryRun = false,
    simulate = false,
    simulatedLead,
    resumeFromRunId,
    resumeQueue,
    resumeContext,
    resumeExecutions,
    resumeStars,
    startFrom,
    attendanceRunId,
  } = input;
  const isResume = !!resumeFromRunId && !!resumeQueue;
  // Simulação do editor (spec 0178) não grava nada, como o dry-run.
  const skipPersistence = dryRun || simulate;

  // 1. Carrega workflow + nodes + connections
  const workflow = await prisma.workflow.findUnique({
    where: { id: workflowId },
    include: { nodes: true, connections: true },
  });
  if (!workflow) throw new Error(`Workflow ${workflowId} não encontrado`);
  if (!workflow.isActive && !skipPersistence) {
    // Fluxo de Atendimento desligado com o lead dentro: solta a trava, senão as mensagens dele ficariam sem resposta.
    const lockedRunId = workflow.kind === "ATTENDANCE" ? (attendanceRunId ?? resumeFromRunId) : undefined;
    if (lockedRunId) {
      const { endAttendanceRun } = await import("@/features/attendance-flows/server/lock");
      await endAttendanceRun(lockedRunId, "flow_removed");
    }
    return { runId: null, status: "SKIPPED", reason: "workflow_inactive" };
  }
  if (!workflow.agentMode) {
    throw new Error(
      `Workflow ${workflowId} não está em Modo Agente IA — use o executor antigo (workspace-workflow-executor).`,
    );
  }

  const isAttendanceFlow = workflow.kind === "ATTENDANCE";

  // Equipe assumiu ou tirou o lead do fluxo enquanto ele esperava (spec 0139, RF-11): não retoma.
  if (isResume && !skipPersistence) {
    const pausedRun = await prisma.workflowRun.findUnique({ where: { id: resumeFromRunId! }, select: { status: true } });
    if (!pausedRun || pausedRun.status === "CANCELED") {
      return { runId: resumeFromRunId!, status: "CANCELED", reason: "run_canceled" };
    }
  }

  // 2. Rate limit (cap maxRunsPerHour) — só pra runs reais. Fluxo de atendimento já é limitado pela trava por lead.
  if (!skipPersistence && !isAttendanceFlow) {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentRuns = await prisma.workflowRun.count({
      where: {
        workflowId,
        startedAt: { gte: oneHourAgo },
        status: { in: ["RUNNING", "SUCCESS"] },
      },
    });
    if (recentRuns >= workflow.maxRunsPerHour) {
      return {
        runId: null,
        status: "RATE_LIMITED",
        reason: `Limite de ${workflow.maxRunsPerHour} execuções/hora atingido.`,
      };
    }
  }

  // 3. Carrega lead (se houver) pra contexto
  const storedLead = leadId && !simulate
    ? await prisma.lead.findUnique({ where: { id: leadId } })
    : null;
  // No Fluxo de Atendimento o funil é o do número da conversa: o lead pode ter mudado de funil (spec 0139, CB-20).
  const conversationTrackingId = storedLead && isAttendanceFlow ? await findConversationTrackingId(storedLead.id) : null;
  const lead = storedLead && conversationTrackingId ? { ...storedLead, trackingId: conversationTrackingId } : storedLead;
  // Texto da IA nos fluxos parte do resumo do atendimento (spec 0113, RF-19). Só lê quando o fluxo tem IA escrevendo.
  const shouldLoadAttendanceSummary =
    isAttendanceStateConfigured() && !isResume && workflow.nodes.some((node) => node.type === "AI_GENERATE_TEXT");
  const [attendanceSummary, clientAppointments] =
    lead && shouldLoadAttendanceSummary
      ? await Promise.all([
          findLatestSectionSummary(lead.id).catch(() => null),
          describeAppointmentsForFlow(lead.id).catch(() => null),
        ])
      : [null, null];

  // 4. Cria WorkflowRun (ou reusa o anterior se for resume)
  const run = skipPersistence
    ? { id: simulate ? (resumeFromRunId ?? `sim-${Date.now()}`) : `dry-${Date.now()}` }
    : isResume
      ? { id: resumeFromRunId! }
      : attendanceRunId
        ? await prisma.workflowRun.update({
            where: { id: attendanceRunId },
            data: {
              initialContext: JSON.parse(
                JSON.stringify({ lead: lead ? sanitizeForJson(lead) : null, trigger: triggerPayload ?? null, vars: initialVars ?? null }),
              ),
            },
            select: { id: true },
          })
        : await prisma.workflowRun.create({
          data: {
            workflowId,
            leadId: leadId ?? null,
            triggerType,
            // Round-trip JSON garante plain objects — Inngest pode entregar
            // objetos com prototype chain quebrado, e Prisma 7 rejeita ao
            // achar "constructor" no objeto. Round-trip elimina qualquer
            // propriedade não-enumerável.
            initialContext: JSON.parse(
              JSON.stringify({
                lead: lead ? sanitizeForJson(lead) : null,
                trigger: triggerPayload ?? null,
                vars: initialVars ?? null,
              }),
            ),
            status: "RUNNING",
          },
          select: { id: true },
        });

  // Resume: re-marca como RUNNING (estava SUSPENDED) — caller já validou status
  if (isResume && !skipPersistence) {
    await prisma.workflowRun.update({
      where: { id: run.id },
      data: {
        status: "RUNNING",
        // A nota "Aguardando eventos" é da espera que acabou; sem limpar, a execução termina SUCCESS com ela.
        errorMessage: null,
        ...(isAttendanceFlow ? { currentNodeId: null, waitingFor: null, waitingUntil: new Date(Date.now() + RUNNING_LOCK_MS) } : {}),
      },
    });
  }

  // FlowAstro: uma linha por passo no terminal, para seguir o lead (spec 0139).
  const nodeNameById = new Map(workflow.nodes.map((graphNode) => [graphNode.id, graphNode.name]));
  const logStep = (event: string, fields: Record<string, string | number | boolean | null | undefined>) => {
    if (isAttendanceFlow && !skipPersistence) flowLog(event, { run: run.id, lead: leadId, ...fields });
  };
  logStep(isResume ? "run.resumed" : "run.started", { flow: workflow.name, queue: isResume ? resumeQueue!.length : undefined });

  // 5. Encontra trigger-nodes que casam com triggerType
  const triggerNodes = workflow.nodes.filter((n) => n.type === triggerType);
  if (triggerNodes.length === 0 && !startFrom) {
    // Lista os triggers que o workflow tem, pra mensagem ajudar o operador
    // a entender o mismatch (ex: dispatch enviou MANUAL_TRIGGER mas o
    // workflow só tem LEAD_TAGGED — bug clássico de dispatch sem helper).
    const availableTriggers = [
      ...new Set(
        workflow.nodes
          .filter((n) => /TRIGGER|NEW_LEAD|LEAD_TAGGED|MOVE_LEAD_STATUS|AI_FINISHED|FIRST_CHAT_INTERACTION|FIRST_INTERACTION_OF_DAY|LAST_INBOUND_TIMEOUT|PAYMENT_RECEIVED|COMPLIANCE_ITEM_DUE|MESSAGE_INCOMING|WEBHOOK_EXTERNAL|INITIAL|WS_/.test(n.type))
          .map((n) => n.type),
      ),
    ];
    const errorMessage =
      availableTriggers.length === 0
        ? `Nenhum trigger node do tipo ${triggerType} no workflow. O workflow não tem nenhum trigger configurado — adicione um nó de gatilho (NEW_LEAD, LEAD_TAGGED, etc).`
        : `Nenhum trigger node do tipo ${triggerType} no workflow. Triggers disponíveis: [${availableTriggers.join(", ")}]. Quem disparou esse run provavelmente esqueceu de usar o helper dispatch* correto em inngest/utils.ts.`;
    if (!skipPersistence) {
      await prisma.workflowRun.update({
        where: { id: run.id },
        data: {
          ...RELEASED_LOCK_FIELDS,
          status: "FAILED",
          errorMessage,
          finishedAt: new Date(),
        },
      });
    }
    return { runId: run.id, status: "FAILED", reason: "no_matching_trigger" };
  }

  // 6. Monta adjacência indexada por fromOutput
  const edges: GraphEdge[] = workflow.connections.map((c) => ({
    fromNodeId: c.fromNodeId,
    toNodeId: c.toNodeId,
    fromOutput: c.fromOutput ?? "main",
    toInput: c.toInput ?? "main",
  }));
  const adjBy = new Map<string, Map<string, string[]>>(); // nodeId → output → toNodeIds[]
  for (const e of edges) {
    if (!adjBy.has(e.fromNodeId)) adjBy.set(e.fromNodeId, new Map());
    const byOut = adjBy.get(e.fromNodeId)!;
    if (!byOut.has(e.fromOutput)) byOut.set(e.fromOutput, []);
    byOut.get(e.fromOutput)!.push(e.toNodeId);
  }
  const nodeById = new Map<string, GraphNode>(
    workflow.nodes.map((n) => [
      n.id,
      {
        id: n.id,
        type: n.type,
        data: (n.data as Record<string, unknown>) ?? {},
      },
    ]),
  );

  // 7. Executa caminhos. Resume reidrata estado; nova execução inicia do trigger.
  // Execução retomada de antes do deploy não tinha `workflowId`: a origem das mensagens vem dele (spec 0113).
  let ctx: WorkflowContext = isResume
    ? {
        ...resumeContext!,
        workflowId,
        ...(isAttendanceFlow ? { flowKind: "ATTENDANCE" as const } : {}),
        // A conversa pode ter mudado de número durante a espera (spec 0214): o resto do contexto fica como estava.
        ...(conversationTrackingId && resumeContext?.lead ? { lead: { ...resumeContext.lead, trackingId: conversationTrackingId } } : {}),
      }
    : createInitialContext({
        lead: simulate
          ? simulatedLead
          : lead
          ? (sanitizeForJson(lead) as Record<string, unknown>)
          : undefined,
        trigger: triggerPayload,
        // Agendamentos antes do resumo: a IA lê as variáveis cortadas em 1.500 caracteres.
        initialVars: {
          ...(clientAppointments ? { agendamentosCliente: clientAppointments } : {}),
          ...(attendanceSummary ? { resumoAtendimento: attendanceSummary } : {}),
          ...initialVars,
        },
        workflowId,
        ...(isAttendanceFlow ? { flowKind: "ATTENDANCE" as const } : {}),
      });
  let executions = isResume ? resumeExecutions ?? 0 : 0;
  let totalStars = isResume ? resumeStars ?? 0 : 0;
  const log: Array<{
    nodeId: string;
    type: string;
    chosenOutput: string;
    output: unknown;
    status: string;
    errorMessage?: string;
  }> = [];

  // Queue de pares (nodeId, contexto-no-momento). BFS pra evitar recursão profunda.
  const queue: QueueItem[] = isResume
    ? resumeQueue!
    : startFrom
      ? (adjBy.get(startFrom.nodeId)?.get(startFrom.output) ?? []).map((nodeId) => ({ nodeId }))
      : triggerNodes.map((n) => ({ nodeId: n.id }));

  // Conversa de atendimento volta ao menu várias vezes: o teto por execução é maior (spec 0139).
  const maxExecutions = isAttendanceFlow ? MAX_ATTENDANCE_EXECUTIONS : MAX_EXECUTIONS_PER_RUN;
  while (queue.length > 0) {
    if (executions >= maxExecutions) {
      logStep("run.max_executions", { max: maxExecutions });
      log.push({
        nodeId: "<engine>",
        type: "ENGINE",
        chosenOutput: "main",
        output: null,
        status: "FAILED",
        errorMessage: `Cap de ${maxExecutions} node-executions atingido — possível loop infinito.`,
      });
      if (!skipPersistence) {
        await prisma.workflowRun.update({
          where: { id: run.id },
          data: {
            ...RELEASED_LOCK_FIELDS,
            status: "MAX_EXECUTIONS_HIT",
            nodesExecuted: executions,
            starsSpent: totalStars,
            errorMessage: `Cap de ${maxExecutions} execuções atingido.`,
            finishedAt: new Date(),
          },
        });
      }
      return {
        runId: run.id,
        status: "MAX_EXECUTIONS_HIT",
        executions,
        starsSpent: totalStars,
        log,
      };
    }

    const cur = queue.shift()!;
    const node = nodeById.get(cur.nodeId);
    if (!node) continue;

    // Menu de botões que esperou o clique (spec 0090, seção F): o quadro já rodou antes da espera;
    // agora só escolhe por qual saída seguir, sem enviar de novo.
    if (cur.buttonReplyIds) {
      const vars = (ctx.vars as Record<string, unknown> | undefined) ?? {};
      const hasTimedOut = vars.lastWaitTimedOut === true;
      // FlowAstro: digitar outra coisa segue por "Próximo passo"; o prazo vencido tem saída própria, e sem prazo o fluxo
      // do lead termina em silêncio (spec 0139, D-13).
      if (isAttendanceFlow && hasTimedOut) {
        const replyPayload = (((node.data.action as Record<string, unknown> | undefined)?.payload ?? {}) as Record<string, unknown>);
        if (!resolveReplyDeadline(replyPayload.replyTimeoutMinutes).hasDeadline) {
          log.push({ nodeId: node.id, type: node.type, chosenOutput: "expired", output: { resumedBy: "expired" }, status: "SUCCESS" });
          logStep("node.reply_expired", { node: nodeNameById.get(node.id), type: node.type, action: "end_flow" });
          queue.length = 0;
          break;
        }
        log.push({ nodeId: node.id, type: node.type, chosenOutput: NO_REPLY_OUTPUT, output: { resumedBy: NO_REPLY_OUTPUT }, status: "SUCCESS" });
        logStep("node.reply_expired", { node: nodeNameById.get(node.id), type: node.type, out: NO_REPLY_OUTPUT });
        for (const nextId of adjBy.get(node.id)?.get(NO_REPLY_OUTPUT) ?? []) queue.push({ nodeId: nextId });
        continue;
      }
      const replyOutput = chooseButtonReplyOutput({
        sentButtonIds: cur.buttonReplyIds,
        hasTimedOut,
        clickedButtonId: (vars.lastEvent as { interactiveReplyId?: unknown } | undefined)?.interactiveReplyId,
      });
      log.push({ nodeId: node.id, type: node.type, chosenOutput: replyOutput, output: { resumedBy: replyOutput }, status: "SUCCESS" });
      // "Guardar a resposta em" (spec 0156): o título do botão tocado ou o texto digitado vira variável do fluxo.
      const savedReply = savedButtonReply({
        data: node.data,
        replyOutput,
        hasTimedOut,
        typedText: (vars.lastEvent as { messageText?: unknown } | undefined)?.messageText,
        clickedButtonId: (vars.lastEvent as { interactiveReplyId?: unknown } | undefined)?.interactiveReplyId,
      });
      if (savedReply) ctx = { ...ctx, vars: { ...ctx.vars, [savedReply.name]: savedReply.value } };
      logStep("node.button_reply", {
        node: nodeNameById.get(node.id),
        clicked: String((vars.lastEvent as { interactiveReplyId?: unknown } | undefined)?.interactiveReplyId ?? ""),
        out: replyOutput,
        next: (adjBy.get(node.id)?.get(replyOutput) ?? []).length,
      });
      for (const nextId of adjBy.get(node.id)?.get(replyOutput) ?? []) queue.push({ nodeId: nextId });
      continue;
    }

    executions++;
    const result = await executeNode({
      node,
      context: ctx,
      executors,
      dryRun,
    });

    log.push({
      nodeId: node.id,
      type: node.type,
      chosenOutput: result.chosenOutput ?? "main",
      output: result.output,
      status: result.status ?? "SUCCESS",
      errorMessage: result.errorMessage,
    });
    logStep(result.status === "FAILED" ? "node.failed" : "node.done", {
      node: nodeNameById.get(node.id),
      type: node.type,
      status: result.status ?? "SUCCESS",
      out: result.chosenOutput ?? "main",
      error: result.errorMessage,
      detail: isAttendanceFlow && result.output && typeof result.output === "object" ? JSON.stringify(result.output).slice(0, 200) : undefined,
    });

    if (!skipPersistence) {
      await prisma.workflowNodeRun.create({
        data: {
          runId: run.id,
          nodeId: node.id,
          nodeType: node.type,
          chosenOutput: result.chosenOutput ?? "main",
          output: sanitizeForJson(result.output ?? {}) as never,
          status: result.status ?? "SUCCESS",
          errorMessage: result.errorMessage,
          finishedAt: new Date(),
        },
      });
    }

    if (result.status === "FAILED") {
      // Erro num node não derruba todo workflow — segue tentando outras branches paralelas.
      // Se quiser parar: adicionar `breakOnError` em Workflow no futuro.
      continue;
    }

    // ── WAIT_FOR_EVENT: suspende run e devolve estado pro caller ─────────
    // Caller (executeWorkflow Inngest function) usa step.waitForEvent +
    // step.sleep com `timeoutMinutes` e depois re-invoca runWorkflow com
    // `resumeFromRunId/resumeQueue/resumeContext`. Funciona em dry-run
    // também (só pula a parte de persistir o suspend).
    if (result.status === "WAITING" && !dryRun) {
      // Enfileira o próximo nó (saída "main" depois do WAIT) pra rodar no resume
      const byOutWait = adjBy.get(node.id);
      const nextAfterWait: Array<{ nodeId: string }> = [];
      if (byOutWait) {
        for (const nextId of byOutWait.get("main") ?? []) {
          nextAfterWait.push({ nodeId: nextId });
        }
      }
      const waitOutput = (result.output && typeof result.output === "object" ? result.output : {}) as Record<string, unknown>;
      const buttonReplyIds =
        waitOutput.resumeOutputFrom === RESUME_BY_BUTTON_REPLY && Array.isArray(waitOutput.buttonIds)
          ? (waitOutput.buttonIds as unknown[]).map(String)
          : null;
      // Com espera de clique, quem volta para a fila é o próprio quadro, marcado para só escolher a saída.
      // Passo de conversa (spec 0099) volta inteiro: ele roda de novo para ler a resposta do cliente,
      // e decide se pergunta outra coisa ou por qual saída segue.
      const remainingQueue: QueueItem[] = buttonReplyIds
        ? [{ nodeId: node.id, buttonReplyIds }, ...queue]
        : waitOutput.resumeSameNode === true
          ? [{ nodeId: node.id }, ...queue]
          : [...nextAfterWait, ...queue];
      const pendingCtx = mergeOutputInto(ctx, node.id, result.output);

      // Prioriza valores que o executor retornou no output (caso do nó WAIT
      // que define eventName/timeout dinâmicos baseados em data.action.days).
      // Cai pra node.data quando o executor não devolveu (WAIT_FOR_EVENT).
      const outputObj =
        (result.output && typeof result.output === "object"
          ? (result.output as Record<string, unknown>)
          : {}) ?? {};
      // Normaliza pra array: aceita `eventNames: string[]` (novo, recomendado)
      // OU `eventName: string` (legado, mantém retrocompat com presets antigos).
      // O engine acorda no PRIMEIRO evento que chegar (race no Inngest).
      const eventNamesRaw =
        outputObj.eventNames ??
        node.data.eventNames ??
        outputObj.eventName ??
        node.data.eventName ??
        "message-incoming";
      const eventNames: string[] = Array.isArray(eventNamesRaw)
        ? (eventNamesRaw as string[]).map(String).filter(Boolean)
        : [String(eventNamesRaw)];
      const timeoutMinutes = Number(
        outputObj.timeoutMinutes ??
          (node.data.timeoutMinutes as number | undefined) ??
          1440,
      );

      // Espera por tempo é só o bloco Atraso; todo o resto que para espera a resposta do cliente (spec 0139, D-13).
      const waitKind: "INPUT" | "TIME" = node.type === "WAIT" ? "TIME" : "INPUT";
      if (!simulate) await prisma.workflowRun.update({
        where: { id: run.id },
        data: {
          status: "SUSPENDED",
          ...(isAttendanceFlow ? { currentNodeId: node.id, waitingUntil: waitingUntilFor(timeoutMinutes), waitingFor: waitKind } : {}),
          nodesExecuted: executions,
          starsSpent: totalStars,
          errorMessage: `Aguardando eventos [${eventNames.join(", ")}] (timeout ${timeoutMinutes} min)`,
        },
      });

      logStep("run.suspended", { node: nodeNameById.get(node.id), type: node.type, waitFor: waitKind, timeoutMin: timeoutMinutes, resumeSameNode: remainingQueue[0]?.nodeId === node.id });
      return {
        runId: run.id,
        status: "SUSPENDED",
        executions,
        starsSpent: totalStars,
        log,
        suspended: {
          runId: run.id,
          suspendedAtNodeId: node.id,
          eventNames,
          timeoutMinutes,
          pendingQueue: remainingQueue,
          contextSnapshot: pendingCtx,
          executions,
          starsSpent: totalStars,
          ...(isAttendanceFlow ? { waitKind } : {}),
        } as SuspendedState,
      };
    }

    totalStars += result.starsSpent ?? 0;
    ctx = mergeOutputInto(ctx, node.id, result.output);

    // "Finalizar" encerra o fluxo do lead inteiro, inclusive caminhos paralelos (spec 0139, RF-10).
    if (isEndFlowOutput(result.output)) {
      const isHandoff = (result.output as { handedOff?: unknown }).handedOff !== undefined;
      logStep(isHandoff ? "run.ended_by_flow_connection" : "run.end_flow_block", { node: nodeNameById.get(node.id) });
      queue.length = 0;
      break;
    }

    // Enfileira próximos nodes pela branch escolhida
    const chosen = result.chosenOutput ?? "main";
    const byOut = adjBy.get(node.id);
    if (!byOut) continue;

    // "main" sempre dispara (para nodes sem branches semânticas)
    const fanoutOutputs: string[] = chosen === "main" ? ["main"] : [chosen];
    // Nodes podem ter outputs paralelos sempre disparados (futuro)

    for (const out of fanoutOutputs) {
      const nexts = byOut.get(out);
      if (!nexts) continue;
      for (const next of nexts) {
        queue.push({ nodeId: next });
      }
    }
  }

  const deadEnd = isAttendanceFlow ? findUnansweredFailure(log, (step) => step.chosenOutput !== "main" && (adjBy.get(step.nodeId)?.get(step.chosenOutput) ?? []).length > 0) : null;
  logStep("run.finished", { executions, stars: totalStars, error: deadEnd?.errorMessage });
  if (!skipPersistence) {
    await prisma.workflowRun.update({
      where: { id: run.id },
      data: {
        ...RELEASED_LOCK_FIELDS,
        status: deadEnd ? "FAILED" : "SUCCESS",
        ...(deadEnd ? { errorMessage: deadEnd.errorMessage ?? "Um bloco falhou e o fluxo parou" } : {}),
        nodesExecuted: executions,
        starsSpent: totalStars,
        finishedAt: new Date(),
      },
    });
    if (deadEnd && leadId) {
      const { notifyFlowFailure } = await import("@/features/attendance-flows/server/failure-notice");
      await notifyFlowFailure({ runId: run.id, workflowId, leadId });
    }
  }

  return {
    runId: run.id,
    status: dryRun ? "DRY_RUN" : deadEnd && !simulate ? "FAILED" : "SUCCESS",
    executions,
    starsSpent: totalStars,
    log,
    ...(simulate ? { context: ctx } : {}),
  };
}

// ─── Helpers ───────────────────────────────────────

async function executeNode(params: {
  node: GraphNode;
  context: WorkflowContext;
  executors: Map<string, NodeExecutor>;
  dryRun: boolean;
}): Promise<NodeExecutionResult> {
  const { node, context, executors, dryRun } = params;

  // Trigger nodes são pontos de entrada — não têm executor. Engine só
  // enfileira os próximos nodes (saída "main") e segue. Lista cobre tanto
  // os triggers clássicos quanto os do Modo Agente IA.
  if (
    node.type === "INITIAL" ||
    node.type === "MANUAL_TRIGGER" ||
    node.type === "NEW_LEAD" ||
    node.type === "MOVE_LEAD_STATUS" ||
    node.type === "LEAD_TAGGED" ||
    node.type === "AI_FINISHED" ||
    node.type === "FIRST_CHAT_INTERACTION" ||
    node.type === "FIRST_INTERACTION_OF_DAY" ||
    node.type === "LAST_INBOUND_TIMEOUT" ||
    node.type === "PAYMENT_RECEIVED" ||
    node.type === "MESSAGE_INCOMING" ||
    node.type === "WEBHOOK_EXTERNAL" ||
    node.type === "SCHEDULE_TRIGGER" ||
    node.type === "COMPLIANCE_ITEM_DUE" ||
    node.type === "ATTENDANCE_START" ||
    node.type === "WS_INITIAL" ||
    node.type === "WS_MANUAL_TRIGGER" ||
    node.type === "WS_ACTION_CREATED" ||
    node.type === "WS_ACTION_MOVED_COLUMN" ||
    node.type === "WS_ACTION_TAGGED" ||
    node.type === "WS_ACTION_COMPLETED" ||
    node.type === "WS_ACTION_PARTICIPANT_ADDED"
  ) {
    return {
      output: { triggered: true, triggerType: node.type },
      chosenOutput: "main",
      status: "SUCCESS",
    };
  }

  // Built-in: nodes de lógica não precisam de executor externo
  switch (node.type) {
    case "IF_CONDITION": {
      // Bloco Condição do FlowAstro (spec 0139): regras de etiqueta, dia, hora e campos lidas do banco na hora.
      if (isFlowAstroCondition(node.data)) {
        const { evaluateFlowAstroCondition } = await import("@/features/attendance-flows/server/conditions");
        const evaluation = await evaluateFlowAstroCondition(node.data, context);
        return { output: { passed: evaluation.passed, results: evaluation.results }, chosenOutput: evaluation.passed ? "true" : "false" };
      }
      const conditions = (node.data.conditions as Condition[]) ?? [];
      const combinator = (node.data.combinator as "AND" | "OR") ?? "AND";
      const result = evaluateConditionGroup(context, conditions, combinator);
      return {
        output: { passed: result },
        chosenOutput: result ? "true" : "false",
      };
    }

    case "SWITCH_CASE": {
      const field = String(node.data.field ?? "");
      const cases = (node.data.cases as Array<{ value: unknown; output: string }>) ?? [];
      const val = getByPath(context, field);
      const match = cases.find((c) => c.value === val);
      return {
        output: { matched: !!match, value: val },
        chosenOutput: match ? match.output : "default",
      };
    }

    case "LOOP_OVER": {
      const arrayPath = String(node.data.arrayPath ?? "");
      const maxIter = Number(node.data.maxIterations ?? 10);
      const items = getByPath(context, arrayPath);
      const arr = Array.isArray(items) ? items.slice(0, maxIter) : [];
      // No engine BFS, LOOP_OVER se traduz: itera arr e enfileira a branch "loop"
      // pra cada item. Implementação completa de loop com contexto isolado por
      // iteração fica pra Fase 2 (vai precisar de queue com contexto por item).
      // Por ora dispara "done" quando array vazio ou esgotou.
      if (arr.length === 0) {
        return { output: { count: 0 }, chosenOutput: "done" };
      }
      // Marca primeiro item; iteração completa será wireada no run-workflow
      // quando refatorarmos pra suportar contexto por branch (Fase 2).
      return {
        output: { count: arr.length, items: arr },
        chosenOutput: "loop",
      };
    }

    case "MERGE":
      return { output: { mergedFromNodes: Object.keys(context.nodeOutputs) } };

    case "WAIT": {
      // Nó "Esperar" do tracking (não confundir com WAIT_FOR_EVENT).
      // Usa o mesmo mecanismo do WAIT_FOR_EVENT: retorna WAITING + nome
      // de evento que ninguém publica → o caller (Inngest) dorme via
      // step.waitForEvent com timeout = N minutos e segue após.
      const action =
        (node.data.action && typeof node.data.action === "object"
          ? (node.data.action as Record<string, unknown>)
          : node.data) ?? {};
      const minutes = isWindowWait(action)
        ? await minutesUntilWindowDeadline({
            leadId: typeof context.lead?.id === "string" ? context.lead.id : null,
            minutesBefore: Number(action.minutesBefore ?? 0),
          })
        : resolveWaitMinutes(action);
      if (dryRun) {
        return { output: { dryRun: true, willWaitMinutes: minutes } };
      }
      if (minutes <= 0) {
        return {
          output: { warning: "WAIT com tempo zero — seguindo direto" },
          chosenOutput: "main",
        };
      }
      // Suspende com timeout — usa eventName placeholder que ninguém
      // publica, então só o timeout faz o engine continuar.
      return {
        output: {
          waiting: true,
          waitMinutes: minutes,
          eventName: "__wait-timer__",
          timeoutMinutes: minutes,
        },
        chosenOutput: "main",
        status: "WAITING",
      };
    }

    case "SET_VARIABLE": {
      const name = String(node.data.name ?? "");
      const value =
        node.data.value !== undefined
          ? node.data.value
          : node.data.expression
            ? getByPath(context, String(node.data.expression))
            : undefined;
      return {
        output: { vars: { [name]: value } },
      };
    }

    default: {
      // Demais nodes: delega pro executor registrado
      const executor = executors.get(node.type);
      if (!executor) {
        return {
          output: null,
          status: "FAILED",
          errorMessage: `Sem executor registrado pro NodeType ${node.type}.`,
        };
      }
      try {
        return await executor({
          nodeId: node.id,
          nodeType: node.type,
          data: node.data,
          context,
          dryRun,
        });
      } catch (err) {
        return {
          output: null,
          status: "FAILED",
          errorMessage: err instanceof Error ? err.message : String(err),
        };
      }
    }
  }
}

function isEndFlowOutput(output: unknown): boolean {
  return Boolean(output && typeof output === "object" && (output as { endFlow?: unknown }).endFlow === true);
}

function mergeOutputInto(
  ctx: WorkflowContext,
  nodeId: string,
  output: unknown,
): WorkflowContext {
  const next: WorkflowContext = {
    ...ctx,
    nodeOutputs: { ...ctx.nodeOutputs, [nodeId]: output },
  };
  if (output && typeof output === "object" && !Array.isArray(output)) {
    const o = output as Record<string, unknown>;
    if (o.vars && typeof o.vars === "object" && !Array.isArray(o.vars)) {
      next.vars = { ...ctx.vars, ...(o.vars as Record<string, unknown>) };
    }
    if (o.lead && typeof o.lead === "object" && !Array.isArray(o.lead)) {
      next.lead = { ...(ctx.lead ?? {}), ...(o.lead as Record<string, unknown>) };
    }
  }
  return next;
}

/** Remove campos não-serializáveis (Date → ISO, BigInt → string) pra Prisma JSON. */
function sanitizeForJson(value: unknown): unknown {
  if (value == null) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(sanitizeForJson);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeForJson(v);
    }
    return out;
  }
  return value;
}
