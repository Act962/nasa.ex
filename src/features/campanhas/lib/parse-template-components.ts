import type { MessageTemplate } from "@/http/whats-oficial";
import type { TemplateButtonInput } from "../schema/template-schemas";
import { extractVariableNumbers } from "./build-template-components";
import type { TemplateCategory } from "./template-constants";

// Caminho inverso do build-template-components: o que a Meta devolve vira o formulário (spec 0192).

export interface TemplateDraft {
  name: string;
  language: string;
  category: TemplateCategory;
  header:
    | { type: "NONE" }
    | { type: "LOCATION" }
    | { type: "TEXT"; text: string; example: string }
    | { type: "IMAGE" | "VIDEO" | "DOCUMENT"; sampleUrl: string | null };
  bodyText: string;
  bodyExamples: string[];
  footer: string;
  buttons: TemplateButtonInput[];
}

const EDITABLE_STATUSES: ReadonlyArray<MessageTemplate["status"]> = ["APPROVED", "REJECTED", "PAUSED"];

export function isTemplateEditable(status: MessageTemplate["status"]): boolean {
  return EDITABLE_STATUSES.includes(status);
}

function parseButton(
  button: NonNullable<MessageTemplate["components"][number]["buttons"]>[number],
): TemplateButtonInput | null {
  const text = button.text ?? "";
  const example = Array.isArray(button.example) ? button.example[0] : button.example;
  switch (button.type) {
    case "QUICK_REPLY":
      return { type: "QUICK_REPLY", text };
    case "PHONE_NUMBER":
      return { type: "PHONE_NUMBER", text, phoneNumber: button.phone_number ?? "" };
    case "COPY_CODE":
      return { type: "COPY_CODE", example: example ?? "" };
    case "URL": {
      const url = button.url ?? "";
      if (!url.includes("{{")) return { type: "URL", text, urlType: "STATIC", url };
      const prefix = url.slice(0, url.indexOf("{{"));
      return {
        type: "URL",
        text,
        urlType: "DYNAMIC",
        url,
        example: example?.startsWith(prefix) ? example.slice(prefix.length) : (example ?? ""),
      };
    }
    default:
      return null;
  }
}

/** `null` quando o modelo tem algo que o formulário não representa: reenviar apagaria essa parte na Meta. */
export function parseTemplateDraft(template: MessageTemplate): TemplateDraft | null {
  if (template.category !== "MARKETING" && template.category !== "UTILITY") return null;
  if (template.parameter_format === "NAMED") return null;

  const draft: TemplateDraft = {
    name: template.name,
    language: template.language,
    category: template.category,
    header: { type: "NONE" },
    bodyText: "",
    bodyExamples: [],
    footer: "",
    buttons: [],
  };

  for (const component of template.components) {
    switch (component.type) {
      case "HEADER": {
        const format = component.format ?? "TEXT";
        if (format === "TEXT") {
          draft.header = {
            type: "TEXT",
            text: component.text ?? "",
            example: component.example?.header_text?.[0] ?? "",
          };
        } else if (format === "LOCATION") {
          draft.header = { type: "LOCATION" };
        } else if (format === "IMAGE" || format === "VIDEO" || format === "DOCUMENT") {
          draft.header = { type: format, sampleUrl: component.example?.header_handle?.[0] ?? null };
        } else {
          return null;
        }
        break;
      }
      case "BODY":
        draft.bodyText = component.text ?? "";
        draft.bodyExamples = extractVariableNumbers(draft.bodyText).map(
          (_, index) => component.example?.body_text?.[0]?.[index] ?? "",
        );
        break;
      case "FOOTER":
        draft.footer = component.text ?? "";
        break;
      case "BUTTONS":
        for (const button of component.buttons ?? []) {
          const parsed = parseButton(button);
          if (!parsed) return null;
          draft.buttons.push(parsed);
        }
        break;
      default:
        return null;
    }
  }
  return draft;
}
