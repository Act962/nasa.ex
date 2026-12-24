"use client";

import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useQueryListForms } from "@/features/form/hooks/use-form";
import { cn } from "@/lib/utils";
import { type ClientJourneyConfigData, useAddJourneyStage, useReorderJourneyStages } from "../../hooks/use-client-journey-config";
import { StageEditor } from "./stage-editor";

// Aba "Etapas e checklist": uma etapa por vez (spec 0193, RF-17).

export function StagesTab({ config }: { config: ClientJourneyConfigData }) {
  const { board, trackings } = config;
  const { forms } = useQueryListForms();
  const addStage = useAddJourneyStage();
  const reorderStages = useReorderJourneyStages();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newStageName, setNewStageName] = useState<string | null>(null);
  const selectedIndex = Math.max(0, board.stages.findIndex((stage) => stage.id === selectedId));
  const selectedStage = board.stages[selectedIndex];
  const sender = trackings.find((tracking) => tracking.id === board.senderTrackingId) ?? null;

  const moveStage = (direction: -1 | 1) => {
    const stageIds = board.stages.map((stage) => stage.id);
    [stageIds[selectedIndex], stageIds[selectedIndex + direction]] = [stageIds[selectedIndex + direction], stageIds[selectedIndex]];
    setSelectedId(selectedStage.id);
    reorderStages.mutate({ workspaceId: board.id, stageIds });
  };
  const createStage = () => {
    const name = newStageName?.trim();
    if (!name) return setNewStageName(null);
    addStage.mutate(
      { workspaceId: board.id, name },
      {
        onSuccess: ({ stageId }) => {
          setNewStageName(null);
          setSelectedId(stageId);
        },
      },
    );
  };

  return (
    <div className="grid items-start gap-3 @2xl:grid-cols-[14rem_minmax(0,1fr)] @2xl:gap-5">
      <div className="min-w-0">
        <div className="flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none] @2xl:flex-col [&::-webkit-scrollbar]:hidden">
          {board.stages.map((stage, index) => {
            const isSelected = stage.id === selectedStage?.id;
            return (
              <button
                key={stage.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedId(stage.id)}
                className={cn(
                  "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
                  isSelected ? "bg-card font-medium shadow-xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex size-5.5 shrink-0 items-center justify-center rounded-full text-xs tabular-nums",
                    isSelected ? "bg-primary text-primary-foreground" : "bg-border",
                  )}
                >
                  {index + 1}
                </span>
                <span className="max-w-40 truncate">{stage.name}</span>
              </button>
            );
          })}
          {newStageName === null && (
            <Button type="button" variant="ghost" className="shrink-0 justify-start px-3 text-muted-foreground" onClick={() => setNewStageName("")}>
              <PlusIcon />
              Nova etapa
            </Button>
          )}
        </div>
        {newStageName !== null && (
          <div className="mt-1 flex gap-1.5">
            <Input
              autoFocus
              value={newStageName}
              onChange={(event) => setNewStageName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") createStage();
                if (event.key === "Escape") setNewStageName(null);
              }}
              maxLength={80}
              placeholder="Nome da etapa"
              aria-label="Nome da nova etapa"
              className="min-w-0 bg-card"
            />
            <Button type="button" disabled={addStage.isPending || !newStageName.trim()} onClick={createStage}>
              Criar
            </Button>
          </div>
        )}
      </div>
      {selectedStage ? (
        <StageEditor
          key={selectedStage.id}
          stage={selectedStage}
          isFirst={selectedIndex === 0}
          isLast={selectedIndex === board.stages.length - 1}
          isReordering={reorderStages.isPending}
          onMove={moveStage}
          context={{
            members: board.members,
            forms,
            // Com tracking fixo, só os modelos do número dele; sem, os de qualquer número oficial da empresa.
            officialNumbers: (sender ? [sender] : trackings)
              .filter((tracking) => tracking.isOfficial)
              .map((tracking) => ({ trackingId: tracking.id, name: tracking.name, wabaId: tracking.wabaId })),
            senderDescription: sender ? `pelo número de ${sender.name}` : "pelo número da conversa do cliente",
          }}
        />
      ) : (
        <p className="rounded-[20px] border border-dashed p-6 text-center text-sm text-muted-foreground">Crie a primeira etapa para montar o checklist.</p>
      )}
    </div>
  );
}
