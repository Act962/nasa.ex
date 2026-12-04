import { isConversationMember, isLeadMember, isTrackingMember } from "@/features/tracking-chat/server/conversation-access";
import { base } from "./base";

// Usar depois de requiredAuthMiddleware e de .input(): o middleware lê o id do input validado.

type AuthenticatedContext = { user?: { id: string } };

export const requireConversationMemberMiddleware = base.middleware(
  async ({ context, next, errors }, input: { conversationId: string }) => {
    const userId = (context as AuthenticatedContext).user?.id;
    if (!userId) throw errors.UNAUTHORIZED({ message: "Não autorizado" });
    if (!(await isConversationMember(input.conversationId, userId))) {
      throw errors.NOT_FOUND({ message: "Conversa não encontrada" });
    }
    return next();
  },
);

export const requireTrackingMemberMiddleware = base.middleware(
  async ({ context, next, errors }, input: { trackingId: string }) => {
    const userId = (context as AuthenticatedContext).user?.id;
    if (!userId) throw errors.UNAUTHORIZED({ message: "Não autorizado" });
    if (!(await isTrackingMember(input.trackingId, userId))) {
      throw errors.NOT_FOUND({ message: "Funil não encontrado" });
    }
    return next();
  },
);

export const requireLeadMemberMiddleware = base.middleware(
  async ({ context, next, errors }, input: { leadId: string }) => {
    const userId = (context as AuthenticatedContext).user?.id;
    if (!userId) throw errors.UNAUTHORIZED({ message: "Não autorizado" });
    if (!(await isLeadMember(input.leadId, userId))) {
      throw errors.NOT_FOUND({ message: "Lead não encontrado" });
    }
    return next();
  },
);
