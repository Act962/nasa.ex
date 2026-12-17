import { waIdLookupVariants } from "@/features/tracking-chat/lib/providers/adapters/meta-cloud/normalize-phone";

/** Nome que o ÓRBITA dá ao lead quando o WhatsApp não manda nome. */
export const PLACEHOLDER_LEAD_NAME = "Sem nome";

/**
 * Lead ainda sem nome de verdade: vazio, "Sem nome" ou o próprio telefone (lead criado pelo histórico da
 * coexistência, que não traz nome). Só esses podem ser renomeados com o nome do perfil ou da agenda.
 */
export function isPlaceholderLeadName(name: string | null, phone: string): boolean {
  const trimmed = name?.trim() ?? "";
  if (!trimmed || trimmed === PLACEHOLDER_LEAD_NAME) return true;
  const nameDigits = trimmed.replace(/\D/g, "");
  if (!nameDigits || nameDigits.length !== trimmed.replace(/[\s()+-]/g, "").length) return false;
  return waIdLookupVariants(phone.replace(/\D/g, "")).includes(nameDigits);
}
