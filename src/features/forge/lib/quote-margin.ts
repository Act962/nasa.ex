// Custo, margem e preço do orçamento (spec 0161). Funções puras, usadas na tela e no servidor.
// Margem é sobre o custo: preço = custo × (1 + margem). Valores em reais; margem em bps (3000 = 30%).

export const PRODUCT_KINDS = ["LABOR", "MATERIAL", "PART", "SERVICE"] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

export const PRODUCT_KIND_LABELS: Record<ProductKind, string> = {
  LABOR: "Mão de obra",
  MATERIAL: "Material",
  PART: "Peça",
  SERVICE: "Serviço",
};

export const SERVICE_UNITS = ["un", "m", "m²", "kg", "h", "barra", "chapa", "peça", "litro", "diária", "serv"] as const;

export interface KindMargins {
  LABOR: number;
  MATERIAL: number;
  PART: number;
  SERVICE: number;
}

const roundMoney = (value: number) => Math.round(value * 100) / 100;

/** Preço sugerido a partir do custo e da margem (CA-3). */
export function priceFromCost(unitCost: number, marginBps: number): number {
  return roundMoney(unitCost * (1 + marginBps / 10000));
}

/** Margem em bps a partir de custo e preço; nula sem custo (CB-1, CB-2). */
export function marginBpsFromPrice(unitCost: number | null, unitPrice: number): number | null {
  if (unitCost == null || unitCost <= 0) return null;
  return Math.round((unitPrice / unitCost - 1) * 10000);
}

/** Margem de entrada de um item: linha > produto > tipo > 0 (RF-13, CA-11). */
export function resolveDefaultMarginBps(params: {
  lineMarginBps?: number | null;
  productMarginBps?: number | null;
  kind: ProductKind;
  kindMargins: KindMargins;
}): number {
  if (params.lineMarginBps != null) return params.lineMarginBps;
  if (params.productMarginBps != null) return params.productMarginBps;
  return params.kindMargins[params.kind] ?? 0;
}

export interface QuoteLine {
  kind: ProductKind;
  quantity: number;
  /** Custo por unidade; nulo = item sem custo cadastrado. */
  unitCost: number | null;
  unitPrice: number;
  /** Desconto em R$ da linha. */
  discount?: number;
}

export interface KindSummary {
  kind: ProductKind;
  cost: number;
  price: number;
  profit: number;
  marginBps: number | null;
  linesWithoutCost: number;
}

export interface QuoteSummary {
  byKind: KindSummary[];
  cost: number;
  /** Preço depois dos descontos das linhas e do desconto geral (CB-5). */
  price: number;
  profit: number;
  marginBps: number | null;
  generalDiscount: number;
  linesWithoutCost: number;
}

function linePrice(line: QuoteLine): number {
  return line.quantity * line.unitPrice - (line.discount ?? 0);
}

function summarizeGroup(kind: ProductKind, lines: QuoteLine[]): KindSummary {
  const price = lines.reduce((sum, line) => sum + linePrice(line), 0);
  const costedLines = lines.filter((line) => line.unitCost != null);
  const cost = costedLines.reduce((sum, line) => sum + line.quantity * (line.unitCost ?? 0), 0);
  const costedPrice = costedLines.reduce((sum, line) => sum + linePrice(line), 0);
  return {
    kind,
    cost: roundMoney(cost),
    price: roundMoney(price),
    profit: roundMoney(costedPrice - cost),
    marginBps: cost > 0 ? Math.round((costedPrice / cost - 1) * 10000) : null,
    linesWithoutCost: lines.length - costedLines.length,
  };
}

/**
 * Rodapé do orçamento por tipo e no total (RF-6, CA-12). O desconto geral entra só no total:
 * ele não pertence a um tipo. A margem considera apenas linhas com custo.
 */
export function summarizeQuote(lines: QuoteLine[], general?: { type: "PERCENTUAL" | "FIXO"; value: number } | null): QuoteSummary {
  const byKind = PRODUCT_KINDS.map((kind) =>
    summarizeGroup(kind, lines.filter((line) => line.kind === kind)),
  ).filter((group) => group.price !== 0 || group.cost !== 0 || group.linesWithoutCost > 0);

  const subtotal = lines.reduce((sum, line) => sum + linePrice(line), 0);
  const generalDiscount = !general || !general.value
    ? 0
    : general.type === "PERCENTUAL" ? subtotal * (general.value / 100) : general.value;
  const costedSubtotal = lines.filter((line) => line.unitCost != null).reduce((sum, line) => sum + linePrice(line), 0);
  const cost = lines.reduce((sum, line) => sum + (line.unitCost != null ? line.quantity * line.unitCost : 0), 0);
  // O desconto geral reduz a parte com custo na mesma proporção do subtotal.
  const costedPrice = subtotal > 0 ? costedSubtotal - generalDiscount * (costedSubtotal / subtotal) : costedSubtotal;

  return {
    byKind,
    cost: roundMoney(cost),
    price: roundMoney(subtotal - generalDiscount),
    profit: roundMoney(costedPrice - cost),
    marginBps: cost > 0 ? Math.round((costedPrice / cost - 1) * 10000) : null,
    generalDiscount: roundMoney(generalDiscount),
    linesWithoutCost: lines.filter((line) => line.unitCost == null).length,
  };
}

/** "+/- % em todos os itens" (RF-7, CA-5): aplica o percentual sobre o preço de cada linha. */
export function applyGeneralAdjustment(unitPrices: number[], percent: number): number[] {
  return unitPrices.map((unitPrice) => roundMoney(unitPrice * (1 + percent / 100)));
}

export function formatMarginBps(marginBps: number | null): string {
  if (marginBps == null) return "—";
  return `${(marginBps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}
