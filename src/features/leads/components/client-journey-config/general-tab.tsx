"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  type ClientJourneyConfigData,
  useSetJourneyBoardFlag,
  useUpdateClientPanelLabels,
  useUpdateJourneyBoard,
} from "../../hooks/use-client-journey-config";
import { JOURNEY_PANEL_CLASS, JourneySectionTitle } from "../client-journey/journey-page";
import { SenderField } from "./sender-field";

// Aba "Geral": nomes, quem envia as mensagens e desligar a jornada (spec 0193, RF-13, RF-17 e RF-22).

export function GeneralTab({ config }: { config: ClientJourneyConfigData }) {
  const { board, labels, trackings } = config;
  const router = useRouter();
  const updateBoard = useUpdateJourneyBoard();
  const updateLabels = useUpdateClientPanelLabels();
  const setBoardFlag = useSetJourneyBoardFlag();
  const [name, setName] = useState(board.name);
  const [panelLabel, setPanelLabel] = useState(labels.panelLabel);
  const [stageLabel, setStageLabel] = useState(labels.stageLabel);
  const [senderId, setSenderId] = useState(board.senderTrackingId);
  const [isDisableOpen, setIsDisableOpen] = useState(false);

  const hasBoardChanges = name.trim() !== board.name || senderId !== board.senderTrackingId;
  const hasLabelChanges = panelLabel.trim() !== labels.panelLabel || stageLabel.trim() !== labels.stageLabel;
  const isPending = updateBoard.isPending || updateLabels.isPending;
  // Erros aparecem pelo aviso dos próprios hooks.
  const save = async () => {
    try {
      if (hasBoardChanges) {
        await updateBoard.mutateAsync({ workspaceId: board.id, name: name.trim(), senderTrackingId: senderId });
      }
      if (hasLabelChanges) await updateLabels.mutateAsync({ panelLabel: panelLabel.trim() || null, stageLabel: stageLabel.trim() || null });
      toast.success("Configuração salva");
    } catch {
      return;
    }
  };

  return (
    <div>
      <div className={cn(JOURNEY_PANEL_CLASS, "p-4 @2xl:p-5")}>
        <div className="space-y-1.5">
          <Label htmlFor="journey-name" className="text-[13px] font-normal text-muted-foreground">
            Nome da jornada
          </Label>
          <Input id="journey-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
        </div>
      </div>

      <JourneySectionTitle>Quem envia as mensagens ao cliente</JourneySectionTitle>
      <div className={cn(JOURNEY_PANEL_CLASS, "p-4 @2xl:p-5")}>
        <SenderField trackings={trackings} value={senderId} onChange={setSenderId} />
      </div>

      <JourneySectionTitle hint="valem para todas as jornadas">Nomes na sua empresa</JourneySectionTitle>
      <div className={cn(JOURNEY_PANEL_CLASS, "grid gap-4 p-4 @2xl:grid-cols-2 @2xl:p-5")}>
        <div className="space-y-1.5">
          <Label htmlFor="panel-label" className="text-[13px] font-normal text-muted-foreground">
            Nome desta área
          </Label>
          <Input id="panel-label" value={panelLabel} onChange={(event) => setPanelLabel(event.target.value)} maxLength={30} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="stage-label" className="text-[13px] font-normal text-muted-foreground">
            Nome de cada etapa
          </Label>
          <Input id="stage-label" value={stageLabel} onChange={(event) => setStageLabel(event.target.value)} maxLength={30} />
        </div>
      </div>

      <div className="mt-5 flex flex-col-reverse gap-2 @2xl:flex-row @2xl:justify-between">
        <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setIsDisableOpen(true)}>
          Deixar de usar como acompanhamento
        </Button>
        <Button type="button" disabled={isPending || !name.trim() || (!hasBoardChanges && !hasLabelChanges)} onClick={() => void save()}>
          Salvar
        </Button>
      </div>

      <ConfirmDialog
        isOpen={isDisableOpen}
        title={`Deixar de usar “${board.name}”?`}
        description="Ela sai do acompanhamento e do link do cliente. O quadro, os cards e os itens continuam no Workspace, e você pode voltar a usar depois."
        confirmText="Deixar de usar"
        isLoading={setBoardFlag.isPending}
        onCancel={() => setIsDisableOpen(false)}
        onConfirm={() =>
          setBoardFlag.mutate(
            { workspaceId: board.id, isClientJourney: false },
            { onSuccess: () => router.push("/acompanhamento"), onSettled: () => setIsDisableOpen(false) },
          )
        }
      />
    </div>
  );
}
