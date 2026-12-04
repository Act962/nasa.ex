"use client";

import { useState } from "react";
import { Cake } from "lucide-react";
import { toast } from "sonner";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useUpsertStarFriendsBirthday } from "../hooks/use-star-friends";

// Presente de aniversário do STAR FRIENDS (spec 0163): o desconto que o fluxo "Feliz aniversário" oferece
// e que aparece no lembrete da Agenda.

interface BirthdayGiftCardProps {
  program: { birthdayDiscountPercent: number | null; birthdayDiscountDays: number };
  canEdit: boolean;
}

export function BirthdayGiftCard({ program, canEdit }: BirthdayGiftCardProps) {
  const upsertBirthday = useUpsertStarFriendsBirthday();
  const [isEnabled, setIsEnabled] = useState(program.birthdayDiscountPercent !== null);
  const [percentText, setPercentText] = useState(String(program.birthdayDiscountPercent ?? 10));
  const [daysText, setDaysText] = useState(String(program.birthdayDiscountDays));

  const save = () => {
    const percent = Number(percentText);
    const days = Number(daysText);
    if (isEnabled && (!Number.isInteger(percent) || percent < 1 || percent > 90)) {
      toast.error("O desconto vai de 1% a 90%");
      return;
    }
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      toast.error("A validade vai de 1 a 90 dias");
      return;
    }
    upsertBirthday.mutate(
      { birthdayDiscountPercent: isEnabled ? percent : null, birthdayDiscountDays: days },
      {
        onSuccess: () => toast.success("Presente de aniversário salvo"),
        onError: (error) => toast.error(error.message),
      },
    );
  };

  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-[20px] border border-line bg-card p-4 lg:col-span-2">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warning/15 text-warning">
          <Cake className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Presente de aniversário</h2>
          <p className="text-xs text-muted-foreground">
            No aniversário do cliente, o fluxo &quot;Feliz aniversário&quot; do FlowAstro manda este desconto, e a Agenda
            lembra a equipe. Cadastre a data de nascimento na ficha do lead.
          </p>
        </div>
        <Switch checked={isEnabled} onCheckedChange={setIsEnabled} disabled={!canEdit} aria-label="Dar desconto de aniversário" />
      </div>
      {isEnabled && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="birthday-percent" className="text-xs text-muted-foreground">
              Desconto (%)
            </Label>
            <Input
              id="birthday-percent"
              type="number"
              min={1}
              max={90}
              className="w-28"
              disabled={!canEdit}
              value={percentText}
              onChange={(event) => setPercentText(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="birthday-days" className="text-xs text-muted-foreground">
              Vale por (dias, contando o aniversário)
            </Label>
            <Input
              id="birthday-days"
              type="number"
              min={1}
              max={90}
              className="w-28"
              disabled={!canEdit}
              value={daysText}
              onChange={(event) => setDaysText(event.target.value)}
            />
          </div>
        </div>
      )}
      {canEdit && (
        <Button className="w-full rounded-full sm:w-fit" onClick={save} disabled={upsertBirthday.isPending}>
          {upsertBirthday.isPending && <OrbitaSpinner className="size-4" />}
          Salvar presente de aniversário
        </Button>
      )}
    </section>
  );
}
