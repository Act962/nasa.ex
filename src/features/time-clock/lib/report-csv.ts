// Planilha (CSV) do relatório do mês do Ponto (spec 0164, RF-12). Separador ";" e
// vírgula decimal para abrir certo no Excel em português.

import type { PeriodSummary } from "./compute-period";
import { formatDurationMinutes } from "./zoned-time";

export interface ReportCsvMember {
  name: string;
  cargo: string | null;
  isFormerMember: boolean;
  locationIssues: number;
  summary: PeriodSummary;
}

function toCsvCell(value: string | number): string {
  const text = String(value);
  return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function centsToDecimal(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function buildReportCsv(members: ReportCsvMember[]): string {
  const header = [
    "Colaborador",
    "Cargo",
    "Dias trabalhados",
    "Horas normais",
    "Horas extras",
    "Extras sem regra",
    "Valor dos extras (R$)",
    "Dias incompletos",
    "Marcações sem localização",
    "Detalhe por regra",
  ];
  const rows = members.map((member) => [
    member.isFormerMember ? `${member.name} (saiu da empresa)` : member.name,
    member.cargo ?? "",
    member.summary.daysWorked,
    formatDurationMinutes(member.summary.normalMinutes),
    formatDurationMinutes(member.summary.extraMinutes),
    formatDurationMinutes(member.summary.unvaluedExtraMinutes),
    centsToDecimal(member.summary.extraValueCents),
    member.summary.incompleteDays,
    member.locationIssues,
    member.summary.ruleLines
      .map((line) => `${line.ruleName}: ${formatDurationMinutes(line.minutes)} = R$ ${centsToDecimal(line.valueCents)}`)
      .join(" | "),
  ]);
  return [header, ...rows].map((row) => row.map(toCsvCell).join(";")).join("\n");
}
