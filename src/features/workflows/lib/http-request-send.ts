import "server-only";
import { request as requestHttp, validateHeaderValue, type IncomingMessage } from "node:http";
import { request as requestHttps } from "node:https";
import { isIP } from "node:net";
import { isPublicAddress, pinnedLookup, resolvePublicAddress, UnsafeSiteAddressError, type ResolvedAddress } from "@/lib/safe-public-url";
import prisma from "@/lib/prisma";
import { summarizeLeadConversation } from "@/features/ia/server/conversation-summary";
import {
  AI_SUMMARY_PLACEHOLDER,
  fillJsonTemplate,
  hasHttpBody,
  HTTP_TIMEOUT_MS,
  isHttpRequestTemplateJson,
  MAX_HTTP_REQUEST_BODY_BYTES,
  MAX_HTTP_RESPONSE_BYTES,
  PLACEHOLDER_PATTERN,
  type HttpHeader,
  type HttpMethod,
  type HttpRequestConfig,
} from "./http-request";

// Envio do passo "Requisição HTTP" (spec 0168, RNF-1 a RNF-3): IP conferido e preso na conexão, sem seguir
// redirecionamento, sem nova tentativa e com teto de tempo e de tamanho.

export interface HttpRequestInput {
  url: string;
  method: HttpMethod;
  headers: HttpHeader[];
  body: string | null;
  isJsonBody: boolean;
}

export interface HttpRequestOutcome {
  ok: boolean;
  status: number | null;
  statusText: string;
  data: unknown;
  truncated?: boolean;
  error?: string;
}

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home", ".test", ".intranet", ".corp"];

const ERROR_MESSAGES: Record<string, string> = {
  invalid_url: "URL inválida",
  not_http: "A URL precisa começar com https:// ou http://",
  credentials_in_url: "Usuário e senha não podem ir na URL; use um cabeçalho",
  local_host: "Endereço interno não é permitido",
  private_address: "Endereço interno não é permitido",
  dns_failed: "Não encontrei esse endereço",
  body_too_large: "O corpo passa de 100 KB",
  invalid_header_value: "Um cabeçalho tem caractere que o HTTP não aceita (emoji ou letra especial)",
  timeout: "O sistema de destino não respondeu em 10 segundos",
};

function failure(error: string, status: number | null = null): HttpRequestOutcome {
  return { ok: false, status, statusText: "", data: null, error: ERROR_MESSAGES[error] ?? error };
}

async function resolveTarget(rawUrl: string): Promise<{ url: URL; resolved: ResolvedAddress }> {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new UnsafeSiteAddressError("invalid_url");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new UnsafeSiteAddressError("not_http");
  if (url.username || url.password) throw new UnsafeSiteAddressError("credentials_in_url");
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const literalIp = hostname.replace(/^\[|\]$/g, "");
  const ipFamily = isIP(literalIp);
  if (ipFamily !== 0) {
    if (!isPublicAddress(literalIp)) throw new UnsafeSiteAddressError("private_address");
    return { url, resolved: { address: literalIp, family: ipFamily === 6 ? 6 : 4 } };
  }
  if (!hostname.includes(".") || hostname === "localhost" || BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    throw new UnsafeSiteAddressError("local_host");
  }
  return { url, resolved: await resolvePublicAddress(hostname) };
}

function readLimitedBody(incoming: IncomingMessage): Promise<{ text: string; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let receivedBytes = 0;
    incoming.on("data", (chunk: Buffer) => {
      if (receivedBytes + chunk.length > MAX_HTTP_RESPONSE_BYTES) {
        chunks.push(chunk.subarray(0, MAX_HTTP_RESPONSE_BYTES - receivedBytes));
        incoming.destroy();
        resolve({ text: Buffer.concat(chunks).toString("utf8"), truncated: true });
        return;
      }
      receivedBytes += chunk.length;
      chunks.push(chunk);
    });
    incoming.on("end", () => resolve({ text: Buffer.concat(chunks).toString("utf8"), truncated: false }));
    incoming.on("error", reject);
  });
}

function toResponseData(text: string, contentType: string, truncated: boolean): unknown {
  if (truncated || !contentType.includes("json")) return text;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function buildHeaders(input: HttpRequestInput, bodyBytes: number): Record<string, string> {
  const headers: Record<string, string> = { accept: "application/json, text/plain;q=0.9, */*;q=0.8", "user-agent": "OrbitaFlows/1.0" };
  for (const header of input.headers) headers[header.key.toLowerCase()] = header.value.replace(/[\r\n]+/g, " ");
  if (input.body !== null) {
    if (input.isJsonBody && !headers["content-type"]) headers["content-type"] = "application/json";
    headers["content-length"] = String(bodyBytes);
  }
  return headers;
}

/** O passo pede o resumo da IA em algum campo? Só então ele é gerado e cobrado (RF-7). */
export function needsAiSummary(config: HttpRequestConfig): boolean {
  // Corpo de GET não vai no pedido (buildHttpRequestInput descarta): não gera nem cobra o resumo por ele.
  const sentBody = hasHttpBody(config.method) ? config.body : "";
  return [config.endpoint, sentBody, ...config.headers.map((header) => header.value)].some((text) => text.includes(AI_SUMMARY_PLACEHOLDER));
}

/** Resumo da conversa do lead no funil dele; vazio quando não há conversa, Stars ou a IA falha. */
export async function loadAiSummaryForLead(leadId: string): Promise<string> {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { trackingId: true, tracking: { select: { organizationId: true } } } });
  if (!lead) return "";
  const conversation = await prisma.conversation.findFirst({ where: { leadId, trackingId: lead.trackingId }, select: { id: true } });
  if (!conversation) return "";
  const summary = await summarizeLeadConversation({ organizationId: lead.tracking.organizationId, conversationId: conversation.id });
  return summary.kind === "ok" ? summary.text : "";
}

/** Preenche URL, cabeçalhos e corpo, cada um do jeito que não quebra o pedido (RF-3). */
export function buildHttpRequestInput(config: HttpRequestConfig, valueOf: (placeholder: string) => string): HttpRequestInput {
  const url = config.endpoint.replace(PLACEHOLDER_PATTERN, (placeholder) => encodeURIComponent(valueOf(placeholder)));
  const headers = config.headers.map((header) => ({
    key: header.key,
    value: header.value.replace(PLACEHOLDER_PATTERN, (placeholder) => valueOf(placeholder).replace(/[\r\n]+/g, " ")),
  }));
  if (!hasHttpBody(config.method) || !config.body.trim()) return { url, method: config.method, headers, body: null, isJsonBody: false };
  const isJsonBody = isHttpRequestTemplateJson(config.body);
  const body = isJsonBody ? fillJsonTemplate(config.body, valueOf) : config.body.replace(PLACEHOLDER_PATTERN, valueOf);
  return { url, method: config.method, headers, body, isJsonBody };
}

type ResolvedTarget = { url: URL; resolved: ResolvedAddress };

/** A busca do endereço (DNS) também conta nos 10 s: DNS lento não pode segurar o passo além do prazo. */
function resolveTargetBefore(rawUrl: string, deadlineAt: number): Promise<ResolvedTarget | HttpRequestOutcome> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(failure("timeout")), Math.max(0, deadlineAt - Date.now()));
    resolveTarget(rawUrl)
      .then((target) => resolve(target))
      .catch((error: unknown) => resolve(failure(error instanceof UnsafeSiteAddressError ? error.message : "invalid_url")))
      .finally(() => clearTimeout(timer));
  });
}

export async function sendHttpRequest(input: HttpRequestInput): Promise<HttpRequestOutcome> {
  const deadlineAt = Date.now() + HTTP_TIMEOUT_MS;
  const resolution = await resolveTargetBefore(input.url, deadlineAt);
  if (!("resolved" in resolution)) return resolution;
  const target = resolution;
  const bodyBuffer = input.body !== null ? Buffer.from(input.body, "utf8") : null;
  if (bodyBuffer && bodyBuffer.length > MAX_HTTP_REQUEST_BODY_BYTES) return failure("body_too_large");

  const { url, resolved } = target;
  const isHttps = url.protocol === "https:";
  const request = isHttps ? requestHttps : requestHttp;

  // Cabeçalho com caractere que o HTTP não aceita (emoji, letras fora do latin-1) faz o Node lançar na hora de montar o pedido.
  const headers = buildHeaders(input, bodyBuffer?.length ?? 0);
  try {
    for (const [name, value] of Object.entries(headers)) validateHeaderValue(name, value);
  } catch {
    return failure("invalid_header_value");
  }

  return new Promise<HttpRequestOutcome>((resolve) => {
    let isSettled = false;
    let deadline: NodeJS.Timeout | undefined;
    const settle = (outcome: HttpRequestOutcome) => {
      if (isSettled) return;
      isSettled = true;
      clearTimeout(deadline);
      resolve(outcome);
    };
    const outgoing = request(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ""),
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: input.method,
        lookup: pinnedLookup(resolved),
        headers,
      },
      (incoming) => {
        const status = incoming.statusCode ?? 0;
        const contentType = String(incoming.headers["content-type"] ?? "").toLowerCase();
        readLimitedBody(incoming)
          .then(({ text, truncated }) =>
            settle({
              ok: status >= 200 && status < 300,
              status,
              statusText: incoming.statusMessage ?? "",
              data: toResponseData(text, contentType, truncated),
              ...(truncated ? { truncated: true } : {}),
              ...(status >= 200 && status < 300 ? {} : { error: `O sistema de destino respondeu ${status}` }),
            }),
          )
          .catch((error: unknown) => settle(failure(error instanceof Error ? error.message : String(error), status)));
      },
    );
    // O tempo vale para o pedido inteiro, não só para a conexão parada.
    deadline = setTimeout(() => {
      outgoing.destroy();
      settle(failure("timeout"));
    }, Math.max(0, deadlineAt - Date.now()));
    outgoing.on("error", (error) => settle(failure(error.message)));
    if (bodyBuffer) outgoing.write(bodyBuffer);
    outgoing.end();
  });
}
