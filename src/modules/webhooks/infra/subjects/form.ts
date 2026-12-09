import "server-only";
import prisma from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { flattenBlocks } from "@/features/form-records/lib/response-values";
import type { WebhookSubjectLoader } from "../../ports";

// `data.form` do próprio formulário (publicado/despublicado): link público e a lista de perguntas, para o
// destino saber o que vai chegar nas respostas.

const formSelect = {
  id: true,
  name: true,
  description: true,
  published: true,
  jsonBlock: true,
  responses: true,
  createdAt: true,
  updatedAt: true,
  isTemplate: true,
  organization: { select: { id: true, name: true } },
  settings: { select: { trackingId: true } },
} as const;

function fieldLabel(attributes: Record<string, unknown> | undefined, fallback: string): string {
  const label = attributes?.label;
  return typeof label === "string" && label.trim() ? label.trim() : fallback;
}

export class FormSubjectLoader implements WebhookSubjectLoader {
  readonly subject = "form" as const;

  async resolveScope(formId: string) {
    const form = await prisma.form.findUnique({
      where: { id: formId },
      select: { organizationId: true, isTemplate: true, settings: { select: { trackingId: true } } },
    });
    if (!form || form.isTemplate) return null;
    return { organizationId: form.organizationId, trackingId: form.settings?.trackingId ?? null };
  }

  async load(formId: string) {
    const form = await prisma.form.findUnique({ where: { id: formId }, select: formSelect });
    if (!form || form.isTemplate) return null;
    return {
      organization: form.organization,
      trackingId: form.settings?.trackingId ?? null,
      data: {
        form: {
          id: form.id,
          name: form.name,
          description: form.description,
          published: form.published,
          publicUrl: `${resolvePublicOrigin()}/submit-form/${form.id}`,
          responsesCount: form.responses,
          createdAt: form.createdAt.toISOString(),
          updatedAt: form.updatedAt.toISOString(),
          fields: flattenBlocks(form.jsonBlock).map((block) => ({
            id: block.id,
            label: fieldLabel(block.attributes, block.id),
            type: block.blockType,
          })),
        },
      },
    };
  }
}
