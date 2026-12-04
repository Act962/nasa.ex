import { formatCentsToMoney } from "@/utils/mask-money";
import { DAY_KIND_LABELS, type DayKind, type RuleUnit, type RuleValueKind } from "./constants";
import { formatMinutesAsClock } from "./zoned-time";

// Frase da regra em linguagem simples: "Sábado · 50% da diária por hora extra".

export interface DescribableRule {
  dayKind: DayKind;
  startMinute: number | null;
  endMinute: number | null;
  unit: RuleUnit;
  valueKind: RuleValueKind;
  percentBps: number | null;
  fixedCents: number | null;
}

export function describeRuleWindow(rule: Pick<DescribableRule, "startMinute" | "endMinute">): string {
  if (rule.startMinute == null || rule.endMinute == null) return "o dia todo";
  const endLabel = rule.endMinute === 24 * 60 ? "23:59" : formatMinutesAsClock(rule.endMinute);
  return `das ${formatMinutesAsClock(rule.startMinute)} às ${endLabel}`;
}

export function describeRuleValue(rule: Pick<DescribableRule, "unit" | "valueKind" | "percentBps" | "fixedCents">): string {
  const valueLabel =
    rule.valueKind === "PERCENT_OF_DAILY"
      ? `${((rule.percentBps ?? 0) / 100).toLocaleString("pt-BR")}% da diária`
      : formatCentsToMoney(rule.fixedCents ?? 0);
  return rule.unit === "PER_HOUR" ? `${valueLabel} por hora extra` : `${valueLabel} no dia`;
}

export function describeRule(rule: DescribableRule): string {
  return `${DAY_KIND_LABELS[rule.dayKind]}, ${describeRuleWindow(rule)} · ${describeRuleValue(rule)}`;
}
