"use client";

import Link from "next/link";
import dayjs, { type Dayjs } from "dayjs";
import { ptBR } from "date-fns/locale";
import {
  ArrowUpRight,
  CheckIcon,
  CopyIcon,
  EditIcon,
  EllipsisIcon,
  LinkIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";

// Lateral da Agenda (spec 0184, RF-8): calendário pequeno e as agendas que viram colunas.

export interface AgendaSidebarAgenda {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  slotDuration: number;
  specialty: string | null;
  unit: string | null;
  responsibles: { userId: string; user: { name: string } }[];
}

export function describeAgenda(agenda: AgendaSidebarAgenda): string {
  if (!agenda.isActive) return "Pausada · link desligado";
  const names = agenda.responsibles.map((responsible) => responsible.user.name.split(" ")[0]).filter(Boolean);
  if (names.length > 0) return names.join(", ");
  return [agenda.specialty, agenda.unit].filter(Boolean).join(" · ") || `${agenda.slotDuration} min por horário`;
}

interface AgendaSidebarProps {
  agendas: AgendaSidebarAgenda[];
  colorMap: Record<string, string>;
  hiddenAgendaIds: Set<string>;
  countsByAgenda: Map<string, number>;
  date: Dayjs;
  onDateChange: (date: Dayjs) => void;
  onToggleAgenda: (agendaId: string) => void;
  onCreateAgenda: () => void;
  onCopyLink: (agenda: AgendaSidebarAgenda) => void;
  publicUrl: (agenda: AgendaSidebarAgenda) => string;
  onDuplicate: (agendaId: string) => void;
  onToggleActive: (agenda: AgendaSidebarAgenda) => void;
  onAskDelete: (agendaId: string) => void;
}

export function AgendaSidebar({
  agendas,
  colorMap,
  hiddenAgendaIds,
  countsByAgenda,
  date,
  onDateChange,
  onToggleAgenda,
  onCreateAgenda,
  onCopyLink,
  publicUrl,
  onDuplicate,
  onToggleActive,
  onAskDelete,
}: AgendaSidebarProps) {
  return (
    <aside className="flex min-h-0 w-[264px] shrink-0 flex-col gap-3 max-lg:hidden">
      <div className="shrink-0 rounded-xl border bg-card/40">
        <Calendar
          mode="single"
          locale={ptBR}
          selected={date.toDate()}
          month={date.toDate()}
          onMonthChange={(month) => onDateChange(dayjs(month).date(Math.min(date.date(), dayjs(month).daysInMonth())))}
          onSelect={(selected) => selected && onDateChange(dayjs(selected))}
          className="mx-auto bg-transparent p-2 [--cell-size:--spacing(7)]"
        />
      </div>

      <div className="flex min-h-[180px] flex-1 flex-col overflow-hidden rounded-xl border bg-card/40 p-3">
        <div className="mb-2 flex shrink-0 items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Agendas</h2>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={onCreateAgenda}
            data-guide={GUIDE_ANCHORS.agendaNewButton.id}
          >
            <PlusIcon className="size-3.5" />
            Nova
          </Button>
        </div>

        {agendas.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">Nenhuma agenda ainda.</p>
        ) : (
          <ul className="-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pr-0.5">
            {agendas.map((agenda, index) => {
              const color = colorMap[agenda.id];
              const isVisible = !hiddenAgendaIds.has(agenda.id);
              const count = countsByAgenda.get(agenda.id) ?? 0;
              return (
                <li key={agenda.id} className="group flex items-center gap-1 rounded-lg pr-1 hover:bg-muted/60">
                  <button
                    type="button"
                    onClick={() => onToggleAgenda(agenda.id)}
                    aria-pressed={isVisible}
                    title={isVisible ? "Esconder da grade" : "Mostrar na grade"}
                    className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-1.5 text-left"
                  >
                    <span
                      className="flex size-4 shrink-0 items-center justify-center rounded-[5px] border-2"
                      style={{ borderColor: color, backgroundColor: isVisible ? color : "transparent" }}
                    >
                      {isVisible && <CheckIcon className="size-3 text-white" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-sm", !agenda.isActive && "text-muted-foreground")}>
                        {agenda.name}
                      </span>
                      <span className="block truncate text-[11px] text-muted-foreground">{describeAgenda(agenda)}</span>
                    </span>
                    {count > 0 && (
                      <span className="shrink-0 rounded-full bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground group-hover:hidden">
                        {count}
                      </span>
                    )}
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7 shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => onCopyLink(agenda)}
                    title="Copiar link de agendamento"
                    data-guide={index === 0 ? GUIDE_ANCHORS.agendaCopyLinkButton.id : undefined}
                  >
                    <LinkIcon className="size-3.5" />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                        aria-label={`Mais ações de ${agenda.name}`}
                      >
                        <EllipsisIcon className="size-3.5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52">
                      <DropdownMenuItem onSelect={() => window.open(publicUrl(agenda), "_blank")}>
                        <ArrowUpRight /> Abrir página pública
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href={`/agendas/${agenda.id}`}>
                          <EditIcon /> Editar
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => onDuplicate(agenda.id)}>
                        <CopyIcon /> Duplicar
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => onToggleActive(agenda)}>
                        {agenda.isActive ? <PauseIcon /> : <PlayIcon />}
                        {agenda.isActive ? "Pausar link" : "Reativar link"}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => onAskDelete(agenda.id)}>
                        <TrashIcon /> Excluir
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 shrink-0 border-t pt-2 text-[11px] text-muted-foreground">Cada agenda marcada vira uma coluna no dia.</p>
      </div>
    </aside>
  );
}
