import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sendHttpRequest } from "@/features/workflows/lib/http-request-send";
import { WEBHOOK_SIGNATURE_HEADER } from "../domain/event-catalog";
import type { TransportResult, WebhookTransport } from "../ports";

// POST assinado. O envio reaproveita o da Requisição HTTP (spec 0168): IP conferido e preso na conexão,
// 10 s de teto, sem seguir redirecionamento.

const MAX_STORED_RESPONSE_CHARS = 2048;
const USER_AGENT = "Orbita-Webhooks/1.0";

export function generateWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

export function signWebhookBody(secret: string, timestamp: number, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

const SIGNATURE_MAX_AGE_SECONDS = 300;

/** Confere um aviso que chega de volta assinado com o segredo do destino, no mesmo formato do envio. */
export function isWebhookSignatureValid(params: { secret: string; signatureHeader: string; body: string; nowSeconds: number }): boolean {
  const signatureParts = new Map(
    params.signatureHeader.split(",").map((part) => {
      const [key, ...rest] = part.trim().split("=");
      return [key, rest.join("=")] as const;
    }),
  );
  const timestamp = Number(signatureParts.get("t"));
  const receivedSignature = signatureParts.get("v1") ?? "";
  if (!Number.isFinite(timestamp) || timestamp <= 0) return false;
  if (Math.abs(params.nowSeconds - timestamp) > SIGNATURE_MAX_AGE_SECONDS) return false;
  const expectedBuffer = Buffer.from(signWebhookBody(params.secret, timestamp, params.body));
  const receivedBuffer = Buffer.from(receivedSignature);
  return expectedBuffer.length === receivedBuffer.length && timingSafeEqual(expectedBuffer, receivedBuffer);
}

function toStoredResponse(data: unknown): string | null {
  if (data === null || data === undefined) return null;
  const text = typeof data === "string" ? data : JSON.stringify(data);
  return text.length > MAX_STORED_RESPONSE_CHARS ? `${text.slice(0, MAX_STORED_RESPONSE_CHARS)}…` : text;
}

export class SignedHttpTransport implements WebhookTransport {
  async send(params: { url: string; secret: string; eventType: string; deliveryId: string; body: string }): Promise<TransportResult> {
    const timestamp = Math.floor(Date.now() / 1000);
    const startedAt = Date.now();
    const outcome = await sendHttpRequest({
      url: params.url,
      method: "POST",
      isJsonBody: true,
      body: params.body,
      headers: [
        { key: "content-type", value: "application/json" },
        { key: "user-agent", value: USER_AGENT },
        { key: "X-Orbita-Event", value: params.eventType },
        { key: "X-Orbita-Delivery", value: params.deliveryId },
        { key: WEBHOOK_SIGNATURE_HEADER, value: `t=${timestamp},v1=${signWebhookBody(params.secret, timestamp, params.body)}` },
      ],
    });
    return {
      isOk: outcome.ok,
      status: outcome.status,
      body: toStoredResponse(outcome.data),
      error: outcome.ok ? null : (outcome.error ?? null),
      durationMs: Date.now() - startedAt,
    };
  }
}
