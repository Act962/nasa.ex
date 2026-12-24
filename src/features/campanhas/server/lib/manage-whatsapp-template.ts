import "server-only";
import { ORPCError } from "@orpc/server";
import {
  deleteMessageTemplate,
  editMessageTemplate,
  getMessageTemplates,
  type MessageTemplate,
} from "@/http/whats-oficial";
import type { CreateTemplateInput } from "../../schema/template-schemas";
import { buildTemplateComponents } from "../../lib/build-template-components";
import { isTemplateEditable, parseTemplateDraft } from "../../lib/parse-template-components";
import { validateTemplateInput } from "../../lib/template-rules";
import { resolveCampaignMetaCredentials } from "./broadcast-access";
import { toTemplateError } from "./template-meta-error";

interface TemplateTarget {
  organizationId: string;
  trackingId: string;
  templateId: string;
  templateName: string;
}

/** Acha o modelo dentro da WABA do número: um id vindo do cliente, sozinho, não prova de quem ele é. */
export async function loadWhatsAppTemplate(target: TemplateTarget): Promise<{
  template: MessageTemplate;
  credentials: Awaited<ReturnType<typeof resolveCampaignMetaCredentials>>;
}> {
  const credentials = await resolveCampaignMetaCredentials(target.trackingId, target.organizationId);
  const { data } = await getMessageTemplates(credentials.accessToken, credentials.wabaId, {
    name: target.templateName,
  }).catch((error: unknown) => {
    throw toTemplateError(error);
  });
  const template = data.find((candidate) => candidate.id === target.templateId);
  if (!template) throw new ORPCError("NOT_FOUND", { message: "Modelo não encontrado." });
  return { template, credentials };
}

export async function updateWhatsAppTemplate(
  target: TemplateTarget & { changes: CreateTemplateInput },
) {
  const { template, credentials } = await loadWhatsAppTemplate(target);

  if (!isTemplateEditable(template.status)) {
    throw new ORPCError("BAD_REQUEST", {
      message: "A Meta só deixa editar modelo aprovado, rejeitado ou pausado.",
    });
  }
  if (!parseTemplateDraft(template)) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Este modelo tem partes que o ÓRBITA ainda não edita. Edite pelo Gerenciador do WhatsApp.",
    });
  }

  const changes = { ...target.changes, name: template.name, language: template.language };
  const hasCategoryChange = changes.category !== template.category;
  if (hasCategoryChange && template.status === "APPROVED") {
    throw new ORPCError("BAD_REQUEST", {
      message: "A Meta não deixa mudar a categoria de um modelo aprovado. Duplique e escolha a outra categoria.",
    });
  }
  const validationErrors = validateTemplateInput(changes);
  if (validationErrors.length > 0) {
    throw new ORPCError("BAD_REQUEST", { message: validationErrors.join(" ") });
  }

  await editMessageTemplate(credentials.accessToken, template.id, {
    ...(hasCategoryChange ? { category: changes.category } : {}),
    components: buildTemplateComponents(changes),
  }).catch((error: unknown) => {
    throw toTemplateError(error);
  });
  return { id: template.id, name: template.name };
}

export async function deleteWhatsAppTemplate(target: TemplateTarget) {
  const { template, credentials } = await loadWhatsAppTemplate(target);
  await deleteMessageTemplate(credentials.accessToken, credentials.wabaId, template).catch(
    (error: unknown) => {
      throw toTemplateError(error);
    },
  );
  return { id: template.id, name: template.name };
}
