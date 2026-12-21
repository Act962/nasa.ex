"use client";

import { useState } from "react";
import Link from "next/link";
import dayjs from "dayjs";
import { AlarmClockIcon, CakeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { LEAD_TRIGGER_TEMPLATES } from "@/features/leads/lib/triggers/templates";
import { useLeadFollowUps } from "../../hooks/use-attendance-hub";
import { HubEmpty, HubHeader, HubPill, HubRow, HubSection } from "./hub-list";

// Aba Lembretes (spec 0186, RF-6): retornos do lead programados e com erro. Lembretes personalizados vêm na fase 2.

type Scope = "upcoming" | "failed";

const SCOPES: { value: Scope; label: string }[] = [
  { value: "upcoming", label: "Próximos envios" },
  { value: "failed", label: "Com erro" },
];

const TEMPLATE_TITLE = new Map(LEAD_TRIGGER_TEMPLATES.map((template) => [template.key, template.title]));

const formatWhen = (value: Date | string) => {
  const moment = dayjs(value);
  return moment.isSame(dayjs(), "day") ? `hoje ${moment.format("HH:mm")}` : moment.format("DD/MM HH:mm");
};

export function HubReminders() {
  const [scope, setScope] = useState<Scope>("upcoming");
  const { data, isLoading } = useLeadFollowUps(scope);
  const items = data?.items ?? [];

  return (
    <>
      <HubHeader
        title="Lembretes"
        description="Mensagens que saem sozinhas para o cliente numa data. Hoje são os retornos marcados no lead (follow-up, retorno combinado, pagamento e pós-venda)."
      />

      <div className="mb-3 inline-flex rounded-full border bg-card p-1">
        {SCOPES.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setScope(option.value)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium transition-colors",
              scope === option.value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <HubEmpty
          icon={AlarmClockIcon}
          title={scope === "failed" ? "Nenhum retorno com erro" : "Nenhum retorno programado"}
          description="Marque um retorno pelo lead (Contatos ou Tracking) ou pelo menu rápido da Agenda."
        />
      ) : (
        <HubSection title={scope === "failed" ? "Com erro" : "Próximos envios"} count={items.length}>
          {items.map((item) => (
            <HubRow
              key={item.id}
              icon={AlarmClockIcon}
              tone={item.lastError ? "warning" : "info"}
              title={item.lead.name}
              detail={`${TEMPLATE_TITLE.get(item.template) ?? item.title}${item.lastError ? ` · ${item.lastError}` : ""}`}
              trailing={
                <>
                  {item.nextRunAt && <span className="text-xs tabular-nums text-muted-foreground">{formatWhen(item.nextRunAt)}</span>}
                  {item.lastError && <HubPill tone="warning">{item.failureCount} falha(s)</HubPill>}
                  <Button asChild size="sm" variant="outline" className="h-8 rounded-full">
                    <Link href={`/contatos/${item.lead.id}`}>Abrir lead</Link>
                  </Button>
                </>
              }
            />
          ))}
        </HubSection>
      )}

      <div className="mt-4">
        <HubSection title="Outros envios automáticos">
          <HubRow
            icon={CakeIcon}
            tone="info"
            title="Aniversário do cliente"
            detail='Feito por um fluxo com a entrada "Aniversário do cliente", que sai no dia às 9h.'
            trailing={
              <Button asChild size="sm" variant="outline" className="h-8 rounded-full">
                <Link href="/flowastro/fluxos">Ver fluxos</Link>
              </Button>
            }
          />
        </HubSection>
      </div>
    </>
  );
}
