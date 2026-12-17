import "server-only";
import { InstanceNotFoundError } from "./outbound-errors";
import { resolveOutboundProvider } from "./resolve-outbound-provider";

/**
 * Visto azul (e "digitando…", com `showTyping`) para o cliente no WhatsApp oficial. Nos outros providers não faz
 * nada: a Uazapi já marca como lida ao enviar. Nunca lança: falhar aqui não pode travar o chat nem a IA.
 */
export async function markInboundReadOnWhatsapp(params: {
  trackingId: string;
  externalMessageId: string;
  showTyping?: boolean;
}): Promise<void> {
  try {
    const resolved = await resolveOutboundProvider(params.trackingId);
    if (!resolved.provider.markInboundRead) return;
    await resolved.provider.markInboundRead({
      externalMessageId: params.externalMessageId,
      showTyping: params.showTyping,
    });
  } catch (error) {
    // Funil sem número de WhatsApp (só Instagram, por exemplo): não há visto a mandar.
    if (error instanceof InstanceNotFoundError) return;
    console.warn("[whatsapp] mark_inbound_read_failed", {
      trackingId: params.trackingId,
      error: error instanceof Error ? error.message.slice(0, 200) : "erro",
    });
  }
}
