import { NonRetriableError } from "inngest";
import { NodeExecutor } from "@/features/workspace-executions/types";
import { wsSendChecklistGroupChannel } from "@/inngest/channels/workspace";
import {
  CHECKLIST_SKIP_MESSAGES,
  sendChecklistToGroup,
} from "@/features/checklist-broadcast/lib/send-checklist";
import { ActionContext } from "../../schemas";
import {
  DEFAULT_SEND_CHECKLIST_GROUP_CONFIG,
  type WsSendChecklistGroupConfig,
} from "./config";

type Data = { action?: WsSendChecklistGroupConfig };

// Pular (card sem checklist, grupo não configurado) não derruba o resto da automação.
export const wsSendChecklistGroupExecutor: NodeExecutor<Data> = async ({
  data,
  nodeId,
  context,
  step,
  publish,
}) => {
  const isRealTime = context.realTime as boolean;
  const publishStatus = async (status: "loading" | "success" | "error") => {
    if (isRealTime) {
      await publish(wsSendChecklistGroupChannel().status({ nodeId, status }));
    }
  };

  return step.run("ws-send-checklist-group", async () => {
    await publishStatus("loading");
    try {
      const action = context.action as ActionContext | undefined;
      if (!action) throw new NonRetriableError("Action missing");
      const config = data.action ?? DEFAULT_SEND_CHECKLIST_GROUP_CONFIG;

      const result = await sendChecklistToGroup({
        actionId: action.id,
        trigger: "AUTOMATION",
        override: {
          groupJid: config.groupMode === "CUSTOM" ? config.groupJid : null,
          groupName: config.groupMode === "CUSTOM" ? config.groupName : null,
          audience: config.audience === "INHERIT" ? null : config.audience,
          useAi: config.useAi,
        },
      });

      if (result.status === "skipped") {
        console.warn(
          `[ws-send-checklist-group] ${action.id}: ${CHECKLIST_SKIP_MESSAGES[result.reason]}`,
        );
        await publishStatus("error");
        return context;
      }

      await publishStatus("success");
      return context;
    } catch (error) {
      await publishStatus("error");
      throw error;
    }
  });
};
