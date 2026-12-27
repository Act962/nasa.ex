"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { maskMoney, unmaskMoney } from "@/utils/mask-money";
import { useDeleteTimeClockRule, useSaveTimeClockProfile } from "../hooks/use-time-clock";
import { describeRule } from "../lib/describe-rule";
import { formatMinutesAsClock, parseClockToMinutes } from "../lib/zoned-time";
import { RuleFormDialog, type EditableRule } from "./rule-form-dialog";
import type { TeamMember } from "./team-panel";
import { TimeClockSheet } from "./time-clock-sheet";

// Configuração de um colaborador: participa, diária, jornada e regras (RF-7 a RF-9).

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY_LABELS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const DEFAULT_WEEKLY_MINUTES = [0, 480, 480, 480, 480, 480, 0];

interface MemberConfigSheetProps {
  member: TeamMember | null;
  onOpenChange: (open: boolean) => void;
}

export function MemberConfigSheet({ member, onOpenChange }: MemberConfigSheetProps) {
  if (!member) return null;
  // Remonta ao trocar de pessoa: o formulário nasce com os valores dela.
  return <MemberConfigSheetBody key={member.id} member={member} onOpenChange={onOpenChange} />;
}

function MemberConfigSheetBody({ member, onOpenChange }: { member: TeamMember; onOpenChange: (open: boolean) => void }) {
  const saveProfile = useSaveTimeClockProfile();
  const deleteRule = useDeleteTimeClockRule();
  const [isActive, setIsActive] = useState(member.profile?.isActive ?? true);
  const [dailyRateMasked, setDailyRateMasked] = useState(maskMoney(member.profile?.dailyRateCents ?? 0));
  const [journeyClocks, setJourneyClocks] = useState<string[]>(
    (member.profile?.weeklyMinutes ?? DEFAULT_WEEKLY_MINUTES).map(formatMinutesAsClock),
  );
  const [admissionDateKey, setAdmissionDateKey] = useState(member.profile?.admissionDateKey ?? "");
  const [vacationsSettledThroughKey, setVacationsSettledThroughKey] = useState(member.profile?.vacationsSettledThroughKey ?? "");
  const [ruleDialog, setRuleDialog] = useState<{ open: boolean; rule: EditableRule | null }>({ open: false, rule: null });

  const handleSaveProfile = () => {
    const weeklyMinutes = journeyClocks.map((clock) => parseClockToMinutes(clock || "00:00") ?? 0);
    saveProfile.mutate(
      {
        memberId: member.id,
        isActive,
        dailyRateCents: unmaskMoney(dailyRateMasked),
        weeklyMinutes,
        admissionDateKey: admissionDateKey || null,
        vacationsSettledThroughKey: vacationsSettledThroughKey || null,
      },
      {
        onSuccess: () => toast.success("Ponto do colaborador salvo."),
        onError: (error) => toast.error(error.message || "Não foi possível salvar."),
      },
    );
  };

  const handleDeleteRule = (ruleId: string) => {
    if (!window.confirm("Excluir esta regra? O relatório deixa de usá-la em todos os meses.")) return;
    deleteRule.mutate(
      { id: ruleId },
      {
        onSuccess: () => toast.success("Regra excluída."),
        onError: (error) => toast.error(error.message || "Não foi possível excluir."),
      },
    );
  };

  return (
    <TimeClockSheet
      open={!!member}
      onOpenChange={onOpenChange}
      title={member.name}
      description={member.cargo ? `Cargo: ${member.cargo}` : "Sem cargo cadastrado"}
      footer={
        <Button className="h-12 w-full rounded-full" onClick={handleSaveProfile} disabled={saveProfile.isPending}>
          {saveProfile.isPending && <Spinner className="size-4" isOnBrandColor />}
          Salvar diária e jornada
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <label className="flex items-center justify-between gap-3 rounded-[18px] bg-muted/50 p-4">
          <span>
            <span className="block text-sm font-medium">Participa do ponto</span>
            <span className="block text-xs text-muted-foreground">Desligado, a pessoa não vê o botão de marcar.</span>
          </span>
          <Switch checked={isActive} onCheckedChange={setIsActive} />
        </label>

        <div className="flex flex-col gap-1.5" data-guide={GUIDE_ANCHORS.timeClockDailyRate.id}>
          <Label htmlFor="daily-rate">Valor da diária</Label>
          <Input
            id="daily-rate"
            inputMode="numeric"
            value={dailyRateMasked}
            onChange={(event) => setDailyRateMasked(maskMoney(event.target.value))}
          />
          <p className="text-xs text-muted-foreground">Base das regras em % da diária.</p>
        </div>

        <div className="flex flex-col gap-2" data-guide={GUIDE_ANCHORS.timeClockAdmissionDate.id}>
          <Label>Férias</Label>
          <p className="text-xs text-muted-foreground">
            Com a data de admissão, o Relatório avisa férias vencidas e a vencer. Só quem gerencia o Ponto vê.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="admission-date" className="text-xs font-normal">
                Data de admissão
              </Label>
              <Input id="admission-date" type="date" value={admissionDateKey} onChange={(event) => setAdmissionDateKey(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="vacations-settled" className="text-xs font-normal">
                Férias em dia até
              </Label>
              <Input
                id="vacations-settled"
                type="date"
                value={vacationsSettledThroughKey}
                onChange={(event) => setVacationsSettledThroughKey(event.target.value)}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            &quot;Férias em dia até&quot;: use se as férias até essa data foram dadas fora do sistema.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Jornada normal (horas por dia)</Label>
          <p className="text-xs text-muted-foreground">O que passar disso conta como hora extra. Use 00:00 para folga.</p>
          <div className="grid grid-cols-2 gap-2">
            {WEEKDAY_ORDER.map((weekday) => (
              <label key={weekday} className="flex items-center justify-between gap-2 rounded-full bg-muted/50 py-1 pr-1 pl-4 text-sm">
                {WEEKDAY_LABELS[weekday]}
                <Input
                  type="time"
                  className="h-8 w-24 rounded-full bg-background"
                  value={journeyClocks[weekday] ?? "00:00"}
                  onChange={(event) =>
                    setJourneyClocks((current) => current.map((clock, index) => (index === weekday ? event.target.value : clock)))
                  }
                />
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2" data-guide={GUIDE_ANCHORS.timeClockRules.id}>
          <div className="flex items-center justify-between gap-2">
            <Label>Regras de adicional</Label>
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={() => setRuleDialog({ open: true, rule: null })}
              disabled={!member.profile}
            >
              <Plus className="size-4" /> Nova regra
            </Button>
          </div>
          {!member.profile && <p className="text-xs text-muted-foreground">Salve a diária e a jornada antes de criar regras.</p>}
          {member.rules.length === 0 ? (
            <p className="rounded-[18px] border border-dashed p-4 text-center text-sm text-muted-foreground">
              Sem regras: horas extras aparecem no relatório, mas sem valor.
            </p>
          ) : (
            member.rules.map((rule) => (
              <div key={rule.id} className="flex items-center gap-2 rounded-[18px] border p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{rule.name}</p>
                  <p className="text-xs text-muted-foreground">{describeRule(rule)}</p>
                </div>
                <Button size="icon" variant="ghost" className="size-9 rounded-full" aria-label="Editar regra" onClick={() => setRuleDialog({ open: true, rule })}>
                  <Pencil className="size-4" />
                </Button>
                <Button size="icon" variant="ghost" className="size-9 rounded-full text-destructive" aria-label="Excluir regra" onClick={() => handleDeleteRule(rule.id)}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))
          )}
        </div>
      </div>

      <RuleFormDialog
        open={ruleDialog.open}
        onOpenChange={(open) => setRuleDialog((current) => ({ ...current, open }))}
        memberId={member.id}
        memberCargo={member.cargo}
        rule={ruleDialog.rule}
      />
    </TimeClockSheet>
  );
}
