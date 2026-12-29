"use client";

import { useState } from "react";
import { BarChart3, CalendarDays, Fingerprint, History, Lock, Users } from "lucide-react";
import { useRegisterOrbitDock } from "@/components/orbit-dock/orbit-dock-store";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useTimeClockMe } from "../hooks/use-time-clock";
import { toLocalParts } from "../lib/zoned-time";
import { MyPunches } from "./my-punches";
import { MySchedule } from "./my-schedule";
import { PunchPanel } from "./punch-panel";
import { ReportPanel } from "./report-panel";
import { SchedulePanel } from "./schedule-panel";
import { TeamPanel } from "./team-panel";

// App Ponto (specs 0164 e 0196). Colaborador: Marcar e Minhas marcações. Gestor: também Equipe, Escala e Relatório.

type TabId = "punch" | "mine" | "team" | "schedule" | "report";

const MANAGER_TABS: TabId[] = ["team", "schedule", "report"];

const TAB_TITLES: Record<TabId, string> = {
  punch: "Marcar ponto",
  mine: "Minhas marcações",
  team: "Equipe",
  schedule: "Escala de trabalho",
  report: "Relatório do mês",
};

const TAB_SUBTITLES: Record<TabId, string> = {
  punch: "Um toque registra a entrada ou a saída, com a hora do sistema.",
  mine: "Suas marcações por dia.",
  team: "Quem participa, a diária, a jornada e as regras de hora extra de cada pessoa.",
  schedule: "Turnos e folgas de cada pessoa no mês, com os avisos da CLT.",
  report: "Horas e valores do mês por colaborador, pelas regras de cada um.",
};

/** Menu de baixo do celular, só para quem gerencia (o colaborador tem só duas seções). */
function ManagerDock({ activeTab, onSelect }: { activeTab: TabId; onSelect: (tab: TabId) => void }) {
  useRegisterOrbitDock({
    leftItems: [
      { label: "Marcar", icon: <Fingerprint />, onSelect: () => onSelect("punch"), isActive: activeTab === "punch" },
      { label: "Minhas", icon: <History />, onSelect: () => onSelect("mine"), isActive: activeTab === "mine" },
    ],
    rightItems: [
      { label: "Equipe", icon: <Users />, onSelect: () => onSelect("team"), isActive: activeTab === "team" },
      { label: "Relatório", icon: <BarChart3 />, onSelect: () => onSelect("report"), isActive: activeTab === "report" },
    ],
  });
  return null;
}

export function TimeClockPage({ initialTab }: { initialTab?: string }) {
  const { data: me, isLoading } = useTimeClockMe();
  const [activeTab, setActiveTab] = useState<TabId>(
    initialTab && initialTab in TAB_TITLES ? (initialTab as TabId) : "punch",
  );

  if (isLoading) {
    return (
      <div className="grid h-80 place-items-center">
        <Spinner className="size-8" />
      </div>
    );
  }
  if (!me) {
    return <p className="text-sm text-muted-foreground">Não foi possível abrir o Ponto. Confira com o Master se você tem acesso.</p>;
  }

  const todayKey = toLocalParts(new Date(me.serverNow), me.timeZone).dateKey;
  const currentMonthKey = todayKey.slice(0, 7);
  const visibleTab: TabId = !me.canManage && MANAGER_TABS.includes(activeTab) ? "punch" : activeTab;

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      {me.canManage && <ManagerDock activeTab={visibleTab} onSelect={setActiveTab} />}

      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
          <Fingerprint className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold tracking-tight md:text-2xl">
            <span className="md:hidden">{TAB_TITLES[visibleTab]}</span>
            <span className="max-md:hidden">Ponto</span>
          </h1>
          <p className="line-clamp-2 text-xs text-muted-foreground md:text-sm">{TAB_SUBTITLES[visibleTab]}</p>
        </div>
      </div>

      <Tabs value={visibleTab} onValueChange={(value) => setActiveTab(value as TabId)}>
        <div className="scroll-hidden-x -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList className="h-10 w-max">
            <TabsTrigger value="punch" className="gap-1.5">
              <Fingerprint className="size-4" /> Marcar
            </TabsTrigger>
            <TabsTrigger value="mine" className="gap-1.5">
              <History className="size-4" /> Minhas marcações
            </TabsTrigger>
            {me.canManage && (
              <TabsTrigger value="team" className="gap-1.5" data-guide={GUIDE_ANCHORS.timeClockTeamTab.id}>
                <Users className="size-4" /> Equipe
              </TabsTrigger>
            )}
            {me.canManage && (
              <TabsTrigger value="schedule" className="gap-1.5" data-guide={GUIDE_ANCHORS.timeClockScheduleTab.id}>
                <CalendarDays className="size-4" /> Escala
              </TabsTrigger>
            )}
            {me.canManage && (
              <TabsTrigger value="report" className="gap-1.5" data-guide={GUIDE_ANCHORS.timeClockReportTab.id}>
                <BarChart3 className="size-4" /> Relatório
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        <TabsContent value="punch" className="pt-4">
          {me.isEnrolled ? (
            <PunchPanel
              userName={me.userName}
              organizationName={me.organizationName}
              timeZone={me.timeZone}
              serverNow={me.serverNow}
              todayPunches={me.todayPunches}
            />
          ) : (
            <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-[22px] border border-dashed p-8 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-muted">
                <Lock className="size-5 text-muted-foreground" />
              </span>
              <p className="font-semibold">Seu ponto ainda não foi liberado</p>
              <p className="text-sm text-muted-foreground">
                {me.canManage
                  ? "Abra a aba Equipe e ligue \"Participa do ponto\" para você e para quem vai marcar."
                  : "Peça ao gestor para liberar seu ponto."}
              </p>
            </div>
          )}
        </TabsContent>
        <TabsContent value="mine" className="pt-4">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
            <MySchedule />
            <MyPunches timeZone={me.timeZone} />
          </div>
        </TabsContent>
        {me.canManage && (
          <TabsContent value="team" className="pt-4">
            <TeamPanel currentMonthKey={currentMonthKey} />
          </TabsContent>
        )}
        {me.canManage && (
          <TabsContent value="schedule" className="pt-4">
            <SchedulePanel currentMonthKey={currentMonthKey} todayKey={todayKey} />
          </TabsContent>
        )}
        {me.canManage && (
          <TabsContent value="report" className="pt-4">
            <ReportPanel currentMonthKey={currentMonthKey} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
