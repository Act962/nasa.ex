import type {
  CreateMessageTemplateRequest,
  CreateTemplateButton,
  CreateTemplateComponent,
} from "@/http/whats-oficial";
import type { CreateTemplateInput } from "../schema/template-schemas";

/**
 * Converte o input estruturado do builder no payload exato de criação de
 * template da Meta (`components[]` + `example`). Função pura e testável —
 * usada pelo procedure `campanhas.createTemplate` e pelo preview.
 */

/** Placeholders `{{n}}` únicos de um texto, em ordem crescente. */
export function extractVariableNumbers(text: string): number[] {
  const matches = text.match(/\{\{\s*(\d+)\s*\}\}/g) ?? [];
  const numbers = matches.map((token) =>
    Number(token.replace(/[^\d]/g, "")),
  );
  return [...new Set(numbers)].sort((first, second) => first - second);
}

export function countVariables(text: string): number {
  return extractVariableNumbers(text).length;
}

function buildHeaderComponent(
  header: CreateTemplateInput["header"],
): CreateTemplateComponent | null {
  switch (header.type) {
    case "NONE":
      return null;
    case "TEXT": {
      const component: CreateTemplateComponent = {
        type: "HEADER",
        format: "TEXT",
        text: header.text,
      };
      if (countVariables(header.text) === 1 && header.example) {
        component.example = { header_text: [header.example] };
      }
      return component;
    }
    case "IMAGE":
    case "VIDEO":
    case "DOCUMENT":
      return {
        type: "HEADER",
        format: header.type,
        example: { header_handle: [header.handle] },
      };
    case "LOCATION":
      return { type: "HEADER", format: "LOCATION" };
  }
}

function buildButton(
  button: CreateTemplateInput["buttons"][number],
): CreateTemplateButton {
  switch (button.type) {
    case "QUICK_REPLY":
      return { type: "QUICK_REPLY", text: button.text };
    case "PHONE_NUMBER":
      return {
        type: "PHONE_NUMBER",
        text: button.text,
        phone_number: button.phoneNumber,
      };
    case "COPY_CODE":
      return { type: "COPY_CODE", example: button.example };
    case "URL": {
      const built: CreateTemplateButton = {
        type: "URL",
        text: button.text,
        url: button.url,
      };
      if (button.urlType === "DYNAMIC" && button.example) {
        built.example = [button.url.replace(/\{\{\s*1\s*\}\}/, button.example)];
      }
      return built;
    }
  }
}

export function buildTemplateComponents(
  input: CreateTemplateInput,
): CreateTemplateComponent[] {
  const components: CreateTemplateComponent[] = [];

  const header = buildHeaderComponent(input.header);
  if (header) components.push(header);

  const body: CreateTemplateComponent = {
    type: "BODY",
    text: input.body.text,
  };
  if (countVariables(input.body.text) > 0) {
    body.example = { body_text: [input.body.examples] };
  }
  components.push(body);

  if (input.footer?.trim()) {
    components.push({ type: "FOOTER", text: input.footer.trim() });
  }

  if (input.buttons.length > 0) {
    components.push({ type: "BUTTONS", buttons: input.buttons.map(buildButton) });
  }

  return components;
}

export function buildCreateTemplateRequest(
  input: CreateTemplateInput,
): CreateMessageTemplateRequest {
  return {
    name: input.name,
    language: input.language,
    category: input.category,
    components: buildTemplateComponents(input),
  };
}
