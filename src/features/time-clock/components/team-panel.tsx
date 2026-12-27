"use client";

import { useState } from "react";
import { CalendarClock, FileClock, Settings2, Users } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { cn } from "@/lib/utils";
import { formatCentsToMoney } from "@/utils/mask-money";
import { useTimeClockTeam } from "../hooks/use-time-clock";
import { MemberConfigSheet } from "./member-config-sheet";
import { MemberHistorySheet } from "./member-history-sheet";
import { initialsOf } from "./schedule-format";
import { MemberPunchesSheet } from "./member-punches-sheet";

// Equipe do Ponto: quem participa, diária e regras; atalho para as marcações e a ficha de cada um.

export type TeamMember = NonNullable<ReturnType<typeof useTimeClockTeam>["data"]>["members"][number];

export function TeamPanel({ currentMonthKey }: { currentMonthKey: string }) {
  const { data, isLoading } = useTimeClockTeam();
  const [configMemberId, setConfigMemberId] = useState<string | null>(null);
  const [punchesMember, setPunchesMember] = useState<{ id: string; name: string; monthKey: string } | null>(null);
  const [historyMember, setHistoryMember] = useState<{ id: string; name: string } | null>(null);

  if (isLoading) {
    return (
      <div className="grid h-40 place-items-center">
        <Spinner className="size-6" />
      </div>
    );
  }

  const members = data?.members ?? [];
  const configMember = members.find((member) => member.id === configMemberId) ?? null;
  const activeCount = members.filter((member) => member.profile?.isActive).length;

  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Users className="size-4" />
        {activeCount} de {members.length} pessoa(s) participam do ponto. Toque em uma para configurar a diária, a jornada e as regras.
      </p>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {members.map((member) => (
          <div key={member.id} className="flex flex-col gap-3 rounded-[20px] border bg-card p-4">
            <div className="flex items-center gap-3">
              <Avatar className="size-10">
                {member.image && <AvatarImage src={member.image} alt={member.name} />}
                <AvatarFallback>{initialsOf(member.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{member.name}</p>
                <p className="truncate text-xs text-muted-foreground">{member.cargo || "Sem cargo"}</p>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                  member.profile?.isActive ? "bg-success/15 text-success" : "bg-muted text-muted-foreground",
                )}
              >
                {member.profile?.isActive ? "No ponto" : "Fora do ponto"}
              </span>
            </div>
            {member.profile && (
              <p className="text-xs text-muted-foreground">
                Diária {formatCentsToMoney(member.profile.dailyRateCents)} · {member.rules.length} regra(s)
              </p>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1 rounded-full"
                onClick={() => setConfigMemberId(member.id)}
                data-guide={GUIDE_ANCHORS.timeClockConfigureMember.id}
              >
                <Settings2 className="size-4" /> Configurar
              </Button>
              <Button
                variant="outline"
                className="flex-1 rounded-full"
                onClick={() => setPunchesMember({ id: member.id, name: member.name, monthKey: currentMonthKey })}
                disabled={!member.profile}
              >
                <CalendarClock className="size-4" /> Marcações
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="size-9 shrink-0 rounded-full"
                aria-label="Ficha do colaborador"
                onClick={() => setHistoryMember({ id: member.id, name: member.name })}
                disabled={!member.profile}
                data-guide={GUIDE_ANCHORS.timeClockMemberHistory.id}
              >
                <FileClock className="size-4" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      <MemberConfigSheet member={configMember} onOpenChange={(open) => !open && setConfigMemberId(null)} />
      <MemberPunchesSheet
        key={punchesMember ? `${punchesMember.id}-${punchesMember.monthKey}` : "none"}
        member={punchesMember}
        initialMonthKey={punchesMember?.monthKey ?? currentMonthKey}
        onOpenChange={(open) => !open && setPunchesMember(null)}
      />
      <MemberHistorySheet
        member={historyMember}
        onOpenChange={(open) => !open && setHistoryMember(null)}
        onOpenMonth={(monthKey) => {
          if (!historyMember) return;
          setPunchesMember({ ...historyMember, monthKey });
          setHistoryMember(null);
        }}
      />
    </div>
  );
}
