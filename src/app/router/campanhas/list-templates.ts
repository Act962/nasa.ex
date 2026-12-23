import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { getMessageTemplates } from "@/http/whats-oficial";
import type { MessageTemplate } from "@/http/whats-oficial";
import { isTemplateEditable, parseTemplateDraft } from "@/features/campanhas/lib/parse-template-components";
import { listTemplatesSchema } from "@/features/campanhas/schema/template-schemas";
import { resolveCampaignMetaCredentials } from "@/features/campanhas/server/lib/broadcast-access";

/**
 * Lista os templates de **marketing** e **utilidade** da WABA do número de
 * origem — todos os status (o recém-criado aparece como `PENDING`). Alimenta a
 * tela de Modelos do app de Campanhas.
 */

export interface CampaignTemplateSummary {
  id: string;
  name: string;
  language: string;
  status: MessageTemplate["status"];
  category: MessageTemplate["category"];
  bodyText: string;
  headerFormat: "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT" | "LOCATION";
  footerText: string | null;
  buttonLabels: string[];
  variableCount: number;
  /** Só quando rejeitado. */
  rejectedReason: string | null;
  qualityScore: string | null;
  /** O formulário consegue abrir este modelo (duplicar). */
  isSupported: boolean;
  isEditable: boolean;
}

const MAX_PAGES = 5;

async function loadAllTemplates(accessToken: string, wabaId: string): Promise<MessageTemplate[]> {
  const templates: MessageTemplate[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const response = await getMessageTemplates(accessToken, wabaId, { after });
    templates.push(...response.data);
    after = response.paging?.next ? response.paging.cursors?.after : undefined;
    if (!after) break;
  }
  return templates;
}

function countPlaceholders(text: string | undefined): number {
  if (!text) return 0;
  const matches = text.match(/\{\{\s*\d+\s*\}\}/g);
  return matches ? new Set(matches).size : 0;
}

function summarize(template: MessageTemplate): CampaignTemplateSummary {
  const body = template.components.find((component) => component.type === "BODY");
  const header = template.components.find(
    (component) => component.type === "HEADER",
  );
  const footer = template.components.find(
    (component) => component.type === "FOOTER",
  );
  const buttons = template.components.find(
    (component) => component.type === "BUTTONS",
  );

  const headerFormat = (header?.format ??
    (header ? "TEXT" : "NONE")) as CampaignTemplateSummary["headerFormat"];

  const isSupported = parseTemplateDraft(template) !== null;

  return {
    id: template.id,
    name: template.name,
    language: template.language,
    status: template.status,
    category: template.category,
    bodyText: body?.text ?? "",
    headerFormat,
    footerText: footer?.text ?? null,
    buttonLabels: (buttons?.buttons ?? [])
      .map((button) => button.text)
      .filter((text): text is string => Boolean(text)),
    variableCount: countPlaceholders(body?.text),
    rejectedReason:
      template.status === "REJECTED" ? (template.rejected_reason ?? "NONE") : null,
    qualityScore: template.quality_score?.score ?? null,
    isSupported,
    isEditable: isSupported && isTemplateEditable(template.status),
  };
}

export const listTemplates = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(listTemplatesSchema)
  .handler(async ({ input, context }) => {
    const credentials = await resolveCampaignMetaCredentials(
      input.trackingId,
      context.org.id,
    );

    const allTemplates = await loadAllTemplates(credentials.accessToken, credentials.wabaId);

    const templates = allTemplates
      .filter(
        (template) =>
          template.category === "MARKETING" || template.category === "UTILITY",
      )
      .map(summarize);

    return { templates };
  });
