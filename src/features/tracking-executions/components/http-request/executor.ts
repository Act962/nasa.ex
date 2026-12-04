import { NodeExecutor } from "@/features/tracking-executions/types";
import { httpRequestChannel } from "@/inngest/channels/http-request";
import { NonRetriableError } from "inngest";
import ky, { type Options as KyOptions } from "ky";
import { isPubliclyFetchable } from "@/features/trafego/server/lib/release/fetch-site";
import prisma from "@/lib/prisma";
import type { LeadContext } from "../../schemas";
import { applyVariables, buildLeadVariables } from "../../lib/interpolate-message";

/** Corpo com as variáveis do lead (spec 0159, RF-10): as mesmas do Enviar Mensagem, mais `{{lead_id}}`. */
async function interpolateBody(body: string, leadContext: LeadContext | undefined): Promise<string> {
  if (!leadContext?.id || !body.includes("{{")) return body;
  const lead = await prisma.lead.findUnique({
    where: { id: leadContext.id },
    include: {
      status: { select: { name: true } },
      tracking: { select: { name: true } },
      responsible: { select: { name: true } },
    },
  });
  if (!lead) return body;
  const variables: Record<string, string> = { ...buildLeadVariables(lead), "{{lead_id}}": lead.id };
  // Corpo JSON: aspas, barras e quebras de linha do valor não podem quebrar o JSON.
  const isJsonBody = isJsonText(body.replace(/\{\{[^}]+\}\}/g, "x"));
  const safeVariables = isJsonBody
    ? Object.fromEntries(Object.entries(variables).map(([key, value]) => [key, JSON.stringify(value ?? "").slice(1, -1)]))
    : variables;
  return applyVariables(body, safeVariables);
}

function isJsonText(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

type HttpRequestData = {
  endpoint?: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: string;
};

export const httpRequestExecutor: NodeExecutor<HttpRequestData> = async ({
  data,
  nodeId,
  context,
  step,
  publish,
}) => {
  await publish(
    httpRequestChannel().status({
      nodeId,
      status: "loading",
    }),
  );

  // TODO: Publish "loading" state for manual trigger
  if (!data.endpoint) {
    // Todo: Publish "error" state for manual trigger
    await publish(
      httpRequestChannel().status({
        nodeId,
        status: "error",
      }),
    );
    throw new NonRetriableError("Endpoint is required");
  }

  // A resposta fica no histórico do fluxo: endereço interno (localhost, rede privada, metadados da nuvem)
  // deixaria uma empresa ler o que roda dentro do servidor.
  if (!isPubliclyFetchable(data.endpoint)) {
    await publish(httpRequestChannel().status({ nodeId, status: "error" }));
    throw new NonRetriableError("Endereço interno não é permitido na Requisição HTTP");
  }

  const result = await step.run("http-request", async () => {
    try {
      const endpoint = data.endpoint!;
      const method = data.method || "GET";

      const options: KyOptions = { method };

      if (["POST", "PUT", "PATCH"].includes(method) && data.body) {
        const body = await interpolateBody(data.body, context.lead as LeadContext | undefined);
        options.body = body;
        if (isJsonText(body)) options.headers = { "content-type": "application/json" };
      }

      const response = await ky(endpoint, options);
      const contentType = response.headers.get("content-type");
      const responseData = contentType?.includes("application/json")
        ? await response.json()
        : await response.text();

      await publish(
        httpRequestChannel().status({
          nodeId,
          status: "success",
        }),
      );

      return {
        ...context,
        httpResponse: {
          status: response.status,
          statusText: response.statusText,
          data: responseData,
        },
      };
    } catch (error) {
      await publish(
        httpRequestChannel().status({
          nodeId,
          status: "error",
        }),
      );
      throw error;
    }
  });

  return result;
};
