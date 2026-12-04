import "server-only";
import { endAllRunsOfFlow } from "@/features/attendance-flows/server/lock";
import prisma from "@/lib/prisma";

/** Apaga a automação ou o fluxo de atendimento com os efeitos que a exclusão exige. Quem chama confere a permissão. */
export async function deleteWorkflowWithEffects(workflow: { id: string; kind: string; trackingId: string | null }): Promise<void> {
  // Leads dentro do fluxo de atendimento saem antes: a espera no Inngest é cancelada (spec 0139, CB-6).
  if (workflow.kind === "ATTENDANCE") await endAllRunsOfFlow(workflow.id);

  await prisma.workflow.delete({ where: { id: workflow.id } });

  // Sem isso, o gatilho FIRST_INTERACTION_OF_DAY tentaria despachar para um workflow que não existe mais.
  if (workflow.trackingId) {
    const { invalidateReturningTriggerCache } = await import("@/features/triggers/components/first-interaction-of-day/dispatch");
    invalidateReturningTriggerCache(workflow.trackingId);
  }
}
