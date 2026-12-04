"use client";

import { useState } from "react";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { cn } from "@/lib/utils";
import { PRODUCT_KIND_LABELS, type QuoteSummary } from "../../lib/quote-margin";
import { parseInputNumber, toInputText, type FooterField, type FooterScope } from "./quote-lines";

// Rodapé do orçamento: custo, preço, lucro e margem por tipo e no total (spec 0161, RF-6).
// Todos os valores são editáveis: o novo valor é distribuído nos itens (applyFooterEdit).

type FooterEditHandler = (scope: FooterScope, field: FooterField, value: number) => void;

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface EditableCellProps {
  value: number | null;
  kind: "money" | "percent";
  isDisabled?: boolean;
  isNegative?: boolean;
  isLarge?: boolean;
  ariaLabel: string;
  onCommit: (value: number) => void;
}

/** Mostra o valor formatado; ao focar vira campo, e grava ao sair do campo ou com Enter. */
function EditableCell({ value, kind, isDisabled = false, isNegative = false, isLarge = false, ariaLabel, onCommit }: EditableCellProps) {
  const displayText = value == null ? "—" : kind === "money" ? money(value) : `${toInputText(value / 100, 1)}%`;
  const [editingText, setEditingText] = useState<string | null>(null);

  const commit = () => {
    if (editingText == null) return;
    const parsed = parseInputNumber(editingText);
    setEditingText(null);
    if (parsed == null) return;
    const current = value == null ? null : kind === "percent" ? value / 100 : value;
    if (current != null && Math.abs(parsed - current) < 0.005) return;
    onCommit(parsed);
  };

  return (
    <input
      aria-label={ariaLabel}
      disabled={isDisabled || value == null}
      inputMode="decimal"
      value={editingText ?? displayText}
      onFocus={(event) => {
        setEditingText(value == null ? "" : toInputText(kind === "percent" ? value / 100 : value, kind === "percent" ? 1 : 2));
        requestAnimationFrame(() => event.target.select());
      }}
      onChange={(event) => setEditingText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setEditingText(null);
          event.currentTarget.blur();
        }
      }}
      className={cn(
        "w-full min-w-0 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-right tabular-nums outline-none",
        "hover:border-border focus:border-primary focus:bg-background disabled:cursor-default disabled:hover:border-transparent",
        isNegative && "font-semibold text-destructive",
        isLarge && "text-left text-base font-semibold",
      )}
    />
  );
}

export function QuoteMarginFooter({ summary, onEdit }: { summary: QuoteSummary; onEdit: FooterEditHandler }) {
  const hasCost = summary.cost > 0;
  return (
    <div className="flex flex-col gap-2 rounded-[18px] border bg-muted/30 p-3 text-sm" data-guide={GUIDE_ANCHORS.forgeQuoteMarginFooter.id}>
      <div className="grid grid-cols-[minmax(4.5rem,1fr)_repeat(4,minmax(0,7rem))] items-center gap-x-1 gap-y-1 text-xs">
        <span className="text-muted-foreground">Tipo</span>
        <span className="px-1 text-right text-muted-foreground">Custo</span>
        <span className="px-1 text-right text-muted-foreground">Preço</span>
        <span className="px-1 text-right text-muted-foreground">Lucro</span>
        <span className="px-1 text-right text-muted-foreground">Margem</span>
        {summary.byKind.map((group) => (
          <div key={group.kind} className="contents">
            <span className="truncate">{PRODUCT_KIND_LABELS[group.kind]}</span>
            <EditableCell ariaLabel={`Custo de ${PRODUCT_KIND_LABELS[group.kind]}`} kind="money" value={group.cost > 0 ? group.cost : null} onCommit={(value) => onEdit(group.kind, "cost", value)} />
            <EditableCell ariaLabel={`Preço de ${PRODUCT_KIND_LABELS[group.kind]}`} kind="money" value={group.price} onCommit={(value) => onEdit(group.kind, "price", value)} />
            <EditableCell
              ariaLabel={`Lucro de ${PRODUCT_KIND_LABELS[group.kind]}`}
              kind="money"
              value={group.cost > 0 ? group.profit : null}
              isNegative={group.profit < 0}
              onCommit={(value) => onEdit(group.kind, "profit", value)}
            />
            <EditableCell
              ariaLabel={`Margem de ${PRODUCT_KIND_LABELS[group.kind]}`}
              kind="percent"
              value={group.marginBps}
              isNegative={(group.marginBps ?? 0) < 0}
              onCommit={(value) => onEdit(group.kind, "margin", value)}
            />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t pt-2 sm:grid-cols-4">
        <div>
          <p className="px-1 text-[11px] text-muted-foreground">Custo total</p>
          <EditableCell ariaLabel="Custo total" kind="money" isLarge value={hasCost ? summary.cost : null} onCommit={(value) => onEdit("ALL", "cost", value)} />
        </div>
        <div>
          <p className="px-1 text-[11px] text-muted-foreground">Preço ao cliente</p>
          <EditableCell ariaLabel="Preço ao cliente" kind="money" isLarge value={summary.price} onCommit={(value) => onEdit("ALL", "price", value)} />
        </div>
        <div>
          <p className="px-1 text-[11px] text-muted-foreground">Lucro</p>
          <EditableCell
            ariaLabel="Lucro total"
            kind="money"
            isLarge
            value={hasCost ? summary.profit : null}
            isNegative={summary.profit < 0}
            onCommit={(value) => onEdit("ALL", "profit", value)}
          />
        </div>
        <div>
          <p className="px-1 text-[11px] text-muted-foreground">Margem geral</p>
          <EditableCell
            ariaLabel="Margem geral"
            kind="percent"
            isLarge
            value={summary.marginBps}
            isNegative={(summary.marginBps ?? 0) < 0}
            onCommit={(value) => onEdit("ALL", "margin", value)}
          />
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">Clique num valor para mudar: a diferença é distribuída nos itens.</p>
      {summary.linesWithoutCost > 0 && (
        <p className="text-xs text-warning">{summary.linesWithoutCost} item(ns) sem custo: ficam fora do lucro e da margem.</p>
      )}
      {summary.profit < 0 && <p className="text-xs font-medium text-destructive">Vendendo abaixo do custo.</p>}
    </div>
  );
}
