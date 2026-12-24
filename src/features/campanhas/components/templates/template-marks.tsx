import type { ReactNode } from "react";

// Mostra *negrito*, _itálico_, ~tachado~ e ```código``` como o WhatsApp. As marcas precisam encostar na
// palavra e não podem estar no meio de outra (nome_de_arquivo não vira itálico).
const MARK_PATTERN =
  /```([\s\S]+?)```|(?<![\p{L}\p{N}])([*_~])(?=\S)([^\n]*?\S)\2(?![\p{L}\p{N}])/u;

export function renderTemplateMarks(text: string, keyPrefix = "mark"): ReactNode[] {
  const nodes: ReactNode[] = [];
  let rest = text;
  for (let index = 0; rest; index++) {
    const match = MARK_PATTERN.exec(rest);
    if (!match) {
      nodes.push(rest);
      break;
    }
    if (match.index > 0) nodes.push(rest.slice(0, match.index));
    const key = `${keyPrefix}-${index}`;
    const [whole, code, mark, inner] = match;
    if (code !== undefined) {
      nodes.push(<code key={key} className="font-mono text-[0.92em]">{code}</code>);
    } else {
      const children = renderTemplateMarks(inner, key);
      if (mark === "*") nodes.push(<strong key={key}>{children}</strong>);
      else if (mark === "_") nodes.push(<em key={key}>{children}</em>);
      else nodes.push(<s key={key}>{children}</s>);
    }
    rest = rest.slice(match.index + whole.length);
  }
  return nodes;
}
