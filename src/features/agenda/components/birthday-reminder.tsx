"use client";

import Link from "next/link";
import { Cake } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatIsoDateBr } from "@/features/leads/lib/birthday";

// Lembrete de aniversário de cliente no calendário da Agenda (spec 0163): quem faz aniversário no dia e o desconto
// do STAR FRIENDS para oferecer.

export interface DayBirthday {
  leadId: string;
  name: string;
  age: number | null;
  hasOptedOut: boolean;
  discountUntil: string | null;
}

interface BirthdayReminderProps {
  birthdays: DayBirthday[];
  discount: { percent: number; programName: string } | null;
}

export function BirthdayReminder({ birthdays, discount }: BirthdayReminderProps) {
  const label = birthdays.length === 1 ? birthdays[0]!.name : `${birthdays.length} aniversariantes`;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(event) => event.stopPropagation()}
          className="flex w-full items-center gap-1 truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium leading-tight transition-opacity hover:opacity-80 bg-chart-5/20 text-foreground"
        >
          <Cake className="size-3 shrink-0" />
          <span className="truncate">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-3" align="start" side="right">
        <p className="text-sm font-semibold">Aniversário de cliente</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {discount
            ? `Lembrete para oferecer o presente do ${discount.programName}: ${discount.percent}% de desconto.`
            : "Configure o presente de aniversário no STAR FRIENDS para oferecer um desconto."}
        </p>
        <ul className="mt-3 flex max-h-64 flex-col gap-2 overflow-y-auto">
          {birthdays.map((birthday) => (
            <li key={birthday.leadId} className="flex items-start justify-between gap-2 rounded-[10px] bg-muted/50 px-2.5 py-2">
              <div className="min-w-0">
                <Link href={`/contatos/${birthday.leadId}`} className="block truncate text-sm font-medium hover:underline">
                  {birthday.name}
                </Link>
                <p className="text-[11px] text-muted-foreground">
                  {birthday.age !== null ? `${birthday.age} anos` : "Idade não informada"}
                  {birthday.hasOptedOut
                    ? " · não quer receber ofertas"
                    : birthday.discountUntil
                      ? ` · desconto até ${formatIsoDateBr(birthday.discountUntil)}`
                      : ""}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
