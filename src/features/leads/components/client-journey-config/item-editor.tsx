"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarIcon, ChevronRightIcon, ClipboardListIcon, EyeIcon, GripVerticalIcon, MessageCircleIcon, Trash2Icon, UserIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { OfficialNumber } from "@/features/attendance-flows/components/editor/message-template-fields";
import { cn } from "@/lib/utils";
import type { ClientJourneyTemplateItem } from "../../hooks/use-client-journey-config";
import { renderClientMessage } from "../../lib/client-journey-template";
import { ItemMessageDialog } from "./item-message-dialog";

// Um item do checklist: linha com o resumo, que abre para editar (spec 0193, RF-17 e RF-19).

const NO_RESPONSIBLE_VALUE = "__nobody__";
const NO_FORM_VALUE = "__noform__";

export interface ItemEditorContext {
  stageName: string;
  members: { id: string; name: string }[];
  forms: { id: string; name: string; published: boolean }[];
  officialNumbers: OfficialNumber[];
  /** "pelo número de ATENDIMENTO" ou "pelo número da conversa do cliente". */
  senderDescription: string;
  isSaving: boolean;
}

interface ItemEditorProps {
  item: ClientJourneyTemplateItem;
  isOpen: boolean;
  isNew: boolean;
  context: ItemEditorContext;
  onToggle: () => void;
  onSave: (item: ClientJourneyTemplateItem, onSaved: () => void) => void;
  onRemove: () => void;
}

const formatDays = (days: number) => (days === 0 ? "no mesmo dia" : `${days} ${days === 1 ? "dia" : "dias"}`);

export function ItemEditor({ item, isOpen, isNew, context, onToggle, onSave, onRemove }: ItemEditorProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: isOpen });
  const [draft, setDraft] = useState<ClientJourneyTemplateItem>(item);
  const update = (patch: Partial<ClientJourneyTemplateItem>) => setDraft((current) => ({ ...current, ...patch }));
  const responsibleName = context.members.find((member) => member.id === item.responsibleId)?.name;
  const formName = context.forms.find((form) => form.id === item.formId)?.name;
  const isDraftForm = context.forms.find((form) => form.id === draft.formId)?.published === false;
  const isDirty = JSON.stringify(draft) !== JSON.stringify(item);

  const save = (next: ClientJourneyTemplateItem, onSaved: () => void) => {
    if (!next.title.trim()) {
      toast.error("Escreva o que precisa ser feito antes de salvar.");
      return;
    }
    onSave({ ...next, title: next.title.trim() }, onSaved);
  };

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("border-t bg-card", isDragging && "relative z-10 shadow-md")}>
      <div className="flex items-center gap-1 pl-2 @2xl:pl-3">
        <button
          ref={setActivatorNodeRef}
          type="button"
          className={cn("flex size-8 shrink-0 touch-none items-center justify-center text-muted-foreground/60", isOpen ? "invisible" : "cursor-grab")}
          aria-label={`Mudar a posição de ${item.title}`}
          {...attributes}
          {...listeners}
        >
          <GripVerticalIcon className="size-4" />
        </button>
        <button type="button" aria-expanded={isOpen} onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 text-left @2xl:pr-5">
          <span className="min-w-0 flex-1">
            <span className={cn("block font-medium", !item.title && "text-muted-foreground")}>{item.title || "Novo item"}</span>
            <span className="flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-muted-foreground [&_svg]:size-3.5">
              {item.message && (
                <span className="inline-flex items-center gap-1 text-success">
                  <MessageCircleIcon />
                  Avisa o cliente
                </span>
              )}
              {item.dueInDays != null && (
                <span className="inline-flex items-center gap-1">
                  <CalendarIcon />
                  {formatDays(item.dueInDays)}
                </span>
              )}
              {responsibleName && (
                <span className="inline-flex items-center gap-1">
                  <UserIcon />
                  {responsibleName}
                </span>
              )}
              {item.isClientVisible && (
                <span className="inline-flex items-center gap-1">
                  <EyeIcon />
                  No link do cliente
                </span>
              )}
              {formName && (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <ClipboardListIcon className="shrink-0" />
                  <span className="truncate">{formName}</span>
                </span>
              )}
            </span>
          </span>
          <ChevronRightIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
        </button>
      </div>

      {isOpen && (
        <div className="space-y-4 px-4 pt-1 pb-5 @2xl:pr-5 @2xl:pl-12">
          <div className="space-y-1.5">
            <Label htmlFor={`${item.id}-title`} className="text-[13px] font-normal text-muted-foreground">
              O que precisa ser feito
            </Label>
            <Input id={`${item.id}-title`} autoFocus={isNew} value={draft.title} onChange={(event) => update({ title: event.target.value })} maxLength={200} />
          </div>
          <div className="grid gap-4 @2xl:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${item.id}-due`} className="text-[13px] font-normal text-muted-foreground">
                Prazo, em dias depois de o cliente chegar na etapa
              </Label>
              <Input
                id={`${item.id}-due`}
                type="number"
                min={0}
                max={3650}
                placeholder="Sem prazo"
                value={draft.dueInDays ?? ""}
                onChange={(event) =>
                  update({ dueInDays: event.target.value === "" ? null : Math.min(3650, Math.max(0, Math.trunc(Number(event.target.value)))) })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[13px] font-normal text-muted-foreground">Responsável</Label>
              <Select value={draft.responsibleId ?? NO_RESPONSIBLE_VALUE} onValueChange={(value) => update({ responsibleId: value === NO_RESPONSIBLE_VALUE ? null : value })}>
                <SelectTrigger className="w-full" aria-label="Responsável">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_RESPONSIBLE_VALUE}>Ninguém definido</SelectItem>
                  {context.members.map((member) => (
                    <SelectItem key={member.id} value={member.id}>
                      {member.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl bg-muted p-3.5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">Mensagem ao concluir</p>
              <ItemMessageDialog
                itemTitle={draft.title}
                stageName={context.stageName}
                message={draft.message ?? null}
                officialNumbers={context.officialNumbers}
                isSaving={context.isSaving}
                onSave={(message, onSaved) => save({ ...draft, message }, onSaved)}
              />
            </div>
            {draft.message ? (
              <>
                {draft.message.text && (
                  <p className="max-w-md rounded-2xl rounded-bl-sm bg-success/15 px-3 py-2 text-sm whitespace-pre-wrap">
                    {renderClientMessage(draft.message.text, { nome: "Maria", item: draft.title, etapa: context.stageName })}
                  </p>
                )}
                <p className="text-[13px] text-muted-foreground">
                  Sai {context.senderDescription}.{" "}
                  {draft.message.template
                    ? `Fora da janela de 24h, vai o modelo ${draft.message.template.templateName}.`
                    : context.officialNumbers.length > 0
                      ? "Sem modelo da Meta escolhido, não sai fora da janela de 24h."
                      : null}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">O cliente não é avisado quando este item é concluído.</p>
            )}
          </div>

          <label className="flex items-center justify-between gap-4 text-sm">
            <span>
              Mostrar no link do cliente
              <span className="block text-[13px] text-muted-foreground">O item aparece em “O que falta” na página dele.</span>
            </span>
            <Switch checked={draft.isClientVisible ?? false} onCheckedChange={(isClientVisible) => update({ isClientVisible })} />
          </label>
          <div className="space-y-1.5">
            <Label className="text-[13px] font-normal text-muted-foreground">Concluir sozinho quando o cliente responder</Label>
            <Select value={draft.formId ?? NO_FORM_VALUE} onValueChange={(value) => update({ formId: value === NO_FORM_VALUE ? null : value })}>
              <SelectTrigger className="w-full" aria-label="Formulário que conclui o item">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_FORM_VALUE}>Nenhum formulário</SelectItem>
                {context.forms.map((form) => (
                  <SelectItem key={form.id} value={form.id}>
                    {form.name}
                    {!form.published && " (rascunho)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isDraftForm && <p className="text-[13px] text-destructive">Publique este formulário: em rascunho, o cliente não consegue preencher.</p>}
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button type="button" variant="ghost" className="-ml-3 text-muted-foreground" disabled={context.isSaving} onClick={onRemove}>
              <Trash2Icon />
              Apagar item
            </Button>
            <Button type="button" disabled={context.isSaving || (!isDirty && !isNew)} onClick={() => save(draft, onToggle)}>
              Salvar item
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
