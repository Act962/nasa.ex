import { Fragment } from "react";

const BOLD_PATTERN = /(\*[^*\n]+\*)/g;

function renderWhatsappFormatting(line: string) {
  return line
    .split(BOLD_PATTERN)
    .map((chunk, chunkIndex) =>
      chunk.startsWith("*") && chunk.endsWith("*") && chunk.length > 2 ? (
        <strong key={chunkIndex}>{chunk.slice(1, -1)}</strong>
      ) : (
        <Fragment key={chunkIndex}>{chunk}</Fragment>
      ),
    );
}

export function WhatsappBubble({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="rounded-xl bg-muted p-3">
      <div className="ml-auto max-w-[95%] rounded-lg bg-success/15 px-3 py-2 text-sm leading-relaxed text-foreground shadow-sm">
        {lines.map((line, lineIndex) => (
          <Fragment key={lineIndex}>
            {renderWhatsappFormatting(line)}
            {lineIndex < lines.length - 1 && <br />}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
