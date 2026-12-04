"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Fingerprint, MapPinOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { emitTourResult } from "@/features/tour/store";
import { useCurrentPosition } from "../hooks/use-current-position";
import { usePunch } from "../hooks/use-time-clock";
import { PunchChip, type PunchChipData } from "./punch-chip";

// Tela de marcação (spec 0164, RF-2 a RF-4): mapa, data, hora do servidor e um botão.

const PunchMap = dynamic(() => import("./punch-map"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center"><Spinner className="size-6" /></div>,
});

interface PunchPanelProps {
  userName: string;
  organizationName: string;
  timeZone: string;
  serverNow: string;
  todayPunches: PunchChipData[];
}

/** Relógio que anda a partir da hora do servidor, não da hora do celular (RF-3). */
function useServerClock(serverNow: string) {
  const [tickedNow, setTickedNow] = useState<Date | null>(null);
  useEffect(() => {
    const serverOffsetMs = new Date(serverNow).getTime() - Date.now();
    const tick = () => setTickedNow(new Date(Date.now() + serverOffsetMs));
    const intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [serverNow]);
  return tickedNow ?? new Date(serverNow);
}

export function PunchPanel({ userName, organizationName, timeZone, serverNow, todayPunches }: PunchPanelProps) {
  const now = useServerClock(serverNow);
  const { position, status: positionStatus, refresh: refreshPosition } = useCurrentPosition();
  const punchMutation = usePunch();

  const dateLabel = now.toLocaleDateString("pt-BR", { timeZone, weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  const clockLabel = now.toLocaleTimeString("pt-BR", { timeZone, hour12: false });
  const validPunchCount = todayPunches.filter((punch) => !punch.isVoided).length;
  const nextPunchLabel = validPunchCount % 2 === 0 ? "entrada" : "saída";

  const handlePunch = () => {
    punchMutation.mutate(
      {
        latitude: position?.latitude ?? null,
        longitude: position?.longitude ?? null,
        accuracyMeters: position?.accuracyMeters ?? null,
      },
      {
        onSuccess: ({ punch }) => {
          toast.success(`Ponto marcado às ${punch.clock}.`);
          emitTourResult({ kind: GUIDE_RESULT_KINDS.timeClockPunched });
        },
        onError: (error) => toast.error(error.message || "Não foi possível marcar o ponto."),
      },
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-col overflow-hidden rounded-[24px] border bg-card max-md:rounded-[20px]">
      <div className="relative h-56 bg-muted md:h-64">
        {position ? (
          <PunchMap latitude={position.latitude} longitude={position.longitude} />
        ) : (
          <div className="grid h-full place-items-center px-6 text-center text-sm text-muted-foreground">
            {positionStatus === "loading" ? (
              <Spinner className="size-6" />
            ) : (
              <span className="flex flex-col items-center gap-2">
                <MapPinOff className="size-6" />
                {positionStatus === "denied"
                  ? "Localização bloqueada. Dá para marcar assim mesmo, mas o gestor verá a marcação sem local."
                  : "Não foi possível pegar a localização agora."}
              </span>
            )}
          </div>
        )}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="absolute right-3 bottom-3 z-[400] rounded-full shadow"
          onClick={refreshPosition}
        >
          <RefreshCw className="size-3.5" /> Atualizar
        </Button>
      </div>

      <div className="flex flex-col gap-4 p-5">
        <div>
          <p className="text-lg font-semibold capitalize text-primary">{dateLabel}</p>
          <p className="text-3xl font-bold tabular-nums text-primary">{clockLabel}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Nome</p>
            <p className="truncate font-medium">{userName}</p>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Empresa</p>
            <p className="truncate font-medium">{organizationName}</p>
          </div>
        </div>

        <Button
          type="button"
          className="h-12 w-full rounded-full text-base"
          onClick={handlePunch}
          disabled={punchMutation.isPending}
          data-guide={GUIDE_ANCHORS.timeClockPunchButton.id}
        >
          {punchMutation.isPending ? <Spinner className="size-5" isOnBrandColor /> : <Fingerprint className="size-5" />}
          Marcar ponto <span className="font-normal opacity-80">({nextPunchLabel})</span>
        </Button>

        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">Hoje</p>
          {todayPunches.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma marcação ainda.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {todayPunches.map((punch) => (
                <PunchChip key={punch.id} punch={punch} />
              ))}
            </div>
          )}
        </div>
        <p className="text-[11px] leading-snug text-muted-foreground">
          A hora vem do sistema, não do celular. Este ponto é um controle interno da empresa.
        </p>
      </div>
    </div>
  );
}
