"use client";

import { useState } from "react";
import { ListChecksIcon } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLeadClientPanel, useStartClientJourney } from "../hooks/use-lead-client-panel";
import { clientPanelHref } from "../lib/client-journey-include";

// Colocar o cliente numa jornada (spec 0193, RF-18): o card nasce na primeira etapa com o checklist pronto.

interface StartClientJourneyButtonProps {
  leadId: string;
  available: { id: string; name: string }[];
  label: string;
  variant?: "default" | "outline";
  onStarted?: (workspaceId: string) => void;
}

export function StartClientJourneyButton({ leadId, available, label, variant = "default", onStarted }: StartClientJourneyButtonProps) {
  const startJourney = useStartClientJourney();
  const [isOpen, setIsOpen] = useState(false);
  if (available.length === 0) return null;

  const start = (workspaceId: string) =>
    startJourney.mutate(
      { leadId, workspaceId },
      {
        onSuccess: () => {
          setIsOpen(false);
          toast.success("Card e checklist criados");
          onStarted?.(workspaceId);
        },
      },
    );

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant={variant} disabled={startJourney.isPending}>
          <ListChecksIcon />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="space-y-1 p-2">
        <p className="px-2 py-1 text-xs font-medium text-muted-foreground">Colocar em qual jornada?</p>
        {available.map((option) => (
          <Button key={option.id} type="button" variant="ghost" className="w-full justify-start" disabled={startJourney.isPending} onClick={() => start(option.id)}>
            <span className="truncate">{option.name}</span>
          </Button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** Atalho para outras telas (janela "Jornada" do chat): abre o acompanhamento de quem já tem, ou coloca numa jornada. */
export function ClientJourneyShortcut({ leadId }: { leadId: string }) {
  const { panel } = useLeadClientPanel(leadId);
  if (!panel) return null;
  const activeJourney = panel.journeys.active[0];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {activeJourney && (
        <Button asChild size="sm" variant="outline">
          <Link href={clientPanelHref(leadId, panel.journey?.workspaceId ?? activeJourney.id)}>
            <ListChecksIcon />
            Abrir {panel.labels.panelLabel.toLowerCase()}
          </Link>
        </Button>
      )}
      <StartClientJourneyButton
        leadId={leadId}
        available={panel.journeys.available}
        label={activeJourney ? "Outra jornada" : `Colocar em ${panel.labels.panelLabel.toLowerCase()}`}
        variant={activeJourney ? "outline" : "default"}
      />
    </div>
  );
}
