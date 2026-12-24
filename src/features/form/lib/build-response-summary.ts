/**
 * Resumo da resposta que vai para a descrição do card gerado (spec 0180, fase 2):
 * "Pergunta: resposta" das perguntas escolhidas. Puro, usado no envio e na prévia
 * da tela. Campo que parece senha nunca entra, mesmo se escolhido.
 */
import type { TiptapNode } from "@/features/actions/lib/description-markdown";
import { listCheckboxOptionLabels, readAnswer } from "@/features/form/lib/build-action-checklist";
import { isSecretFieldLabel } from "@/features/form/lib/generate-actions-config";
import { listFillableFields } from "@/features/form/lib/list-fillable-fields";

const FILE_BLOCK_TYPES = new Set(["FileUpload", "ImageUpload", "SignatureUser", "SignatureClient", "ImageMarker", "VehicleDiagram"]);
const ANSWER_MAX_LENGTH = 500;
export const SUMMARY_HEADING = "Resumo da resposta";

export type SummaryField = { id: string; label: string; blockType: string; isSecret: boolean };
export type SummaryRow = { label: string; answer: string };

/** Perguntas que podem ir para a descrição; as que parecem senha vêm marcadas. */
export function listSummaryFields(jsonBlock: unknown): SummaryField[] {
  return listFillableFields(jsonBlock)
    .filter((field) => !FILE_BLOCK_TYPES.has(field.blockType))
    .map((field) => ({ id: field.id, label: field.label, blockType: field.blockType, isSecret: isSecretFieldLabel(field.label) }));
}

export function buildResponseSummary(input: {
  fieldIds: string[];
  jsonBlock: unknown;
  response: Record<string, unknown>;
}): SummaryRow[] {
  if (input.fieldIds.length === 0) return [];
  const fieldsById = new Map(listSummaryFields(input.jsonBlock).map((field) => [field.id, field]));
  const optionLabelsByBlock = listCheckboxOptionLabels(input.jsonBlock);
  const rows: SummaryRow[] = [];
  for (const fieldId of input.fieldIds) {
    const field = fieldsById.get(fieldId);
    if (!field || field.isSecret) continue;
    const { text } = readAnswer(input.response[fieldId], optionLabelsByBlock.get(fieldId));
    if (!text) continue;
    rows.push({ label: field.label, answer: text.length > ANSWER_MAX_LENGTH ? `${text.slice(0, ANSWER_MAX_LENGTH)}…` : text });
  }
  return rows;
}

/**
 * Descrição no formato que o editor do card grava (JSON do TipTap). Montada direto,
 * sem Markdown, para o texto do cliente nunca virar formatação.
 */
export function summaryToDescription(rows: SummaryRow[]): string | null {
  if (rows.length === 0) return null;
  const doc: TiptapNode = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: SUMMARY_HEADING }] },
      {
        type: "bulletList",
        content: rows.map((row) => ({
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: `${row.label}: `, marks: [{ type: "bold" }] },
                { type: "text", text: row.answer },
              ],
            },
          ],
        })),
      },
    ],
  };
  return JSON.stringify(doc);
}
