import { requireAppView } from "@/features/permissions/server/require-app-view";
import { AgendaModalFromChat } from "@/features/agenda/components/agenda-modal-from-chat";

// Saindo do Chat, a Agenda abre por cima da conversa (95% da tela). Link direto ou recarregar abre a página normal.
export default async function AgendaInterceptedFromChat() {
  await requireAppView("spacetime");
  return <AgendaModalFromChat />;
}
