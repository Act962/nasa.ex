"use client";

import { useState } from "react";
import { Cake } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUpdateLeadBirthDate } from "@/features/leads/hooks/use-lead-birthday";
import { ageOnBirthday, birthdayInYearOf, formatIsoDateBr, isValidBirthDate, todayInSaoPaulo } from "@/features/leads/lib/birthday";
import { InfoItem } from "../Info-item";

// Data de nascimento do lead (spec 0163, RF-1): idade e selo "Aniversário hoje".

function toIsoDate(value: Date | string | null | undefined): string {
  if (!value) return "";
  return (typeof value === "string" ? value : value.toISOString()).slice(0, 10);
}

export function FieldBirthDate({ leadId, value }: { leadId: string; value: Date | string | null | undefined }) {
  const savedDate = toIsoDate(value);
  const [isEditing, setIsEditing] = useState(false);
  const [draftDate, setDraftDate] = useState(savedDate);
  const updateBirthDate = useUpdateLeadBirthDate();
  const today = todayInSaoPaulo();

  const age = savedDate ? ageOnBirthday(savedDate, today) : null;
  const isBirthdayToday = !!savedDate && birthdayInYearOf(savedDate, today) === today;
  const hasHadBirthdayThisYear = !!savedDate && (birthdayInYearOf(savedDate, today) ?? "") <= today;
  const currentAge = age === null ? null : hasHadBirthdayThisYear ? age : age - 1;

  const save = () => {
    if (draftDate && !isValidBirthDate(draftDate, today)) {
      toast.error("Data de nascimento inválida");
      return;
    }
    updateBirthDate.mutate(
      { leadId, birthDate: draftDate || null },
      {
        onSuccess: () => setIsEditing(false),
        onError: (error) => toast.error(error.message || "Não foi possível salvar a data"),
      },
    );
  };

  const displayValue = savedDate ? `${formatIsoDateBr(savedDate)}${currentAge !== null ? ` · ${currentAge} anos` : ""}` : "Não informado";

  return (
    <InfoItem
      label="Data de nascimento"
      value={
        <span className="flex items-center gap-2">
          {displayValue}
          {isBirthdayToday && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
              <Cake className="size-3" /> Aniversário hoje
            </span>
          )}
        </span>
      }
      displayValue={displayValue}
      isEditing={isEditing}
      onEditClick={() => {
        setDraftDate(savedDate);
        setIsEditing(true);
      }}
      editable
      editComponent={
        <div className="flex w-full items-center gap-1.5">
          <Input
            type="date"
            value={draftDate}
            max={today}
            min="1900-01-01"
            onChange={(event) => setDraftDate(event.target.value)}
            className="h-8 flex-1"
            autoFocus
          />
          <Button size="sm" className="h-8" onClick={save} disabled={updateBirthDate.isPending}>
            Salvar
          </Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => setIsEditing(false)}>
            Cancelar
          </Button>
        </div>
      }
    />
  );
}
