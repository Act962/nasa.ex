import "server-only";
import prisma from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { flattenBlocks, parseResponse } from "@/features/form-records/lib/response-values";
import type { WebhookSubjectLoader } from "../../ports";
import { leadSnapshotSelect, toLeadSnapshot } from "./lead";

// `data.form` com as respostas em duas formas: lista (com id e tipo do campo) e mapa "pergunta → resposta",
// mais fácil de usar no n8n. `data.lead` quando a resposta tem lead.

function blockLabel(attributes: Record<string, unknown> | undefined, fallback: string): string {
  const label = attributes?.label;
  return typeof label === "string" && label.trim() ? label.trim() : fallback;
}

export class FormResponseSubjectLoader implements WebhookSubjectLoader {
  readonly subject = "form_response" as const;

  async resolveScope(responseId: string) {
    const response = await prisma.formResponses.findUnique({
      where: { id: responseId },
      select: {
        lead: { select: { trackingId: true } },
        form: { select: { organizationId: true, isTemplate: true, settings: { select: { trackingId: true } } } },
      },
    });
    if (!response || response.form.isTemplate) return null;
    return {
      organizationId: response.form.organizationId,
      trackingId: response.lead?.trackingId ?? response.form.settings?.trackingId ?? null,
    };
  }

  async load(responseId: string) {
    const response = await prisma.formResponses.findUnique({
      where: { id: responseId },
      select: {
        id: true,
        label: true,
        createdAt: true,
        completedAt: true,
        jsonResponse: true,
        authorKind: true,
        createdBy: { select: { id: true, name: true, email: true } },
        lead: { select: leadSnapshotSelect },
        form: {
          select: {
            id: true,
            name: true,
            jsonBlock: true,
            organization: { select: { id: true, name: true } },
            settings: { select: { trackingId: true } },
          },
        },
      },
    });
    if (!response) return null;

    const blockById = new Map(flattenBlocks(response.form.jsonBlock).map((block) => [block.id, block]));
    const answers = Object.entries(parseResponse(response.jsonResponse)).map(([blockId, entry]) => {
      const block = blockById.get(blockId);
      return { field: blockLabel(block?.attributes, blockId), fieldId: blockId, fieldType: block?.blockType ?? null, value: entry.value };
    });
    const answersByField: Record<string, string> = {};
    for (const answer of answers) answersByField[answer.field] = answer.value;

    return {
      organization: response.form.organization,
      trackingId: response.lead?.tracking.id ?? response.form.settings?.trackingId ?? null,
      data: {
        form: {
          id: response.form.id,
          name: response.form.name,
          publicUrl: `${resolvePublicOrigin()}/submit-form/${response.form.id}`,
          responseId: response.id,
          responseLabel: response.label,
          submittedAt: response.completedAt?.toISOString() ?? null,
          createdAt: response.createdAt.toISOString(),
          authorKind: response.authorKind,
          filledBy: response.createdBy,
          answers,
          answersByField,
        },
        lead: response.lead ? toLeadSnapshot(response.lead) : null,
      },
    };
  }
}
