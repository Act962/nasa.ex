// Lê o texto gravado de menus (botões e listas) para exibir no chat como o WhatsApp mostra.
// O formato vem de quem envia: `<texto>\n\n[Botões]\n• Op1\n• Op2[\n\n<rodapé>]` ou `[Lista: <rótulo>]`.

export type InteractiveMessageKind = "buttons" | "list";

export interface InteractiveMessageContent {
  kind: InteractiveMessageKind;
  text: string;
  listLabel: string | null;
  options: string[];
  footer: string | null;
}

interface ChoiceSourceMessage {
  id: string;
  fromMe: boolean;
  body: string | null;
  quotedMessageId?: string | null;
  quotedMessage?: { id: string; body: string | null } | null;
  metadata?: unknown;
}

export interface InteractiveReply {
  kind: InteractiveMessageKind;
  menuMessageId: string;
  optionIndex: number;
  /** Citou o menu ou veio com o id do botão: foi toque. Sem isso, o cliente pode ter digitado a opção. */
  isConfirmedTap: boolean;
}

export interface InteractiveChoices {
  chosenOptionIndexByMenuId: Map<string, number>;
  replyByMessageId: Map<string, InteractiveReply>;
}

const MENU_HEADER_REGEX = /(?:^|\n\n)\[(Botões|Lista: ([^\]\n]*))\]\n/g;
const OPTION_PREFIX = "• ";
const MIN_TRUNCATED_REPLY_LENGTH = 10;
const MAX_INBOUND_MESSAGES_UNTIL_REPLY = 3;

export function parseInteractiveMessage(body: string | null | undefined): InteractiveMessageContent | null {
  if (!body) return null;
  const headerMatch = Array.from(body.matchAll(MENU_HEADER_REGEX)).at(-1);
  if (!headerMatch || headerMatch.index === undefined) return null;

  const afterHeader = body.slice(headerMatch.index + headerMatch[0].length).split("\n");
  const options: string[] = [];
  let lineIndex = 0;
  while (lineIndex < afterHeader.length && afterHeader[lineIndex].startsWith(OPTION_PREFIX)) {
    const option = afterHeader[lineIndex].slice(OPTION_PREFIX.length).trim();
    if (option) options.push(option);
    lineIndex += 1;
  }
  const remainingLines = afterHeader.slice(lineIndex);
  if (options.length === 0) return null;
  if (remainingLines.length > 0 && remainingLines[0] !== "") return null;

  const isList = headerMatch[1] !== "Botões";
  const footer = remainingLines.join("\n").trim();
  return {
    kind: isList ? "list" : "buttons",
    text: body.slice(0, headerMatch.index).trim(),
    listLabel: isList ? headerMatch[2]?.trim() || "Ver opções" : null,
    options,
    footer: footer || null,
  };
}

function normalizeOptionText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

// A Meta encurta o título do botão; um começo longo o bastante ainda identifica a opção.
export function findMatchingOptionIndex(options: string[], replyText: string | null | undefined): number {
  if (!replyText) return -1;
  const normalizedReply = normalizeOptionText(replyText);
  if (!normalizedReply) return -1;
  const exactIndex = options.findIndex((option) => normalizeOptionText(option) === normalizedReply);
  if (exactIndex >= 0 || normalizedReply.length < MIN_TRUNCATED_REPLY_LENGTH) return exactIndex;
  return options.findIndex((option) => normalizeOptionText(option).startsWith(normalizedReply));
}

function hasInteractiveReplyId(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object") return false;
  return typeof (metadata as { interactiveReplyId?: unknown }).interactiveReplyId === "string";
}

// Liga cada resposta do cliente ao menu que ela responde: pela citação ou, sem citação, a uma das
// próximas mensagens do cliente depois do menu cujo texto bate com uma opção.
export function resolveInteractiveChoices(messages: ChoiceSourceMessage[]): InteractiveChoices {
  const chosenOptionIndexByMenuId = new Map<string, number>();
  const replyByMessageId = new Map<string, InteractiveReply>();
  const menuById = new Map<string, InteractiveMessageContent>();
  let pendingMenu: { id: string; content: InteractiveMessageContent } | null = null;
  let inboundSincePendingMenu = 0;

  for (const message of messages) {
    if (message.fromMe) {
      const content = parseInteractiveMessage(message.body);
      if (content) {
        menuById.set(message.id, content);
        pendingMenu = { id: message.id, content };
        inboundSincePendingMenu = 0;
      }
      continue;
    }

    const quotedId = message.quotedMessage?.id ?? message.quotedMessageId ?? null;
    const quotedMenu = quotedId
      ? (menuById.get(quotedId) ?? parseInteractiveMessage(message.quotedMessage?.body))
      : null;
    if (!quotedId && pendingMenu) {
      inboundSincePendingMenu += 1;
      if (inboundSincePendingMenu > MAX_INBOUND_MESSAGES_UNTIL_REPLY) pendingMenu = null;
    }
    const targetMenu = quotedId && quotedMenu ? { id: quotedId, content: quotedMenu } : quotedId ? null : pendingMenu;
    if (!targetMenu) continue;

    const optionIndex = findMatchingOptionIndex(targetMenu.content.options, message.body);
    if (optionIndex < 0) continue;
    if (targetMenu === pendingMenu) pendingMenu = null;
    chosenOptionIndexByMenuId.set(targetMenu.id, optionIndex);
    replyByMessageId.set(message.id, {
      kind: targetMenu.content.kind,
      menuMessageId: targetMenu.id,
      optionIndex,
      isConfirmedTap: !!quotedMenu || hasInteractiveReplyId(message.metadata),
    });
  }

  return { chosenOptionIndexByMenuId, replyByMessageId };
}
