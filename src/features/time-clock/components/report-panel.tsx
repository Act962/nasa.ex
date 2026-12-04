"use client";

import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, FileDown, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Spinner } from "@/components/ui/spinner";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { formatCentsToMoney } from "@/utils/mask-money";
import { useTimeClockReport } from "../hooks/use-time-clock";
import { buildReportCsv } from "../lib/report-csv";
import { formatDurationMinutes } from "../lib/zoned-time";

// Relatório do mês (spec 0164, RF-12): por colaborador, horas e valor de cada regra.

type ReportMember = NonNullable<ReturnType<typeof useTimeClockReport>["data"]>["members"][number];

const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function shiftMonth(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
}

function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" });
}

function formatDayLabel(dateKey: string, weekday: number): string {
  return `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)} ${WEEKDAY_SHORT[weekday]}`;
}

function formatClock(isoInstant: string, timeZone: string): string {
  return new Date(isoInstant).toLocaleTimeString("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

function downloadCsv(fileName: string, csv: string) {
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character] ?? character);
}

function printReport(monthLabel: string, members: ReportMember[]) {
  const rows = members
    .map(
      (member) => `<tr>
        <td>${escapeHtml(member.name)}${member.isFormerMember ? " (saiu)" : ""}<br><small>${escapeHtml(member.cargo ?? "")}</small></td>
        <td>${member.summary.daysWorked}</td>
        <td>${formatDurationMinutes(member.summary.normalMinutes)}</td>
        <td>${formatDurationMinutes(member.summary.extraMinutes)}</td>
        <td>${member.summary.ruleLines.map((line) => `${escapeHtml(line.ruleName)}: ${formatDurationMinutes(line.minutes)} = ${formatCentsToMoney(line.valueCents)}`).join("<br>")}</td>
        <td><strong>${formatCentsToMoney(member.summary.extraValueCents)}</strong></td>
      </tr>`,
    )
    .join("");
  const printWindow = window.open("", "_blank");
  if (!printWindow) return;
  printWindow.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ponto — ${escapeHtml(monthLabel)}</title>
    <style>body{font-family:system-ui,sans-serif;padding:24px;color:#111}h1{font-size:18px}table{width:100%;border-collapse:collapse;font-size:12px}
    th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}small{color:#666}p{font-size:11px;color:#666}</style></head>
    <body><h1>Relatório do ponto — ${escapeHtml(monthLabel)}</h1>
    <table><thead><tr><th>Colaborador</th><th>Dias</th><th>Horas normais</th><th>Horas extras</th><th>Por regra</th><th>Valor extra</th></tr></thead><tbody>${rows}</tbody></table>
    <p>Controle interno da empresa. Valores calculados pelas regras de cada colaborador.</p></body></html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

function MemberReportCard({ member }: { member: ReportMember }) {
  const hasWarnings = member.summary.incompleteDays > 0 || member.summary.unvaluedExtraMinutes > 0 || member.locationIssues > 0;
  return (
    <Collapsible className="rounded-[20px] border bg-card">
      <CollapsibleTrigger className="flex w-full items-center gap-3 p-4 text-left">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            {member.name}
            {member.isFormerMember && <span className="ml-2 text-xs font-normal text-muted-foreground">(saiu da empresa)</span>}
          </p>
          <p className="text-xs text-muted-foreground">
            {member.summary.daysWorked} dia(s) · {formatDurationMinutes(member.summary.normalMinutes)} normais ·{" "}
            {formatDurationMinutes(member.summary.extraMinutes)} extras
          </p>
        </div>
        {hasWarnings && <AlertTriangle className="size-4 shrink-0 text-warning" aria-label="Há avisos" />}
        <span className="shrink-0 text-right font-bold tabular-nums">{formatCentsToMoney(member.summary.extraValueCents)}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-3 border-t px-4 py-3 text-sm">
        {member.summary.ruleLines.length > 0 && (
          <div className="flex flex-col gap-1">
            {member.summary.ruleLines.map((line) => (
              <p key={line.ruleId} className="flex justify-between gap-2">
                <span className="min-w-0 truncate">
                  {line.ruleName} · {formatDurationMinutes(line.minutes)}
                </span>
                <span className="shrink-0 tabular-nums">{formatCentsToMoney(line.valueCents)}</span>
              </p>
            ))}
          </div>
        )}
        {hasWarnings && (
          <ul className="flex flex-col gap-1 rounded-[14px] bg-warning/10 p-3 text-xs text-warning">
            {member.summary.incompleteDays > 0 && <li>{member.summary.incompleteDays} dia(s) com marcação faltando.</li>}
            {member.summary.unvaluedExtraMinutes > 0 && (
              <li>{formatDurationMinutes(member.summary.unvaluedExtraMinutes)} de hora extra sem regra (sem valor).</li>
            )}
            {member.locationIssues > 0 && <li>{member.locationIssues} marcação(ões) sem localização ou imprecisa(s).</li>}
          </ul>
        )}
        <div className="flex flex-col divide-y">
          {member.days.map((day) => (
            <div key={day.dateKey} className="flex items-center justify-between gap-2 py-1.5 text-xs">
              <span className="w-20 shrink-0 font-medium">
                {formatDayLabel(day.dateKey, day.weekday)}
                {day.isHoliday && <span className="ml-1 text-warning">feriado</span>}
              </span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {day.pairs
                  .map((pair) => `${formatClock(pair.entryAt, member.timeZone)}–${pair.exitAt ? formatClock(pair.exitAt, member.timeZone) : "?"}`)
                  .join("  ")}
              </span>
              <span className="shrink-0 tabular-nums">
                {formatDurationMinutes(day.workedMinutes)}
                {day.extraMinutes > 0 && <span className="text-primary"> +{formatDurationMinutes(day.extraMinutes)}</span>}
              </span>
            </div>
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function ReportPanel({ currentMonthKey }: { currentMonthKey: string }) {
  const [monthKey, setMonthKey] = useState(currentMonthKey);
  const { data, isLoading } = useTimeClockReport(monthKey);
  const members = data?.members ?? [];
  const monthLabel = formatMonthLabel(monthKey);
  const totalExtraCents = members.reduce((sum, member) => sum + member.summary.extraValueCents, 0);
  const totalExtraMinutes = members.reduce((sum, member) => sum + member.summary.extraMinutes, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button size="icon" variant="outline" className="size-9 rounded-full" aria-label="Mês anterior" onClick={() => setMonthKey(shiftMonth(monthKey, -1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-36 text-center text-sm font-semibold capitalize">{monthLabel}</span>
          <Button size="icon" variant="outline" className="size-9 rounded-full" aria-label="Próximo mês" onClick={() => setMonthKey(shiftMonth(monthKey, 1))}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <div className="flex gap-2" data-guide={GUIDE_ANCHORS.timeClockReportExport.id}>
          <Button
            variant="outline"
            className="rounded-full"
            disabled={members.length === 0}
            onClick={() => downloadCsv(`ponto-${monthKey}.csv`, buildReportCsv(members))}
          >
            <FileDown className="size-4" /> Planilha
          </Button>
          <Button variant="outline" className="rounded-full" disabled={members.length === 0} onClick={() => printReport(monthLabel, members)}>
            <Printer className="size-4" /> PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3">
        <div className="rounded-[18px] border bg-card p-4">
          <p className="text-[12px] text-muted-foreground">Valor dos extras</p>
          <p className="text-lg font-bold tabular-nums">{formatCentsToMoney(totalExtraCents)}</p>
        </div>
        <div className="rounded-[18px] border bg-card p-4">
          <p className="text-[12px] text-muted-foreground">Horas extras</p>
          <p className="text-lg font-bold tabular-nums">{formatDurationMinutes(totalExtraMinutes)}</p>
        </div>
        <div className="col-span-2 rounded-[18px] border bg-card p-4 md:col-span-1">
          <p className="text-[12px] text-muted-foreground">Pessoas no relatório</p>
          <p className="text-lg font-bold tabular-nums">{members.length}</p>
        </div>
      </div>

      {isLoading ? (
        <div className="grid h-40 place-items-center">
          <Spinner className="size-6" />
        </div>
      ) : members.length === 0 ? (
        <p className="rounded-[22px] border border-dashed p-8 text-center text-sm text-muted-foreground">
          Ninguém participa do ponto ainda. Configure a equipe na aba Equipe.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {members.map((member) => (
            <MemberReportCard key={member.key} member={member} />
          ))}
        </div>
      )}
    </div>
  );
}
