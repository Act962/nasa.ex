"use client";

import type { ReactNode } from "react";
import { useJourneyLeadSearch } from "../../hooks/use-lead-client-panel";

type JourneyLead = ReturnType<typeof useJourneyLeadSearch>["leads"][number];

/** Resultado da busca por cliente, igual no Início e em "Colocar cliente". */
export function LeadSearchResults({ search, renderLead }: { search: string; renderLead: (lead: JourneyLead, details: string) => ReactNode }) {
  const { leads, isFetching } = useJourneyLeadSearch(search);
  if (leads.length === 0) return <p className="px-4 py-5 text-sm text-muted-foreground">{isFetching ? "Buscando…" : "Ninguém encontrado."}</p>;
  return (
    <ul>
      {leads.map((lead) => (
        <li key={lead.id} className="border-t first:border-t-0">
          {renderLead(lead, [lead.phone, lead.trackingName].filter(Boolean).join(" · "))}
        </li>
      ))}
    </ul>
  );
}
