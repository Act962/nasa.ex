"use client";

import { IS_LEAD_AI_PAUSE_ENABLED } from "@/features/tracking-chat-ai/lib/lead-ai-pause";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { StatusFlow } from "@/generated/prisma/enums";

// Estado de atendimento automático (spec 0113, RF-22): no lugar do botão da IA, o estado da conversa.
const STATE_LABEL: Record<StatusFlow, string> = {
  NEW: "Novo",
  WAITING: "Aguard. atendimento",
  ACTIVE: "Em atendimento",
  FINISHED: "Finalizado",
};

const STATE_CLASS: Record<StatusFlow, string> = {
  NEW: "border-border text-muted-foreground",
  WAITING: "border-amber-500/40 text-amber-600 dark:text-amber-400",
  ACTIVE: "border-blue-500/40 text-blue-600 dark:text-blue-400",
  FINISHED: "border-border text-muted-foreground",
};

export type AiStandby = "waiting_team" | "failed";

const AI_STANDBY_LABEL: Record<AiStandby, string> = { waiting_team: " · Esperando a equipe", failed: " · IA falhou" };

interface AttendanceStateBadgeProps {
  statusFlow: StatusFlow;
  isAiAnswering: boolean;
  /** Alguém da equipe respondeu há pouco e a IA está calada (spec 0139, CB-19). */
  isTeamAttending?: boolean;
  /** Por que a IA não responde agora: esperando a equipe, ou o fluxo falhou. */
  aiStandby?: AiStandby | null;
  className?: string;
}

export function AttendanceStateBadge({ statusFlow, isAiAnswering, isTeamAttending = false, aiStandby = null, className }: AttendanceStateBadgeProps) {
  const isOpen = statusFlow !== "FINISHED";
  const whoIsAnswering = !isOpen ? "" : isTeamAttending ? " · Equipe" : aiStandby ? AI_STANDBY_LABEL[aiStandby] : isAiAnswering ? " · IA respondendo" : "";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className={cn("whitespace-nowrap", STATE_CLASS[statusFlow], className)}>
          {STATE_LABEL[statusFlow]}
          {whoIsAnswering}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        {IS_LEAD_AI_PAUSE_ENABLED
          ? "O estado muda sozinho: a IA responde quando ninguém da equipe está na conversa e se cala quando um atendente fala. Fluxos e lembretes seguem sempre."
          : "O estado muda sozinho conforme a conversa. A IA segue a configuração do funil (ligada ou desligada para todos). Fluxos e lembretes seguem sempre."}
      </TooltipContent>
    </Tooltip>
  );
}
