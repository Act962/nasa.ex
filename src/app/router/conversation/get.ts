import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import z from "zod";
import { Conversation, Lead } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { canAccessTracking } from "@/features/workflows/server/workflow-access";
import { ORPCError } from "@orpc/server";
import { isAttendanceStateEnabled } from "@/features/org-defaults/lib/attendance/flag";
import { findPendingAppointmentCheck } from "@/features/org-defaults/lib/attendance/appointment";
import { SOCIAL_CHANNEL_BADGE_SELECT } from "@/features/tracking-chat/lib/social-channel-badge";
import { ACTIVE_CLIENT_JOURNEY_INCLUDE } from "@/features/leads/lib/client-journey-include";
import { isFlowHeldByConsultant } from "@/features/attendance-flows/server/consultant-hold";
import { hasUnresolvedFlowFailure } from "@/features/attendance-flows/server/failure-notice";
import { isWaitingForTeam } from "@/features/org-defaults/lib/attendance/state";

export const getConversation = base
  .use(requiredAuthMiddleware)
  .route({
    method: "GET",
    path: "/conversation/list",
    summary: "List conversations",
  })
  .input(
    z.object({
      conversationId: z.string(),
    }),
  )
  .handler(async ({ input, context }) => {
    try {
      const { conversationId } = input;
      const conversation = await prisma.conversation.findUnique({
        where: {
          id: conversationId,
        },
        include: {
          // Inclui `status` (nome da coluna kanban) pra o header da
          // conversa mostrar o breadcrumb "Tracking > Status" estilo
          // CRM. O `tracking.name` segue o mesmo objetivo.
          lead: {
            include: {
              status: { select: { id: true, name: true } },
              // Anel de temperatura na foto do cabeçalho, igual ao da lista (spec 0035, RF-10).
              metrics: true,
              // Botão "Acompanhamento" no topo só para quem tem (spec 0193).
              actions: ACTIVE_CLIENT_JOURNEY_INCLUDE,
            },
          },
          // Conta do Instagram da conversa, no topo (spec 0179, RF-6).
          socialChannel: { select: SOCIAL_CHANNEL_BADGE_SELECT },
          tracking: {
            select: {
              id: true,
              name: true,
              organizationId: true,
              // Nome da empresa: conversa aberta pela visão "Todas as empresas" (spec 0160, RF-7).
              organization: { select: { name: true } },
            },
          },
        },
      });

      // Só quem é da empresa dona do funil lê a conversa (nome, telefone e mensagens do cliente).
      if (!conversation || !(await canAccessTracking(conversation.trackingId, context.user.id))) {
        throw new ORPCError("NOT_FOUND", { message: "Conversa não encontrada" });
      }

      // Estado de atendimento automático (spec 0113): o cabeçalho mostra o estado no lugar do botão da IA.
      // Só WhatsApp: Instagram e Facebook seguem com o botão da IA de sempre.
      const isAttendanceManaged =
        conversation.channel === "WHATSAPP" && isAttendanceStateEnabled(conversation.tracking.organizationId);
      const pendingCheck =
        isAttendanceManaged && conversation.lead ? await findPendingAppointmentCheck(conversation.lead.id) : null;
      // "IA respondendo" só quando a IA fala de fato: consultor que respondeu há pouco segura a IA (spec 0139, CB-19).
      const isTeamAttending =
        isAttendanceManaged && conversation.lead ? await isFlowHeldByConsultant(conversation.lead.id) : false;
      // Passada à equipe ou com o fluxo em erro, a IA também não responde (spec 0139, RF-19 e CB-21).
      const aiStandby =
        !isAttendanceManaged || !conversation.lead || isTeamAttending
          ? null
          : (await isWaitingForTeam(conversation.lead.id))
            ? ("waiting_team" as const)
            : (await hasUnresolvedFlowFailure(conversation.lead))
              ? ("failed" as const)
              : null;

      return {
        conversation,
        isAttendanceManaged,
        isTeamAttending,
        aiStandby,
        pendingAppointmentCheck: pendingCheck
          ? {
              id: pendingCheck.id,
              title: pendingCheck.state.title,
              startsAt: pendingCheck.state.startsAt,
              askCount: pendingCheck.state.askCount,
            }
          : null,
      };
    } catch (error) {
      console.error(error);
      throw error;
    }
  });
