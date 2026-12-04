"use client";

import Link from "next/link";
import { useState } from "react";
import { ClipboardList, LayoutGrid, Plus, Search, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { useForgeQuotes } from "../../hooks/use-forge-quotes";
import { formatMarginBps } from "../../lib/quote-margin";
import { QuoteEditor } from "./quote-editor";
import { QuoteSendActions } from "./quote-send-actions";

// Aba "O.S. e Orçamentos" do Forge (spec 0161, RF-1 e RF-5): blocos ou planilha.

type Quote = NonNullable<ReturnType<typeof useForgeQuotes>["data"]>["quotes"][number];

const STATUS_LABELS: Record<string, string> = {
  RASCUNHO: "Rascunho",
  ENVIADA: "Enviada",
  VISUALIZADA: "Visualizada",
  APROVADA: "Aprovada",
  PAGA: "Paga",
  EXPIRADA: "Expirada",
  CANCELADA: "Cancelada",
};

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function QuoteCard({ quote, onOpen }: { quote: Quote; onOpen: () => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-[20px] border bg-card p-4">
      <button type="button" onClick={onOpen} className="flex flex-col gap-1 text-left">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Nº {quote.number}</span>
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold">{STATUS_LABELS[quote.status] ?? quote.status}</span>
        </div>
        <p className="line-clamp-2 font-semibold">{quote.title}</p>
        <p className="truncate text-xs text-muted-foreground">{quote.client?.name ?? "Sem cliente"}</p>
        {quote.executionDueDate && (
          <p className="text-xs text-muted-foreground">
            Prazo: {new Date(quote.executionDueDate).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
          </p>
        )}
      </button>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div>
          <p className="text-[11px] text-muted-foreground">Preço</p>
          <p className="font-bold tabular-nums">{money(quote.price)}</p>
        </div>
        {quote.costSummary && (
          <div>
            <p className="text-[11px] text-muted-foreground">
              Custo · margem
              {quote.costSummary.linesWithoutCost > 0 && (
                <span className="ml-1 text-warning">({quote.costSummary.linesWithoutCost} sem custo)</span>
              )}
            </p>
            <p className={cn("tabular-nums", quote.costSummary.profit < 0 && "text-destructive")}>
              {money(quote.costSummary.cost)} · {formatMarginBps(quote.costSummary.marginBps)}
            </p>
          </div>
        )}
      </div>
      <QuoteSendActions
        proposalId={quote.id}
        publicToken={quote.publicToken}
        status={quote.status}
        hasClientPhone={!!quote.client?.phone}
        number={quote.number}
        executionDueDate={quote.executionDueDate}
        serviceOrder={quote.serviceOrder}
        isCompact
      />
    </div>
  );
}

function QuotesSheet({ quotes, onOpen }: { quotes: Quote[]; onOpen: (quoteId: string) => void }) {
  const hasCost = quotes.some((quote) => quote.costSummary);
  return (
    <div className="overflow-x-auto rounded-[18px] border">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2">Nº</th>
            <th className="px-3 py-2">Orçamento</th>
            <th className="px-3 py-2">Cliente</th>
            <th className="px-3 py-2">Status</th>
            {hasCost && <th className="px-3 py-2 text-right">Custo</th>}
            <th className="px-3 py-2 text-right">Preço</th>
            {hasCost && <th className="px-3 py-2 text-right">Lucro</th>}
            {hasCost && <th className="px-3 py-2 text-right">Margem</th>}
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {quotes.map((quote) => (
            <tr key={quote.id} className="border-t hover:bg-muted/30">
              <td className="px-3 py-2 tabular-nums">{quote.number}</td>
              <td className="max-w-64 truncate px-3 py-2">
                <button type="button" className="font-medium hover:underline" onClick={() => onOpen(quote.id)}>
                  {quote.title}
                </button>
              </td>
              <td className="max-w-48 truncate px-3 py-2 text-muted-foreground">{quote.client?.name ?? "—"}</td>
              <td className="px-3 py-2">{STATUS_LABELS[quote.status] ?? quote.status}</td>
              {hasCost && <td className="px-3 py-2 text-right tabular-nums">{quote.costSummary ? money(quote.costSummary.cost) : "—"}</td>}
              <td className="px-3 py-2 text-right font-semibold tabular-nums">{money(quote.price)}</td>
              {hasCost && (
                <td className={cn("px-3 py-2 text-right tabular-nums", (quote.costSummary?.profit ?? 0) < 0 && "text-destructive")}>
                  {quote.costSummary ? money(quote.costSummary.profit) : "—"}
                </td>
              )}
              {hasCost && <td className="px-3 py-2 text-right tabular-nums">{formatMarginBps(quote.costSummary?.marginBps ?? null)}</td>}
              <td className="px-3 py-2">
                <QuoteSendActions
                  proposalId={quote.id}
                  publicToken={quote.publicToken}
                  status={quote.status}
                  hasClientPhone={!!quote.client?.phone}
                  number={quote.number}
                  executionDueDate={quote.executionDueDate}
                  serviceOrder={quote.serviceOrder}
                  isCompact
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function QuotesTab({ initialQuoteId }: { initialQuoteId?: string } = {}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [viewMode, setViewMode] = useState<"blocks" | "sheet">("blocks");
  const [editor, setEditor] = useState<{ open: boolean; proposalId: string | null }>({
    open: !!initialQuoteId,
    proposalId: initialQuoteId ?? null,
  });
  const { data, isLoading } = useForgeQuotes({ page, search: search.trim() || undefined });
  const quotes = data?.quotes ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button className="h-11 gap-1.5 rounded-full max-md:w-full md:h-9" onClick={() => setEditor({ open: true, proposalId: null })}>
          <Plus className="size-4" /> Novo orçamento
        </Button>
        <Button asChild variant="outline" className="h-11 gap-1.5 rounded-full max-md:flex-1 md:h-9">
          <Link href="/form">
            <ClipboardList className="size-4" /> Abrir O.S. pelo formulário
          </Link>
        </Button>
        <div className="relative max-md:w-full md:ml-auto md:max-w-xs md:flex-1">
          <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
            placeholder="Buscar por título ou cliente"
            className="h-11 rounded-full pl-10 md:h-9"
          />
        </div>
        <div className="flex rounded-full bg-muted p-1 max-md:hidden">
          <button
            type="button"
            aria-label="Ver em blocos"
            onClick={() => setViewMode("blocks")}
            className={cn("grid size-7 place-items-center rounded-full", viewMode === "blocks" && "bg-foreground text-background")}
          >
            <LayoutGrid className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Ver em planilha"
            onClick={() => setViewMode("sheet")}
            className={cn("grid size-7 place-items-center rounded-full", viewMode === "sheet" && "bg-foreground text-background")}
          >
            <Table2 className="size-4" />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid h-40 place-items-center">
          <Spinner className="size-6" />
        </div>
      ) : quotes.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-[22px] border border-dashed p-8 text-center text-sm text-muted-foreground">
          <span className="grid size-10 place-items-center rounded-full bg-muted">
            <ClipboardList className="size-5" />
          </span>
          Nenhum orçamento ainda. Cadastre o custo dos itens em Produtos e crie o primeiro orçamento.
        </div>
      ) : viewMode === "sheet" ? (
        <div className="max-md:hidden">
          <QuotesSheet quotes={quotes} onOpen={(proposalId) => setEditor({ open: true, proposalId })} />
        </div>
      ) : null}

      {!isLoading && quotes.length > 0 && (
        <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3", viewMode === "sheet" && "md:hidden")}>
          {quotes.map((quote) => (
            <QuoteCard key={quote.id} quote={quote} onOpen={() => setEditor({ open: true, proposalId: quote.id })} />
          ))}
        </div>
      )}

      {(page > 0 || data?.hasMore) && (
        <div className="flex justify-center gap-2">
          <Button variant="outline" size="sm" className="rounded-full" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>
            Anteriores
          </Button>
          <Button variant="outline" size="sm" className="rounded-full" disabled={!data?.hasMore} onClick={() => setPage((current) => current + 1)}>
            Próximos
          </Button>
        </div>
      )}

      <QuoteEditor open={editor.open} proposalId={editor.proposalId} onClose={() => setEditor({ open: false, proposalId: null })} />
    </div>
  );
}
