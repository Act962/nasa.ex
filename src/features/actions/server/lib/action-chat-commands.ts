import "server-only";

import prisma from "@/lib/prisma";
import { pusherServer } from "@/lib/pusher";
import { createNotification } from "@/features/admin/lib/notification-service";
import { logActivity } from "@/features/admin/lib/activity-logger";

// Mensagem de texto no chat do card, usada pela tela e pelo MCP (spec 0169). O chamador já conferiu o acesso ao chat.

const NOTIFICATION_PREVIEW_LENGTH = 120;

export interface ChatActor {
  id: string;
  name: string | null;
  email: string | null;
  image?: string | null;
}

export interface ChatAction {
  id: string;
  title: string;
  workspaceId: string;
  organizationId: string | null;
}

async function publishChatMessage(actionId: string, payload: Record<string, unknown>) {
  try {
    await pusherServer.trigger(`action-chat-${actionId}`, "message:created", payload);
  } catch (error) {
    console.error("[action-chat] falha ao publicar mensagem em tempo real", { actionId, error });
  }
}

export async function postActionChatMessage(params: {
  organizationId: string;
  actor: ChatActor;
  action: ChatAction;
  participantUserIds: string[];
  body: string;
  quotedMessageId?: string;
  /** Nome da IA externa que escreveu; entra no histórico como "(via X)". */
  via?: string;
}) {
  const { actor, action } = params;
  const message = await prisma.actionChatMessage.create({
    data: {
      actionId: action.id,
      body: params.body,
      quotedMessageId: params.quotedMessageId ?? null,
      senderId: actor.id,
      senderName: actor.name ?? null,
    },
    include: {
      sender: { select: { id: true, name: true, image: true } },
      quotedMessage: {
        select: {
          id: true,
          body: true,
          mediaUrl: true,
          mediaType: true,
          mimetype: true,
          fileName: true,
          senderId: true,
          senderName: true,
          isDeleted: true,
          createdAt: true,
        },
      },
    },
  });

  await prisma.actionChatRead.upsert({
    where: { actionId_userId: { actionId: action.id, userId: actor.id } },
    update: { lastReadAt: new Date() },
    create: { actionId: action.id, userId: actor.id, lastReadAt: new Date() },
  });

  // A mensagem já está salva: falha no tempo real não pode virar erro, senão quem enviou repete e duplica.
  await publishChatMessage(action.id, {
    id: message.id,
    actionId: message.actionId,
    body: message.body,
    mediaUrl: message.mediaUrl,
    mediaType: message.mediaType,
    mimetype: message.mimetype,
    fileName: message.fileName,
    quotedMessageId: message.quotedMessageId,
    senderId: message.senderId,
    senderName: message.senderName,
    isEdited: message.isEdited,
    isDeleted: message.isDeleted,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
    sender: message.sender ? { id: message.sender.id, name: message.sender.name, image: null } : null,
    quotedMessage: message.quotedMessage,
    currentUserId: actor.id,
  });

  const organizationId = action.organizationId ?? params.organizationId;
  const recipientIds = params.participantUserIds.filter((userId) => userId !== actor.id);
  if (recipientIds.length > 0) {
    const preview = params.body.length > NOTIFICATION_PREVIEW_LENGTH ? `${params.body.slice(0, NOTIFICATION_PREVIEW_LENGTH)}…` : params.body;
    await Promise.allSettled(
      recipientIds.map((userId) =>
        createNotification({
          userId,
          organizationId,
          type: "CUSTOM",
          appKey: "explorer",
          title: `💬 ${actor.name ?? "Alguém"} em "${action.title}"`,
          body: preview,
          actionUrl: `/workspaces/${action.workspaceId}?actionId=${action.id}`,
          metadata: { kind: "action_chat_message", actionId: action.id, messageId: message.id, senderId: actor.id },
        }),
      ),
    );
  }

  const hasLink = /(https?:\/\/|www\.)\S+/i.test(params.body);
  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name ?? "",
    userEmail: actor.email ?? "",
    userImage: actor.image ?? null,
    appSlug: "workspace",
    subAppSlug: "workspace-actions",
    featureKey: hasLink ? "workspace.action.chat.link.sent" : "workspace.action.chat.message.sent",
    action: "workspace.action.chat.message.sent",
    actionLabel: `Mandou mensagem no chat de "${action.title}"${params.via ? ` (via ${params.via})` : ""}`,
    resource: action.title,
    resourceId: action.id,
    metadata: {
      messageId: message.id,
      quoted: !!params.quotedMessageId,
      recipientCount: params.participantUserIds.length - 1,
      ...(params.via ? { via: params.via } : {}),
    },
  });

  return message;
}
