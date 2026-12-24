"use client";

import dayjs from "dayjs";
import { ChevronRightIcon, ClipboardListIcon, EyeIcon, MessageCircleIcon, NotebookTextIcon, PaperclipIcon } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { SubActionSteps, stepsProgress } from "@/features/actions/components/sub-actions/sub-action-steps";
import { cn } from "@/lib/utils";
import type { useLeadClientPanel } from "../hooks/use-lead-client-panel";
import { useToggleClientJourneyItem } from "../hooks/use-lead-client-panel";
import { ClientJourneyItemEditor } from "./client-journey-item-editor";
import { ClientJourneyItemAttachButton, ClientJourneyItemFileList } from "./client-journey-item-files";

// Um item do checklist na ficha do cliente: linha com o resumo, que abre para a observação e os subitens (spec 0193, RF-27).

type Journey = NonNullable<NonNullable<ReturnType<typeof useLeadClientPanel>["panel"]>["journey"]>;
export type ClientPanelItemData = Journey["groups"][number]["subActions"][number];

export const hasItemDetails = (item: ClientPanelItemData) => !!item.description?.trim() || item.steps.length > 0 || item.files.length > 0;

interface ClientPanelItemProps {
  leadId: string;
  item: ClientPanelItemData;
  isOpen: boolean;
  canEdit: boolean;
  members: Journey["members"];
  onToggleOpen: () => void;
}

export function ClientPanelItem({ leadId, item, isOpen, canEdit, members, onToggleOpen }: ClientPanelItemProps) {
  const toggleItem = useToggleClientJourneyItem();
  const isOverdue = !item.isDone && item.finishDate && dayjs(item.finishDate).isBefore(dayjs());
  const progress = stepsProgress(item.steps);

  return (
    <li className={cn("rounded-xl border transition-colors", isOpen ? "my-1.5 bg-card shadow-2xs" : "border-transparent hover:bg-card/60")}>
      <div className="flex items-center gap-2.5 px-2">
        <Checkbox
          className="data-[state=unchecked]:ring-1 data-[state=unchecked]:ring-foreground/25"
          checked={item.isDone}
          disabled={toggleItem.isPending}
          onCheckedChange={(checked) => toggleItem.mutate({ subActionId: item.id, isDone: checked === true })}
          aria-label={`Concluir ${item.title}`}
        />
        <button type="button" aria-expanded={isOpen} onClick={onToggleOpen} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 text-left">
          {/* No celular, prazo e responsável ficam embaixo do título, que aparece inteiro. */}
          <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
            <span className={cn("block min-w-0 text-sm sm:flex-1", item.isDone && "text-foreground/60 line-through")}>{item.title}</span>
            <span className="flex shrink-0 flex-wrap items-center gap-x-2.5 text-xs text-foreground/65 tabular-nums [&_svg]:size-3.5">
              {progress && <span className="font-medium">{progress}</span>}
              {item.description?.trim() && !isOpen && <NotebookTextIcon aria-label="Tem observação" />}
              {item.files.length > 0 && !isOpen && <PaperclipIcon aria-label="Tem anexo" />}
              {item.hasClientMessage && (
                <MessageCircleIcon
                  className={cn(item.clientNotifiedAt && "text-success")}
                  aria-label={item.clientNotifiedAt ? "Mensagem enviada ao cliente" : "Ao concluir, o cliente recebe uma mensagem"}
                />
              )}
              {item.isClientVisible && <EyeIcon aria-label="Aparece no link do cliente" />}
              {item.completedByFormId && <ClipboardListIcon aria-label="Concluído por formulário" />}
              {item.responsibles.length > 0 && <span>{item.responsibles.map((responsible) => responsible.user.name.split(" ")[0]).join(", ")}</span>}
              {item.finishDate && <span className={cn(isOverdue && "font-semibold text-destructive")}>{dayjs(item.finishDate).format("DD/MM")}</span>}
            </span>
          </span>
          <ChevronRightIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
        </button>
      </div>
      {isOpen && (
        <div className="space-y-2.5 px-3 pb-3 sm:pl-9.5">
          {item.description?.trim() && <p className="max-w-prose text-sm break-words whitespace-pre-wrap text-foreground/80">{item.description}</p>}
          <SubActionSteps subActionId={item.id} steps={item.steps} canEdit={canEdit} />
          <div className="flex flex-wrap items-center gap-1">
            <ClientJourneyItemAttachButton leadId={leadId} subActionId={item.id} />
            {canEdit && <ClientJourneyItemEditor leadId={leadId} item={item} members={members} />}
            <ClientJourneyItemFileList files={item.files} />
          </div>
        </div>
      )}
    </li>
  );
}
