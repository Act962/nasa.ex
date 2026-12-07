import { NodeExecutor } from "@/features/tracking-executions/types";
import { httpRequestChannel } from "@/inngest/channels/http-request";
import { NonRetriableError } from "inngest";
import prisma from "@/lib/prisma";
import { AI_SUMMARY_PLACEHOLDER, DEFAULT_HTTP_RESPONSE_VARIABLE, parseHttpRequest } from "@/features/workflows/lib/http-request";
import { buildHttpRequestInput, loadAiSummaryForLead, needsAiSummary, sendHttpRequest } from "@/features/workflows/lib/http-request-send";
import { interpolate, type WorkflowContext } from "@/features/workflows/lib/workflow-context";
import type { LeadContext } from "../../schemas";
import { applyVariables, buildLeadVariables } from "../../lib/interpolate-message";

// O motor clássico guarda a resposta na raiz do contexto: esses nomes apagariam o lead e o resto da execução.
const RESERVED_CONTEXT_KEYS = new Set(["lead", "leadMessage", "realTime", "workflowId"]);

/** Variáveis do lead (as do Enviar Mensagem, mais `{{lead_id}}`, spec 0159 RF-10); vazio sem lead. */
async function loadLeadVariables(leadContext: LeadContext | undefined): Promise<Record<string, string>> {
  if (!leadContext?.id) return {};
  const lead = await prisma.lead.findUnique({
    where: { id: leadContext.id },
    include: {
      status: { select: { name: true } },
      tracking: { select: { name: true } },
      responsible: { select: { name: true } },
    },
  });
  return lead ? { ...buildLeadVariables(lead), "{{lead_id}}": lead.id } : {};
}

// Requisição HTTP do modo normal (spec 0168). Sem nova tentativa: um POST repetido duplicaria o que o sistema de fora faz.
export const httpRequestExecutor: NodeExecutor<Record<string, unknown>> = async ({ data, nodeId, context, step, publish }) => {
  await publish(httpRequestChannel().status({ nodeId, status: "loading" }));
  const config = parseHttpRequest(data);
  if (!config.endpoint) {
    await publish(httpRequestChannel().status({ nodeId, status: "error" }));
    throw new NonRetriableError("Informe a URL da Requisição HTTP");
  }

  const outcome = await step.run("http-request", async () => {
    const leadContext = context.lead as LeadContext | undefined;
    const leadVariables = await loadLeadVariables(leadContext);
    const aiSummary = leadContext?.id && needsAiSummary(config) ? await loadAiSummaryForLead(leadContext.id) : "";
    const valueOf = (placeholder: string) => {
      if (placeholder === AI_SUMMARY_PLACEHOLDER) return aiSummary;
      if (placeholder in leadVariables) return applyVariables(placeholder, leadVariables);
      // Respostas de passos anteriores ({{httpResponse.data.id}}) e o que mais estiver no contexto.
      return interpolate(context as unknown as WorkflowContext, placeholder);
    };
    return sendHttpRequest(buildHttpRequestInput(config, valueOf));
  });

  if (!outcome.ok) {
    await publish(httpRequestChannel().status({ nodeId, status: "error" }));
    throw new NonRetriableError(`Requisição HTTP falhou: ${outcome.error ?? `status ${outcome.status}`}`);
  }
  await publish(httpRequestChannel().status({ nodeId, status: "success" }));
  const responseKey = RESERVED_CONTEXT_KEYS.has(config.variableName) ? DEFAULT_HTTP_RESPONSE_VARIABLE : config.variableName;
  return { ...context, [responseKey]: outcome };
};
