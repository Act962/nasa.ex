import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { NodeType } from "@/generated/prisma/enums";
import { PLACEHOLDER_PROBLEM, hasPlaceholderText } from "@/features/workflows/lib/placeholder-text";
import prisma from "@/lib/prisma";
import { buildFlowTemplate, type FlowTemplateKey } from "../lib/flow-templates";
import { LINK_BUTTON_TYPE, linkButtonUrlProblem } from "../lib/interactive-message";
import { findTemplateProblems } from "@/features/workflows/lib/validate-node";
import { HANDOFF_MODE } from "@/features/workflows/lib/flow-links";
import { hasInvalidTypedPhone, hasNotifyRecipient, parseNotifyRecipients, parseNotifyTeamOptions } from "@/features/workflows/lib/notify-team-recipients";
import { audienceProblem, parseAttendanceEntry } from "../lib/entry-rules";
import { findAttendanceEntryConflict } from "./entry-guard";
import { endAllRunsOfFlow } from "./lock";

// Ações do FlowAstro usadas pela tela e pelo MCP (spec 0142, D-3): as regras valem iguais pelos dois caminhos.

function isSavedMenuStep(nodeData: unknown): boolean {
  const payload = (nodeData as { action?: { payload?: { mode?: unknown } } } | null)?.action?.payload;
  return payload?.mode === "preset";
}

/** Template incompleto, como envio fixo ou como reserva fora da janela de 24h (spec 0144, RF-6). */
function templateProblemOf(nodeData: unknown): string | null {
  const action = (nodeData as { action?: { payload?: Record<string, unknown>; fallbackTemplate?: unknown } } | null)?.action;
  if (action?.payload?.type === "TEMPLATE") return findTemplateProblems(action.payload, "template")[0] ?? null;
  const fallback = action?.fallbackTemplate;
  if (fallback && typeof fallback === "object") return findTemplateProblems(fallback as Record<string, unknown>, "template reserva")[0] ?? null;
  return null;
}

/** Botão de link com endereço inválido ou com variável no domínio (spec 0143, CA-6 e D-3). */
function linkButtonProblemOf(nodeData: unknown): string | null {
  const payload = (nodeData as { action?: { payload?: { type?: unknown; ctaUrl?: unknown; ctaText?: unknown } } } | null)?.action?.payload;
  if (payload?.type !== LINK_BUTTON_TYPE) return null;
  if (typeof payload.ctaText !== "string" || !payload.ctaText.trim()) return "Escreva o texto do botão de link.";
  return linkButtonUrlProblem(typeof payload.ctaUrl === "string" ? payload.ctaUrl : "");
}

/** Bloco "Acionar automação" sem automação, ou com uma desligada ou de outra empresa (spec 0154, CB-5). */
async function automationProblemOf(params: { organizationId: string | null; nodes: { type: string; data: unknown }[] }): Promise<string | null> {
  const automationIds = params.nodes
    .filter((node) => node.type === "CALL_WORKFLOW" && (node.data as { mode?: unknown } | null)?.mode === HANDOFF_MODE)
    .map((node) => String((node.data as { workflowId?: unknown }).workflowId ?? ""));
  if (automationIds.length === 0) return null;
  if (automationIds.some((automationId) => !automationId)) return "Escolha a automação do bloco Acionar automação.";
  if (!params.organizationId) return "A automação de um bloco Acionar automação não existe mais.";
  const automations = await prisma.workflow.findMany({
    where: { id: { in: automationIds }, kind: { not: "ATTENDANCE" }, tracking: { organizationId: params.organizationId } },
    select: { id: true, name: true, isActive: true },
  });
  if (automations.length !== new Set(automationIds).size) return "A automação de um bloco Acionar automação não existe mais.";
  const inactive = automations.find((automation) => !automation.isActive);
  return inactive ? `A automação "${inactive.name}" está desligada. Ligue-a nos Gatilhos Automáticos ou troque o bloco.` : null;
}

/** Bloco "Avisar a equipe" sem ninguém, sem texto ou com membro de outra empresa (spec 0156, CB-1 e CA-11). */
async function notifyTeamProblemOf(params: { organizationId: string | null; nodes: { type: string; data: unknown }[] }): Promise<string | null> {
  const notifyNodes = params.nodes.filter((node) => node.type === "NOTIFY_TEAM");
  const chosenUserIds = new Set<string>();
  for (const node of notifyNodes) {
    const recipients = parseNotifyRecipients(node.data);
    if (!recipients) continue;
    if (!hasNotifyRecipient(recipients)) return "Escolha para quem vai o aviso no bloco Avisar a equipe.";
    if (!parseNotifyTeamOptions(node.data).message.trim()) return "Escreva o aviso do bloco Avisar a equipe.";
    const invalidPhone = recipients.phones.find(hasInvalidTypedPhone);
    if (invalidPhone) return `Bloco Avisar a equipe: o número "${invalidPhone}" está com formato errado.`;
    const fallbackTemplate = (node.data as { fallbackTemplate?: unknown } | null)?.fallbackTemplate;
    const templateProblem = fallbackTemplate && typeof fallbackTemplate === "object" ? findTemplateProblems(fallbackTemplate as Record<string, unknown>, "template reserva")[0] : null;
    if (templateProblem) return `Bloco Avisar a equipe: ${templateProblem}.`;
    for (const userId of recipients.userIds) chosenUserIds.add(userId);
  }
  if (chosenUserIds.size === 0) return null;
  const members = params.organizationId
    ? await prisma.member.count({ where: { organizationId: params.organizationId, userId: { in: [...chosenUserIds] } } })
    : 0;
  return members === chosenUserIds.size ? null : "Um membro escolhido no bloco Avisar a equipe não faz mais parte da empresa. Tire-o do bloco.";
}

export class FlowCommandError extends Error {
  constructor(
    message: string,
    readonly kind: "not_found" | "bad_request" = "bad_request",
  ) {
    super(message);
  }
}

/** Nasce desligado e sem número: só entra em produção depois de montado e ligado (spec 0139, RF-2). */
export async function createAttendanceFlow(params: { organizationId: string; userId: string; name: string; template: FlowTemplateKey }) {
  const template = buildFlowTemplate(params.template);
  return prisma.$transaction(async (tx) => {
    const created = await tx.workflow.create({
      data: {
        name: params.name,
        organizationId: params.organizationId,
        userId: params.userId,
        kind: "ATTENDANCE",
        agentMode: true,
        isActive: false,
        nodes: {
          create: template.nodes.map((node) => ({
            id: node.id,
            type: node.type as NodeType,
            name: node.type,
            position: node.position,
            data: node.data as Prisma.InputJsonValue,
          })),
        },
      },
      select: { id: true, name: true, updatedAt: true },
    });
    if (template.edges.length > 0) {
      await tx.connection.createMany({
        data: template.edges.map((edge) => ({
          workflowId: created.id,
          fromNodeId: edge.source,
          toNodeId: edge.target,
          fromOutput: edge.sourceOutput,
          toInput: "main",
        })),
      });
    }
    return created;
  });
}

/** Números em que o fluxo responde. Fluxo ligado não pode passar a disputar a entrada de outro (spec 0139, RF-5). */
export async function setAttendanceFlowNumbers(params: { workflowId: string; organizationId: string; trackingIds: string[] }) {
  const trackingIds = [...new Set(params.trackingIds)];
  const ownTrackings = await prisma.tracking.count({ where: { id: { in: trackingIds }, organizationId: params.organizationId } });
  if (ownTrackings !== trackingIds.length) throw new FlowCommandError("Número não encontrado", "not_found");

  const flow = await prisma.workflow.findFirst({ where: { id: params.workflowId, kind: "ATTENDANCE" }, select: { isActive: true } });
  if (!flow) throw new FlowCommandError("Fluxo não encontrado", "not_found");
  if (flow.isActive) {
    const conflict = await findAttendanceEntryConflict({ workflowId: params.workflowId, trackingIds });
    if (conflict) throw new FlowCommandError(conflict);
  }
  await prisma.$transaction([
    prisma.workflowTrackingLink.deleteMany({ where: { workflowId: params.workflowId, trackingId: { notIn: trackingIds } } }),
    prisma.workflowTrackingLink.createMany({
      data: trackingIds.map((trackingId) => ({ workflowId: params.workflowId, trackingId })),
      skipDuplicates: true,
    }),
  ]);
  return { trackingIds };
}

/**
 * Liga ou desliga um fluxo do FlowAstro com as travas do botão da tela: disputa de entrada (spec 0139, RF-5) e texto de
 * exemplo (spec 0097). Desligar tira os leads que estavam dentro (CB-6).
 */
export async function setAttendanceFlowActive(params: { workflowId: string; isActive: boolean }) {
  const flow = await prisma.workflow.findFirst({
    where: { id: params.workflowId, kind: "ATTENDANCE" },
    select: { id: true, isActive: true, organizationId: true, tracking: { select: { organizationId: true } }, nodes: { select: { type: true, data: true } } },
  });
  if (!flow) throw new FlowCommandError("Fluxo não encontrado", "not_found");
  if (params.isActive) {
    const conflict = await findAttendanceEntryConflict({ workflowId: flow.id });
    if (conflict) throw new FlowCommandError(conflict);
    const startNode = flow.nodes.find((node) => node.type === "ATTENDANCE_START");
    const emptyAudience = startNode ? audienceProblem(parseAttendanceEntry(startNode.data).audience) : null;
    if (emptyAudience) throw new FlowCommandError(emptyAudience);
    if (flow.nodes.some((node) => hasPlaceholderText(node.data))) throw new FlowCommandError(`${PLACEHOLDER_PROBLEM.title}: ${PLACEHOLDER_PROBLEM.message}`);
    // O FlowAstro monta os botões no próprio bloco; menu salvo do funil não é conferido nem ligado por aqui.
    if (flow.nodes.some((node) => isSavedMenuStep(node.data))) {
      throw new FlowCommandError("Um bloco de mensagem usa menu salvo do funil. No FlowAstro, monte os botões no próprio bloco.");
    }
    const linkProblem = flow.nodes.map((node) => linkButtonProblemOf(node.data)).find(Boolean);
    if (linkProblem) throw new FlowCommandError(`Botão de link: ${linkProblem}`);
    const templateProblem = flow.nodes.map((node) => templateProblemOf(node.data)).find(Boolean);
    if (templateProblem) throw new FlowCommandError(`Bloco de mensagem: ${templateProblem}.`);
    const organizationId = flow.organizationId ?? flow.tracking?.organizationId ?? null;
    const automationProblem = await automationProblemOf({ organizationId, nodes: flow.nodes });
    if (automationProblem) throw new FlowCommandError(automationProblem);
    const notifyProblem = await notifyTeamProblemOf({ organizationId, nodes: flow.nodes });
    if (notifyProblem) throw new FlowCommandError(notifyProblem);
  }
  await prisma.workflow.update({ where: { id: flow.id }, data: { isActive: params.isActive } });
  if (!params.isActive) await endAllRunsOfFlow(flow.id);
  return { isActive: params.isActive, changed: flow.isActive !== params.isActive };
}
