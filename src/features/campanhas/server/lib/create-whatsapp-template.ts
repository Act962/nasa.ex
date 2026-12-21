import "server-only";
import { createMessageTemplate } from "@/http/whats-oficial";
import type { CreateTemplateInput } from "@/features/campanhas/schema/template-schemas";
import { resolveCampaignMetaCredentials } from "@/features/campanhas/server/lib/broadcast-access";
import {
  buildCreateTemplateRequest,
  validateTemplateInput,
} from "@/features/campanhas/lib/build-template-components";

export class TemplateValidationError extends Error {}

/** Valida e envia o modelo para análise da Meta (fica PENDING até aprovar). Usado pela tela de Campanhas e pelo MCP. */
export async function createWhatsAppTemplate(params: {
  organizationId: string;
  trackingId: string;
  template: CreateTemplateInput;
}) {
  const validationErrors = validateTemplateInput(params.template);
  if (validationErrors.length > 0)
    throw new TemplateValidationError(validationErrors.join(" "));

  const credentials = await resolveCampaignMetaCredentials(
    params.trackingId,
    params.organizationId,
  );
  const created = await createMessageTemplate(
    credentials.accessToken,
    credentials.wabaId,
    buildCreateTemplateRequest(params.template),
  );
  return {
    id: created.id,
    name: params.template.name,
    language: params.template.language,
    status: created.status,
    category: created.category,
  };
}
