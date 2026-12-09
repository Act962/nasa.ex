"use client";

import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Plus, Search, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCreateLead } from "@/features/leads/hooks/use-lead";
import { useLeadSearch } from "@/features/leads/hooks/use-lead-search";
import { useQueryTrackings } from "@/features/trackings/hooks/use-trackings";
import { useTrackingStatusNames } from "@/features/trackings/hooks/use-tracking-status-names";
import { cn } from "@/lib/utils";
import { formatPhoneWithCountry } from "@/utils/format-phone";

// Cliente da proposta e do orçamento: cartão "Para quem é?" com a lista que abre ao clicar (specs 0161 e 0175).

export interface QuoteClient {
  id: string;
  name: string;
  phone: string | null;
  profile?: string | null;
  trackingName?: string | null;
  statusName?: string | null;
}

const SEARCH_DEBOUNCE_MS = 250;
const MIN_SEARCH_LENGTH = 2;
const LIST_SIZE = 6;
const MIN_PHONE_DIGITS = 10;

function ClientAvatar({ name, profile }: { name: string; profile?: string | null }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  if (profile) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={profile} alt="" className="size-9 shrink-0 rounded-full object-cover" />;
  }
  return <span className="grid size-9 shrink-0 place-items-center rounded-full bg-info/10 text-xs font-semibold text-info">{initials || "?"}</span>;
}

function funnelLabel(client: { trackingName?: string | null; statusName?: string | null }) {
  return [client.trackingName, client.statusName].filter(Boolean).join(" › ");
}

function QuickClientForm({ initialName, onCreated, onCancel }: { initialName: string; onCreated: (client: QuoteClient) => void; onCancel: () => void }) {
  const isPhoneTyped = /^[\d\s()+-]+$/.test(initialName);
  const [name, setName] = useState(isPhoneTyped ? "" : initialName);
  const [phone, setPhone] = useState(isPhoneTyped ? initialName : "");
  const { trackings } = useQueryTrackings();
  const [chosenTrackingId, setTrackingId] = useState<string>("");
  const [chosenStatusId, setStatusId] = useState<string>("");
  const trackingId = chosenTrackingId || trackings[0]?.id || "";
  const { data: statusData } = useTrackingStatusNames(trackingId || undefined);
  const columns = statusData?.status;
  const statusId = columns?.some((column) => column.id === chosenStatusId) ? chosenStatusId : (columns?.[0]?.id ?? "");
  const createLead = useCreateLead();

  const phoneDigits = phone.replace(/\D/g, "");
  const canSave = name.trim().length >= 2 && phoneDigits.length >= MIN_PHONE_DIGITS && Boolean(trackingId && statusId) && !createLead.isPending;

  const save = () => {
    createLead.mutate(
      { name: name.trim(), phone: phoneDigits, trackingId, statusId },
      {
        onSuccess: ({ lead }) =>
          onCreated({
            id: lead.id,
            name: lead.name,
            phone: lead.phone,
            trackingName: trackings.find((tracking) => tracking.id === trackingId)?.name ?? null,
            statusName: columns?.find((column) => column.id === statusId)?.name ?? null,
          }),
      },
    );
  };

  return (
    <div className="space-y-3 p-4">
      <p className="text-sm font-medium">Novo cliente</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="new-client-name" className="text-xs">Nome</Label>
          <Input id="new-client-name" value={name} maxLength={120} autoFocus={!isPhoneTyped} className="h-10 rounded-full" onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-client-phone" className="text-xs">WhatsApp com DDD</Label>
          <Input id="new-client-phone" value={phone} inputMode="tel" maxLength={20} autoFocus={isPhoneTyped} placeholder="(86) 99999-9999" className="h-10 rounded-full" onChange={(event) => setPhone(event.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Funil</Label>
          <Select value={trackingId} onValueChange={setTrackingId}>
            <SelectTrigger className="h-10 w-full rounded-full">
              <SelectValue placeholder="Escolha o funil" />
            </SelectTrigger>
            <SelectContent>
              {trackings.map((tracking) => (
                <SelectItem key={tracking.id} value={tracking.id}>
                  {tracking.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Coluna</Label>
          <Select value={statusId} onValueChange={setStatusId} disabled={!columns?.length}>
            <SelectTrigger className="h-10 w-full rounded-full">
              <SelectValue placeholder="Escolha a coluna" />
            </SelectTrigger>
            <SelectContent>
              {columns?.map((column) => (
                <SelectItem key={column.id} value={column.id}>
                  {column.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {trackings.length === 0 && <p className="text-xs text-destructive">Você não participa de nenhum funil. Peça acesso a um gestor para cadastrar clientes.</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={onCancel}>
          Voltar
        </Button>
        <Button type="button" size="sm" className="rounded-full" disabled={!canSave} onClick={save}>
          {createLead.isPending ? "Cadastrando..." : "Cadastrar e escolher"}
        </Button>
      </div>
    </div>
  );
}

export function QuoteClientPicker({
  value,
  onChange,
  emptyHint = "Obrigatório para enviar. O rascunho pode ficar sem cliente.",
}: {
  value: QuoteClient | null;
  onChange: (client: QuoteClient | null) => void;
  emptyHint?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchText.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  const isSearching = debouncedSearch.length >= MIN_SEARCH_LENGTH;
  const { leads, isFetching } = useLeadSearch({
    search: isSearching ? debouncedSearch : undefined,
    recent: !isSearching,
    limit: LIST_SIZE,
    enabled: isOpen && !isCreating,
  });

  const close = () => {
    setIsOpen(false);
    setIsCreating(false);
    setSearchText("");
  };

  const choose = (client: QuoteClient) => {
    onChange(client);
    close();
  };

  if (value && !isOpen) {
    const label = funnelLabel(value);
    return (
      <div className="flex items-center gap-3 rounded-[18px] border bg-card px-3.5 py-3">
        <ClientAvatar name={value.name} profile={value.profile} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{value.name}</p>
          <p className="truncate text-xs text-muted-foreground">{[value.phone ? formatPhoneWithCountry(value.phone) : null, label].filter(Boolean).join(" · ")}</p>
        </div>
        <Button type="button" variant="ghost" size="sm" className="rounded-full text-info" onClick={() => setIsOpen(true)}>
          Trocar
        </Button>
      </div>
    );
  }

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex w-full items-center gap-3 rounded-[18px] border-[1.5px] border-dashed bg-card px-3.5 py-3 text-left transition-colors hover:border-info/50 hover:bg-info/5"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
          <Plus className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">Escolher cliente</span>
          <span className="block text-xs text-muted-foreground">{emptyHint}</span>
        </span>
      </button>
    );
  }

  return (
    <div className="overflow-hidden rounded-[18px] border bg-card shadow-sm">
      {isCreating ? (
        <QuickClientForm initialName={searchText.trim()} onCreated={choose} onCancel={() => setIsCreating(false)} />
      ) : (
        <>
          <div className="flex items-center gap-2 p-2">
            <div className="relative flex-1">
              <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Nome, telefone ou e-mail"
                aria-label="Buscar cliente"
                className="h-10 rounded-full pl-10"
              />
            </div>
            <Button type="button" size="icon" variant="ghost" className="size-9 rounded-full" aria-label="Fechar" onClick={close}>
              <X className="size-4" />
            </Button>
          </div>
          <p className="px-4 pt-1 pb-1.5 text-[11px] tracking-wide text-muted-foreground uppercase">{isSearching ? "Resultados" : "Conversas recentes"}</p>
          <div className="max-h-64 overflow-y-auto">
            {leads.length === 0 ? (
              <p className="px-4 pb-3 text-xs text-muted-foreground">
                {isFetching ? "Buscando..." : isSearching ? "Nenhum cliente encontrado." : "Nenhuma conversa recente. Busque pelo nome ou telefone."}
              </p>
            ) : (
              leads.map((lead) => {
                const client: QuoteClient = {
                  id: lead.id,
                  name: lead.name,
                  phone: lead.phone,
                  profile: lead.profile,
                  trackingName: lead.tracking.name,
                  statusName: lead.status.name,
                };
                const lastTalk = lead.conversation?.lastMessageAt
                  ? `última mensagem ${formatDistanceToNow(new Date(lead.conversation.lastMessageAt), { addSuffix: true, locale: ptBR })}`
                  : "sem conversa";
                return (
                  <button
                    key={lead.id}
                    type="button"
                    className={cn("flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted", value?.id === lead.id && "bg-muted")}
                    onClick={() => choose(client)}
                  >
                    <ClientAvatar name={lead.name} profile={lead.profile} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{lead.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[lead.phone ? formatPhoneWithCountry(lead.phone) : null, lastTalk].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="hidden max-w-[45%] shrink-0 truncate rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground sm:block">{funnelLabel(client)}</span>
                  </button>
                );
              })
            )}
          </div>
          <button type="button" className="flex w-full items-center gap-2 border-t px-4 py-2.5 text-left text-sm font-medium text-info hover:bg-info/5" onClick={() => setIsCreating(true)}>
            <UserPlus className="size-4" />
            {searchText.trim() ? `Novo cliente "${searchText.trim()}"` : "Novo cliente"}
          </button>
        </>
      )}
    </div>
  );
}
