// Texto do aviso da agenda à equipe escrito pela empresa, com variáveis (spec 0168). Puro: usado na tela e no servidor.

export const NOTICE_MESSAGE_VARIABLES = [
  { key: "lead", description: "Nome do cliente" },
  { key: "telefone", description: "Telefone do cliente" },
  { key: "evento", description: "marcou, remarcou ou cancelou" },
  { key: "data", description: "Data do horário (dd/mm)" },
  { key: "hora", description: "Hora do horário (hh:mm)" },
  { key: "data_anterior", description: "Data antiga, ao remarcar" },
  { key: "hora_anterior", description: "Hora antiga, ao remarcar" },
  { key: "agenda", description: "Nome da agenda" },
  { key: "quem", description: "Quem mexeu: o nome do membro ou o cliente" },
] as const;

export type NoticeMessageVariable = (typeof NOTICE_MESSAGE_VARIABLES)[number]["key"];

/** Troca `{{variavel}}` pelo valor; variável desconhecida fica como está, para a empresa ver o erro no aviso. */
export function renderNoticeMessage(template: string, values: Record<NoticeMessageVariable, string>): string {
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, key: string) =>
    key in values ? values[key as NoticeMessageVariable] : match,
  );
}
