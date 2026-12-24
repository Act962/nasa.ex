// Motivos de recusa que a Meta devolve em `rejected_reason`.
const REJECTION_MESSAGES: Record<string, string> = {
  ABUSIVE_CONTENT: "o conteúdo foi considerado abusivo ou fora das políticas da Meta.",
  CATEGORY_NOT_AVAILABLE: "a categoria escolhida não está disponível para esta conta.",
  INCORRECT_CATEGORY: "a categoria não combina com o texto. Oferta e sorteio são Marketing, não Utilidade.",
  INVALID_FORMAT: "o formato está errado. Confira variáveis, exemplos e endereços dos botões.",
  PROMOTIONAL: "o texto é promocional e a categoria não permite. Use Marketing.",
  SCAM: "o conteúdo foi visto como possível golpe.",
  TAG_CONTENT_MISMATCH: "o texto não combina com a categoria ou o idioma escolhido.",
};

export function describeRejection(reason: string): string {
  return REJECTION_MESSAGES[reason] ?? "a Meta não informou o motivo. Revise o texto, a categoria e os exemplos.";
}
