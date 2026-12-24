import dayjs from "dayjs";
import "dayjs/locale/pt-br";

// Texto que a pessoa cola no ChatGPT/Claude junto com o áudio da reunião
// (spec 0194, RF-7 e RF-8). Ninguém é reconhecido pela voz: o responsável só
// sai quando o nome é falado.

export interface MeetingAiPromptInput {
  actionTitle: string;
  workspaceName?: string | null;
  memberNames: string[];
  recordedAt?: number;
}

export function buildMeetingAiPrompt({
  actionTitle,
  workspaceName,
  memberNames,
  recordedAt,
}: MeetingAiPromptInput): string {
  const meetingDay = dayjs(recordedAt ?? Date.now()).locale("pt-br");
  const meetingDate = meetingDay.format("DD/MM/YYYY (dddd)");
  const workspaceLabel = workspaceName ? `"${workspaceName}"` : "da ação";
  const uniqueNames = [
    ...new Set(memberNames.map((name) => name.trim()).filter(Boolean)),
  ];
  const membersLine =
    uniqueNames.length > 0 ? uniqueNames.join(", ") : "(lista não disponível)";

  return [
    `Anexei o áudio de uma reunião gravada em ${meetingDate}, ligada à ação "${actionTitle}" do workspace ${workspaceLabel} no ÓRBITA.`,
    "",
    "Faça nesta ordem:",
    "1. Transcreva a reunião inteira, em português.",
    "2. Liste as tarefas combinadas. Para cada uma: o que fazer, prazo e responsável.",
    "",
    "Regra dos nomes (siga à risca):",
    `- Os membros do workspace são: ${membersLine}.`,
    "- Você não sabe quem está falando pela voz. Não tente adivinhar.",
    '- Só ponha um responsável quando o nome dele for falado junto com a tarefa (ex.: "João, você fica com o relatório até sexta").',
    '- Se ninguém foi nomeado, se o nome não bate com a lista ou se houver dúvida, escreva "sem responsável" e me pergunte no fim.',
    `- Prazo só quando for dito. Datas como "sexta" ou "semana que vem" contam a partir de ${meetingDay.format("DD/MM/YYYY")}.`,
    "",
    `3. Se você estiver conectado ao MCP do ÓRBITA, ofereça criar os cards no workspace ${workspaceLabel}. Mostre a lista final e só crie depois do meu ok.`,
  ].join("\n");
}
