"use client";

import { useState } from "react";
import { CalendarX2, Clock4, Palmtree, ShieldAlert } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Spinner } from "@/components/ui/spinner";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { cn } from "@/lib/utils";
import { useLaborRisks } from "../hooks/use-time-clock-labor-risks";
import { isRestRisk, LABOR_RISK_TEXT, type LaborRiskCode } from "../lib/labor-risks";
import { formatDateKeyShort, initialsOf } from "./schedule-format";
import { MemberPunchesSheet } from "./member-punches-sheet";
import { TimeClockSheet } from "./time-clock-sheet";

// Quadro "Riscos trabalhistas" do Relatório (spec 0197, RF-8 e RF-10).

type RiskMember = NonNullable<ReturnType<typeof useLaborRisks>["data"]>["members"][number];
type RiskGroup = "vacation" | "rest" | "journey";

const GROUP_TITLES: Record<RiskGroup, string> = {
  vacation: "Férias",
  rest: "Folgas não dadas",
  journey: "Jornada extrapolada",
};

const LEGAL_NOTICE =
  "Alerta para conferência, não parecer jurídico. Convenção coletiva, banco de horas e escala 12x36 podem mudar estes limites.";

const VACATION_STATUS_TEXT = {
  OVERDUE: "Férias vencidas",
  DUE_SOON: "Vencem em até 60 dias",
  OK: "Em dia",
  NO_ADMISSION: "Sem data de admissão",
} as const;

function risksOfGroup(member: RiskMember, group: Exclude<RiskGroup, "vacation">) {
  return member.risks.filter((risk) => (group === "rest" ? isRestRisk(risk.code) : !isRestRisk(risk.code)));
}

function groupDatesByCode(risks: RiskMember["risks"]) {
  const datesByCode = new Map<LaborRiskCode, string[]>();
  for (const risk of risks) datesByCode.set(risk.code, [...(datesByCode.get(risk.code) ?? []), risk.dateKey]);
  return [...datesByCode.entries()];
}

export function LaborRisksPanel({ monthKey }: { monthKey: string }) {
  const { data, isLoading } = useLaborRisks(monthKey);
  const [openGroup, setOpenGroup] = useState<RiskGroup | null>(null);
  const [punchesMember, setPunchesMember] = useState<{ id: string; name: string } | null>(null);
  const members = data?.members ?? [];

  const overdueCount = members.filter((member) => member.vacation.status === "OVERDUE").length;
  const dueSoonCount = members.filter((member) => member.vacation.status === "DUE_SOON").length;
  const noAdmissionCount = members.filter((member) => member.vacation.status === "NO_ADMISSION").length;
  const restMembers = members.filter((member) => risksOfGroup(member, "rest").length > 0);
  const journeyMembers = members.filter((member) => risksOfGroup(member, "journey").length > 0);
  const countOccurrences = (group: "rest" | "journey") => members.reduce((sum, member) => sum + risksOfGroup(member, group).length, 0);

  const blocks = [
    {
      group: "vacation" as const,
      icon: Palmtree,
      value: overdueCount,
      label: overdueCount === 1 ? "pessoa com férias vencidas" : "pessoas com férias vencidas",
      detail: `${dueSoonCount} vencem em 60 dias · ${noAdmissionCount} sem admissão`,
    },
    {
      group: "rest" as const,
      icon: CalendarX2,
      value: restMembers.length,
      label: restMembers.length === 1 ? "pessoa sem folga devida" : "pessoas sem folga devida",
      detail: `${countOccurrences("rest")} ocorrência(s) no mês`,
    },
    {
      group: "journey" as const,
      icon: Clock4,
      value: journeyMembers.length,
      label: journeyMembers.length === 1 ? "pessoa acima do limite" : "pessoas acima do limite",
      detail: `${countOccurrences("journey")} ocorrência(s) no mês`,
    },
  ];

  const listedMembers =
    openGroup === "vacation"
      ? members.filter((member) => member.vacation.status !== "OK")
      : openGroup === "rest"
        ? restMembers
        : openGroup === "journey"
          ? journeyMembers
          : [];

  return (
    <div className="flex flex-col gap-2 rounded-[20px] border bg-card p-4" data-guide={GUIDE_ANCHORS.timeClockLaborRisks.id}>
      <p className="flex items-center gap-2 text-sm font-semibold">
        <ShieldAlert className="size-4 text-warning" /> Riscos trabalhistas
      </p>
      {isLoading ? (
        <div className="grid h-24 place-items-center">
          <Spinner className="size-5" />
        </div>
      ) : (
        <div className="grid gap-2 md:grid-cols-3">
          {blocks.map((block) => (
            <button
              key={block.group}
              type="button"
              onClick={() => setOpenGroup(block.group)}
              className={cn(
                "flex flex-col gap-0.5 rounded-[16px] p-3 text-left transition hover:ring-1 hover:ring-primary/40",
                block.value > 0 ? "bg-warning/10" : "bg-muted/40",
              )}
            >
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <block.icon className="size-3.5" /> {GROUP_TITLES[block.group]}
              </span>
              <span className="text-sm">
                <b className={cn("text-lg tabular-nums", block.value > 0 && "text-warning")}>{block.value}</b> {block.label}
              </span>
              <span className="text-xs text-muted-foreground">{block.detail}</span>
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{LEGAL_NOTICE}</p>

      <TimeClockSheet
        open={!!openGroup}
        onOpenChange={(open) => !open && setOpenGroup(null)}
        title={openGroup ? GROUP_TITLES[openGroup] : "Riscos"}
        description={openGroup === "vacation" ? "Situação de hoje." : "Pelas batidas do mês. Toque na pessoa para ver as marcações."}
      >
        <div className="flex flex-col gap-2">
          {listedMembers.length === 0 && (
            <p className="rounded-[18px] border border-dashed p-6 text-center text-sm text-muted-foreground">Nada para conferir aqui.</p>
          )}
          {listedMembers.map((member) => (
            <button
              key={member.memberId}
              type="button"
              onClick={() => openGroup !== "vacation" && setPunchesMember({ id: member.memberId, name: member.name })}
              className="flex flex-col gap-2 rounded-[18px] border bg-card p-3 text-left"
            >
              <span className="flex items-center gap-2">
                <Avatar className="size-8">
                  {member.image && <AvatarImage src={member.image} alt="" />}
                  <AvatarFallback className="text-xs">{initialsOf(member.name)}</AvatarFallback>
                </Avatar>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{member.name}</span>
                  {member.cargo && <span className="block text-xs text-muted-foreground">{member.cargo}</span>}
                </span>
              </span>
              {openGroup === "vacation" ? (
                <VacationDetails vacation={member.vacation} />
              ) : (
                openGroup &&
                groupDatesByCode(risksOfGroup(member, openGroup)).map(([code, dateKeys]) => (
                  <span key={code} className="text-xs">
                    <span className="text-foreground">{LABOR_RISK_TEXT[code]}</span>
                    <span className="block text-muted-foreground">{dateKeys.map((dateKey) => formatDateKeyShort(dateKey).slice(0, 5)).join(", ")}</span>
                  </span>
                ))
              )}
            </button>
          ))}
          <p className="pt-1 text-xs text-muted-foreground">{LEGAL_NOTICE}</p>
        </div>
      </TimeClockSheet>

      {punchesMember && (
        <MemberPunchesSheet
          key={`${punchesMember.id}-${monthKey}`}
          member={punchesMember}
          initialMonthKey={monthKey}
          onOpenChange={(open) => !open && setPunchesMember(null)}
        />
      )}
    </div>
  );
}

function VacationDetails({ vacation }: { vacation: RiskMember["vacation"] }) {
  if (vacation.status === "NO_ADMISSION") {
    return <span className="text-xs text-muted-foreground">Preencha a data de admissão em Equipe → Configurar.</span>;
  }
  return (
    <span className="flex flex-col gap-0.5 text-xs">
      <span className={cn("font-medium", vacation.status === "OVERDUE" ? "text-destructive" : "text-warning")}>
        {VACATION_STATUS_TEXT[vacation.status]} · {vacation.remainingDays} dia(s) a tirar
      </span>
      {vacation.openPeriods.map((period) => (
        <span key={period.acquisitionStartKey} className="text-muted-foreground">
          Período {formatDateKeyShort(period.acquisitionStartKey)} a {formatDateKeyShort(period.acquisitionEndKey)}: {period.remainingDays} dia(s), dar até{" "}
          {formatDateKeyShort(period.concessionEndKey)}
        </span>
      ))}
      {vacation.status === "OVERDUE" && (
        <span className="text-muted-foreground">Já dadas fora do sistema? Use &quot;Férias em dia até&quot; em Equipe → Configurar.</span>
      )}
    </span>
  );
}
