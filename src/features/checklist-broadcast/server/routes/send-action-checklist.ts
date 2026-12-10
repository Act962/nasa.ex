import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { inngest } from "@/inngest/client";
import { z } from "zod";
import {
  CHECKLIST_SKIP_MESSAGES,
  previewChecklist,
} from "../../lib/send-checklist";
import { CHECKLIST_SEND_REQUESTED_EVENT } from "../../lib/events";

// Confere o que dá para conferir na hora e deixa a IA e o envio para o Inngest.
export const sendActionChecklist = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ actionId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const preview = await previewChecklist({
      actionId: input.actionId,
      organizationId: context.org.id,
    });
    if (!preview)
      throw errors.NOT_FOUND({
        message: CHECKLIST_SKIP_MESSAGES.action_not_found,
      });
    if (!preview.isInstanceReady) {
      throw errors.BAD_REQUEST({
        message: CHECKLIST_SKIP_MESSAGES.instance_unavailable,
      });
    }
    if (!preview.target)
      throw errors.BAD_REQUEST({ message: CHECKLIST_SKIP_MESSAGES.no_group });
    if (preview.message.summary.total === 0) {
      throw errors.BAD_REQUEST({
        message: CHECKLIST_SKIP_MESSAGES.empty_checklist,
      });
    }

    await inngest.send({
      name: CHECKLIST_SEND_REQUESTED_EVENT,
      data: {
        actionId: input.actionId,
        organizationId: context.org.id,
        trigger: "MANUAL",
        requestedByUserId: context.user.id,
      },
    });
    return { queued: true, groupName: preview.target.groupName };
  });
