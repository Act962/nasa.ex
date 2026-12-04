// Lê a planilha do catálogo (CSV com ; ou , ou colada do Excel, com tabulação) — spec 0161, RF-4.
// Função pura: a tela mostra a prévia e o servidor valida de novo antes de gravar.

import type { ProductKind } from "./quote-margin";

export interface CatalogSheetRow {
  line: number;
  name: string;
  sku: string;
  kind: ProductKind;
  unit: string;
  costValue: number | null;
  marginBps: number | null;
  value: number | null;
}

export interface CatalogSheetError {
  line: number;
  message: string;
}

export interface CatalogSheetResult {
  rows: CatalogSheetRow[];
  errors: CatalogSheetError[];
  /** Códigos que apareceram mais de uma vez: vale a última linha (CB-6). */
  repeatedSkus: string[];
}

const HEADER_ALIASES: Record<string, keyof Omit<CatalogSheetRow, "line">> = {
  nome: "name",
  descricao: "name",
  produto: "name",
  item: "name",
  codigo: "sku",
  cod: "sku",
  sku: "sku",
  referencia: "sku",
  tipo: "kind",
  categoria: "kind",
  unidade: "unit",
  un: "unit",
  und: "unit",
  custo: "costValue",
  "custo unitario": "costValue",
  "preco de custo": "costValue",
  margem: "marginBps",
  "margem %": "marginBps",
  markup: "marginBps",
  preco: "value",
  "preco de venda": "value",
  venda: "value",
  valor: "value",
};

const KIND_ALIASES: Record<string, ProductKind> = {
  "mao de obra": "LABOR",
  mo: "LABOR",
  labor: "LABOR",
  servico: "SERVICE",
  service: "SERVICE",
  material: "MATERIAL",
  insumo: "MATERIAL",
  materiais: "MATERIAL",
  peca: "PART",
  pecas: "PART",
  produto: "PART",
  part: "PART",
};

export function normalizeHeader(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "R$ 1.234,56", "1234.56", "1.234" (milhar) e "30%" viram número; vazio vira null (CB-7). */
export function parseSheetNumber(raw: string): number | null | "invalid" {
  const cleaned = raw.replace(/r\$|%|\s/gi, "").trim();
  if (cleaned === "") return null;
  let normalized = cleaned;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    normalized = cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(/,/g, "");
  } else if (cleaned.includes(",")) {
    normalized = cleaned.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, "");
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : "invalid";
}

function detectSeparator(headerLine: string): string {
  if (headerLine.includes("\t")) return "\t";
  return headerLine.split(";").length >= headerLine.split(",").length ? ";" : ",";
}

function splitLine(line: string, separator: string): string[] {
  const cells: string[] = [];
  let current = "";
  let isQuoted = false;
  for (let index = 0; index < line.length; index++) {
    const character = line[index];
    if (character === '"') {
      if (isQuoted && line[index + 1] === '"') {
        current += '"';
        index++;
      } else {
        isQuoted = !isQuoted;
      }
    } else if (character === separator && !isQuoted) {
      cells.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseCatalogSheet(text: string): CatalogSheetResult {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").filter((line) => line.trim() !== "");
  if (lines.length < 2) {
    return { rows: [], errors: [{ line: 1, message: "A planilha precisa de um cabeçalho e ao menos uma linha." }], repeatedSkus: [] };
  }
  const separator = detectSeparator(lines[0]);
  const columns = splitLine(lines[0], separator).map((header) => HEADER_ALIASES[normalizeHeader(header)] ?? null);
  if (!columns.includes("name")) {
    return { rows: [], errors: [{ line: 1, message: "Falta a coluna \"Nome\" no cabeçalho." }], repeatedSkus: [] };
  }

  const rowsBySku = new Map<string, CatalogSheetRow>();
  const seenSkus = new Set<string>();
  const repeatedSkus = new Set<string>();
  const errors: CatalogSheetError[] = [];

  lines.slice(1).forEach((rawLine, offset) => {
    const lineNumber = offset + 2;
    const cells = splitLine(rawLine, separator);
    const read = (field: keyof Omit<CatalogSheetRow, "line">) => {
      const columnIndex = columns.indexOf(field);
      return columnIndex >= 0 ? (cells[columnIndex] ?? "").trim() : "";
    };
    const name = read("name");
    if (!name) {
      errors.push({ line: lineNumber, message: "Linha sem nome." });
      return;
    }
    const costValue = parseSheetNumber(read("costValue"));
    const value = parseSheetNumber(read("value"));
    const margin = parseSheetNumber(read("marginBps"));
    if (costValue === "invalid" || value === "invalid" || margin === "invalid") {
      errors.push({ line: lineNumber, message: `"${name}": custo, margem ou preço não é número.` });
      return;
    }
    if (costValue == null && value == null) {
      errors.push({ line: lineNumber, message: `"${name}": informe o custo ou o preço.` });
      return;
    }
    const kindText = normalizeHeader(read("kind"));
    const sku = read("sku") || name.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    if (seenSkus.has(sku)) repeatedSkus.add(sku);
    seenSkus.add(sku);
    rowsBySku.set(sku, {
      line: lineNumber,
      name,
      sku,
      kind: KIND_ALIASES[kindText] ?? "MATERIAL",
      unit: read("unit") || "un",
      costValue,
      marginBps: margin == null ? null : Math.round(margin * 100),
      value,
    });
  });

  return { rows: [...rowsBySku.values()], errors, repeatedSkus: [...repeatedSkus] };
}
