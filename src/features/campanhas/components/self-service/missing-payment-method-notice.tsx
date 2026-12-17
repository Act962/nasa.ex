"use client";

import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Aviso só informativo: a Meta pode demorar a mostrar um cartão recém-cadastrado, então nada é bloqueado por ele. */
export function MissingPaymentMethodNotice({ href }: { href: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2">
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">A Meta não mostra forma de pagamento nesta conta.</span> Sem ela, os
        modelos e as campanhas não saem. Se já cadastrou, pode ignorar: a Meta às vezes demora a atualizar.
      </p>
      <Button size="sm" variant="outline" className="shrink-0" asChild>
        <a href={href} target="_blank" rel="noreferrer">
          <CreditCard className="size-4" /> Cadastrar na Meta
        </a>
      </Button>
    </div>
  );
}
