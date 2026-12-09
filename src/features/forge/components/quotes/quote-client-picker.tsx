"use client";

import { useState } from "react";
import { Search, UserRoundPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLeadSearch } from "@/features/leads/hooks/use-lead-search";
import AddLeadSheet from "@/features/trackings/components/modal/add-lead-sheet";

// Cliente do orçamento: busca o lead por nome ou telefone, ou cadastra um novo sem sair do orçamento (spec 0161).

export interface QuoteClient {
  id: string;
  name: string;
  phone: string | null;
}

export function QuoteClientPicker({ value, onChange }: { value: QuoteClient | null; onChange: (client: QuoteClient | null) => void }) {
  const [searchText, setSearchText] = useState("");
  const [isAddLeadOpen, setIsAddLeadOpen] = useState(false);
  const { leads, isFetching } = useLeadSearch({ search: searchText.trim() || undefined, limit: 8, enabled: searchText.trim().length >= 2 });

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-full bg-muted/50 py-1 pr-1 pl-4 text-sm">
        <span className="min-w-0 truncate">
          <strong>{value.name}</strong>
          {value.phone && <span className="text-muted-foreground"> · {value.phone}</span>}
        </span>
        <Button type="button" size="icon" variant="ghost" className="size-8 rounded-full" aria-label="Trocar cliente" onClick={() => onChange(null)}>
          <X className="size-4" />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Buscar cliente por nome ou telefone"
            className="h-10 rounded-full pl-10"
          />
        </div>
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="size-10 shrink-0 rounded-full"
          aria-label="Cadastrar novo cliente"
          title="Cadastrar novo cliente"
          onClick={() => setIsAddLeadOpen(true)}
        >
          <UserRoundPlus className="size-4" />
        </Button>
      </div>
      <AddLeadSheet
        open={isAddLeadOpen}
        onOpenChange={setIsAddLeadOpen}
        onCreated={(lead) => {
          onChange(lead);
          setSearchText("");
        }}
      />
      {searchText.trim().length >= 2 && (
        <div className="max-h-44 overflow-y-auto rounded-[14px] border bg-background">
          {leads.length === 0 ? (
            <p className="px-3 py-2 text-xs text-muted-foreground">{isFetching ? "Buscando..." : "Nenhum cliente encontrado."}</p>
          ) : (
            leads.map((lead) => (
              <button
                key={lead.id}
                type="button"
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => {
                  onChange({ id: lead.id, name: lead.name, phone: lead.phone });
                  setSearchText("");
                }}
              >
                <span className="truncate">{lead.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{lead.phone}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
