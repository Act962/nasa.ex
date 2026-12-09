import "server-only";
import { isIP } from "node:net";
import { isPublicAddress, resolvePublicAddress, UnsafeSiteAddressError } from "@/lib/safe-public-url";

// Endereço do destino (spec 0176, RNF-3 e CA-6): só https, sem usuário e senha, nunca rede interna.
// Porta própria é aceita (n8n sem proxy). O envio confere o IP de novo e o prende na conexão.

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home", ".test", ".intranet", ".corp"];

const ERROR_MESSAGES: Record<string, string> = {
  invalid_url: "URL inválida",
  not_https: "Use um endereço https://",
  credentials_in_url: "Usuário e senha não podem ir na URL",
  local_host: "Endereço interno não é permitido",
  private_address: "Endereço interno não é permitido",
  dns_failed: "Não encontrei esse endereço",
};

export async function validateWebhookUrl(rawUrl: string): Promise<{ url: string } | { error: string }> {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return { error: ERROR_MESSAGES.invalid_url };
  }
  if (url.protocol !== "https:") return { error: ERROR_MESSAGES.not_https };
  if (url.username || url.password) return { error: ERROR_MESSAGES.credentials_in_url };
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const literalIp = hostname.replace(/^\[|\]$/g, "");
  if (isIP(literalIp) !== 0) {
    return isPublicAddress(literalIp) ? { url: url.toString() } : { error: ERROR_MESSAGES.private_address };
  }
  if (!hostname.includes(".") || hostname === "localhost" || BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return { error: ERROR_MESSAGES.local_host };
  }
  try {
    await resolvePublicAddress(hostname);
  } catch (error) {
    const code = error instanceof UnsafeSiteAddressError ? error.message : "dns_failed";
    return { error: ERROR_MESSAGES[code] ?? ERROR_MESSAGES.dns_failed };
  }
  url.hash = "";
  return { url: url.toString() };
}
