"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, MapPin, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useAddManualPunch, useMemberPunches, useVoidPunch } from "../hooks/use-time-clock";
import { monthRange } from "../lib/zoned-time";
import { describePunch } from "./punch-chip";
import { PunchDayGroups } from "./punch-day-groups";
import { TimeClockSheet } from "./time-clock-sheet";

// Marcações de um colaborador e correção pelo gestor (spec 0164, RF-13, D-7).

type MemberPunch = NonNullable<ReturnType<typeof useMemberPunches>["data"]>["punches"][number];

function shiftMonth(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + delta, 1));
  return shifted.toISOString().slice(0, 7);
}

function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" });
}

interface MemberPunchesSheetProps {
  member: { id: string; name: string } | null;
  initialMonthKey: string;
  onOpenChange: (open: boolean) => void;
}

export function MemberPunchesSheet({ member, initialMonthKey, onOpenChange }: MemberPunchesSheetProps) {
  const [monthKey, setMonthKey] = useState(initialMonthKey);
  const range = useMemo(() => monthRange(monthKey), [monthKey]);
  const { data, isLoading } = useMemberPunches({ memberId: member?.id ?? "", ...range }, { enabled: !!member });
  const addManualPunch = useAddManualPunch();
  const voidPunch = useVoidPunch();
  const [selectedPunch, setSelectedPunch] = useState<MemberPunch | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [manualDate, setManualDate] = useState("");
  const [manualClock, setManualClock] = useState("08:00");
  const [manualReason, setManualReason] = useState("");

  if (!member) return null;

  const handleVoid = () => {
    if (!selectedPunch) return;
    voidPunch.mutate(
      { id: selectedPunch.id, reason: voidReason },
      {
        onSuccess: () => {
          toast.success("Marcação anulada. Ela continua visível, riscada.");
          setSelectedPunch(null);
          setVoidReason("");
        },
        onError: (error) => toast.error(error.message || "Não foi possível anular."),
      },
    );
  };

  const handleAdd = () => {
    addManualPunch.mutate(
      { memberId: member.id, dateKey: manualDate, clock: manualClock, reason: manualReason },
      {
        onSuccess: () => {
          toast.success("Marcação incluída.");
          setIsAddOpen(false);
          setManualReason("");
        },
        onError: (error) => toast.error(error.message || "Não foi possível incluir."),
      },
    );
  };

  return (
    <TimeClockSheet
      open={!!member}
      onOpenChange={(open) => {
        if (!open) setSelectedPunch(null);
        onOpenChange(open);
      }}
      title={`Marcações de ${member.name}`}
      description="Toque numa marcação para ver o local ou anular. Nada é apagado."
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <Button size="icon" variant="outline" className="size-9 rounded-full" aria-label="Mês anterior" onClick={() => setMonthKey(shiftMonth(monthKey, -1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="text-sm font-semibold capitalize">{formatMonthLabel(monthKey)}</span>
          <Button size="icon" variant="outline" className="size-9 rounded-full" aria-label="Próximo mês" onClick={() => setMonthKey(shiftMonth(monthKey, 1))}>
            <ChevronRight className="size-4" />
          </Button>
        </div>

        {isAddOpen ? (
          <div className="flex flex-col gap-3 rounded-[18px] border p-4">
            <p className="text-sm font-semibold">Incluir marcação esquecida</p>
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" value={manualDate} onChange={(event) => setManualDate(event.target.value)} aria-label="Dia" />
              <Input type="time" value={manualClock} onChange={(event) => setManualClock(event.target.value)} aria-label="Hora" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="manual-reason">Motivo</Label>
              <Input id="manual-reason" value={manualReason} onChange={(event) => setManualReason(event.target.value)} placeholder="Ex.: esqueceu de marcar a saída" />
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" className="flex-1 rounded-full" onClick={() => setIsAddOpen(false)}>
                Cancelar
              </Button>
              <Button className="flex-1 rounded-full" onClick={handleAdd} disabled={!manualDate || addManualPunch.isPending}>
                {addManualPunch.isPending && <Spinner className="size-4" isOnBrandColor />}
                Incluir
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" className="rounded-full" onClick={() => setIsAddOpen(true)}>
            <Plus className="size-4" /> Incluir marcação esquecida
          </Button>
        )}

        {selectedPunch && (
          <div className="flex flex-col gap-3 rounded-[18px] bg-muted/50 p-4 text-sm">
            <p className="font-semibold">
              {selectedPunch.clock} · {describePunch(selectedPunch)}
            </p>
            {selectedPunch.latitude != null && selectedPunch.longitude != null && (
              <a
                href={`https://www.openstreetmap.org/?mlat=${selectedPunch.latitude}&mlon=${selectedPunch.longitude}#map=17/${selectedPunch.latitude}/${selectedPunch.longitude}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
              >
                <MapPin className="size-4" /> Ver local no mapa
              </a>
            )}
            {!selectedPunch.isVoided && (
              <div className="flex flex-col gap-2">
                <Input value={voidReason} onChange={(event) => setVoidReason(event.target.value)} placeholder="Motivo para anular" />
                <div className="flex gap-2">
                  <Button variant="ghost" className="flex-1 rounded-full" onClick={() => setSelectedPunch(null)}>
                    Fechar
                  </Button>
                  <Button variant="destructive" className="flex-1 rounded-full" onClick={handleVoid} disabled={voidReason.trim().length < 3 || voidPunch.isPending}>
                    Anular marcação
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {isLoading ? (
          <div className="grid h-32 place-items-center">
            <Spinner className="size-6" />
          </div>
        ) : (
          <PunchDayGroups punches={data?.punches ?? []} onPunchClick={setSelectedPunch} />
        )}
      </div>
    </TimeClockSheet>
  );
}
