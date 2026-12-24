"use client";

import { useState } from "react";
import dayjs from "dayjs";
import { PencilIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useQueryListForms } from "@/features/form/hooks/use-form";
import { useUpdateClientJourneyItem } from "../hooks/use-lead-client-panel";

// Editar nome, prazo, responsável, visibilidade e formulário de um item direto no acompanhamento (spec 0193, RF-14).

const NO_RESPONSIBLE_VALUE = "__nobody__";
const NO_FORM_VALUE = "__noform__";

interface ClientJourneyItemEditorProps {
  leadId: string;
  item: {
    id: string;
    title: string;
    finishDate: Date | string | null;
    isClientVisible: boolean;
    completedByFormId: string | null;
    responsibles: { user: { id: string } }[];
  };
  members: { id: string; name: string }[];
}

export function ClientJourneyItemEditor({ leadId, item, members }: ClientJourneyItemEditorProps) {
  const updateItem = useUpdateClientJourneyItem();
  const [isOpen, setIsOpen] = useState(false);
  const initialDate = item.finishDate ? dayjs(item.finishDate).format("YYYY-MM-DD") : "";
  const initialResponsible = item.responsibles[0]?.user.id ?? NO_RESPONSIBLE_VALUE;
  const [title, setTitle] = useState(item.title);
  const [date, setDate] = useState(initialDate);
  const [responsible, setResponsible] = useState(initialResponsible);
  const initialForm = item.completedByFormId ?? NO_FORM_VALUE;
  const [isClientVisible, setIsClientVisible] = useState(item.isClientVisible);
  const [formId, setFormId] = useState(initialForm);
  const { forms } = useQueryListForms({ enabled: isOpen });

  const isDraftForm = forms.find((form) => form.id === formId)?.published === false;

  const save = () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;
    updateItem.mutate(
      {
        leadId,
        subActionId: item.id,
        ...(trimmedTitle !== item.title ? { title: trimmedTitle } : {}),
        // Meio-dia no fuso local: a data não "volta um dia" ao virar UTC.
        ...(date !== initialDate ? { finishDate: date ? dayjs(`${date}T12:00`).toDate() : null } : {}),
        ...(responsible !== initialResponsible ? { responsibleId: responsible === NO_RESPONSIBLE_VALUE ? null : responsible } : {}),
        ...(isClientVisible !== item.isClientVisible ? { isClientVisible } : {}),
        ...(formId !== initialForm ? { completedByFormId: formId === NO_FORM_VALUE ? null : formId } : {}),
      },
      { onSuccess: () => setIsOpen(false) },
    );
  };

  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (open) {
          setTitle(item.title);
          setDate(initialDate);
          setResponsible(initialResponsible);
          setIsClientVisible(item.isClientVisible);
          setFormId(initialForm);
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7 shrink-0 text-muted-foreground" aria-label={`Editar ${item.title}`}>
          <PencilIcon className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-2">
        <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} aria-label="Nome do item" />
        <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="Prazo" />
        <Select value={responsible} onValueChange={setResponsible}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_RESPONSIBLE_VALUE}>Sem responsável</SelectItem>
            {members.map((member) => (
              <SelectItem key={member.id} value={member.id}>
                {member.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex items-center justify-between gap-2 text-sm">
          Mostrar no link do cliente
          <Switch checked={isClientVisible} onCheckedChange={setIsClientVisible} />
        </label>
        <Select value={formId} onValueChange={setFormId}>
          <SelectTrigger className="w-full" aria-label="Formulário que conclui o item">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_FORM_VALUE}>Sem formulário</SelectItem>
            {forms.map((form) => (
              <SelectItem key={form.id} value={form.id}>
                Conclui com: {form.name}
                {!form.published && " (rascunho)"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {isDraftForm && <p className="text-xs text-destructive">Publique este formulário: em rascunho, o cliente não consegue preencher.</p>}
        <Button className="w-full rounded-full" disabled={updateItem.isPending || !title.trim()} onClick={save}>
          Salvar
        </Button>
      </PopoverContent>
    </Popover>
  );
}
