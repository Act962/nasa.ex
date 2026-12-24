// A descrição da ação é salva como JSON do TipTap (string). Texto vindo de fora
// (ex.: transcrição de áudio) entra como parágrafos no fim.

type DocNode = { type: string; content?: DocNode[]; text?: string };

function textToParagraphs(text: string): DocNode[] {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ type: "paragraph", content: [{ type: "text", text: line }] }));
}

export function plainTextToDescriptionDoc(text: string): string | undefined {
  const paragraphs = textToParagraphs(text);
  if (paragraphs.length === 0) return undefined;
  return JSON.stringify({ type: "doc", content: paragraphs });
}

function parseDoc(description: string | null | undefined): DocNode | null {
  if (!description) return null;
  try {
    const parsed = JSON.parse(description) as DocNode | null;
    if (parsed?.type === "doc") return parsed;
  } catch {
    // Texto puro: segue abaixo.
  }
  // Descrição antiga em texto puro, inclusive a que parece JSON ("2026", "true").
  return { type: "doc", content: textToParagraphs(description) };
}

const isEmptyParagraph = (node: DocNode) =>
  node.type === "paragraph" && !(node.content ?? []).some((child) => child.type !== "text" || child.text?.trim());

function withoutTrailingEmptyParagraphs(content: DocNode[]): DocNode[] {
  const trimmed = [...content];
  while (trimmed.length > 0 && isEmptyParagraph(trimmed[trimmed.length - 1])) trimmed.pop();
  return trimmed;
}

export function appendTextToDescriptionDoc(description: string | null | undefined, text: string): string {
  const doc = parseDoc(description);
  const existingContent = withoutTrailingEmptyParagraphs(doc?.content ?? []);
  return JSON.stringify({ type: "doc", content: [...existingContent, ...textToParagraphs(text)] });
}
