// Edição do texto do corpo do modelo: funções puras usadas pela barra e pelos atalhos (spec 0192).

export type TextMark = "*" | "_" | "~" | "```";

export interface TextEdit {
  /** Trecho do texto original que será trocado. */
  start: number;
  end: number;
  replacement: string;
  selectionStart: number;
  selectionEnd: number;
}

function toggleLineMark(line: string, mark: TextMark, shouldRemove: boolean): string {
  const [, leading, content, trailing] = /^(\s*)([\s\S]*?)(\s*)$/.exec(line) ?? ["", "", line, ""];
  if (!content) return line;
  const inner = shouldRemove ? content.slice(mark.length, -mark.length) : `${mark}${content}${mark}`;
  return `${leading}${inner}${trailing}`;
}

function isMarked(line: string, mark: TextMark): boolean {
  const content = line.trim();
  return content.length > mark.length * 2 && content.startsWith(mark) && content.endsWith(mark);
}

/** Liga ou desliga a marca. No WhatsApp ela não atravessa linhas, então cada linha ganha a sua (menos código). */
export function toggleMark(text: string, start: number, end: number, mark: TextMark): TextEdit {
  if (start === end) {
    const caret = start + mark.length;
    return { start, end, replacement: `${mark}${mark}`, selectionStart: caret, selectionEnd: caret };
  }

  const isMarkAround =
    text.slice(start - mark.length, start) === mark && text.slice(end, end + mark.length) === mark;
  if (start >= mark.length && isMarkAround) {
    const inner = text.slice(start, end);
    return {
      start: start - mark.length,
      end: end + mark.length,
      replacement: inner,
      selectionStart: start - mark.length,
      selectionEnd: start - mark.length + inner.length,
    };
  }

  const selected = text.slice(start, end);
  const lines = mark === "```" ? [selected] : selected.split("\n");
  const shouldRemove = lines.every((line) => !line.trim() || isMarked(line, mark));
  const replacement = lines.map((line) => toggleLineMark(line, mark, shouldRemove)).join("\n");
  return { start, end, replacement, selectionStart: start, selectionEnd: start + replacement.length };
}

export function insertText(start: number, end: number, inserted: string): TextEdit {
  const caret = start + inserted.length;
  return { start, end, replacement: inserted, selectionStart: caret, selectionEnd: caret };
}
