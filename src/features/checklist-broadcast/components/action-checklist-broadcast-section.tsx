"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { EyeIcon, SendIcon, SettingsIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  useActionChecklistBroadcast,
  useSendActionChecklist,
  useUpdateActionChecklistGroup,
} from "../hooks/use-checklist-broadcast";
import { GroupPicker } from "./group-picker";
import { WhatsappBubble } from "./whatsapp-bubble";

const TRIGGER_LABELS = {
  MANUAL: "manual",
  DAILY: "automático",
  AUTOMATION: "automação",
} as const;

const AUDIENCE_LABELS = { TEAM: "Equipe", CLIENT: "Cliente" } as const;

function formatLastSent(lastSentAt: Date | string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(lastSentAt));
}

interface ActionChecklistBroadcastSectionProps {
  actionId: string;
}

export function ActionChecklistBroadcastSection({
  actionId,
}: ActionChecklistBroadcastSectionProps) {
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const {
    data: broadcast,
    isLoading,
    refetch,
  } = useActionChecklistBroadcast(actionId);
  const updateGroup = useUpdateActionChecklistGroup();
  const sendChecklist = useSendActionChecklist();

  if (isLoading) return <Skeleton className="h-24 w-full rounded-lg" />;
  if (!broadcast) return null;

  const target = broadcast.target;
  const hasItems = broadcast.summary.total > 0;
  const isOverridden = !!broadcast.cardOverride;

  const handleSelectGroup = (group: { jid: string; name: string }) => {
    updateGroup.mutate(
      {
        actionId,
        groupJid: group.jid,
        groupName: group.name,
        audience: target?.audience ?? "TEAM",
      },
      { onError: (error) => toast.error(error.message) },
    );
  };

  const handleAudienceChange = (audience: string) => {
    if (
      !broadcast.cardOverride ||
      (audience !== "TEAM" && audience !== "CLIENT")
    )
      return;
    updateGroup.mutate(
      {
        actionId,
        groupJid: broadcast.cardOverride.groupJid,
        groupName: broadcast.cardOverride.groupName,
        audience,
      },
      { onError: (error) => toast.error(error.message) },
    );
  };

  const clientGroup = broadcast.clientGroup;
  const isClientGroupSelected = !!clientGroup && target?.groupJid === clientGroup.groupJid;
  const handleUseClientGroup = () => {
    if (!clientGroup) return;
    updateGroup.mutate(
      {
        actionId,
        groupJid: clientGroup.groupJid,
        groupName: clientGroup.groupName,
        audience: "CLIENT",
      },
      { onError: (error) => toast.error(error.message) },
    );
  };

  const handleResetToWorkspace = () => {
    updateGroup.mutate(
      { actionId, groupJid: null, groupName: null, audience: null },
      { onError: (error) => toast.error(error.message) },
    );
  };

  const handleSend = () => {
    sendChecklist.mutate(
      { actionId },
      {
        onSuccess: (result) =>
          toast.success(
            `Enviando checklist${result.groupName ? ` para ${result.groupName}` : ""}…`,
          ),
        onError: (error) => toast.error(error.message),
      },
    );
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Checklist no WhatsApp
      </p>

      {!broadcast.instanceId ? (
        <div className="flex items-start gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
          <SettingsIcon className="mt-0.5 size-4 shrink-0" />
          <span>
            Para enviar o checklist num grupo, escolha o número e o grupo padrão
            em <b>Configurações do quadro → WhatsApp</b>.
          </span>
        </div>
      ) : (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium">Grupo deste card</span>
              {target && (
                <Badge
                  variant={
                    target.audience === "CLIENT" ? "secondary" : "outline"
                  }
                >
                  {AUDIENCE_LABELS[target.audience]}
                </Badge>
              )}
            </div>
            <GroupPicker
              instanceId={broadcast.instanceId}
              value={
                target
                  ? {
                      jid: target.groupJid,
                      name: target.groupName ?? target.groupJid,
                    }
                  : null
              }
              onChange={handleSelectGroup}
              disabled={updateGroup.isPending}
            />
            {clientGroup && !isClientGroupSelected && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start"
                onClick={handleUseClientGroup}
                disabled={updateGroup.isPending}
              >
                <UsersIcon className="size-4" />
                <span className="truncate">Usar o grupo do cliente: {clientGroup.groupName}</span>
              </Button>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {!target
                  ? "Nenhum grupo padrão no quadro: escolha um para este card."
                  : target.isInherited
                    ? "Herdado do quadro. Trocar vale só para este card."
                    : "Grupo próprio deste card."}
              </span>
              {isOverridden && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs"
                  onClick={handleResetToWorkspace}
                  disabled={updateGroup.isPending}
                >
                  Voltar ao padrão do quadro
                </Button>
              )}
            </div>
            {isOverridden && broadcast.cardOverride && (
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={
                  broadcast.cardOverride.audience ?? target?.audience ?? "TEAM"
                }
                onValueChange={handleAudienceChange}
                disabled={updateGroup.isPending}
                aria-label="Quem lê este grupo"
              >
                <ToggleGroupItem value="TEAM">Da equipe</ToggleGroupItem>
                <ToggleGroupItem value="CLIENT">Do cliente</ToggleGroupItem>
              </ToggleGroup>
            )}
          </div>

          {!broadcast.isInstanceReady && (
            <p className="text-xs text-destructive">
              O número de WhatsApp do quadro está desconectado.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleSend}
              disabled={
                !target ||
                !hasItems ||
                !broadcast.isInstanceReady ||
                sendChecklist.isPending
              }
            >
              <SendIcon className="size-4" />
              Enviar checklist no grupo
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                void refetch();
                setIsPreviewOpen(true);
              }}
            >
              <EyeIcon className="size-4" />
              Pré-visualizar
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            {!hasItems
              ? "Adicione sub-ações para enviar o checklist."
              : broadcast.lastSentAt
                ? `Último envio: ${formatLastSent(broadcast.lastSentAt)}${
                    broadcast.lastSentTrigger
                      ? ` (${TRIGGER_LABELS[broadcast.lastSentTrigger]})`
                      : ""
                  }`
                : "Ainda não enviado."}
          </p>
        </div>
      )}

      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Pré-visualização</DialogTitle>
            <DialogDescription>
              {target
                ? `Como o checklist chega em ${target.groupName ?? "grupo"} (${AUDIENCE_LABELS[target.audience].toLowerCase()}). Logo abaixo, a IA escreve a mensagem de acompanhamento na hora do envio.`
                : "Como o checklist vai chegar no grupo."}
            </DialogDescription>
          </DialogHeader>
          <WhatsappBubble text={broadcast.previewText} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
