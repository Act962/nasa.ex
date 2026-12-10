import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { findChats } from "@/http/uazapi/find-chat";
import { z } from "zod";
import { findOrgUazapiInstance } from "../access";

const GROUP_FETCH_LIMIT = 300;
const GROUP_RESULT_LIMIT = 50;

export const listChecklistGroups = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ instanceId: z.string(), search: z.string().optional() }))
  .handler(async ({ input, context, errors }) => {
    const instance = await findOrgUazapiInstance(
      input.instanceId,
      context.org.id,
    );
    if (!instance?.apiKey) {
      throw errors.NOT_FOUND({ message: "Número de WhatsApp não encontrado" });
    }
    if (instance.status !== "CONNECTED") {
      throw errors.BAD_REQUEST({
        message: "O número de WhatsApp está desconectado",
      });
    }
    const response = await findChats(
      instance.apiKey,
      { wa_isGroup: true, limit: GROUP_FETCH_LIMIT, offset: 0 },
      instance.baseUrl ?? undefined,
    );
    const normalizedSearch =
      input.search?.trim().toLocaleLowerCase("pt-BR") ?? "";
    return response.chats
      .filter((chat) => chat.wa_chatid?.endsWith("@g.us"))
      .map((chat) => ({
        jid: chat.wa_chatid,
        name: chat.wa_name || chat.name || chat.wa_chatid,
      }))
      .filter((group) =>
        normalizedSearch
          ? group.name.toLocaleLowerCase("pt-BR").includes(normalizedSearch)
          : true,
      )
      .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"))
      .slice(0, GROUP_RESULT_LIMIT);
  });
