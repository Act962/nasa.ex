import "server-only";
import { resolvePublicOrigin } from "@/lib/public-origin";
import type { WebhookEnvelope } from "@/modules/webhooks";

/** Exemplo do corpo para o "Enviar evento de teste". */
export function buildTestEnvelope(eventId: string, organization: { id: string; name: string }): WebhookEnvelope {
  return {
    id: eventId,
    type: "lead.created",
    createdAt: new Date().toISOString(),
    organization,
    data: {
      test: true,
      lead: {
        id: "lead_teste",
        name: "Maria Souza (teste)",
        email: "maria@exemplo.com",
        phone: "5586999999999",
        source: "DEFAULT",
        temperature: "COLD",
        amount: 0,
        situation: "ACTIVE",
        tracking: { id: "trk_teste", name: "Funil de teste" },
        status: { id: "st_teste", name: "Novo lead" },
        responsible: null,
        tags: [{ id: "tag_teste", name: "Instagram" }],
        utm: null,
        url: `${resolvePublicOrigin()}/contatos`,
      },
      change: { origin: "MANUAL", sourceName: null },
    },
  };
}
