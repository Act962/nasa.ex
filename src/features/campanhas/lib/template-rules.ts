import type { CreateTemplateInput } from "../schema/template-schemas";
import { extractVariableNumbers } from "./build-template-components";
import { TEMPLATE_LIMITS } from "./template-constants";

// Regras da Meta para modelos (spec 0192), usadas pela tela, pelo servidor e pelo MCP.

export type TemplateField =
  | "name"
  | "header"
  | "headerExample"
  | "body"
  | "bodyExamples"
  | "footer"
  | "buttons"
  | `button-${number}`;

export type TemplateFix = "clean-header" | "renumber-body" | "group-buttons";

export interface TemplateIssue {
  field: TemplateField;
  /** `missing`: a tela só mostra depois de tentar enviar. `warning`: não bloqueia. */
  kind: "invalid" | "missing" | "warning";
  message: string;
  fix?: { action: TemplateFix; label: string };
}

// © ® ™ contam como pictograma no Unicode, mas são texto comum em nome de marca.
const EMOJI = /(?![©®™])[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3\uFE0F]/u;
const HEADER_FORBIDDEN =
  /(?![©®™])[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u20E3\uFE0F\u200D*_~`]/gu;
const VALID_VARIABLE = /\{\{\d+\}\}/g;

export function cleanHeaderText(text: string): string {
  return text.replace(HEADER_FORBIDDEN, "").replace(/\s+/g, " ").trim();
}

/** `{{1}} {{3}}` → `{{1}} {{2}}`. `order[i]` é o número antigo da nova variável `i + 1`. */
export function renumberVariables(text: string): { text: string; order: number[] } {
  const order = extractVariableNumbers(text);
  return {
    order,
    text: text.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, number: string) => `{{${order.indexOf(Number(number)) + 1}}}`),
  };
}

/** Respostas rápidas juntas; o tipo que veio primeiro continua primeiro. */
export function groupButtons<Button extends { type: string }>(buttons: Button[]): Button[] {
  const quickReplies = buttons.filter((button) => button.type === "QUICK_REPLY");
  const others = buttons.filter((button) => button.type !== "QUICK_REPLY");
  return buttons[0]?.type === "QUICK_REPLY"
    ? [...quickReplies, ...others]
    : [...others, ...quickReplies];
}

function hasMalformedVariable(text: string): boolean {
  return /\{\{|\}\}/.test(text.replace(VALID_VARIABLE, ""));
}

function findHeaderIssues(header: CreateTemplateInput["header"]): TemplateIssue[] {
  if (header.type === "NONE" || header.type === "LOCATION") return [];
  if (header.type !== "TEXT") {
    return header.handle
      ? []
      : [{ field: "header", kind: "missing", message: "Envie a amostra de mídia do cabeçalho." }];
  }

  const issues: TemplateIssue[] = [];
  const { text } = header;
  if (!text.trim()) {
    issues.push({ field: "header", kind: "missing", message: "Escreva o cabeçalho ou escolha \"Nenhum\"." });
  }
  if (text.length > TEMPLATE_LIMITS.headerText) {
    issues.push({ field: "header", kind: "invalid", message: `O cabeçalho aceita até ${TEMPLATE_LIMITS.headerText} caracteres.` });
  }
  const fix = { action: "clean-header" as const, label: "Remover" };
  if (EMOJI.test(text)) {
    issues.push({ field: "header", kind: "invalid", message: "O cabeçalho não aceita emoji.", fix });
  }
  if (/[*_~`]/.test(text)) {
    issues.push({ field: "header", kind: "invalid", message: "O cabeçalho não aceita formatação (* _ ~ `).", fix });
  }
  if (/[\r\n]/.test(text)) {
    issues.push({ field: "header", kind: "invalid", message: "O cabeçalho não aceita quebra de linha.", fix });
  }

  const variables = extractVariableNumbers(text);
  if (hasMalformedVariable(text)) {
    issues.push({ field: "header", kind: "invalid", message: "Escreva a variável do cabeçalho como {{1}}." });
  } else if (variables.length > TEMPLATE_LIMITS.maxHeaderVariables) {
    issues.push({ field: "header", kind: "invalid", message: "O cabeçalho aceita no máximo uma variável ({{1}})." });
  } else if (variables.length === 1 && variables[0] !== 1) {
    issues.push({ field: "header", kind: "invalid", message: "A variável do cabeçalho deve ser {{1}}." });
  }
  if (variables.length === 1 && !header.example?.trim()) {
    issues.push({ field: "headerExample", kind: "missing", message: "Preencha o exemplo da variável do cabeçalho." });
  }
  return issues;
}

function findBodyIssues(body: CreateTemplateInput["body"]): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  const text = body.text.trim();
  if (!text) return [{ field: "body", kind: "missing", message: "Escreva o corpo da mensagem." }];

  if (body.text.length > TEMPLATE_LIMITS.bodyText) {
    issues.push({ field: "body", kind: "invalid", message: `O corpo aceita até ${TEMPLATE_LIMITS.bodyText} caracteres.` });
  }
  if (hasMalformedVariable(text)) {
    issues.push({ field: "body", kind: "invalid", message: "Escreva as variáveis só com número: {{1}}, {{2}}…" });
  }

  const variables = extractVariableNumbers(text);
  if (variables.length === 0) return issues;

  if (!variables.every((number, index) => number === index + 1)) {
    issues.push({
      field: "body",
      kind: "invalid",
      message: "As variáveis precisam seguir a ordem, começando em {{1}}, sem pular número.",
      fix: { action: "renumber-body", label: "Renumerar" },
    });
  }
  if (/^\{\{\d+\}\}/.test(text)) {
    issues.push({ field: "body", kind: "invalid", message: "A mensagem não pode começar com uma variável. Escreva algo antes dela." });
  }
  if (/\{\{\d+\}\}$/.test(text)) {
    issues.push({ field: "body", kind: "invalid", message: "A mensagem não pode terminar com uma variável. Escreva algo depois dela." });
  }
  if (/\{\{\d+\}\}\s*\{\{\d+\}\}/.test(text)) {
    issues.push({ field: "body", kind: "warning", message: "Há variáveis coladas uma na outra. A Meta costuma recusar: escreva algo entre elas." });
  }
  // A Meta não publica a proporção; duas palavras por variável é uma folga conservadora.
  const wordCount = text.replace(VALID_VARIABLE, " ").match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  if (wordCount < variables.length * 2 + 1) {
    issues.push({ field: "body", kind: "warning", message: "Há muitas variáveis para pouco texto. A Meta pode recusar: escreva mais ou use menos variáveis." });
  }

  const hasEveryExample =
    body.examples.length === variables.length && body.examples.every((example) => example.trim());
  if (!hasEveryExample) {
    issues.push({ field: "bodyExamples", kind: "missing", message: "Preencha um exemplo para cada variável do corpo." });
  }
  return issues;
}

function findFooterIssues(footer: string | undefined): TemplateIssue[] {
  if (!footer) return [];
  const issues: TemplateIssue[] = [];
  if (footer.length > TEMPLATE_LIMITS.footerText) {
    issues.push({ field: "footer", kind: "invalid", message: `O rodapé aceita até ${TEMPLATE_LIMITS.footerText} caracteres.` });
  }
  if (/\{\{|\}\}/.test(footer)) {
    issues.push({ field: "footer", kind: "invalid", message: "O rodapé não aceita variável." });
  }
  return issues;
}

function findSingleButtonIssues(
  button: CreateTemplateInput["buttons"][number],
  field: TemplateField,
): TemplateIssue[] {
  if (button.type === "COPY_CODE") {
    return button.example.trim()
      ? []
      : [{ field, kind: "missing", message: "Informe o código de exemplo." }];
  }

  const issues: TemplateIssue[] = [];
  if (!button.text.trim()) issues.push({ field, kind: "missing", message: "Escreva o texto do botão." });
  if (/\{\{|\}\}/.test(button.text)) {
    issues.push({ field, kind: "invalid", message: "O texto do botão não aceita variável." });
  }
  if (EMOJI.test(button.text) || /[*_~`]/.test(button.text)) {
    issues.push({ field, kind: "warning", message: "A Meta costuma recusar emoji e formatação no texto do botão." });
  }

  if (button.type === "PHONE_NUMBER") {
    const digits = button.phoneNumber.replace(/\D/g, "");
    if (!digits) issues.push({ field, kind: "missing", message: "Informe o telefone do botão." });
    else if (digits.length < 10 || digits.length > 15) {
      issues.push({ field, kind: "invalid", message: "Informe o telefone com código do país e DDD. Ex.: +55 11 99999-9999." });
    }
  }

  if (button.type === "URL") {
    const url = button.url.trim();
    if (!url) issues.push({ field, kind: "missing", message: "Informe o endereço do botão." });
    else if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) {
      issues.push({ field, kind: "invalid", message: "O endereço precisa começar com https:// e não ter espaços." });
    }
    if (/^https?:\/\/(www\.)?(wa\.me|api\.whatsapp\.com)\b/i.test(url)) {
      issues.push({ field, kind: "warning", message: "A Meta costuma recusar link direto para o WhatsApp em botão." });
    }
    if (button.urlType === "DYNAMIC") {
      if (url && !/^[^{}]*\{\{1\}\}$/.test(url)) {
        issues.push({ field, kind: "invalid", message: "Na URL dinâmica, o endereço precisa terminar com {{1}}." });
      }
      if (!button.example?.trim()) {
        issues.push({ field, kind: "missing", message: "Informe um exemplo para {{1}} do endereço." });
      }
    } else if (/\{\{|\}\}/.test(url)) {
      issues.push({ field, kind: "invalid", message: "Para usar variável no endereço, escolha \"URL dinâmica\"." });
    }
  }
  return issues;
}

function findButtonIssues(buttons: CreateTemplateInput["buttons"]): TemplateIssue[] {
  const issues = buttons.flatMap((button, index) => findSingleButtonIssues(button, `button-${index}`));
  const countOf = (type: string) => buttons.filter((button) => button.type === type).length;

  if (countOf("URL") > TEMPLATE_LIMITS.maxUrlButtons) {
    issues.push({ field: "buttons", kind: "invalid", message: "No máximo 2 botões de site." });
  }
  if (countOf("PHONE_NUMBER") > TEMPLATE_LIMITS.maxPhoneButtons) {
    issues.push({ field: "buttons", kind: "invalid", message: "No máximo 1 botão de telefone." });
  }
  if (countOf("COPY_CODE") > TEMPLATE_LIMITS.maxCopyCodeButtons) {
    issues.push({ field: "buttons", kind: "invalid", message: "No máximo 1 botão de copiar código." });
  }
  const groupChanges = buttons.filter(
    (button, index) =>
      index > 0 && (button.type === "QUICK_REPLY") !== (buttons[index - 1].type === "QUICK_REPLY"),
  ).length;
  if (groupChanges > 1) {
    issues.push({
      field: "buttons",
      kind: "invalid",
      message: "As respostas rápidas precisam ficar juntas, sem outro botão no meio.",
      fix: { action: "group-buttons", label: "Agrupar" },
    });
  }
  return issues;
}

export function findTemplateIssues(input: CreateTemplateInput): TemplateIssue[] {
  const nameIssues: TemplateIssue[] = !input.name
    ? [{ field: "name", kind: "missing", message: "Dê um nome ao modelo." }]
    : /^[a-z0-9_]+$/.test(input.name)
      ? []
      : [{ field: "name", kind: "invalid", message: "O nome só aceita minúsculas, números e _." }];
  return [
    ...nameIssues,
    ...findHeaderIssues(input.header),
    ...findBodyIssues(input.body),
    ...findFooterIssues(input.footer),
    ...findButtonIssues(input.buttons),
  ];
}

/** Mensagens que impedem o envio (avisos ficam de fora). */
export function validateTemplateInput(input: CreateTemplateInput): string[] {
  return findTemplateIssues(input)
    .filter((issue) => issue.kind !== "warning")
    .map((issue) => issue.message);
}
