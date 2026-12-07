import "server-only";
import { AI_SUMMARY_PLACEHOLDER, HTTP_REQUEST_OUTPUTS, parseHttpRequest } from "../http-request";
import { buildHttpRequestInput, loadAiSummaryForLead, needsAiSummary, sendHttpRequest } from "../http-request-send";
import type { NodeExecutor } from "../run-workflow";
import { interpolate } from "../workflow-context";
import { createMessageFiller } from "./message-variables";

// Requisição HTTP no Modo Agente e no FlowAstro (spec 0168): falha não para o fluxo, sai por "failed" (RF-6).
export const httpRequestAgentExecutor: NodeExecutor = async ({ data, context, dryRun }) => {
  const config = parseHttpRequest(data);
  if (!config.endpoint) {
    return { output: { error: "endpoint_missing" }, chosenOutput: HTTP_REQUEST_OUTPUTS.failed, status: "SUCCESS", errorMessage: "Requisição HTTP sem URL" };
  }

  const leadId = typeof context.lead?.id === "string" ? context.lead.id : null;
  const fillMessage = (leadId ? await createMessageFiller(context, leadId) : null) ?? ((text: string) => interpolate(context, text));
  // `{{lead_id}}` é a mesma variável do modo normal (spec 0159, RF-10).
  const fillText = (placeholder: string) => (placeholder === "{{lead_id}}" ? (leadId ?? "") : fillMessage(placeholder));
  const usesAiSummary = needsAiSummary(config);
  if (dryRun) {
    const preview = buildHttpRequestInput(config, (placeholder) => (placeholder === AI_SUMMARY_PLACEHOLDER ? "(resumo da IA)" : fillText(placeholder)));
    return { output: { dryRun: true, method: preview.method, url: preview.url, body: preview.body?.slice(0, 500) ?? null }, chosenOutput: HTTP_REQUEST_OUTPUTS.success };
  }

  const aiSummary = leadId && usesAiSummary ? await loadAiSummaryForLead(leadId) : "";
  const outcome = await sendHttpRequest(
    buildHttpRequestInput(config, (placeholder) => (placeholder === AI_SUMMARY_PLACEHOLDER ? aiSummary : fillText(placeholder))),
  );
  return {
    output: {
      vars: { [config.variableName]: outcome },
      method: config.method,
      status: outcome.status,
      ...(outcome.error ? { error: outcome.error } : {}),
      ...(usesAiSummary ? { aiSummary: aiSummary ? "ok" : "unavailable" } : {}),
    },
    chosenOutput: outcome.ok ? HTTP_REQUEST_OUTPUTS.success : HTTP_REQUEST_OUTPUTS.failed,
    status: "SUCCESS",
    // Segue pela saída de falha, mas o histórico do fluxo mostra o motivo (nas automações não há essa saída).
    ...(outcome.ok ? {} : { errorMessage: `Requisição HTTP falhou: ${outcome.error ?? `status ${outcome.status}`}` }),
  };
};
