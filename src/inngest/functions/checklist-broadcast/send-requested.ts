import { inngest } from "@/inngest/client";
import { createNotification } from "@/features/admin/lib/notification-service";
import {
  CHECKLIST_SKIP_MESSAGES,
  sendChecklistToGroup,
} from "@/features/checklist-broadcast/lib/send-checklist";
import {
  CHECKLIST_SEND_REQUESTED_EVENT,
  type ChecklistSendRequestedData,
} from "@/features/checklist-broadcast/lib/events";

// Um envio por card, pelo botão ou pelo envio diário (varredura de hora em hora).
// Limite por empresa para não disparar dezenas de mensagens no mesmo segundo pelo mesmo número.
export const checklistSendRequested = inngest.createFunction(
  {
    id: "checklist-broadcast-send-requested",
    retries: 1,
    concurrency: { key: "event.data.organizationId", limit: 1 },
  },
  { event: CHECKLIST_SEND_REQUESTED_EVENT },
  async ({ event, step }) => {
    const payload = event.data as ChecklistSendRequestedData;

    const result = await step.run("send-checklist", () =>
      sendChecklistToGroup({
        actionId: payload.actionId,
        organizationId: payload.organizationId,
        trigger: payload.trigger,
      }),
    );

    const requesterId = payload.requestedByUserId;
    if (result.status === "skipped" && requesterId) {
      await step.run("notify-skip", () =>
        createNotification({
          userId: requesterId,
          organizationId: payload.organizationId,
          type: "CUSTOM",
          appKey: "explorer",
          title: "Checklist não enviado",
          body: CHECKLIST_SKIP_MESSAGES[result.reason],
          metadata: { kind: "checklist_broadcast", actionId: payload.actionId },
        }),
      );
    }

    return result;
  },
);
