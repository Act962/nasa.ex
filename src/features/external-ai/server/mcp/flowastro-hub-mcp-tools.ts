import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { loadAttendanceHubOverview, listLeadFollowUps } from "@/features/attendance-flows/server/hub-overview";
import { listAgendaMessageSettings, listSendSchedule } from "@/features/attendance-flows/server/send-schedule";
import { loadMemberPhones } from "@/features/attendance-flows/server/entry-contact";
import { isAppViewAllowed } from "@/features/permissions/lib/app-view-keys";
import { permissionsForApp, resolveOrgPermissions } from "@/features/permissions/server/resolve-org-permissions";
import { CUSTOM_REMINDER_VARIABLES, MAX_CUSTOM_REMINDER_RECIPIENTS } from "@/features/reminders/lib/custom-reminder";
import {
  CustomReminderError,
  deleteCustomReminder,
  listCustomReminders,
  loadCustomReminderOptions,
  saveCustomReminder,
  searchReminderLeads,
  sendReminderOccurrenceNow,
  setCustomReminderActive,
  type SaveCustomReminderInput,
} from "@/features/reminders/server/custom-reminders";
import { ReminderRecurrenceType } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";
import { loadApprovedTemplates, TemplateListError } from "@/app/router/integrations/list-whatsapp-templates";
import type { ExternalAiCaller } from "../access-tokens";
import { actorOf, assertOrganization, runFlowTool } from "./flowastro-mcp-tools";

// Central do atendimento e Lembretes do FlowAstro pelo MCP (specs 0186, 0187 e 0188): as mesmas funções das telas.

const BRT_OFFSET_MS = 3 * 60 * 60 * 1000;
const VARIABLE_KEYS = CUSTOM_REMINDER_VARIABLES.map((variable) => variable.key) as [string, ...string[]];

async function canSeeApp(caller: ExternalAiCaller, organizationId: string, viewId: string): Promise<boolean> {
  const resolved = await resolveOrgPermissions(caller.userId, organizationId);
  return !!resolved && isAppViewAllowed(viewId, (appKey) => permissionsForApp(resolved, appKey).canView);
}

/** Erro de regra do lembrete chega à IA com a mensagem da tela. */
async function runReminderCommand<T>(command: () => Promise<T>): Promise<T> {
  try {
    return await command();
  } catch (error) {
    if (error instanceof CustomReminderError) throw new Error(error.message);
    throw error;
  }
}

async function logReminderActivity(caller: ExternalAiCaller, params: { organizationId: string; action: string; label: string; reminderId: string; title: string }) {
  const actor = await actorOf(caller);
  await logActivity({
    organizationId: params.organizationId,
    userId: actor.userId,
    userName: actor.userName,
    userEmail: actor.userEmail,
    appSlug: "flowastro",
    action: params.action,
    actionLabel: `${params.label} "${params.title}" pela IA (${caller.label})`,
    resource: params.title,
    resourceId: params.reminderId,
    metadata: { via: caller.label, credential: caller.credential },
  }).catch((error: unknown) => console.warn("[mcp/flowastro] activity log failed", error));
}

/** Lembrete personalizado da empresa (com destinatário próprio): base para editar, ligar, apagar e reenviar. */
async function loadCustomReminder(organizationId: string, reminderId: string) {
  const reminder = await prisma.reminder.findFirst({
    where: { id: reminderId, organizationId, NOT: { recipientPhones: { isEmpty: true } } },
    select: {
      id: true,
      title: true,
      message: true,
      trackingId: true,
      leadId: true,
      recipientPhones: true,
      recurrenceType: true,
      remindTime: true,
      dayOfMonth: true,
      nextRemindAt: true,
      templateName: true,
      templateLanguage: true,
      templateParams: true,
    },
  });
  if (!reminder) throw new Error("Lembrete não encontrado.");
  return reminder;
}

const recipientSchema = z
  .discriminatedUnion("type", [
    z.object({ type: z.literal("lead"), leadId: z.string().describe("Cliente de flowastro_search_reminder_leads (precisa ter telefone)") }),
    z.object({ type: z.literal("team"), userIds: z.array(z.string()).min(1).max(MAX_CUSTOM_REMINDER_RECIPIENTS).describe("userId de team em flowastro_get_reminder_options") }),
    z.object({ type: z.literal("phones"), phones: z.array(z.string().max(30)).min(1).max(MAX_CUSTOM_REMINDER_RECIPIENTS).describe("Telefones com DDD, ex.: 86999998888") }),
  ])
  .describe("Para quem: um cliente, pessoas da equipe ou números avulsos");

type RecipientInput = z.infer<typeof recipientSchema>;

async function resolveRecipients(organizationId: string, recipient: RecipientInput): Promise<{ leadId: string | null; phones: string[] }> {
  if (recipient.type === "phones") return { leadId: null, phones: recipient.phones };
  if (recipient.type === "lead") {
    const lead = await prisma.lead.findFirst({ where: { id: recipient.leadId, tracking: { organizationId } }, select: { id: true, phone: true } });
    if (!lead) throw new Error("Cliente não encontrado.");
    if (!lead.phone) throw new Error("Esse cliente não tem telefone.");
    return { leadId: lead.id, phones: [lead.phone] };
  }
  const phonesByUser = await loadMemberPhones({ organizationId, userIds: recipient.userIds });
  const missing = recipient.userIds.filter((userId) => !phonesByUser.get(userId)?.[0]);
  if (missing.length > 0) throw new Error(`Sem telefone cadastrado (ou fora da empresa): ${missing.join(", ")}. Use flowastro_get_reminder_options para ver a equipe com telefone.`);
  return { leadId: null, phones: recipient.userIds.map((userId) => phonesByUser.get(userId)![0]) };
}

/** No número oficial o modelo precisa existir aprovado e ter uma variável para cada {{n}}. */
async function assertTemplate(params: { organizationId: string; trackingId: string; templateName: string | null; templateLanguage: string | null; templateParams: string[] }): Promise<string | null> {
  if (!params.templateName) return params.templateLanguage;
  const instance = await prisma.whatsAppInstance.findFirst({ where: { organizationId: params.organizationId, trackingId: params.trackingId }, select: { provider: true } });
  if (instance?.provider !== "META_CLOUD") return params.templateLanguage;
  let templates;
  try {
    templates = await loadApprovedTemplates({ trackingId: params.trackingId, organizationId: params.organizationId });
  } catch (error) {
    if (error instanceof TemplateListError) throw new Error(error.message);
    throw error;
  }
  const template = templates.find((candidate) => candidate.name === params.templateName && (!params.templateLanguage || candidate.language === params.templateLanguage));
  if (!template || !template.sendable) throw new Error(`Modelo "${params.templateName}" não está aprovado neste número (ou não pode ser enviado). Veja flowastro_list_reminder_templates.`);
  if (params.templateParams.length !== template.bodyVariableCount) {
    throw new Error(`O modelo "${template.name}" tem ${template.bodyVariableCount} variável(is) no texto; mande templateParams com ${template.bodyVariableCount} item(ns), na ordem {{1}}, {{2}}...`);
  }
  // O envio só usa o modelo com o idioma gravado: sem ele, o lembrete sairia como "não enviado".
  return template.language;
}

function toBrtDate(date: Date): string {
  return new Date(date.getTime() - BRT_OFFSET_MS).toISOString().slice(0, 10);
}

export function registerFlowAstroHubMcpTools(server: McpServer, caller: ExternalAiCaller) {
  server.registerTool(
    "flowastro_get_overview",
    {
      description:
        "Resumo da central do atendimento: números (conectado ou não, fluxos e IA ligados em cada um), fluxos ligados, conversas nos fluxos hoje e o que pede atenção (número desconectado, campanha com falha, retorno do lead com erro). Campanhas só aparecem para quem pode ver Campanhas.",
      inputSchema: { organizationId: z.string() },
    },
    ({ organizationId }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canView");
        return loadAttendanceHubOverview(organizationId, { canSeeCampaigns: await canSeeApp(caller, organizationId, "campanhas") });
      }),
  );

  server.registerTool(
    "flowastro_list_send_schedule",
    {
      description:
        "Agenda de envios: tudo que sai sozinho para clientes e equipe (mensagens da agenda, retornos do lead, lembretes do chat, meus lembretes e cobranças), com status e motivo. scope: today (hoje), next7 (próximos 7 dias), sent (já enviados, 7 dias), failed (falhas e atrasados, 7 dias). Cobranças só para quem pode ver o Financeiro. Para mandar de novo: flowastro_send_reminder_now (reminderOccurrenceId) ou agenda_resend_client_message (mensagens da agenda).",
      inputSchema: { organizationId: z.string(), scope: z.enum(["today", "next7", "sent", "failed"]) },
    },
    ({ organizationId, scope }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canView");
        return listSendSchedule({ organizationId, scope, canSeePayments: await canSeeApp(caller, organizationId, "payment") });
      }),
  );

  server.registerTool(
    "flowastro_list_lead_followups",
    {
      description: "Retornos do lead (os marcados no lead para voltar a falar): scope upcoming (programados) ou failed (com erro nos últimos 7 dias, com o motivo).",
      inputSchema: { organizationId: z.string(), scope: z.enum(["upcoming", "failed"]) },
    },
    ({ organizationId, scope }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canView");
        return listLeadFollowUps({ organizationId, scope });
      }),
  );

  server.registerTool(
    "flowastro_list_agenda_messages",
    {
      description:
        "Mensagens da agenda por agenda: quais das mensagens ao cliente (Agendou, Confirmação, Lembrete, Remarcou, Cancelou) estão ligadas. Para configurar uma agenda, use agenda_get_client_messages e agenda_update_client_message. Só para quem pode ver a Agenda.",
      inputSchema: { organizationId: z.string() },
    },
    ({ organizationId }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canView");
        if (!(await canSeeApp(caller, organizationId, "spacetime"))) throw new Error("Você não tem permissão para ver a Agenda nesta empresa.");
        return listAgendaMessageSettings(organizationId);
      }),
  );

  server.registerTool(
    "flowastro_get_reminder_options",
    {
      description:
        "O que dá para usar num lembrete personalizado: os números que enviam (isOfficial: API oficial, que precisa de modelo da Meta fora da janela de 24 h; isConnected), a equipe com telefone (userId) e as variáveis do texto ({nome}, {data}, {hora}). Comece por aqui antes de criar.",
      inputSchema: { organizationId: z.string() },
    },
    ({ organizationId }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canView");
        const options = await loadCustomReminderOptions(organizationId);
        return { ...options, variables: CUSTOM_REMINDER_VARIABLES, maxRecipients: MAX_CUSTOM_REMINDER_RECIPIENTS };
      }),
  );

  server.registerTool(
    "flowastro_search_reminder_leads",
    {
      description: "Procura clientes com telefone pelo nome ou telefone, para um lembrete a um cliente (até 10).",
      inputSchema: { organizationId: z.string(), query: z.string().max(80) },
    },
    ({ organizationId, query }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canView");
        return searchReminderLeads(organizationId, query);
      }),
  );

  server.registerTool(
    "flowastro_list_reminder_templates",
    {
      description:
        "Modelos aprovados pela Meta que um lembrete pode usar no número oficial (trackingId de flowastro_get_reminder_options). Número não oficial não usa modelo. Em templateParams, mande uma variável (nome, data ou hora) para cada {{n}} do texto do modelo.",
      inputSchema: { organizationId: z.string(), trackingId: z.string() },
    },
    ({ organizationId, trackingId }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canView");
        const instance = await prisma.whatsAppInstance.findFirst({ where: { organizationId, trackingId }, select: { provider: true } });
        if (!instance) throw new Error("Número não encontrado.");
        if (instance.provider !== "META_CLOUD") return { isOfficial: false, templates: [] };
        try {
          const templates = await loadApprovedTemplates({ trackingId, organizationId });
          return { isOfficial: true, templates: templates.filter((template) => template.sendable) };
        } catch (error) {
          if (error instanceof TemplateListError) throw new Error(error.message);
          throw error;
        }
      }),
  );

  server.registerTool(
    "flowastro_list_reminders",
    {
      description:
        "Lembretes personalizados da empresa: texto, destinatários, número, repetição, próximo envio, modelo da Meta, a última rodada de envios (status por pessoa) e os problemas (falhou, atrasado), cada um com o id para flowastro_send_reminder_now.",
      inputSchema: { organizationId: z.string() },
    },
    ({ organizationId }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canView");
        return listCustomReminders(organizationId);
      }),
  );

  server.registerTool(
    "flowastro_save_reminder",
    {
      description:
        "Cria (sem reminderId) ou altera (com reminderId) um lembrete personalizado. Ao criar, ele já nasce ligado e sai no horário: antes, mostre ao usuário o texto, para quem, o número, a data, a hora e a repetição, e espere ele confirmar nesta conversa. Ao alterar, mande só o que muda. Horário de Brasília. No número oficial, sem modelo da Meta o envio fica \"não enviado\" quando a conversa está fechada há mais de 24 h (o caso comum para a equipe).",
      inputSchema: {
        organizationId: z.string(),
        reminderId: z.string().optional().describe("Para alterar um lembrete de flowastro_list_reminders"),
        title: z.string().trim().min(1).max(120).optional().describe("Obrigatório ao criar"),
        message: z.string().trim().min(1).max(4000).optional().describe("Obrigatório ao criar. Pode usar {nome}, {data} e {hora}"),
        trackingId: z.string().optional().describe("Número que envia (flowastro_get_reminder_options). Obrigatório ao criar"),
        recipient: recipientSchema.optional().describe("Obrigatório ao criar"),
        recurrenceType: z.nativeEnum(ReminderRecurrenceType).optional().describe("ONCE (uma vez), WEEKLY, BIWEEKLY (a cada 2 semanas) ou MONTHLY. Padrão ao criar: ONCE"),
        firstDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Data do primeiro envio, AAAA-MM-DD. Obrigatório ao criar"),
        remindTime: z.string().regex(/^\d{2}:\d{2}$/).optional().describe("Hora, HH:MM. Obrigatório ao criar"),
        templateName: z.string().max(512).nullable().optional().describe("Modelo da Meta (flowastro_list_reminder_templates); null tira"),
        templateLanguage: z.string().max(20).nullable().optional(),
        templateParams: z.array(z.enum(VARIABLE_KEYS)).max(10).optional().describe("Uma variável por {{n}} do modelo, na ordem"),
      },
    },
    (input) =>
      runFlowTool(caller, async () => {
        const { organizationId, reminderId } = input;
        await assertOrganization(caller, organizationId, reminderId ? "canEdit" : "canCreate");
        const existing = reminderId ? await loadCustomReminder(organizationId, reminderId) : null;
        const recipients = input.recipient ? await resolveRecipients(organizationId, input.recipient) : null;

        const title = input.title ?? existing?.title ?? null;
        const message = input.message ?? existing?.message ?? null;
        const trackingId = input.trackingId ?? existing?.trackingId ?? null;
        const remindTime = input.remindTime ?? existing?.remindTime ?? null;
        const firstDate = input.firstDate ?? (existing?.nextRemindAt ? toBrtDate(existing.nextRemindAt) : null);
        const recipientPhones = recipients?.phones ?? existing?.recipientPhones ?? null;
        const missing = [
          !title && "title",
          !message && "message",
          !trackingId && "trackingId",
          !recipientPhones?.length && "recipient",
          !remindTime && "remindTime",
          !firstDate && "firstDate",
        ].filter(Boolean);
        if (missing.length > 0) throw new Error(`Faltam: ${missing.join(", ")}.`);

        const recurrenceType = input.recurrenceType ?? existing?.recurrenceType ?? ReminderRecurrenceType.ONCE;
        const templateName = input.templateName !== undefined ? input.templateName : (existing?.templateName ?? null);
        const requestedLanguage = input.templateLanguage !== undefined ? input.templateLanguage : input.templateName !== undefined ? null : (existing?.templateLanguage ?? null);
        const templateParams = templateName ? (input.templateParams ?? existing?.templateParams ?? []) : [];
        const templateLanguage = await assertTemplate({ organizationId, trackingId: trackingId!, templateName, templateLanguage: requestedLanguage, templateParams });

        const saveInput: SaveCustomReminderInput = {
          id: existing?.id,
          title: title!,
          message: message!,
          trackingId: trackingId!,
          leadId: recipients ? recipients.leadId : (existing?.leadId ?? null),
          recipientPhones: recipientPhones!,
          recurrenceType,
          remindTime: remindTime!,
          firstDate: firstDate!,
          // Mensal: o servidor guarda o dia da primeira data quando vem nulo.
          dayOfMonth: recurrenceType === ReminderRecurrenceType.MONTHLY && !input.firstDate ? (existing?.dayOfMonth ?? null) : null,
          templateName,
          templateLanguage,
          templateParams,
        };
        const saved = await runReminderCommand(() => saveCustomReminder({ organizationId, userId: caller.userId, input: saveInput }));
        await logReminderActivity(caller, {
          organizationId,
          action: existing ? "custom_reminder.updated" : "custom_reminder.created",
          label: existing ? "Alterou o lembrete" : "Criou o lembrete",
          reminderId: saved.id,
          title: title!,
        });
        return { reminder: saved, screenPath: "/flowastro/lembretes/meus" };
      }),
  );

  server.registerTool(
    "flowastro_set_reminder_active",
    {
      description:
        "Liga ou desliga um lembrete. Desligar apaga os envios programados. Religar uma repetição segue para a próxima data futura; um lembrete de uma vez cuja data passou precisa de nova data (flowastro_save_reminder). Confirme com o usuário antes.",
      inputSchema: { organizationId: z.string(), reminderId: z.string(), isActive: z.boolean() },
    },
    ({ organizationId, reminderId, isActive }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canEdit");
        const reminder = await loadCustomReminder(organizationId, reminderId);
        await runReminderCommand(() => setCustomReminderActive({ organizationId, reminderId, isActive }));
        await logReminderActivity(caller, {
          organizationId,
          action: isActive ? "custom_reminder.activated" : "custom_reminder.deactivated",
          label: isActive ? "Ligou o lembrete" : "Desligou o lembrete",
          reminderId,
          title: reminder.title ?? "Lembrete",
        });
        return { reminderId, isActive };
      }),
  );

  server.registerTool(
    "flowastro_delete_reminder",
    {
      description: "Apaga o lembrete e o histórico de envios dele, sem volta. Antes, mostre ao usuário qual lembrete e espere ele confirmar nesta conversa. Para só parar, prefira flowastro_set_reminder_active.",
      inputSchema: { organizationId: z.string(), reminderId: z.string() },
    },
    ({ organizationId, reminderId }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canDelete");
        const reminder = await loadCustomReminder(organizationId, reminderId);
        await runReminderCommand(() => deleteCustomReminder({ organizationId, reminderId }));
        await logReminderActivity(caller, { organizationId, action: "custom_reminder.deleted", label: "Apagou o lembrete", reminderId, title: reminder.title ?? "Lembrete" });
        return { reminderId, deleted: true };
      }),
  );

  server.registerTool(
    "flowastro_send_reminder_now",
    {
      description:
        "Manda agora um envio de lembrete que está programado, atrasado ou que falhou (id em problems de flowastro_list_reminders ou reminderOccurrenceId de flowastro_list_send_schedule). Não duplica: se já saiu, responde ignored. Responde sent, skipped ou failed com o motivo. A mensagem chega a pessoas reais: confirme com o usuário antes.",
      inputSchema: { organizationId: z.string(), occurrenceId: z.string() },
    },
    ({ organizationId, occurrenceId }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canEdit");
        return runReminderCommand(() => sendReminderOccurrenceNow({ organizationId, occurrenceId }));
      }),
  );
}
