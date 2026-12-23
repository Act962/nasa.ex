"use client";

import { useState } from "react";
import dayjs from "dayjs";
import { PencilIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUpdateClientJourneyItem } from "../hooks/use-lead-client-panel";

// Editar nome, prazo e responsável de um item direto no acompanhamento (spec 0193, RF-14).

const NO_RESPONSIBLE_VALUE = "__nobody__";

interface ClientJourneyItemEditorProps {
  leadId: string;
  item: { id: string; title: string; finishDate: Date | string | null; responsibles: { user: { id: string } }[] };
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
        <Button className="w-full rounded-full" disabled={updateItem.isPending || !title.trim()} onClick={save}>
          Salvar
        </Button>
      </PopoverContent>
    </Popover>
  );
}
