import { z } from "zod";
import { describeWhatsappPhoneProblem } from "@/utils/format-phone";

const BRAZIL_PREFIX = "+55";

/** Telefone do cadastro no formato do perfil: "+DDI número" ("+55 86999538570"), ou "" para apagar. */
export const profilePhoneSchema = z
  .string()
  .trim()
  .max(32)
  .regex(/^\+\d{1,4}\s?\d{6,15}$/, "Use o formato DDI + Telefone, ex: +55 11999999999")
  .or(z.literal(""));

/** Problema de formato de WhatsApp do telefone do cadastro; só confere número brasileiro. */
export function describeProfilePhoneProblem(phone: string): string | null {
  if (!phone.startsWith(BRAZIL_PREFIX)) return null;
  return describeWhatsappPhoneProblem(phone);
}
