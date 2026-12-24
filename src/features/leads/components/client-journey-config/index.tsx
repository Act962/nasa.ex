"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useClientJourneyConfig, useCreateJourneyBoard } from "../../hooks/use-client-journey-config";
import { journeyBoardHref, journeyConfigHref } from "../../lib/client-journey-include";
import { JourneyPage } from "../client-journey/journey-page";
import { GeneralTab } from "./general-tab";
import { StagesTab } from "./stages-tab";

// "Configurar jornada" (spec 0193, RF-17).

const TABS = [
  { id: "stages", label: "Etapas e checklist" },
  { id: "general", label: "Geral" },
] as const;

export function ClientJourneyConfig({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const { config, error, isLoading } = useClientJourneyConfig(workspaceId);
  const duplicateBoard = useCreateJourneyBoard();
  const [tabId, setTabId] = useState<(typeof TABS)[number]["id"]>("stages");

  const duplicate = () => {
    if (!config) return;
    duplicateBoard.mutate(
      { name: `${config.board.name} (cópia)`.slice(0, 80), copyFromId: workspaceId },
      {
        onSuccess: (created) => {
          toast.success("Cópia criada. Você já está nela.");
          router.push(journeyConfigHref(created.workspaceId));
        },
      },
    );
  };

  return (
    <JourneyPage
      title="Configurar jornada"
      backHref={journeyBoardHref(workspaceId)}
      backLabel={config?.board.name ?? "Jornada"}
      actions={
        config && (
          <Button type="button" variant="outline" className="shrink-0" disabled={duplicateBoard.isPending} onClick={duplicate}>
            Duplicar
          </Button>
        )
      }
    >
      {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {error && !config && <p className="text-sm text-muted-foreground">{error.message}</p>}
      {config && (
        <>
          <div className="mb-5 flex gap-5 border-b">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={tab.id === tabId}
                onClick={() => setTabId(tab.id)}
                className={cn(
                  "-mb-px border-b-2 py-2.5 text-[15px] font-medium transition-colors",
                  tab.id === tabId ? "border-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {tabId === "stages" ? <StagesTab config={config} /> : <GeneralTab key={JSON.stringify([config.board.name, config.board.senderTrackingId, config.labels])} config={config} />}
        </>
      )}
    </JourneyPage>
  );
}
