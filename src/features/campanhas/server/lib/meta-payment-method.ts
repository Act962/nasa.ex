import "server-only";
import { getWaba } from "@/http/whats-oficial";

export type MetaPaymentMethodStatus = "present" | "missing" | "unknown";

/**
 * Se a conta do WhatsApp tem forma de pagamento na Meta (`primary_funding_id`). Só informação, nunca barreira:
 * a Meta pode demorar a mostrar um cartão recém-cadastrado, e qualquer erro vira "unknown" em vez de "missing".
 */
export async function readMetaPaymentMethod(input: { wabaId: string; accessToken: string }): Promise<MetaPaymentMethodStatus> {
  try {
    const waba = await getWaba({ wabaId: input.wabaId, accessToken: input.accessToken, fields: "id,primary_funding_id" });
    return waba.primary_funding_id ? "present" : "missing";
  } catch {
    return "unknown";
  }
}
