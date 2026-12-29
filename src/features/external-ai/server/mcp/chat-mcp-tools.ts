import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { isOrgActionAllowed, resolveOrgPermissions } from "@/features/permissions/server/resolve-org-permissions";
import { isAttendanceStateEnabled } from "@/features/org-defaults/lib/attendance/flag";
import { awaitingReplyFilter } from "@/features/tracking-chat/server/awaiting-reply-filter";
import { updateLeadRecord, type LeadActor } from "@/features/leads/server/lead-commands";
import { CHAT_SCOPE, type ExternalAiCaller } from "../access-tokens";
import { createScopedToolRunner } from "./tool-runner";
import { assertMcpToolResource, noteMcpOrganization } from "./mcp-guard";

// Chat e atendimento pelo MCP (spec 0179): lê conversas e controla o atendimento da equipe. Nada aqui envia ao cliente.

const APP_KEY = "chat";
const CONVERSATIONS_DEFAULT = 20;
const CONVERSATIONS_MAX = 50;
const MESSAGES_DEFAULT = 30;
const MESSAGES_MAX = 100;
const MESSAGE_TEXT_LIMIT = 1000;
const NOT_FOUND_CONVERSATION = "Conversa não encontrada, ou você não participa do funil dela.";
const AUTOMATIC_STATE_REFUSAL =
  "Esta empresa usa o estado de atendimento automático: o estado e a IA de cada conversa são do sistema e não mudam por fora.";

const ATTENDANCE_STATES = ["NEW", "WAITING", "ACTIVE", "FINISHED"] as const;
const SETTABLE_STATES = ["WAITING", "ACTIVE", "FINISHED"] as const;
const CHANNELS = ["WHATSAPP", "INSTAGRAM", "FACEBOOK"] as const;

type ChatAction = "view" | "edit";

const runChatTool = createScopedToolRunner({ scope: CHAT_SCOPE, appName: "ao Chat", rateLimitKey: "mcp-chat" });

async function isChatActionAllowed(caller: ExternalAiCaller, organizationId: string, action: ChatAction): Promise<boolean> {
  if (caller.credential === "key" && !caller.organizationIds.includes(organizationId)) return false;
  noteMcpOrganization(organizationId);
  const isResourceChecked = action !== "view" && (await assertMcpToolResource(organizationId));
  return isOrgActionAllowed(await resolveOrgPermissions(caller.userId, organizationId), APP_KEY, isResourceChecked ? "view" : action);
}

/** Funis do chat da pessoa: empresa liberada, "Ver" no Chat e participação no funil (spec 0160, a mesma lista da tela). */
async function listChatTrackings(caller: ExternalAiCaller, filter: { organizationId?: string; trackingId?: string }) {
  const trackings = await prisma.tracking.findMany({
    where: {
      isArchived: false,
      participants: { some: { userId: caller.userId } },
      ...(filter.trackingId ? { id: filter.trackingId } : {}),
      ...(filter.organizationId ? { organizationId: filter.organizationId } : {}),
      ...(caller.credential === "key" ? { organizationId: { in: caller.organizationIds } } : {}),
    },
    select: { id: true, name: true, organizationId: true, organization: { select: { name: true } } },
  });
  const allowedByOrganization = new Map<string, boolean>();
  for (const organizationId of new Set(trackings.map((tracking) => tracking.organizationId))) {
    allowedByOrganization.set(organizationId, await isChatActionAllowed(caller, organizationId, "view"));
  }
  const visible = trackings.filter((tracking) => allowedByOrganization.get(tracking.organizationId));
  if (filter.trackingId && visible.length === 0) throw new Error("Funil não encontrado, ou você não tem acesso ao Chat dele.");
  return visible;
}

/** Conversa de um funil do chat da pessoa; de outro funil ou empresa conta como inexistente. */
async function loadConversation(caller: ExternalAiCaller, conversationId: string, action: ChatAction) {
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, tracking: { isArchived: false, participants: { some: { userId: caller.userId } } } },
    select: {
      id: true,
      channel: true,
      leadId: true,
      tracking: { select: { id: true, organizationId: true } },
      lead: { select: { name: true, statusFlow: true, isActive: true } },
    },
  });
  if (!conversation || !(await isChatActionAllowed(caller, conversation.tracking.organizationId, "view"))) {
    throw new Error(NOT_FOUND_CONVERSATION);
  }
  if (action === "edit" && !(await isChatActionAllowed(caller, conversation.tracking.organizationId, "edit"))) {
    throw new Error("Seu papel nesta empresa não permite mudar o atendimento no Chat.");
  }
  return conversation;
}

async function loadActor(caller: ExternalAiCaller): Promise<LeadActor> {
  return prisma.user.findUniqueOrThrow({ where: { id: caller.userId }, select: { id: true, name: true, email: true, image: true } });
}

/** O app aparece para quem participa de algum funil numa empresa com "Ver" no Chat. Para no primeiro "sim". */
export async function hasAnyChatAccess(userId: string, keyOrganizationIds?: string[]): Promise<boolean> {
  const participations = await prisma.trackingParticipant.findMany({
    where: { userId, tracking: { isArchived: false, ...(keyOrganizationIds ? { organizationId: { in: keyOrganizationIds } } : {}) } },
    select: { tracking: { select: { organizationId: true } } },
    distinct: ["trackingId"],
  });
  for (const organizationId of new Set(participations.map((participation) => participation.tracking.organizationId))) {
    if (isOrgActionAllowed(await resolveOrgPermissions(userId, organizationId), APP_KEY, "view")) return true;
  }
  return false;
}

function authorOf(message: { fromMe: boolean; senderId: string | null; metadata: Prisma.JsonValue }): string {
  const metadata = message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata) ? message.metadata : {};
  if ("internal" in metadata && metadata.internal === true) return "internal_note";
  if (!message.fromMe) return "client";
  // Sem senderId pode ser IA, fluxo, campanha ou alguém respondendo direto no celular: não dá para saber qual.
  return message.senderId ? "team" : "company";
}

const cutText = (text: string | null, limit = MESSAGE_TEXT_LIMIT) => (text && text.length > limit ? `${text.slice(0, limit)}… (cortado)` : text);
const PREVIEW_TEXT_LIMIT = 200;
const PHONE_SEARCH_MIN_DIGITS = 4;

/** Cursor da lista: data da última mensagem e id do último item, para a página não andar quando chega mensagem nova. */
const encodeConversationCursor = (lastMessageAt: Date, id: string) => `${lastMessageAt.toISOString()}|${id}`;
function decodeConversationCursor(cursor: string): Prisma.ConversationWhereInput {
  const [isoDate, id] = cursor.split("|");
  const lastMessageAt = new Date(isoDate);
  if (!id || Number.isNaN(lastMessageAt.getTime())) throw new Error("cursor inválido: use o nextCursor da página anterior.");
  return { OR: [{ lastMessageAt: { lt: lastMessageAt } }, { lastMessageAt, id: { lt: id } }] };
}

export function registerChatMcpTools(server: McpServer, caller: ExternalAiCaller) {
  server.registerTool(
    "chat_attendance_overview",
    {
      description:
        "Retrato do atendimento por funil, sem listar conversas: quantos leads com conversa em cada estado (NEW novo, WAITING aguardando, ACTIVE em atendimento, FINISHED finalizado), quantos sem resposta (o cliente falou por último) e há quanto tempo o mais antigo espera. Use para responder \"quantos\" sem carregar conversa.",
      inputSchema: {
        organizationId: z.string().optional(),
        trackingId: z.string().optional().describe("Só este funil"),
      },
    },
    (input) =>
      runChatTool(caller, async () => {
        const trackings = await listChatTrackings(caller, input);
        if (trackings.length === 0) return { trackings: [] };
        const trackingIds = trackings.map((tracking) => tracking.id);
        const withConversation: Prisma.LeadWhereInput = { trackingId: { in: trackingIds }, isArchived: false, conversation: { is: { isActive: true } } };
        const [byState, unanswered] = await Promise.all([
          prisma.lead.groupBy({ by: ["trackingId", "statusFlow"], where: withConversation, _count: { _all: true } }),
          prisma.lead.groupBy({
            by: ["trackingId"],
            where: { ...withConversation, ...awaitingReplyFilter() },
            _count: { _all: true },
            _min: { lastInboundAt: true },
          }),
        ]);
        const now = Date.now();
        return {
          trackings: trackings.map((tracking) => {
            const states = Object.fromEntries(
              byState.filter((group) => group.trackingId === tracking.id).map((group) => [group.statusFlow, group._count._all]),
            );
            const waiting = unanswered.find((group) => group.trackingId === tracking.id);
            const oldestSince = waiting?._min.lastInboundAt ?? null;
            return {
              trackingId: tracking.id,
              name: tracking.name,
              organization: tracking.organization.name,
              isAttendanceStateAutomatic: isAttendanceStateEnabled(tracking.organizationId),
              byState: states,
              unanswered: waiting?._count._all ?? 0,
              oldestUnansweredMinutes: oldestSince ? Math.floor((now - oldestSince.getTime()) / 60_000) : null,
            };
          }),
        };
      }),
  );

  server.registerTool(
    "chat_list_conversations",
    {
      description: `Conversas do chat, as mais recentes primeiro, até ${CONVERSATIONS_MAX} por vez. Para a próxima página, mande nextCursor. Para só contar, use chat_attendance_overview.`,
      inputSchema: {
        organizationId: z.string().optional(),
        trackingId: z.string().optional(),
        attendanceState: z.enum(ATTENDANCE_STATES).optional(),
        unansweredOnly: z.boolean().optional().describe("Só as em que o cliente falou por último e ninguém respondeu"),
        responsibleId: z.string().optional(),
        channel: z.enum(CHANNELS).optional(),
        search: z.string().trim().min(2).max(100).optional().describe("Nome ou telefone do lead"),
        limit: z.number().int().min(1).max(CONVERSATIONS_MAX).optional(),
        cursor: z.string().optional(),
      },
    },
    (input) =>
      runChatTool(caller, async () => {
        const trackings = await listChatTrackings(caller, input);
        if (trackings.length === 0) return { conversations: [], nextCursor: null };
        const isPhoneSearch = !!input.search && !/\p{L}/u.test(input.search);
        const digits = isPhoneSearch ? input.search!.replace(/\D/g, "") : "";
        const leadFilter: Prisma.LeadWhereInput = {
          isArchived: false,
          ...(input.attendanceState ? { statusFlow: input.attendanceState } : {}),
          ...(input.responsibleId ? { responsibleId: input.responsibleId } : {}),
          ...(input.unansweredOnly ? awaitingReplyFilter() : {}),
          ...(input.search
            ? { AND: [{ OR: [{ name: { contains: input.search, mode: "insensitive" } }, ...(digits.length >= PHONE_SEARCH_MIN_DIGITS ? [{ phone: { contains: digits } }] : [])] }] }
            : {}),
        };
        const limit = input.limit ?? CONVERSATIONS_DEFAULT;
        const conversations = await prisma.conversation.findMany({
          where: {
            trackingId: { in: trackings.map((tracking) => tracking.id) },
            isActive: true,
            ...(input.channel ? { channel: input.channel } : {}),
            lead: leadFilter,
            ...(input.cursor ? decodeConversationCursor(input.cursor) : {}),
          },
          orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
          take: limit + 1,
          select: {
            id: true,
            channel: true,
            isGroup: true,
            lastMessageAt: true,
            trackingId: true,
            lead: {
              select: {
                id: true,
                name: true,
                phone: true,
                statusFlow: true,
                isActive: true,
                lastInboundAt: true,
                lastOutboundAt: true,
                responsible: { select: { id: true, name: true } },
              },
            },
            lastMessage: { select: { body: true, fromMe: true, mediaType: true, createdAt: true } },
          },
        });
        const page = conversations.slice(0, limit);
        const trackingName = new Map(trackings.map((tracking) => [tracking.id, tracking.name]));
        return {
          conversations: page.map((conversation) => ({
            conversationId: conversation.id,
            leadId: conversation.lead.id,
            name: conversation.lead.name,
            phone: conversation.lead.phone,
            channel: conversation.channel,
            isGroup: conversation.isGroup,
            tracking: trackingName.get(conversation.trackingId),
            attendanceState: conversation.lead.statusFlow,
            isAiOn: conversation.lead.isActive,
            isUnanswered:
              !!conversation.lead.lastInboundAt &&
              (!conversation.lead.lastOutboundAt || conversation.lead.lastOutboundAt < conversation.lead.lastInboundAt),
            responsible: conversation.lead.responsible,
            lastMessageAt: conversation.lastMessageAt.toISOString(),
            lastMessage: conversation.lastMessage
              ? {
                  from: conversation.lastMessage.fromMe ? "company" : "client",
                  text: cutText(conversation.lastMessage.body, PREVIEW_TEXT_LIMIT) ?? null,
                  mediaType: conversation.lastMessage.mediaType,
                }
              : null,
          })),
          nextCursor:
            conversations.length > limit ? encodeConversationCursor(page[page.length - 1].lastMessageAt, page[page.length - 1].id) : null,
        };
      }),
  );

  server.registerTool(
    "chat_get_messages",
    {
      description: `Mensagens de uma conversa, das mais novas para as mais antigas, até ${MESSAGES_MAX} por vez (padrão ${MESSAGES_DEFAULT}). Para voltar mais, mande nextCursor. from: client (o cliente), team (alguém da equipe pelo app), company (a empresa sem autor conhecido: IA, fluxo, campanha ou alguém respondendo direto no celular; não afirme que foi a IA), internal_note (nota interna, o cliente não vê). Mídia vem só com o tipo e a legenda; textos longos vêm cortados.`,
      inputSchema: {
        conversationId: z.string(),
        limit: z.number().int().min(1).max(MESSAGES_MAX).optional(),
        cursor: z.string().optional(),
      },
    },
    ({ conversationId, limit: requestedLimit, cursor }) =>
      runChatTool(caller, async () => {
        const conversation = await loadConversation(caller, conversationId, "view");
        const limit = requestedLimit ?? MESSAGES_DEFAULT;
        const messages = await prisma.message.findMany({
          where: { conversationId: conversation.id },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: limit + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          select: { id: true, body: true, fromMe: true, senderId: true, senderName: true, mediaType: true, mediaCaption: true, fileName: true, createdAt: true, metadata: true },
        });
        const page = messages.slice(0, limit);
        return {
          conversationId: conversation.id,
          lead: { leadId: conversation.leadId, name: conversation.lead.name, attendanceState: conversation.lead.statusFlow, isAiOn: conversation.lead.isActive },
          messages: page.map((message) => {
            const from = authorOf(message);
            return {
              messageId: message.id,
              at: message.createdAt.toISOString(),
              from,
              ...(from === "team" && message.senderName ? { senderName: message.senderName } : {}),
              text: cutText(message.body),
              ...(message.mediaType ? { media: { type: message.mediaType, caption: cutText(message.mediaCaption), fileName: message.fileName } } : {}),
            };
          }),
          nextCursor: messages.length > limit ? page[page.length - 1].id : null,
        };
      }),
  );

  server.registerTool(
    "chat_set_attendance_state",
    {
      description:
        "Muda o estado do atendimento da conversa: WAITING (aguardando), ACTIVE (em atendimento) ou FINISHED (finalizado). Não manda nada ao cliente. Em empresa com o estado automático, recusa. Para passar a conversa para outra pessoa, use tracking_update_lead com responsibleId.",
      inputSchema: { conversationId: z.string(), state: z.enum(SETTABLE_STATES) },
    },
    ({ conversationId, state }) =>
      runChatTool(caller, async () => {
        const conversation = await loadConversation(caller, conversationId, "edit");
        if (isAttendanceStateEnabled(conversation.tracking.organizationId)) throw new Error(AUTOMATIC_STATE_REFUSAL);
        if (conversation.lead.statusFlow === state) return { conversationId, attendanceState: state, changed: false };
        await updateLeadRecord({ actor: await loadActor(caller), via: caller.label, input: { id: conversation.leadId, statusFlow: state } });
        return { conversationId, attendanceState: state, changed: true };
      }),
  );

  server.registerTool(
    "chat_set_ai",
    {
      description:
        "Pausa (on=false) ou religa (on=true) a IA da plataforma nesta conversa. Religar faz a IA voltar a responder o cliente sozinha: chame sem confirm, mostre isso ao usuário e só chame com confirm=true depois do sim. Pausar não pede confirmação. Em empresa com o estado automático, recusa.",
      inputSchema: {
        conversationId: z.string(),
        on: z.boolean(),
        confirm: z.boolean().optional().describe("true só para religar, depois do sim do usuário"),
      },
    },
    ({ conversationId, on, confirm }) =>
      runChatTool(caller, async () => {
        const conversation = await loadConversation(caller, conversationId, "edit");
        if (isAttendanceStateEnabled(conversation.tracking.organizationId)) throw new Error(AUTOMATIC_STATE_REFUSAL);
        if (conversation.lead.isActive === on) return { conversationId, isAiOn: on, changed: false };
        if (on && !confirm) {
          return {
            needsConfirmation: true,
            summary: `Religar a IA na conversa com "${conversation.lead.name}": a IA volta a responder o cliente sozinha a partir da próxima mensagem dele.`,
            next: "Mostre isto ao usuário e chame de novo com confirm=true se ele confirmar.",
          };
        }
        await updateLeadRecord({ actor: await loadActor(caller), via: caller.label, input: { id: conversation.leadId, active: on } });
        return { conversationId, isAiOn: on, changed: true };
      }),
  );
}
