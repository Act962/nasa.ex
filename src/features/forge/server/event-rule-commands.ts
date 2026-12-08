import "server-only";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { isAgendaManagerRole } from "@/features/agenda/lib/agenda-roles";
import {
  FORGE_EVENT_KEYS,
  type ForgeEventKey,
  PROPOSAL_MESSAGE_MAX_LENGTH,
  proposalLeadTemplateSchema,
} from "../lib/proposal-events";

// Automação da proposta e do contrato (spec 0175): ler e salvar regras e números. Usado pela tela (oRPC) e pelo MCP.

const MAX_RECIPIENTS = 20;

/** Só dono, administrador ou moderador muda a automação (RNF-6). */
export async function canManageForgeAutomation(organizationId: string, userId: string): Promise<boolean> {
  const member = await prisma.member.findFirst({ where: { organizationId, userId }, select: { role: true } });
  return isAgendaManagerRole(member?.role);
}

const optionalMessage = z.string().trim().max(PROPOSAL_MESSAGE_MAX_LENGTH).nullable();

export const forgeEventRuleInputSchema = z.object({
  event: z.enum(FORGE_EVENT_KEYS),
  trackingId: z.string().nullable(),
  statusId: z.string().nullable(),
  tagId: z.string().nullable(),
  notifyTeam: z.boolean(),
  notifyByWhatsApp: z.boolean(),
  notifyByEmail: z.boolean(),
  recipientUserIds: z.array(z.string()).max(MAX_RECIPIENTS),
  teamMessage: optionalMessage,
  notifyLead: z.boolean(),
  leadMessage: optionalMessage,
  leadTemplate: proposalLeadTemplateSchema.nullable(),
});

export type ForgeEventRuleInput = z.infer<typeof forgeEventRuleInputSchema>;

/** Regras dos 7 passos, na ordem da tela; as que nunca foram salvas vêm desligadas. */
export async function listForgeEventRuleRecords(organizationId: string): Promise<ForgeEventRuleInput[]> {
  const rules = await prisma.forgeEventRule.findMany({ where: { organizationId } });
  const ruleByEvent = new Map(rules.map((rule) => [rule.event, rule]));
  return FORGE_EVENT_KEYS.map((event: ForgeEventKey) => {
    const rule = ruleByEvent.get(event);
    const template = proposalLeadTemplateSchema.safeParse(rule?.leadTemplate);
    return {
      event,
      trackingId: rule?.trackingId ?? null,
      statusId: rule?.statusId ?? null,
      tagId: rule?.tagId ?? null,
      notifyTeam: rule?.notifyTeam ?? false,
      notifyByWhatsApp: rule?.notifyByWhatsApp ?? false,
      notifyByEmail: rule?.notifyByEmail ?? false,
      recipientUserIds: rule?.recipientUserIds ?? [],
      teamMessage: rule?.teamMessage ?? null,
      notifyLead: rule?.notifyLead ?? false,
      leadMessage: rule?.leadMessage ?? null,
      leadTemplate: template.success ? template.data : null,
    };
  });
}

/** Salva a regra de um passo. Ids de outra empresa são recusados (RNF-4). Quem chama confere a permissão. */
export async function saveForgeEventRuleRecord(organizationId: string, input: ForgeEventRuleInput): Promise<void> {
  const recipientUserIds = [...new Set(input.recipientUserIds)];
  const [tracking, status, tag, memberCount] = await Promise.all([
    input.trackingId ? prisma.tracking.findFirst({ where: { id: input.trackingId, organizationId }, select: { id: true } }) : null,
    input.statusId && input.trackingId
      ? prisma.status.findFirst({ where: { id: input.statusId, trackingId: input.trackingId }, select: { id: true } })
      : null,
    input.tagId ? prisma.tag.findFirst({ where: { id: input.tagId, organizationId }, select: { id: true } }) : null,
    recipientUserIds.length > 0 ? prisma.member.count({ where: { organizationId, userId: { in: recipientUserIds } } }) : 0,
  ]);
  if ((input.trackingId && !tracking) || (input.statusId && !status) || (input.tagId && !tag) || memberCount !== recipientUserIds.length) {
    throw new ORPCError("BAD_REQUEST", { message: "Funil, coluna, tag ou membro não encontrado nesta empresa." });
  }

  const data = {
    trackingId: input.trackingId,
    statusId: input.trackingId ? input.statusId : null,
    tagId: input.tagId,
    notifyTeam: input.notifyTeam,
    notifyByWhatsApp: input.notifyTeam && input.notifyByWhatsApp,
    notifyByEmail: input.notifyTeam && input.notifyByEmail,
    recipientUserIds,
    teamMessage: input.teamMessage || null,
    notifyLead: input.notifyLead,
    leadMessage: input.leadMessage || null,
    leadTemplate: input.leadTemplate ? (input.leadTemplate as Prisma.InputJsonValue) : Prisma.DbNull,
  };
  await prisma.forgeEventRule.upsert({
    where: { organizationId_event: { organizationId, event: input.event } },
    update: data,
    create: { organizationId, event: input.event, ...data },
  });
}

/** Números com WhatsApp da empresa e quais mandam os avisos (RF-16). */
export async function loadForgeNoticeNumbers(organizationId: string) {
  const [instances, settings] = await Promise.all([
    prisma.whatsAppInstance.findMany({
      where: { organizationId },
      select: {
        trackingId: true,
        phoneNumber: true,
        provider: true,
        status: true,
        isActive: true,
        inChatModeActive: true,
        tracking: { select: { name: true } },
      },
      orderBy: { tracking: { name: "asc" } },
    }),
    prisma.forgeSettings.findUnique({
      where: { organizationId },
      select: { teamNoticeTrackingId: true, clientNoticeTrackingId: true },
    }),
  ]);
  return {
    numbers: instances.map((instance) => ({
      trackingId: instance.trackingId,
      trackingName: instance.tracking.name,
      phoneNumber: instance.phoneNumber,
      isOfficial: instance.provider === "META_CLOUD",
      // Mesma conta do envio (loadNoticeNumbers em proposal-event-rules): desativado ou em In-Chat não manda.
      isConnected: instance.isActive && !instance.inChatModeActive && instance.status === "CONNECTED",
    })),
    teamTrackingId: settings?.teamNoticeTrackingId ?? null,
    clientTrackingId: settings?.clientNoticeTrackingId ?? null,
  };
}

export const forgeNoticeNumbersInputSchema = z.object({
  teamTrackingId: z.string().nullable(),
  clientTrackingId: z.string().nullable(),
});

/** Salva os números dos avisos. Número de outra empresa é recusado. Quem chama confere a permissão. */
export async function saveForgeNoticeNumbersRecord(organizationId: string, input: z.infer<typeof forgeNoticeNumbersInputSchema>): Promise<void> {
  const chosenIds = [...new Set([input.teamTrackingId, input.clientTrackingId].filter((trackingId): trackingId is string => Boolean(trackingId)))];
  const ownedCount = chosenIds.length ? await prisma.whatsAppInstance.count({ where: { organizationId, trackingId: { in: chosenIds } } }) : 0;
  if (ownedCount !== chosenIds.length) throw new ORPCError("BAD_REQUEST", { message: "Número não encontrado nesta empresa." });
  const data = { teamNoticeTrackingId: input.teamTrackingId, clientNoticeTrackingId: input.clientTrackingId };
  await prisma.forgeSettings.upsert({ where: { organizationId }, update: data, create: { organizationId, ...data } });
}
