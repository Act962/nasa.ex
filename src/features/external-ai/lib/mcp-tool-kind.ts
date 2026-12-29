// Tipo de cada ferramenta do MCP pelo verbo do nome (spec 0201). Sem dependência de servidor: o script de conferência usa.

export type McpToolKind = "view" | "create" | "edit" | "delete";

const DELETE_VERBS = /^(delete|remove|trash|archive|revoke|purge|clear|unlink)$/;
const CREATE_VERBS = /^(create|add|new|import|duplicate|copy|upload|request|send|generate|submit|save|resend|attach|comment|publish|schedule|retry|link|mark|review|approve)$/;
const VIEW_VERBS = /^(list|get|search|find|count|describe|preview|check|read|overview|attendance)$/;

/** Classifica a ferramenta pelo verbo do nome (`tracking_trash_lead` → excluir). Verbo desconhecido conta como edição: na dúvida, exige mais. */
export function classifyMcpTool(toolName: string): McpToolKind {
  for (const word of toolName.toLowerCase().split("_")) {
    if (VIEW_VERBS.test(word)) return "view";
    if (DELETE_VERBS.test(word)) return "delete";
    if (CREATE_VERBS.test(word)) return "create";
    if (/^(update|set|move|close|rename|reorder|reschedule|rotate|unschedule|restore|toggle|complete|settle|cancel|undo)$/.test(word)) return "edit";
  }
  return "edit";
}
