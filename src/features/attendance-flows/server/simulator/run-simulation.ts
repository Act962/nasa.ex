import "server-only";
import prisma from "@/lib/prisma";
import { runWorkflow, type QueueItem, type SuspendedState } from "@/features/workflows/lib/run-workflow";
import type { WorkflowContext } from "@/features/workflows/lib/workflow-context";
import { ENGINE_VARIABLE } from "../../lib/nodes";
import {
  DEFAULT_SIMULATED_NAME,
  MAX_TRANSCRIPT_ENTRIES,
  SIMULATED_LEAD_ID,
  type SimulatedLead,
  type SimulatedTranscriptEntry,
  type SimulationEvent,
} from "../../lib/simulation";
import { trackingIdsOfFlow } from "../flow-scope";
import { buildSimulationExecutors, type SimulationNames } from "./executors";

// Uma volta do simulador do editor (spec 0178): começa o fluxo ou retoma com a resposta do cliente fictício e roda o
// motor real até a próxima espera. O estado volta para o navegador (D-2); nada fica no servidor.

export interface SimulationState {
  runId: string;
  queue: QueueItem[];
  context: WorkflowContext;
  executions: number;
  waitKind: "INPUT" | "TIME";
  waitingNodeId: string;
  timeoutMinutes: number;
}

export type SimulationStep =
  | { kind: "start"; leadName: string; firstMessage: string; trackingId?: string | null }
  | { kind: "reply"; state: SimulationState; text: string; clickedId?: string | null; hasMedia?: boolean }
  | { kind: "skipWait"; state: SimulationState };

export interface SimulationResult {
  events: SimulationEvent[];
  state: SimulationState | null;
  variables: Record<string, string>;
  tags: string[];
}

export class SimulationError extends Error {}

type FlowForSimulation = { id: string; trackingId: string | null; trackingLinks: { trackingId: string }[] };

async function loadNames(organizationId: string, trackingIds: string[]): Promise<SimulationNames> {
  const [tags, statuses] = await Promise.all([
    prisma.tag.findMany({ where: { organizationId, archivedAt: null }, select: { id: true, name: true }, take: 1000 }),
    trackingIds.length
      ? prisma.status.findMany({ where: { trackingId: { in: trackingIds } }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ]);
  return { tags: new Map(tags.map((tag) => [tag.id, tag.name])), statuses: new Map(statuses.map((status) => [status.id, status.name])) };
}

async function buildSimulatedLead(params: {
  organizationId: string;
  flow: FlowForSimulation;
  leadName: string;
  firstMessage: string;
  trackingId?: string | null;
}): Promise<SimulatedLead> {
  const flowTrackingIds = trackingIdsOfFlow(params.flow);
  const trackingId = params.trackingId && flowTrackingIds.includes(params.trackingId) ? params.trackingId : flowTrackingIds[0];
  const tracking = await prisma.tracking.findFirst({
    where: { organizationId: params.organizationId, ...(trackingId ? { id: trackingId } : {}) },
    select: { id: true, name: true, status: { select: { id: true, name: true }, orderBy: { order: "asc" }, take: 1 } },
  });
  return {
    id: SIMULATED_LEAD_ID,
    isSimulated: true,
    trackingId: tracking?.id ?? "",
    trackingName: tracking?.name ?? "",
    statusId: tracking?.status[0]?.id ?? "",
    statusName: tracking?.status[0]?.name ?? "",
    responsibleId: null,
    responsibleName: "",
    name: params.leadName.trim() || DEFAULT_SIMULATED_NAME,
    phone: "5511999999999",
    email: "",
    temperature: "COLD",
    tagIds: [],
    transcript: [{ from: "client", text: params.firstMessage }],
  };
}

/** O navegador devolve o estado: o cliente continua sendo o fictício, qualquer que seja o que veio (D-2). */
function forceSimulatedLead(context: WorkflowContext, trackingIds: string[]): WorkflowContext {
  const lead = (context.lead ?? {}) as Record<string, unknown>;
  const trackingId = typeof lead.trackingId === "string" && trackingIds.includes(lead.trackingId) ? lead.trackingId : (trackingIds[0] ?? "");
  return { ...context, lead: { ...lead, id: SIMULATED_LEAD_ID, isSimulated: true, trackingId } };
}

function withoutEvents(context: WorkflowContext): WorkflowContext {
  const nodeOutputs = Object.fromEntries(
    Object.entries(context.nodeOutputs ?? {}).map(([nodeId, output]) => {
      if (!output || typeof output !== "object" || Array.isArray(output)) return [nodeId, output];
      const { simulationEvents: _events, ...rest } = output as Record<string, unknown>;
      return [nodeId, rest];
    }),
  );
  return { ...context, nodeOutputs };
}

function readableVariables(context: WorkflowContext): Record<string, string> {
  return Object.fromEntries(
    Object.entries(context.vars ?? {}).flatMap(([name, value]) => {
      if (ENGINE_VARIABLE.test(name) || value === undefined || value === null) return [];
      const text = typeof value === "object" ? JSON.stringify(value) : String(value);
      return [[name, text.slice(0, 200)]];
    }),
  );
}

type EngineLogEntry = { nodeId: string; status: string; output: unknown; errorMessage?: string };

function eventsOf(log: EngineLogEntry[]): SimulationEvent[] {
  return log.flatMap((entry) => {
    const output = entry.output && typeof entry.output === "object" ? (entry.output as { simulationEvents?: SimulationEvent[] }) : null;
    if (output?.simulationEvents?.length) return output.simulationEvents;
    return entry.status === "FAILED" ? [{ kind: "error" as const, nodeId: entry.nodeId, text: entry.errorMessage ?? "O bloco falhou" }] : [];
  });
}

export async function runSimulationStep(params: { organizationId: string; workflowId: string; step: SimulationStep }): Promise<SimulationResult> {
  const { organizationId, workflowId, step } = params;
  const flow = await prisma.workflow.findFirst({
    where: { id: workflowId, organizationId, kind: "ATTENDANCE" },
    select: { id: true, trackingId: true, trackingLinks: { select: { trackingId: true } } },
  });
  if (!flow) throw new SimulationError("Fluxo não encontrado");
  const trackingIds = trackingIdsOfFlow(flow);
  const names = await loadNames(organizationId, trackingIds);
  const executors = buildSimulationExecutors(names, organizationId);
  const base = { workflowId, triggerType: "ATTENDANCE_START", simulate: true } as const;

  // Durante o Atraso, o que o cliente escreve não responde nada (igual à produção, spec 0139).
  if (step.kind === "reply" && step.state.waitKind === "TIME") {
    return {
      events: [{ kind: "notice", nodeId: step.state.waitingNodeId, text: "Durante o Atraso, mensagens do cliente não respondem nada." }],
      state: step.state,
      variables: readableVariables(step.state.context),
      tags: tagNamesOf(step.state.context, names),
    };
  }

  const result =
    step.kind === "start"
      ? await runWorkflow(
          {
            ...base,
            simulatedLead: (await buildSimulatedLead({ organizationId, flow, leadName: step.leadName, firstMessage: step.firstMessage, trackingId: step.trackingId })) as unknown as Record<string, unknown>,
            triggerPayload: { messageText: step.firstMessage, entryMode: "SIMULATION" },
            initialVars: { lastIncomingMessage: step.firstMessage },
          },
          executors,
        )
      : await runWorkflow(
          {
            ...base,
            resumeFromRunId: step.state.runId,
            resumeQueue: step.state.queue,
            resumeExecutions: step.state.executions,
            resumeContext: resumeContextOf(step, await allowedTrackingIdsOf(organizationId, trackingIds, step.state.context)),
          },
          executors,
        );

  const log = ("log" in result ? result.log : []) as EngineLogEntry[];
  const events = eventsOf(log);
  const suspended = "suspended" in result ? (result.suspended as SuspendedState | undefined) : undefined;
  if (result.status === "MAX_EXECUTIONS_HIT") events.push({ kind: "error", nodeId: "", text: "O fluxo passou de 300 blocos seguidos: provável repetição sem fim." });
  if (!suspended) events.push({ kind: "notice", nodeId: "", text: "Fim do fluxo" });

  const finalContext = suspended?.contextSnapshot ?? ("context" in result ? (result.context as WorkflowContext) : undefined);
  const state: SimulationState | null = suspended
    ? {
        runId: suspended.runId,
        queue: suspended.pendingQueue,
        context: withTranscript(withoutEvents(suspended.contextSnapshot), transcriptOf(events)),
        executions: suspended.executions,
        waitKind: suspended.waitKind ?? "INPUT",
        waitingNodeId: suspended.suspendedAtNodeId,
        timeoutMinutes: suspended.timeoutMinutes,
      }
    : null;
  return {
    events,
    state,
    variables: finalContext ? readableVariables(finalContext) : {},
    tags: finalContext ? tagNamesOf(finalContext, names) : [],
  };
}

function tagNamesOf(context: WorkflowContext, names: SimulationNames): string[] {
  const tagIds = ((context.lead ?? {}) as { tagIds?: unknown }).tagIds;
  return Array.isArray(tagIds) ? tagIds.map((tagId) => names.tags.get(String(tagId)) ?? "etiqueta apagada") : [];
}

function resumeContextOf(step: Exclude<SimulationStep, { kind: "start" }>, trackingIds: string[]): WorkflowContext {
  const forced = forceSimulatedLead(step.state.context, trackingIds);
  const context = step.kind === "reply" ? withTranscript(forced, [{ from: "client", text: step.text }]) : forced;
  const vars = { ...(context.vars ?? {}) };
  if (step.kind === "skipWait") return { ...context, vars: { ...vars, lastWaitTimedOut: true } };
  return {
    ...context,
    vars: {
      ...vars,
      lastWaitTimedOut: false,
      lastEvent: {
        messageText: step.text,
        messageId: `sim-${Date.now()}`,
        ...(step.clickedId ? { interactiveReplyId: step.clickedId } : {}),
        ...(step.hasMedia ? { mediaType: "image" } : {}),
      },
      lastEventName: "message-incoming",
      lastIncomingMessage: step.text,
    },
  };
}

function transcriptOf(events: SimulationEvent[]): SimulatedTranscriptEntry[] {
  return events.flatMap((event) => {
    if (event.kind !== "message") return [];
    const buttons = event.buttons?.length ? `\n[Opções: ${event.buttons.map((button) => button.text).join(" | ")}]` : "";
    const text = [event.header, event.text, event.footer].filter(Boolean).join("\n") + buttons;
    return text.trim() ? [{ from: "flow" as const, text: text.trim() }] : [];
  });
}

function withTranscript(context: WorkflowContext, entries: SimulatedTranscriptEntry[]): WorkflowContext {
  if (entries.length === 0) return context;
  const lead = (context.lead ?? {}) as { transcript?: unknown };
  const current = Array.isArray(lead.transcript) ? (lead.transcript as SimulatedTranscriptEntry[]) : [];
  const transcript = [...current, ...entries].slice(-MAX_TRANSCRIPT_ENTRIES).map((entry) => ({ from: entry.from, text: String(entry.text).slice(0, 1000) }));
  return { ...context, lead: { ...context.lead, transcript } };
}
/** Fluxo sem número ligado testa com um funil qualquer da empresa: ao retomar, ele continua valendo se for da empresa. */
async function allowedTrackingIdsOf(organizationId: string, flowTrackingIds: string[], context: WorkflowContext): Promise<string[]> {
  if (flowTrackingIds.length > 0) return flowTrackingIds;
  const trackingId = ((context.lead ?? {}) as { trackingId?: unknown }).trackingId;
  if (typeof trackingId !== "string" || !trackingId) return [];
  const tracking = await prisma.tracking.findFirst({ where: { id: trackingId, organizationId }, select: { id: true } });
  return tracking ? [tracking.id] : [];
}