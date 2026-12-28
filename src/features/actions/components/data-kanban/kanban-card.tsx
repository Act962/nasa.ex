"use client";

import { useToggleActionDone } from "../../hooks/use-tasks";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Action } from "../../types";
import { ActionPriority } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { ViewActionModal } from "../view-action-modal";
import { CardActionsMenu } from "../card-actions-menu";
import { format, isPast, isToday, isTomorrow } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  AlignLeftIcon,
  CalendarIcon,
  CheckCircle2Icon,
  ListTodoIcon,
  PaperclipIcon,
  StarIcon,
  PinIcon,
  CircleIcon,
  UserRoundIcon,
  ClipboardListIcon, Repeat2Icon, SquareIcon, SquareCheckIcon } from "lucide-react";
import { useConstructUrl } from "@/hooks/use-construct-url";
import { useActionStore } from "../../context/use-action";
import { ActionFormsDialog } from "@/features/actions/components/action-forms-dialog";

interface Props {
  action: Action;
  isOverlay?: boolean;
}

const PRIORITY_COLOR: Record<ActionPriority, string> = {
  [ActionPriority.NONE]: "#6B7280",
  [ActionPriority.LOW]: "#22c55e",
  [ActionPriority.MEDIUM]: "#eab308",
  [ActionPriority.HIGH]: "#f97316",
  [ActionPriority.URGENT]: "#ef4444",
};

const PRIORITY_LABEL: Record<ActionPriority, string | null> = {
  [ActionPriority.NONE]: null,
  [ActionPriority.LOW]: "Baixa",
  [ActionPriority.MEDIUM]: "Média",
  [ActionPriority.HIGH]: "Alta",
  [ActionPriority.URGENT]: "Urgente",
};

function formatDueDate(date: Date) {
  const overdue = isPast(date) && !isToday(date);
  const today = isToday(date);
  const tomorrow = isTomorrow(date);
  const label = today
    ? "Hoje"
    : tomorrow
      ? "Amanhã"
      : format(date, "dd MMM", { locale: ptBR });
  return { label, overdue, today };
}

// Placeholder cover shown when card has no image
const PLACEHOLDER_BG = "bg-linear-to-br from-muted to-muted/40";

export function KanbanCard({ action, isOverlay }: Props) {
  const [open, setOpen] = useState(false);
  const [formsDialogOpen, setFormsDialogOpen] = useState(false);
  const coverUrl = useConstructUrl((action as any).coverImage || "");

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: action.id,
    data: { type: "Action", action },
  });

  const style = { transition, transform: CSS.Translate.toString(transform) };

  const hasCover = !!(action as any).coverImage && coverUrl;
  const priorityLabel = PRIORITY_LABEL[action.priority];
  const priorityColor = PRIORITY_COLOR[action.priority];
  const doneSubActions = action.subActions.filter((s) => s.isDone).length;
  const totalSubActions = action.subActions.length;
  const tags = action.tags ? action.tags : [];
  const attachments = ((action as any).attachments ?? []) as any[];
  const hasDescription = !!action.description;
  const dueDateInfo = action.dueDate ? formatDueDate(action.dueDate) : null;

  const { isSelected, toggleAction } = useActionStore();
  const selected = isSelected(action.id);
  const toggleDone = useToggleActionDone();

  return (
    <>
      <div
        ref={setNodeRef}
        style={style}
        {...attributes}
        {...listeners}
        onClick={() => setOpen(true)}
        className={cn(
          "rounded-[14px] mb-2.5 cursor-grab active:cursor-grabbing overflow-hidden",
          "border border-border/50 shadow-sm hover:shadow-md transition-all duration-200",
          "bg-card group/card",
          action.isDone && "opacity-60",
          selected && "ring-0.5 ring-foreground/10 border-foreground/10",
          // isDragging && "opacity-60",
          isDragging && "opacity-50",
        )}
      >
        {/* ── COVER IMAGE ─────────────────────────────────── */}
        {hasCover && (
          <div
            className={cn(
              "relative w-full h-28 overflow-hidden",
              !hasCover && PLACEHOLDER_BG,
            )}
          >
            {hasCover ? (
              <img
                src={coverUrl}
                alt="Capa"
                className="w-full h-full object-cover"
                draggable={false}
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center opacity-20">
                <AlignLeftIcon className="size-8 text-foreground" />
              </div>
            )}

            {/* 3-dot menu – top right */}
            <div
              className="absolute top-2 right-2 opacity-0 group-hover/card:opacity-100 transition-opacity"
              onClick={(e) => e.stopPropagation()}
            >
              <CardActionsMenu
                actionId={action.id}
                workspaceId={action.workspaceId}
                isFavorited={(action as any).isFavorited}
                isFavoritedByMe={(action as any).isFavoritedByMe}
                isArchived={(action as any).isArchived}
                className="size-7 bg-black/40 hover:bg-black/60 text-white rounded-full backdrop-blur-sm"
              />
            </div>

            {/* Favorite indicators: pin (global, visible to all) + star (personal) */}
            {((action as any).isFavorited || (action as any).isFavoritedByMe) && (
              <div className="absolute top-2 left-2 flex items-center gap-1">
                {(action as any).isFavorited && (
                  <PinIcon
                    className="size-4 fill-info text-info drop-shadow"
                    aria-label="Fixado para o workspace"
                  />
                )}
                {(action as any).isFavoritedByMe && (
                  <StarIcon
                    className="size-4 fill-warning text-warning drop-shadow"
                    aria-label="Seu favorito"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* ── CONTENT AREA ────────────────────────────────── */}
        <div className="px-3 pt-2.5 pb-3 space-y-2">
          {/* Status row: priority pill + done badge */}
          <div className="flex items-center gap-2">
            {priorityLabel && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                style={{
                  backgroundColor: priorityColor + "22",
                  color: priorityColor,
                }}
              >
                <span
                  className="size-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: priorityColor }}
                />
                {priorityLabel}
              </span>
            )}
            {action.isDone && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-success/15 text-success dark:text-success">
                <CheckCircle2Icon className="size-3" />
                Concluído
              </span>
            )}
            {/* Tags */}
            {tags &&
              tags.slice(0, 2).map(({ tag }) => (
                <span
                  key={tag.id}
                  className="inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-medium truncate max-w-[80px]"
                  style={{
                    backgroundColor: tag.color + "22",
                    color: tag.color,
                  }}
                >
                  {tag.name}
                </span>
              ))}
          </div>

          {/* Title */}
          <div className="relative flex items-start gap-2">
            {!isOverlay && (
              <button
                type="button"
                aria-label={action.isDone ? "Reabrir ação" : "Concluir ação"}
                title={action.isDone ? "Reabrir" : "Concluir"}
                className="mt-0.5 shrink-0 cursor-pointer text-muted-foreground transition-colors hover:text-success"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleDone.mutate({ actionId: action.id, isDone: !action.isDone });
                }}
              >
                {action.isDone ? (
                  <CheckCircle2Icon className="size-4 fill-success text-background" />
                ) : (
                  <CircleIcon className="size-4" />
                )}
              </button>
            )}
            <p
              className={cn(
                "text-sm font-semibold leading-snug line-clamp-2 pr-5",
                action.isDone && "line-through text-muted-foreground",
              )}
            >
              {action.title}
            </p>
            {!isOverlay && (
              <button
                type="button"
                aria-label={selected ? "Tirar da seleção" : "Selecionar para ações em lote"}
                title="Selecionar"
                className={cn(
                  "absolute right-0 top-0.5 cursor-pointer transition-opacity",
                  selected ? "opacity-100" : "opacity-0 group-hover/card:opacity-100",
                )}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleAction(action.id);
                }}
              >
                {selected ? (
                  <SquareCheckIcon className="size-4 text-primary" />
                ) : (
                  <SquareIcon className="size-4 text-muted-foreground" />
                )}
              </button>
            )}
          </div>

          {/* Vínculo com o lead (1:N). Selo puramente visual — sem handlers
              próprios, herda o drag/click do card, então não interfere no DnD. */}
          {action.lead && (
            <div className="flex">
              <span
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-info/15 bg-info/10 px-2 py-0.5 text-[10px] font-medium text-info dark:text-info"
                title={`Lead: ${action.lead.name}`}
              >
                <UserRoundIcon className="size-3 shrink-0" />
                <span className="truncate">{action.lead.name}</span>
              </span>
            </div>
          )}

          {/* Footer row: metadata + avatars */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            {/* Left: icons */}
            <div className="flex items-center gap-2.5 text-muted-foreground">
              {hasDescription && (
                <AlignLeftIcon className="size-3.5 shrink-0" />
              )}

              {attachments.length > 0 && (
                <span className="flex items-center gap-0.5 text-[11px]">
                  <PaperclipIcon className="size-3.5 shrink-0" />
                  {attachments.length}
                </span>
              )}

              {totalSubActions > 0 && (
                <span
                  className={cn(
                    "flex items-center gap-0.5 text-[11px]",
                    doneSubActions === totalSubActions && "text-success",
                  )}
                >
                  <ListTodoIcon className="size-3.5 shrink-0" />
                  {doneSubActions}/{totalSubActions}
                </span>
              )}

              {action.recurrence && (
                <Repeat2Icon aria-label="Ação que se repete" className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              {dueDateInfo && (
                <span
                  className={cn(
                    "flex items-center gap-0.5 text-[11px]",
                    dueDateInfo.overdue && "text-destructive font-medium",
                    dueDateInfo.today && "text-warning font-medium",
                  )}
                >
                  <CalendarIcon className="size-3.5 shrink-0" />
                  <span className="capitalize">{dueDateInfo.label}</span>
                </span>
              )}

              {/* Abre os formulários DESTA tarefa (spec 0002) — antes abria o
                  dialog do lead, que mostrava o histórico inteiro do contato e
                  confundia o usuário. Também aparece quando a pauta foi
                  anexada à mão, sem a tarefa ter sido gerada por formulário.
                  stopPropagation evita disparar drag (MouseSensor) ou o modal. */}
              {(action.formResponseId || (action._count?.forms ?? 0) > 0) && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    setFormsDialogOpen(true);
                  }}
                  onMouseDown={(event) => event.stopPropagation()}
                  onPointerDown={(event) => event.stopPropagation()}
                  className="flex items-center transition-colors hover:text-foreground"
                  title={
                    action.formResponse?.form?.name
                      ? `Criado pelo formulário: ${action.formResponse.form.name} — ver formulários da tarefa`
                      : "Formulários desta tarefa"
                  }
                >
                  <ClipboardListIcon className="size-3.5 shrink-0" />
                </button>
              )}
            </div>

            {/* Right: participant avatars */}
            {action.participants.length > 0 && (
              <div className="flex -space-x-1.5 shrink-0">
                {action.participants.slice(0, 3).map((p) => (
                  <Avatar
                    className="size-5 ring-1 ring-background"
                    key={p.user.id}
                  >
                    <AvatarImage src={p.user.image || ""} alt={p.user.name} />
                    <AvatarFallback className="text-[8px] font-bold">
                      {p.user.name[0].toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                ))}
                {action.participants.length > 3 && (
                  <Avatar className="size-5 ring-1 ring-background">
                    <AvatarFallback className="text-[8px] font-bold">
                      +{action.participants.length - 3}
                    </AvatarFallback>
                  </Avatar>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {open && (
        <ViewActionModal
          actionId={action.id}
          open={open}
          onOpenChange={setOpen}
        />
      )}

      {formsDialogOpen && (
        <ActionFormsDialog
          actionId={action.id}
          open={formsDialogOpen}
          onOpenChange={setFormsDialogOpen}
        />
      )}
    </>
  );
}
