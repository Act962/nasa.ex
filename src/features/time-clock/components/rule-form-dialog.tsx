"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { maskMoney, unmaskMoney } from "@/utils/mask-money";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { emitTourResult } from "@/features/tour/store";
import { useSaveTimeClockRule } from "../hooks/use-time-clock";
import {
  DAY_KIND_LABELS,
  DAY_KINDS,
  RULE_UNIT_LABELS,
  RULE_VALUE_KIND_LABELS,
  type DayKind,
  type RuleUnit,
  type RuleValueKind,
} from "../lib/constants";
import { describeRuleValue, type DescribableRule } from "../lib/describe-rule";
import { formatMinutesAsClock } from "../lib/zoned-time";

// Criar ou editar uma regra de adicional (spec 0164, RF-8 e RF-9).

export interface EditableRule extends DescribableRule {
  id: string;
  name: string;
}

interface RuleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memberId: string;
  memberCargo: string | null;
  rule: EditableRule | null;
}

function PillSelector<TValue extends string>({
  value,
  options,
  onChange,
}: {
  value: TValue;
  options: { value: TValue; label: string }[];
  onChange: (value: TValue) => void;
}) {
  return (
    <div className="flex rounded-full bg-muted p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            "h-9 flex-1 rounded-full px-3 text-sm font-medium transition-colors",
            value === option.value ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function RuleFormDialog({ open, onOpenChange, ...formProps }: RuleFormDialogProps) {
  // O corpo só existe com a janela aberta: cada abertura começa com os valores da regra.
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[24px] sm:max-w-md">
        <RuleFormBody onClose={() => onOpenChange(false)} {...formProps} />
      </DialogContent>
    </Dialog>
  );
}

function RuleFormBody({
  onClose,
  memberId,
  memberCargo,
  rule,
}: Omit<RuleFormDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const saveRule = useSaveTimeClockRule();
  const hasRuleWindow = rule?.startMinute != null && rule?.endMinute != null;
  const [name, setName] = useState(rule?.name ?? "");
  const [dayKind, setDayKind] = useState<DayKind>(rule?.dayKind ?? "SATURDAY");
  const [hasWindow, setHasWindow] = useState(hasRuleWindow);
  const [startClock, setStartClock] = useState(
    hasRuleWindow && rule?.startMinute != null ? formatMinutesAsClock(rule.startMinute) : "18:00",
  );
  const [endClock, setEndClock] = useState(
    hasRuleWindow && rule?.endMinute != null && rule.endMinute !== 24 * 60 ? formatMinutesAsClock(rule.endMinute) : "23:59",
  );
  const [unit, setUnit] = useState<RuleUnit>(rule?.unit ?? "PER_HOUR");
  const [valueKind, setValueKind] = useState<RuleValueKind>(rule?.valueKind ?? "PERCENT_OF_DAILY");
  const [percentText, setPercentText] = useState(rule?.percentBps != null ? String(rule.percentBps / 100) : "50");
  const [fixedMasked, setFixedMasked] = useState(maskMoney(rule?.fixedCents ?? 0));
  const [shouldApplyToCargo, setShouldApplyToCargo] = useState(false);

  const percent = Number(percentText.replace(",", "."));
  const fixedCents = unmaskMoney(fixedMasked);
  const previewLabel = describeRuleValue({
    unit,
    valueKind,
    percentBps: Number.isFinite(percent) ? Math.round(percent * 100) : 0,
    fixedCents,
  });

  const handleSave = () => {
    if (valueKind === "PERCENT_OF_DAILY" && !(percent > 0)) {
      toast.error("Informe um percentual maior que zero.");
      return;
    }
    saveRule.mutate(
      {
        id: rule?.id,
        memberId,
        name: name.trim() || `${DAY_KIND_LABELS[dayKind]} — ${previewLabel}`,
        dayKind,
        startClock: hasWindow ? startClock : null,
        endClock: hasWindow ? endClock : null,
        unit,
        valueKind,
        percent: valueKind === "PERCENT_OF_DAILY" ? percent : null,
        fixedCents: valueKind === "FIXED" ? fixedCents : null,
        applyToCargo: shouldApplyToCargo,
      },
      {
        onSuccess: ({ copiedCount }) => {
          toast.success(copiedCount > 0 ? `Regra salva e copiada para mais ${copiedCount} pessoa(s).` : "Regra salva.");
          emitTourResult({ kind: GUIDE_RESULT_KINDS.timeClockRuleSaved });
          onClose();
        },
        onError: (error) => toast.error(error.message || "Não foi possível salvar a regra."),
      },
    );
  };

  return (
    <>
        <DialogHeader>
          <DialogTitle>{rule ? "Editar regra" : "Nova regra de adicional"}</DialogTitle>
          <DialogDescription>Quanto esta pessoa recebe a mais quando trabalha além da jornada.</DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60dvh] flex-col gap-4 overflow-y-auto pr-1">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rule-name">Nome (opcional)</Label>
            <Input id="rule-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Hora extra de sábado" />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Dia</Label>
            <Select value={dayKind} onValueChange={(value) => setDayKind(value as DayKind)}>
              <SelectTrigger className="w-full rounded-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DAY_KINDS.map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {kind === "HOLIDAY" ? "Feriado nacional" : DAY_KIND_LABELS[kind]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Só numa faixa de horário</span>
              <Switch checked={hasWindow} onCheckedChange={setHasWindow} />
            </label>
            {hasWindow && (
              <div className="grid grid-cols-2 gap-2">
                <Input type="time" value={startClock} onChange={(event) => setStartClock(event.target.value)} aria-label="Início" />
                <Input type="time" value={endClock} onChange={(event) => setEndClock(event.target.value)} aria-label="Fim" />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label>Como paga</Label>
            <PillSelector
              value={unit}
              onChange={setUnit}
              options={[
                { value: "PER_HOUR", label: RULE_UNIT_LABELS.PER_HOUR },
                { value: "PER_DAY", label: RULE_UNIT_LABELS.PER_DAY },
              ]}
            />
            <PillSelector
              value={valueKind}
              onChange={setValueKind}
              options={[
                { value: "PERCENT_OF_DAILY", label: RULE_VALUE_KIND_LABELS.PERCENT_OF_DAILY },
                { value: "FIXED", label: RULE_VALUE_KIND_LABELS.FIXED },
              ]}
            />
            {valueKind === "PERCENT_OF_DAILY" ? (
              <div className="relative">
                <Input inputMode="decimal" value={percentText} onChange={(event) => setPercentText(event.target.value)} className="pr-8" />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
              </div>
            ) : (
              <Input inputMode="numeric" value={fixedMasked} onChange={(event) => setFixedMasked(maskMoney(event.target.value))} />
            )}
            <p className="text-xs text-muted-foreground">
              Fica assim: <strong>{previewLabel}</strong>
              {unit === "PER_HOUR" && valueKind === "PERCENT_OF_DAILY" && " (a hora é a diária dividida pela jornada do dia)"}.
            </p>
          </div>

          {memberCargo?.trim() && (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={shouldApplyToCargo} onCheckedChange={(checked) => setShouldApplyToCargo(checked === true)} />
              <span>
                Copiar também para todos com o cargo <strong>{memberCargo}</strong> que participam do ponto
              </span>
            </label>
          )}
        </div>

        <DialogFooter>
          <Button className="h-11 w-full rounded-full" onClick={handleSave} disabled={saveRule.isPending}>
            {saveRule.isPending && <Spinner className="size-4" isOnBrandColor />}
            Salvar regra
          </Button>
        </DialogFooter>
    </>
  );
}
