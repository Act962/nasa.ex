import { z } from "zod";

// Modelo do checklist de uma etapa da jornada, com a mensagem de cada item (spec 0193, D-2 e D-8).

/** Mesmo formato do modelo reserva do FlowAstro e do Forge (`toWorkflowTemplateContent`). */
const clientMessageTemplateSchema = z.object({
  templateName: z.string().min(1).max(512),
  languageCode: z.string().min(1).max(20),
  headerText: z.string().nullable(),
  bodyText: z.string().max(4000),
  headerParameters: z.array(z.string().max(500)).max(20),
  bodyParameters: z.array(z.string().max(500)).max(50),
});

/** Mensagem ao cliente quando o item é concluído (RF-19). */
export const clientMessageSchema = z.object({
  text: z.string().trim().max(1000),
  template: clientMessageTemplateSchema.nullable(),
});
export type ClientJourneyMessage = z.infer<typeof clientMessageSchema>;

export const checklistTemplateItemSchema = z.object({
  /** Estável entre edições: liga o item do card ao item do modelo (D-8). */
  id: z.string().min(1).max(60).optional(),
  title: z.string().trim().min(1).max(200),
  dueInDays: z.number().int().min(0).max(3650).nullable().optional(),
  responsibleId: z.string().nullable().optional(),
  isClientVisible: z.boolean().optional(),
  /** Formulário do Órbita Forms que, respondido pelo cliente, conclui o item (RF-10). */
  formId: z.string().nullable().optional(),
  message: clientMessageSchema.nullable().optional(),
});
export const checklistTemplateSchema = z.array(checklistTemplateItemSchema).max(60);
export type ChecklistTemplateItem = z.infer<typeof checklistTemplateItemSchema>;

export function hasClientMessage(message: ClientJourneyMessage | null | undefined): message is ClientJourneyMessage {
  return !!message && (message.text.length > 0 || message.template !== null);
}

export function parseChecklistTemplate(value: unknown): ChecklistTemplateItem[] {
  const parsed = checklistTemplateSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

/**
 * Itens do modelo de uma etapa, sempre com id. Modelo salvo antes de existir id ganha um previsível pela posição,
 * igual na tela, no card e no envio da mensagem.
 */
export function parseStageItems(stage: { id: string; checklistTemplate: unknown }): (ChecklistTemplateItem & { id: string })[] {
  return parseChecklistTemplate(stage.checklistTemplate).map((item, index) => ({ ...item, id: item.id ?? `${stage.id}-${index}` }));
}

export const CLIENT_MESSAGE_VARIABLES = [
  { key: "nome", label: "Nome do cliente" },
  { key: "item", label: "Item concluído" },
  { key: "etapa", label: "Etapa" },
] as const;
export type ClientMessageVariables = Record<(typeof CLIENT_MESSAGE_VARIABLES)[number]["key"], string>;

export function renderClientMessage(text: string, variables: ClientMessageVariables): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (placeholder, key: string) =>
    key in variables ? variables[key as keyof ClientMessageVariables] : placeholder,
  );
}
