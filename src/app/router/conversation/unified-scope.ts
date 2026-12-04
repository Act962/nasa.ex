import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { listUnifiedChatTrackings } from "@/features/tracking-chat/server/unified-chat-scope";

// Funis e empresas da visão "Todas as empresas" do chat (spec 0160). A tela usa para decidir
// se mostra a opção, assinar o tempo real de cada funil e pôr o selo da empresa no contato.
export const getUnifiedChatScope = base
  .use(requiredAuthMiddleware)
  .route({ method: "GET", path: "/conversation/unified-scope", summary: "Unified chat scope" })
  .handler(async ({ context }) => {
    const trackings = await listUnifiedChatTrackings(context.user.id);
    const organizationCount = new Set(trackings.map((tracking) => tracking.organization.id)).size;
    return { trackings, organizationCount };
  });
