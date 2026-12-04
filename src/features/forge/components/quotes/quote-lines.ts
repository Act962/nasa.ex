// Linhas do editor de orçamento (spec 0161): estado em texto (como o usuário digita) e
// recálculo de custo, margem e preço. Puro, sem React.

import { parseSheetNumber } from "../../lib/parse-catalog-sheet";
import { marginBpsFromPrice, priceFromCost, type ProductKind, type QuoteLine } from "../../lib/quote-margin";

export interface EditableQuoteLine {
  key: string;
  productId: string;
  kind: ProductKind;
  quantityText: string;
  unitCostText: string;
  marginText: string;
  unitPriceText: string;
  description: string;
  /** Prazo do item, "AAAA-MM-DD" ou vazio (spec 0162). */
  dueDateKey: string;
}

/** Data gravada (meio-dia em Brasília) → "AAAA-MM-DD" do calendário de Brasília. */
export function toDateKey(date: Date | string | null | undefined): string {
  if (!date) return "";
  return new Date(date).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}

export function parseInputNumber(text: string): number | null {
  const parsed = parseSheetNumber(text);
  return typeof parsed === "number" ? parsed : null;
}

export function toInputText(value: number | null | undefined, maximumFractionDigits = 2): string {
  if (value == null || !Number.isFinite(value)) return "";
  return value.toLocaleString("pt-BR", { maximumFractionDigits, useGrouping: false });
}

export function marginTextFromBps(marginBps: number | null): string {
  return marginBps == null ? "" : toInputText(marginBps / 100, 1);
}

/** Mudou o custo: mantém a margem e recalcula o preço; sem margem, recalcula a margem. */
export function withCost(line: EditableQuoteLine, unitCostText: string): EditableQuoteLine {
  const unitCost = parseInputNumber(unitCostText);
  const marginPercent = parseInputNumber(line.marginText);
  if (unitCost != null && unitCost > 0 && marginPercent != null) {
    return { ...line, unitCostText, unitPriceText: toInputText(priceFromCost(unitCost, Math.round(marginPercent * 100))) };
  }
  const unitPrice = parseInputNumber(line.unitPriceText) ?? 0;
  return { ...line, unitCostText, marginText: marginTextFromBps(marginBpsFromPrice(unitCost, unitPrice)) };
}

/** Mudou a margem: recalcula o preço a partir do custo (CA-4). */
export function withMargin(line: EditableQuoteLine, marginText: string): EditableQuoteLine {
  const unitCost = parseInputNumber(line.unitCostText);
  const marginPercent = parseInputNumber(marginText);
  if (unitCost == null || unitCost <= 0 || marginPercent == null) return { ...line, marginText };
  return { ...line, marginText, unitPriceText: toInputText(priceFromCost(unitCost, Math.round(marginPercent * 100))) };
}

/** Mudou o preço: recalcula a margem (CA-4). */
export function withPrice(line: EditableQuoteLine, unitPriceText: string): EditableQuoteLine {
  const unitCost = parseInputNumber(line.unitCostText);
  const unitPrice = parseInputNumber(unitPriceText) ?? 0;
  return { ...line, unitPriceText, marginText: marginTextFromBps(marginBpsFromPrice(unitCost, unitPrice)) };
}

export function toQuoteLine(line: EditableQuoteLine): QuoteLine {
  return {
    kind: line.kind,
    quantity: parseInputNumber(line.quantityText) ?? 0,
    unitCost: parseInputNumber(line.unitCostText),
    unitPrice: parseInputNumber(line.unitPriceText) ?? 0,
  };
}

export function toDecimalString(text: string): string | null {
  const parsed = parseInputNumber(text);
  return parsed == null ? null : parsed.toFixed(2);
}

// ── Edição pelo rodapé: por tipo ou no total (pedido do Leo, 04/12/2026) ──

export type FooterScope = ProductKind | "ALL";
export type FooterField = "cost" | "price" | "profit" | "margin";

const isInScope = (line: EditableQuoteLine, scope: FooterScope) => scope === "ALL" || line.kind === scope;
const roundCents = (value: number) => Math.round(value * 100) / 100;

function lineTotals(line: EditableQuoteLine) {
  const quoteLine = toQuoteLine(line);
  return {
    quantity: quoteLine.quantity,
    cost: quoteLine.unitCost == null ? null : quoteLine.quantity * quoteLine.unitCost,
    price: quoteLine.quantity * quoteLine.unitPrice,
  };
}

/** Multiplica o preço das linhas escolhidas e joga a sobra de centavos numa linha, para o total bater. */
function scalePrices(lines: EditableQuoteLine[], shouldScale: (line: EditableQuoteLine) => boolean, targetTotal: number): EditableQuoteLine[] {
  const selected = lines.filter(shouldScale);
  const currentTotal = selected.reduce((sum, line) => sum + lineTotals(line).price, 0);
  if (currentTotal <= 0 || selected.length === 0) return lines;
  const factor = targetTotal / currentTotal;
  let scaled = lines.map((line) =>
    shouldScale(line) ? withPrice(line, toInputText(roundCents((parseInputNumber(line.unitPriceText) ?? 0) * factor))) : line,
  );
  const scaledTotal = scaled.filter(shouldScale).reduce((sum, line) => sum + lineTotals(line).price, 0);
  const remainder = roundCents(targetTotal - scaledTotal);
  if (remainder !== 0) {
    const adjustable = scaled.filter(shouldScale).find((line) => lineTotals(line).quantity === 1);
    if (adjustable) {
      scaled = scaled.map((line) =>
        line.key === adjustable.key
          ? withPrice(line, toInputText(roundCents((parseInputNumber(line.unitPriceText) ?? 0) + remainder)))
          : line,
      );
    }
  }
  return scaled;
}

/** Aplica no conjunto de itens o valor digitado no rodapé (Custo, Preço, Lucro ou Margem). */
export function applyFooterEdit(lines: EditableQuoteLine[], scope: FooterScope, field: FooterField, value: number): EditableQuoteLine[] {
  const hasCost = (line: EditableQuoteLine) => isInScope(line, scope) && lineTotals(line).cost != null && (lineTotals(line).cost ?? 0) > 0;

  if (field === "price") return scalePrices(lines, (line) => isInScope(line, scope), value);

  if (field === "margin") {
    return lines.map((line) => (hasCost(line) ? withMargin(line, toInputText(value, 1)) : line));
  }

  if (field === "profit") {
    const scopeCost = lines.filter(hasCost).reduce((sum, line) => sum + (lineTotals(line).cost ?? 0), 0);
    return scalePrices(lines, hasCost, scopeCost + value);
  }

  // Custo: mantém a margem de cada linha, então o preço acompanha.
  const currentCost = lines.filter(hasCost).reduce((sum, line) => sum + (lineTotals(line).cost ?? 0), 0);
  if (currentCost <= 0) return lines;
  const factor = value / currentCost;
  return lines.map((line) => {
    if (!hasCost(line)) return line;
    // Sem margem calculada, `withCost` manteria o preço: fixa antes a margem atual da linha.
    const withCurrentMargin = parseInputNumber(line.marginText) == null ? withPrice(line, line.unitPriceText) : line;
    return withCost(withCurrentMargin, toInputText(roundCents((parseInputNumber(line.unitCostText) ?? 0) * factor)));
  });
}
