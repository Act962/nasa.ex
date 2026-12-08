import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import {
  canManageForgeAutomation,
  forgeEventRuleInputSchema,
  forgeNoticeNumbersInputSchema,
  listForgeEventRuleRecords,
  loadForgeNoticeNumbers,
  saveForgeEventRuleRecord,
  saveForgeNoticeNumbersRecord,
} from "@/features/forge/server/event-rule-commands";

// Regras de cada acontecimento da proposta e do contrato (spec 0175). A lógica mora em event-rule-commands (tela e MCP).

const orgProcedure = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);

/** Regras de cada acontecimento da proposta e do contrato (as que nunca foram salvas vêm desligadas), funis com colunas e números oficiais. */
export const listForgeEventRules = orgProcedure
  .route({ method: "GET", summary: "List the proposal event rules", tags: ["Forge"] })
  .input(z.object({}))
  .handler(async ({ context }) => {
    const organizationId = context.org.id;
    const [rules, trackings, canEdit, proposalsWithoutClient, contractsWithoutClient] = await Promise.all([
      listForgeEventRuleRecords(organizationId),
      prisma.tracking.findMany({
        where: { organizationId },
        select: {
          id: true,
          name: true,
          status: { select: { id: true, name: true }, orderBy: { order: "asc" } },
          whatsappInstance: { select: { provider: true, metaBusinessAccountId: true } },
        },
        orderBy: { name: "asc" },
      }),
      canManageForgeAutomation(organizationId, context.user.id),
      // Sem lead, nada da automação roda: a aba avisa quantas propostas em aberto estão assim.
      prisma.forgeProposal.count({
        where: { organizationId, clientId: null, status: { in: ["RASCUNHO", "ENVIADA", "VISUALIZADA"] } },
      }),
      prisma.forgeContract.count({
        where: { organizationId, isTemplate: false, leadId: null, status: { in: ["PENDENTE_ASSINATURA", "ATIVO"] } },
      }),
    ]);
    return {
      canEdit,
      proposalsWithoutClient,
      contractsWithoutClient,
      rules,
      trackings: trackings.map((tracking) => ({ id: tracking.id, name: tracking.name, columns: tracking.status })),
      // Template fora da janela de 24h só existe na API oficial, e é da conta da Meta (spec 0144, D-2).
      officialNumbers: trackings
        .filter((tracking) => tracking.whatsappInstance?.provider === "META_CLOUD")
        .map((tracking) => ({
          trackingId: tracking.id,
          name: tracking.name,
          wabaId: tracking.whatsappInstance?.metaBusinessAccountId ?? null,
        })),
    };
  });

/** Salva a regra de um acontecimento. Só dono, administrador ou moderador (RNF-6); ids de outra empresa são recusados (RNF-4). */
export const saveForgeEventRule = orgProcedure
  .route({ method: "PUT", summary: "Save a proposal event rule", tags: ["Forge"] })
  .input(forgeEventRuleInputSchema)
  .output(z.object({ ok: z.boolean() }))
  .handler(async ({ input, context, errors }) => {
    if (!(await canManageForgeAutomation(context.org.id, context.user.id))) {
      throw errors.FORBIDDEN({ message: "Só o dono, um administrador ou um moderador muda os avisos da proposta." });
    }
    await saveForgeEventRuleRecord(context.org.id, input);
    return { ok: true };
  });

/** Números com WhatsApp da empresa e quais mandam os avisos da proposta e do contrato (RF-16). */
export const getForgeNoticeNumbers = orgProcedure
  .route({ method: "GET", summary: "Get the WhatsApp numbers used by proposal notices", tags: ["Forge"] })
  .input(z.object({}))
  .handler(async ({ context }) => {
    const [noticeNumbers, canEdit] = await Promise.all([
      loadForgeNoticeNumbers(context.org.id),
      canManageForgeAutomation(context.org.id, context.user.id),
    ]);
    return { canEdit, ...noticeNumbers };
  });

/** Salva os números dos avisos. Só dono, administrador ou moderador; número de outra empresa é recusado. */
export const saveForgeNoticeNumbers = orgProcedure
  .route({ method: "PUT", summary: "Save the WhatsApp numbers used by proposal notices", tags: ["Forge"] })
  .input(forgeNoticeNumbersInputSchema)
  .output(z.object({ ok: z.boolean() }))
  .handler(async ({ input, context, errors }) => {
    if (!(await canManageForgeAutomation(context.org.id, context.user.id))) {
      throw errors.FORBIDDEN({ message: "Só o dono, um administrador ou um moderador muda os números dos avisos." });
    }
    await saveForgeNoticeNumbersRecord(context.org.id, input);
    return { ok: true };
  });
