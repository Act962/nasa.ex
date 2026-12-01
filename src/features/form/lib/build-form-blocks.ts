import { randomUUID } from "crypto";
import type { FormBlockInstance } from "@/features/form/types";

// Monta os blocos do editor a partir de uma lista simples de campos (MCP, spec 0154). Os atributos padrão repetem o
// `createInstance` de cada tipo em `components/common/blocks/*`: o registro do editor arrasta componentes de cliente e
// não pode ser importado no servidor (D-2). Cada pergunta vai num RowLayout próprio, como nos modelos prontos.

export const MASKED_FORMATS = ["phone-br", "cpf", "cep", "city-uf", "email"] as const;

export type FormFieldSpec =
  | { type: "short_text"; label: string; required?: boolean; placeholder?: string; helperText?: string }
  | { type: "long_text"; label: string; required?: boolean; placeholder?: string; helperText?: string; rows?: number }
  | { type: "masked"; label: string; format: (typeof MASKED_FORMATS)[number]; required?: boolean; placeholder?: string; helperText?: string }
  | { type: "dropdown"; label: string; options: string[]; required?: boolean; placeholder?: string; helperText?: string }
  | { type: "single_choice"; label: string; options: string[]; required?: boolean }
  | { type: "checkboxes"; label: string; options: string[]; required?: boolean; multiple?: boolean; helperText?: string }
  | { type: "date"; label: string; withTime?: boolean; required?: boolean; helperText?: string }
  | { type: "rating"; label: string; maxStars?: number; required?: boolean; helperText?: string }
  | { type: "file"; label: string; multiple?: boolean; required?: boolean; helperText?: string }
  | { type: "section_title"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "page_break"; title?: string; subtitle?: string };

export const FORM_FIELD_CATALOG: { type: FormFieldSpec["type"]; description: string; example: FormFieldSpec }[] = [
  { type: "short_text", description: "Texto curto (nome, empresa).", example: { type: "short_text", label: "Nome completo", required: true } },
  { type: "long_text", description: "Texto longo (detalhes, observações).", example: { type: "long_text", label: "Conte o que você precisa", rows: 4 } },
  {
    type: "masked",
    description: `Campo com máscara e validação. format: ${MASKED_FORMATS.join(", ")} (city-uf = "Cidade/UF").`,
    example: { type: "masked", label: "WhatsApp", format: "phone-br", required: true },
  },
  { type: "dropdown", description: "Lista suspensa, uma opção.", example: { type: "dropdown", label: "Serviço", options: ["Site", "Loja virtual"], required: true } },
  { type: "single_choice", description: "Escolha única com as opções à vista.", example: { type: "single_choice", label: "Melhor turno", options: ["Manhã", "Tarde"] } },
  {
    type: "checkboxes",
    description: "Caixas de seleção. multiple=false para um aceite único (ex.: termos).",
    example: { type: "checkboxes", label: "Interesses", options: ["Vendas", "Marketing"], multiple: true },
  },
  { type: "date", description: "Data, com hora se withTime=true.", example: { type: "date", label: "Data do evento", withTime: false } },
  { type: "rating", description: "Avaliação em estrelas (padrão 5).", example: { type: "rating", label: "Como foi o atendimento?", maxStars: 5 } },
  { type: "file", description: "Anexo de arquivo.", example: { type: "file", label: "Envie o comprovante", multiple: false } },
  { type: "section_title", description: "Título de seção (não é pergunta).", example: { type: "section_title", text: "Dados do pedido" } },
  { type: "paragraph", description: "Texto explicativo (não é pergunta).", example: { type: "paragraph", text: "Respondemos em até 24 horas." } },
  { type: "page_break", description: "Quebra o formulário em páginas.", example: { type: "page_break", title: "Etapa 2" } },
];

const optionIds = (labels: string[]) => labels.map((label) => ({ id: randomUUID(), label }));

function assertOptions(field: { label: string; options: string[] }) {
  const options = field.options.map((option) => option.trim()).filter(Boolean);
  if (options.length === 0) throw new Error(`Mande ao menos uma opção em "${field.label}".`);
  return options;
}

function toBlock(field: FormFieldSpec): FormBlockInstance {
  const id = randomUUID();
  switch (field.type) {
    case "short_text":
      return { id, blockType: "TextField", attributes: { label: field.label, helperText: field.helperText ?? "", required: field.required ?? false, placeHolder: field.placeholder ?? "Digite o texto" } };
    case "long_text":
      return {
        id,
        blockType: "TextArea",
        attributes: { label: field.label, helperText: field.helperText ?? "", required: field.required ?? false, placeHolder: field.placeholder ?? "", rows: field.rows ?? 3 },
      };
    case "masked":
      return {
        id,
        blockType: "MaskedField",
        attributes: {
          label: field.label,
          helperText: field.helperText ?? "",
          required: field.required ?? false,
          placeHolder: field.placeholder ?? "",
          format: field.format,
          validateCep: false,
          validateCpf: field.format === "cpf",
        },
      };
    case "dropdown":
      return {
        id,
        blockType: "Dropdown",
        attributes: { label: field.label, helperText: field.helperText ?? "", placeholder: field.placeholder ?? "Selecione uma opção", required: field.required ?? false, options: optionIds(assertOptions(field)) },
      };
    case "single_choice":
      return {
        id,
        blockType: "RadioSelect",
        attributes: { label: field.label, options: assertOptions(field).map((value) => ({ value, tagId: null })), required: field.required ?? false, allowMultiple: false },
      };
    case "checkboxes":
      return {
        id,
        blockType: "Checkbox",
        attributes: { label: field.label, helperText: field.helperText ?? "", required: field.required ?? false, multiple: field.multiple ?? true, options: optionIds(assertOptions(field)) },
      };
    case "date":
      return { id, blockType: "DatePicker", attributes: { label: field.label, helperText: field.helperText ?? "", required: field.required ?? false, withTime: field.withTime ?? false, useAsDeadline: false } };
    case "rating":
      return { id, blockType: "StarRating", attributes: { label: field.label, helperText: field.helperText ?? "", maxStars: field.maxStars ?? 5, required: field.required ?? false } };
    case "file":
      return { id, blockType: "FileUpload", attributes: { label: field.label, helperText: field.helperText ?? "", required: field.required ?? false, multiple: field.multiple ?? false } };
    case "section_title":
      return { id, blockType: "Heading", attributes: { label: field.text, level: 2, fontSize: "large", fontWeight: "normal" } };
    case "paragraph":
      return { id, blockType: "Paragraph", attributes: { label: "Parágrafo", text: field.text, fontSize: "small", fontWeight: "normal" } };
    case "page_break":
      return { id, blockType: "PageBreak", attributes: { title: field.title ?? "", subtitle: field.subtitle ?? "" } };
  }
}

function group(children: FormBlockInstance[], isLocked = false): FormBlockInstance {
  return { id: `layout-${randomUUID()}`, blockType: "RowLayout", attributes: {}, isLocked, childblocks: children };
}

/** Grupos dos campos. A quebra de página fica fora de grupo, como o editor a coloca. */
export function buildFieldBlocks(fields: FormFieldSpec[]): FormBlockInstance[] {
  return fields.map((field) => (field.type === "page_break" ? toBlock(field) : group([toBlock(field)])));
}

/** Formulário inteiro: cabeçalho travado com título e descrição, depois um grupo por campo. */
export function buildFormBlocks(params: { title: string; description?: string; fields: FormFieldSpec[] }): FormBlockInstance[] {
  const header = group(
    [
      { id: randomUUID(), blockType: "Heading", attributes: { label: params.title, level: 1, fontSize: "4x-large", fontWeight: "normal" } },
      { id: randomUUID(), blockType: "Paragraph", attributes: { label: "Descrição", text: params.description ?? "", fontSize: "small", fontWeight: "normal" } },
    ],
    true,
  );
  return [header, ...buildFieldBlocks(params.fields)];
}
