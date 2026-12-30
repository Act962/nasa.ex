"use client";

import Link from "next/link";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToVerticalAxis, restrictToParentElement } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowUpRight,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GripVerticalIcon,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";

// Lateral da Agenda (spec 0184, RF-8): as agendas que viram colunas, na ordem arrastada pela pessoa.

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
  onToggleAgenda: (agendaId: string) => void;
  onCreateAgenda: () => void;
  onCopyLink: (agenda: AgendaSidebarAgenda) => void;
  publicUrl: (agenda: AgendaSidebarAgenda) => string;
  onDuplicate: (agendaId: string) => void;
  onToggleActive: (agenda: AgendaSidebarAgenda) => void;
  onAskDelete: (agendaId: string) => void;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onReorder: (agendaIds: string[]) => void;
}

export function AgendaSidebar({
  agendas,
  colorMap,
  hiddenAgendaIds,
  countsByAgenda,
  onToggleAgenda,
  onCreateAgenda,
  onCopyLink,
  publicUrl,
  onDuplicate,
  onToggleActive,
  onAskDelete,
  isOpen,
  onOpenChange,
  onReorder,
}: AgendaSidebarProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = agendas.map((agenda) => agenda.id);
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  if (!isOpen) {
    return (
      <aside className="flex min-h-0 shrink-0 max-lg:hidden">
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          title="Mostrar agendas"
          aria-label="Mostrar agendas"
          className="flex w-9 flex-col items-center gap-3 rounded-xl border bg-card/40 py-3 text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <ChevronRightIcon className="size-4" />
          <span className="text-[11px] font-semibold uppercase tracking-wide [writing-mode:vertical-rl]">Agendas</span>
        </button>
      </aside>
    );
  }

  return (
    <aside className="relative flex min-h-0 w-[264px] shrink-0 flex-col gap-3 animate-in fade-in slide-in-from-left-2 duration-200 max-lg:hidden">
      <button
        type="button"
        onClick={() => onOpenChange(false)}
        title="Recolher agendas"
        aria-label="Recolher agendas"
        className="absolute -right-3 top-1/2 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition hover:text-foreground"
      >
        <ChevronLeftIcon className="size-3.5" />
      </button>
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
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
          <SortableContext items={agendas.map((agenda) => agenda.id)} strategy={verticalListSortingStrategy}>
          <ul className="-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pr-0.5">
            {agendas.map((agenda, index) => {
              const color = colorMap[agenda.id];
              const isVisible = !hiddenAgendaIds.has(agenda.id);
              const count = countsByAgenda.get(agenda.id) ?? 0;
              return (
                <SortableAgendaRow key={agenda.id} id={agenda.id} name={agenda.name}>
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
                </SortableAgendaRow>
              );
            })}
          </ul>
          </SortableContext>
          </DndContext>
        )}
        <p className="mt-2 shrink-0 border-t pt-2 text-[11px] text-muted-foreground">Cada agenda marcada vira uma coluna no dia. Arraste pela alça para mudar a ordem.</p>
      </div>
    </aside>
  );
}

function SortableAgendaRow({ id, name, children }: { id: string; name: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "group relative flex items-center gap-0.5 rounded-lg pr-1 hover:bg-muted/60",
        isDragging && "z-10 scale-[1.02] bg-background shadow-lg ring-1 ring-border",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Arrastar ${name} para mudar a ordem`}
        title="Arraste para mudar a ordem"
        className="flex h-8 w-4 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground/50 transition hover:text-foreground active:cursor-grabbing"
      >
        <GripVerticalIcon className="size-3.5" />
      </button>
      {children}
    </li>
  );
}
