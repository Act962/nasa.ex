// Modelos prontos para o criador de templates (spec 0040, RF-2). Utilidade é
// não-promocional e ligada à conta do cliente — sem oferta, cupom ou "renove",
// senão a Meta reclassifica como Marketing.

import type { TemplateDraft } from "./parse-template-components";
import { DEFAULT_TEMPLATE_LANGUAGE } from "./template-constants";

export interface TemplatePreset {
  id: string;
  label: string;
  draft: TemplateDraft;
}

export const STARS_FRIENDS_PRESET_ID = "stars-friends";

export function buildInChatUrl(origin: string, organizationSlug: string): string {
  return `${origin.replace(/\/$/, "")}/whatsapp/${organizationSlug}`;
}

export function starsFriendsUtilityPreset(inChatUrl: string): TemplatePreset {
  return {
    id: STARS_FRIENDS_PRESET_ID,
    label: "Saldo STARS FRIENDS (Utilidade)",
    draft: {
      name: "saldo_stars_friends",
      language: DEFAULT_TEMPLATE_LANGUAGE,
      category: "UTILITY",
      header: { type: "NONE" },
      bodyText:
        "Olá {{1}}, seu saldo de pontos STARS FRIENDS foi atualizado. Acompanhe seu saldo e seu histórico pelo nosso canal de atendimento.",
      bodyExamples: ["Maria"],
      footer: "Mensagem sobre a sua conta",
      buttons: [{ type: "URL", text: "Ver meu saldo", urlType: "STATIC", url: inChatUrl }],
    },
  };
}

export function resolveTemplatePreset(presetId: string | undefined, inChatUrl: string | null): TemplatePreset | null {
  if (presetId === STARS_FRIENDS_PRESET_ID && inChatUrl) return starsFriendsUtilityPreset(inChatUrl);
  return null;
}
