"use client";

import { Node, NodeProps, useReactFlow } from "@xyflow/react";
import { memo, useState } from "react";
import { ClipboardCheckIcon } from "lucide-react";
import { WsBaseExecutionNode } from "../base-execution-node";
import { useNodeStatus } from "@/features/tracking-executions/hook/use-node-status";
import { WS_SEND_CHECKLIST_GROUP_CHANNEL_NAME } from "@/inngest/channels/workspace";
import { fetchWsSendChecklistGroupToken } from "../../lib/realtime-tokens";
import { WsSendChecklistGroupDialog } from "./dialog";
import type { WsSendChecklistGroupConfig } from "./config";

type NodeData = { action?: WsSendChecklistGroupConfig };
type ChecklistGroupNode = Node<NodeData>;

const AUDIENCE_DESCRIPTIONS = {
  INHERIT: "",
  TEAM: " · equipe",
  CLIENT: " · cliente",
} as const;

export const WsSendChecklistGroupNode = memo(
  (props: NodeProps<ChecklistGroupNode>) => {
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const { setNodes } = useReactFlow();

    const status = useNodeStatus({
      nodeId: props.id,
      channel: WS_SEND_CHECKLIST_GROUP_CHANNEL_NAME,
      topic: "status",
      refreshToken: fetchWsSendChecklistGroupToken,
    });

    const handleSubmit = (values: WsSendChecklistGroupConfig) => {
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === props.id
            ? { ...node, data: { ...node.data, action: values } }
            : node,
        ),
      );
    };

    const config = props.data?.action;
    const description = config
      ? `${config.groupMode === "CUSTOM" ? (config.groupName ?? "Grupo específico") : "Grupo do card"}${
          AUDIENCE_DESCRIPTIONS[config.audience]
        }${config.useAi ? " · IA" : ""}`
      : "Grupo do card · IA";

    return (
      <>
        <WsSendChecklistGroupDialog
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
          onSubmit={handleSubmit}
          defaultValues={config}
        />
        <WsBaseExecutionNode
          {...props}
          icon={ClipboardCheckIcon}
          name="Checklist no grupo"
          description={description}
          status={status}
          onSettings={() => setIsDialogOpen(true)}
          onDoubleClick={() => setIsDialogOpen(true)}
        />
      </>
    );
  },
);

WsSendChecklistGroupNode.displayName = "WsSendChecklistGroupNode";
