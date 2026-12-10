import "server-only";
import prisma from "@/lib/prisma";
import { sendText } from "@/http/uazapi/send-text";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import {
  requireUazapiBaseUrl,
  requireUazapiToken,
} from "@/features/tracking-chat/lib/providers/uazapi-credentials";
import type {
  ChecklistBroadcastTrigger,
  ChecklistGroupAudience,
} from "@/generated/prisma/enums";
import {
  type ChecklistMessage,
  type ChecklistSnapshot,
  DEFAULT_TIME_ZONE,
  buildChecklistMessage,
  formatDayMonth,
} from "./checklist-message";
import { collectPeople, renderMentions } from "./nudge-message";
import { writeNudgeText } from "./ai-nudge";

export type ChecklistSkipReason =
  | "action_not_found"
  | "not_configured"
  | "no_group"
  | "instance_unavailable"
  | "empty_checklist"
  | "insufficient_stars";

export interface ChecklistTarget {
  groupJid: string;
  groupName: string | null;
  audience: ChecklistGroupAudience;
  useAi: boolean;
  isInherited: boolean;
}

export interface ChecklistTargetOverride {
  groupJid?: string | null;
  groupName?: string | null;
  audience?: ChecklistGroupAudience | null;
  useAi?: boolean;
}

export type SendChecklistResult =
  | {
      status: "sent";
      groupName: string | null;
      messagesSent: number;
      nudgeSource: "ai" | "fallback" | "none";
    }
  | { status: "skipped"; reason: ChecklistSkipReason };

export const CHECKLIST_SKIP_MESSAGES: Record<ChecklistSkipReason, string> = {
  action_not_found: "Card não encontrado.",
  not_configured:
    "Configure o WhatsApp do checklist nas configurações do quadro antes de enviar.",
  no_group:
    "Escolha um grupo do WhatsApp para este card ou um grupo padrão no quadro.",
  instance_unavailable:
    "O número de WhatsApp do quadro está desconectado ou não envia para grupos.",
  empty_checklist: "O card não tem itens no checklist.",
  insufficient_stars: "Saldo de Stars insuficiente para enviar a mensagem.",
};

const SEND_DELAY_MS = 1500;

async function loadActionForChecklist(
  actionId: string,
  organizationId?: string,
) {
  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      id: true,
      title: true,
      dueDate: true,
      workspace: {
        select: {
          id: true,
          name: true,
          organizationId: true,
          checklistBroadcast: {
            include: {
              instance: {
                select: {
                  id: true,
                  apiKey: true,
                  baseUrl: true,
                  status: true,
                  provider: true,
                  organizationId: true,
                },
              },
            },
          },
        },
      },
      checklistBroadcast: true,
      subActions: {
        select: {
          id: true,
          title: true,
          isDone: true,
          finishDate: true,
          groupId: true,
          order: true,
          responsibles: {
            select: { user: { select: { id: true, name: true, phone: true } } },
          },
        },
      },
      subActionGroups: { select: { id: true, name: true, order: true } },
    },
  });
  if (!action) return null;
  if (organizationId && action.workspace.organizationId !== organizationId)
    return null;
  return action;
}

type LoadedAction = NonNullable<
  Awaited<ReturnType<typeof loadActionForChecklist>>
>;

function toSnapshot(action: LoadedAction): ChecklistSnapshot {
  return {
    actionTitle: action.title,
    actionDueDate: action.dueDate,
    groups: action.subActionGroups,
    items: action.subActions.map((subAction) => ({
      id: subAction.id,
      title: subAction.title,
      isDone: subAction.isDone,
      finishDate: subAction.finishDate,
      groupId: subAction.groupId,
      order: subAction.order,
      responsibles: subAction.responsibles.map(({ user }) => ({
        id: user.id,
        name: user.name,
        phone: user.phone,
      })),
    })),
  };
}

export function resolveChecklistTarget(
  action: Pick<LoadedAction, "checklistBroadcast" | "workspace">,
  override?: ChecklistTargetOverride,
): ChecklistTarget | null {
  const workspaceConfig = action.workspace.checklistBroadcast;
  const cardConfig = action.checklistBroadcast;
  const overrideGroup = override?.groupJid ?? null;
  const cardGroup = cardConfig?.groupJid ?? null;
  const groupJid =
    overrideGroup ?? cardGroup ?? workspaceConfig?.groupJid ?? null;
  if (!groupJid) return null;

  const groupName = overrideGroup
    ? (override?.groupName ?? null)
    : cardGroup
      ? (cardConfig?.groupName ?? null)
      : (workspaceConfig?.groupName ?? null);

  return {
    groupJid,
    groupName,
    audience:
      override?.audience ??
      cardConfig?.audience ??
      workspaceConfig?.audience ??
      "TEAM",
    useAi: override?.useAi ?? workspaceConfig?.useAi ?? true,
    isInherited: !overrideGroup && !cardGroup,
  };
}

export interface ChecklistPreview {
  target: ChecklistTarget | null;
  message: ChecklistMessage;
  isInstanceReady: boolean;
  lastSentAt: Date | null;
  lastSentTrigger: ChecklistBroadcastTrigger | null;
}

export async function previewChecklist(params: {
  actionId: string;
  organizationId: string;
  now?: Date;
}): Promise<ChecklistPreview | null> {
  const action = await loadActionForChecklist(
    params.actionId,
    params.organizationId,
  );
  if (!action) return null;
  const target = resolveChecklistTarget(action);
  const workspaceConfig = action.workspace.checklistBroadcast;
  const message = buildChecklistMessage(toSnapshot(action), {
    audience: target?.audience ?? "TEAM",
    now: params.now ?? new Date(),
    timeZone: DEFAULT_TIME_ZONE,
    attentionWindowDays: workspaceConfig?.attentionWindowDays ?? 2,
  });
  const instance = workspaceConfig?.instance;
  return {
    target,
    message,
    isInstanceReady:
      !!instance &&
      instance.status === "CONNECTED" &&
      instance.provider === "UAZAPI",
    lastSentAt: action.checklistBroadcast?.lastSentAt ?? null,
    lastSentTrigger: action.checklistBroadcast?.lastSentTrigger ?? null,
  };
}

export async function sendChecklistToGroup(params: {
  actionId: string;
  trigger: ChecklistBroadcastTrigger;
  organizationId?: string;
  override?: ChecklistTargetOverride;
  now?: Date;
}): Promise<SendChecklistResult> {
  const action = await loadActionForChecklist(
    params.actionId,
    params.organizationId,
  );
  if (!action) return { status: "skipped", reason: "action_not_found" };

  const workspaceConfig = action.workspace.checklistBroadcast;
  if (!workspaceConfig) return { status: "skipped", reason: "not_configured" };

  const instance = workspaceConfig.instance;
  const isInstanceReady =
    !!instance &&
    instance.organizationId === action.workspace.organizationId &&
    instance.status === "CONNECTED" &&
    instance.provider === "UAZAPI";
  if (!instance || !isInstanceReady) {
    return { status: "skipped", reason: "instance_unavailable" };
  }

  const target = resolveChecklistTarget(action, params.override);
  if (!target) return { status: "skipped", reason: "no_group" };

  const snapshot = toSnapshot(action);
  if (snapshot.items.length === 0)
    return { status: "skipped", reason: "empty_checklist" };

  const organizationId = action.workspace.organizationId;
  const message = buildChecklistMessage(snapshot, {
    audience: target.audience,
    now: params.now ?? new Date(),
    timeZone: DEFAULT_TIME_ZONE,
    attentionWindowDays: workspaceConfig.attentionWindowDays,
  });

  const people =
    target.audience === "TEAM" ? collectPeople(message.pending) : [];
  const actionDueLabel = snapshot.actionDueDate
    ? formatDayMonth(snapshot.actionDueDate, DEFAULT_TIME_ZONE)
    : null;
  const nudge = await writeNudgeText({
    organizationId,
    audience: target.audience,
    useAi: target.useAi,
    snapshot,
    summary: message.summary,
    pending: message.pending,
    people,
    actionDueLabel,
  });
  const renderedNudge = nudge.text ? renderMentions(nudge.text, people) : null;

  const token = requireUazapiToken(instance.apiKey);
  const baseUrl = requireUazapiBaseUrl(instance.baseUrl);
  const outgoing = [
    { text: message.text, mentions: [] as string[] },
    ...(renderedNudge?.text ? [renderedNudge] : []),
  ];

  let messagesSent = 0;
  for (const outgoingMessage of outgoing) {
    const charge = await chargeStarsByAction(organizationId, "message_send", {
      appSlug: "message_send",
      description: `Checklist no grupo — ${action.title}`,
    });
    if (!charge.success) {
      if (messagesSent === 0)
        return { status: "skipped", reason: "insufficient_stars" };
      break;
    }
    await sendText(
      token,
      {
        number: target.groupJid,
        text: outgoingMessage.text,
        delay: messagesSent === 0 ? 0 : SEND_DELAY_MS,
        ...(outgoingMessage.mentions.length > 0
          ? { mentions: outgoingMessage.mentions.join(",") }
          : {}),
      },
      baseUrl,
    );
    messagesSent += 1;
  }

  const sentRecord = {
    lastSentAt: new Date(),
    lastSentTrigger: params.trigger,
    lastSentGroup: target.groupName ?? target.groupJid,
  };
  await prisma.actionChecklistBroadcast.upsert({
    where: { actionId: action.id },
    create: { actionId: action.id, ...sentRecord },
    update: sentRecord,
  });

  return {
    status: "sent",
    groupName: target.groupName,
    messagesSent,
    nudgeSource: renderedNudge?.text ? nudge.source : "none",
  };
}
