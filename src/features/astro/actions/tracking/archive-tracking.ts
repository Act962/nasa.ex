import "server-only";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { archiveTrackingRecord } from "@/features/trackings/server/tracking-commands";
import type { AstroAction, AstroActionResult } from "../types";
import { resolveSingleTracking } from "./resolve-tracking";
import { TRACKING_FIELD_STEP } from "../leads/lead-steps";
import { extractNamedThing } from "./tracking-steps";

// Arquivar tracking (spec 0024, onda 1 — terceiro destrutivo).
//
// Arquivar não apaga na hora: o board sai da lista e a exclusão definitiva
// acontece 30 dias depois, como na tela. Ainda assim é D-4, porque leva junto
// todos os leads do board da vista de quem trabalha nele.

const inputSchema = z.object({
  trackingName: z.string().trim().min(2).describe("Nome do tracking a arquivar."),
});

export const archiveTrackingAction: AstroAction<typeof inputSchema> = {
  key: "tracking.archive",
  app: "tracking",
  toolName: "archive_tracking",
  description:
    "Arquiva um tracking inteiro. " +
    "Use quando o usuário disser 'arquiva o tracking X', 'tira o funil X da lista'.",
  permission: { appKey: "tracking", action: "delete" },
  requiresConfirmation: true,
  confirmTitle: "Arquivar tracking",
  confirmWarnings: [
    "O board sai da lista com todos os seus leads. A exclusão definitiva ocorre em 30 dias.",
  ],
  input: inputSchema,
  inferFields: (text) => {
    const trackingName = extractNamedThing(text, "funil|tracking");
    return trackingName ? { trackingName } : {};
  },
  intentPatterns: [/\b(arquiva|arquivar|arquive)\b.{0,20}\b(funil|tracking)\b/],
  fieldSteps: { trackingName: TRACKING_FIELD_STEP },

  async execute({ ctx, input, dryRun }): Promise<AstroActionResult> {
    const resolved = await resolveSingleTracking({
      ctx,
      name: input.trackingName,
      field: "trackingName",
    });
    if ("failure" in resolved) return resolved.failure;
    const tracking = resolved.tracking;

    const leadCount = await prisma.lead.count({
      where: { trackingId: tracking.id },
    });

    if (dryRun) {
      return {
        status: "done",
        title: "Arquivar tracking",
        description: `${tracking.name} será arquivado, com ${leadCount} lead(s).`,
        appName: "Tracking",
      };
    }

    const actor = await prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { id: true, name: true, email: true, image: true },
    });
    if (!actor) return { status: "error", title: "Arquivar tracking", description: "Usuário não encontrado.", appName: "Tracking" };

    // Mesmo comando da tela: sem isArchived o funil seguia na lista e o cron nunca o apagava.
    await archiveTrackingRecord({
      actor,
      via: "Astro",
      organizationId: ctx.organizationId,
      trackingId: tracking.id,
      metadata: { leadCount },
    });

    return {
      status: "done",
      title: "Tracking arquivado",
      description: `${tracking.name} saiu da lista com ${leadCount} lead(s). Exclusão definitiva em 30 dias.`,
      internalUrl: "/tracking",
      appName: "Tracking",
    };
  },
};
