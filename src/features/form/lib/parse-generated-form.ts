import { randomUUID } from "node:crypto";
import z from "zod";
import type { FormBlockInstance } from "@/features/form/types";

// Lê a resposta da IA do assistente de formulários e devolve só os blocos que o construtor conhece, com ids novos.

const FIELD_BLOCK_TYPES = ["RadioSelect", "TextField", "TextArea", "Heading", "Paragraph", "StarRating"] as const;

const generatedFieldSchema = z.object({
  blockType: z.enum(FIELD_BLOCK_TYPES),
  attributes: z.record(z.string(), z.unknown()).default({}),
});

const generatedRowSchema = z.object({
  blockType: z.literal("RowLayout"),
  isLocked: z.boolean().optional(),
  childblocks: z.array(z.unknown()).default([]),
});

const generatedResponseSchema = z.object({
  actionType: z.enum(["addQuestions", "createForm"]),
  blocks: z.array(z.unknown()),
});

/** Aceita a resposta crua da IA (com ou sem cerca ```json) e devolve só os blocos que o construtor conhece. */
export function parseGeneratedForm(responseText: string) {
  const jsonText = responseText.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  const parsedResponse = generatedResponseSchema.parse(JSON.parse(jsonText));

  const blocks: FormBlockInstance[] = parsedResponse.blocks.flatMap((rawRow) => {
    const row = generatedRowSchema.safeParse(rawRow);
    if (!row.success) return [];
    const childblocks: FormBlockInstance[] = row.data.childblocks.flatMap((rawChild) => {
      const child = generatedFieldSchema.safeParse(rawChild);
      return child.success ? [{ id: randomUUID(), blockType: child.data.blockType, attributes: child.data.attributes, isLocked: false }] : [];
    });
    if (childblocks.length === 0) return [];
    return [{ id: randomUUID(), blockType: "RowLayout", attributes: {}, isLocked: row.data.isLocked ?? false, childblocks }];
  });

  return { actionType: parsedResponse.actionType, blocks };
}
