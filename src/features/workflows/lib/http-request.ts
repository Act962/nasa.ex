// Passo "Requisição HTTP" (spec 0168): dados, saídas e limites. Sem `server-only`: o editor usa as mesmas regras.
import { toWritableVariableName } from "@/features/attendance-flows/lib/nodes";

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export const HTTP_METHODS_WITH_BODY: readonly HttpMethod[] = ["POST", "PUT", "PATCH", "DELETE"];
export const HTTP_REQUEST_OUTPUTS = { success: "main", failed: "failed" } as const;
export const DEFAULT_HTTP_RESPONSE_VARIABLE = "httpResponse";
export const MAX_HTTP_HEADERS = 10;
export const HTTP_TIMEOUT_MS = 10_000;
export const MAX_HTTP_REQUEST_BODY_BYTES = 100_000;
export const MAX_HTTP_RESPONSE_BYTES = 64_000;
/** Variável que pede o resumo da conversa pela IA (2★, cobrado só quando sai). */
export const AI_SUMMARY_PLACEHOLDER = "{{resumo_ia}}";

// O próprio envio define esses; vindos do usuário, quebrariam o pedido ou enganariam o servidor de destino.
const RESERVED_HEADERS = new Set(["host", "content-length", "connection", "transfer-encoding", "keep-alive", "upgrade", "te", "trailer"]);
const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/;

export interface HttpHeader {
  key: string;
  value: string;
}

export interface HttpRequestConfig {
  endpoint: string;
  method: HttpMethod;
  headers: HttpHeader[];
  body: string;
  variableName: string;
}

type Fields = Record<string, unknown>;

function asFields(value: unknown): Fields {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {};
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Os cabeçalhos como a pessoa digitou, inclusive linhas em branco (o editor mostra; o envio ignora). */
export function rawHttpHeaders(data: unknown): HttpHeader[] {
  const headers = asFields(data).headers;
  return Array.isArray(headers) ? headers.map((header) => ({ key: asText(asFields(header).key), value: asText(asFields(header).value) })) : [];
}

export function headerNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  if (!HEADER_NAME.test(trimmed)) return `Nome de cabeçalho inválido: ${trimmed}`;
  if (RESERVED_HEADERS.has(trimmed.toLowerCase())) return `O cabeçalho ${trimmed} é definido pelo envio`;
  return null;
}

/** Passos gerados gravam em `data.action`; a janela do editor grava na raiz, que vence (mesma regra do motor clássico). */
export function parseHttpRequest(data: unknown): HttpRequestConfig {
  const fields = { ...asFields(asFields(data).action), ...asFields(data) };
  const method = String(fields.method ?? "").toUpperCase();
  return {
    endpoint: asText(fields.endpoint).trim(),
    method: HTTP_METHODS.includes(method as HttpMethod) ? (method as HttpMethod) : "GET",
    headers: rawHttpHeaders(fields)
      .filter((header) => header.key.trim() && !headerNameProblem(header.key))
      .slice(0, MAX_HTTP_HEADERS)
      .map((header) => ({ key: header.key.trim(), value: header.value })),
    body: asText(fields.body),
    variableName: httpResponseVariableOf(fields.variableName),
  };
}

/** Nome em que a resposta fica, já como o motor grava (o editor mostra este, não o digitado). */
export function httpResponseVariableOf(typedName: unknown): string {
  return toWritableVariableName(typedName) || DEFAULT_HTTP_RESPONSE_VARIABLE;
}

export function hasHttpBody(method: HttpMethod): boolean {
  return HTTP_METHODS_WITH_BODY.includes(method);
}

/** O que falta para o passo funcionar, em palavras; vazio = pronto. */
export function httpRequestProblems(data: unknown): string[] {
  const config = parseHttpRequest(data);
  const problems: string[] = [];
  if (!config.endpoint) problems.push("Informe a URL");
  else if (!/^https?:\/\//i.test(config.endpoint)) problems.push("A URL começa com https:// ou http://");
  for (const header of rawHttpHeaders(data)) {
    const problem = headerNameProblem(header.key);
    if (problem) problems.push(problem);
  }
  return problems;
}

export const PLACEHOLDER_PATTERN = /\{\{[^{}]+\}\}/g;

export function isHttpRequestTemplateJson(body: string): boolean {
  // Cada {{...}} vira 0 só para conferir a forma (vale entre aspas e solto); o preenchimento real escapa o valor.
  if (!body.trim()) return false;
  try {
    JSON.parse(body.replace(PLACEHOLDER_PATTERN, "0"));
    return true;
  } catch {
    return false;
  }
}

function isInsideJsonString(template: string, index: number): boolean {
  let isInside = false;
  for (let position = 0; position < index; position += 1) {
    const char = template[position];
    if (char === "\\" && isInside) position += 1;
    else if (char === '"') isInside = !isInside;
  }
  return isInside;
}

function isJsonText(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Preenche um corpo JSON sem quebrá-lo (RF-3): entre aspas o valor entra escapado; solto, entra como JSON
 * (número, objeto) ou vira texto entre aspas.
 */
export function fillJsonTemplate(template: string, valueOf: (placeholder: string) => string): string {
  return template.replace(PLACEHOLDER_PATTERN, (placeholder, offset: number) => {
    const value = valueOf(placeholder);
    if (isInsideJsonString(template, offset)) return JSON.stringify(value).slice(1, -1);
    return value.trim() && isJsonText(value) ? value : JSON.stringify(value);
  });
}
