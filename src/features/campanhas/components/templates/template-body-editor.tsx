"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import EmojiPicker, { Theme } from "emoji-picker-react";
import pt from "emoji-picker-react/dist/data/emojis-pt.json";
import type { EmojiData } from "emoji-picker-react/dist/types/exposedTypes";
import { Bold, Code, Italic, Plus, Smile, Strikethrough } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { extractVariableNumbers } from "../../lib/build-template-components";
import { TEMPLATE_LIMITS } from "../../lib/template-constants";
import { insertText, toggleMark, type TextEdit, type TextMark } from "../../lib/template-text-format";

// As duas camadas (texto colorido e campo) precisam quebrar linha no mesmo ponto: mesma fonte, padding e quebra.
const LAYER_CLASS =
  "col-start-1 row-start-1 min-h-32 w-full px-4 py-3 text-base leading-6 whitespace-pre-wrap [overflow-wrap:anywhere] md:text-sm md:leading-6";

const MARK_BUTTONS: Array<{ mark: TextMark; label: string; icon: typeof Bold }> = [
  { mark: "*", label: "Negrito (Ctrl + B)", icon: Bold },
  { mark: "_", label: "Itálico (Ctrl + I)", icon: Italic },
  { mark: "~", label: "Tachado (Ctrl + Shift + X)", icon: Strikethrough },
  { mark: "```", label: "Código", icon: Code },
];

function highlightVariables(text: string): ReactNode[] {
  return text.split(/(\{\{\d+\}\})/).map((segment, index) =>
    index % 2 === 1 ? (
      <mark key={index} className="rounded bg-info/20 text-info">
        {segment}
      </mark>
    ) : (
      segment
    ),
  );
}

export function TemplateBodyEditor({
  id,
  value,
  onChange,
  isInvalid,
}: {
  id: string;
  value: string;
  onChange: (text: string) => void;
  isInvalid: boolean;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isEmojiOpen, setIsEmojiOpen] = useState(false);
  const { resolvedTheme } = useTheme();

  function applyEdit(buildEdit: (start: number, end: number) => TextEdit) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const edit = buildEdit(textarea.selectionStart, textarea.selectionEnd);
    const nextLength = value.length - (edit.end - edit.start) + edit.replacement.length;
    // O maxLength do campo cortaria a inserção no meio, levando junto o texto selecionado.
    if (nextLength > TEMPLATE_LIMITS.bodyText && nextLength > value.length) {
      toast.error(`Não cabe: o corpo aceita até ${TEMPLATE_LIMITS.bodyText} caracteres.`);
      return;
    }
    textarea.focus();
    textarea.setSelectionRange(edit.start, edit.end);
    // execCommand mantém o Ctrl+Z do navegador; trocar o valor direto apagaria o histórico.
    const isInserted = document.execCommand("insertText", false, edit.replacement);
    if (!isInserted) onChange(value.slice(0, edit.start) + edit.replacement + value.slice(edit.end));
    requestAnimationFrame(() => {
      textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    });
  }

  const applyMark = (mark: TextMark) =>
    applyEdit((start, end) => toggleMark(value, start, end, mark));

  function addVariable() {
    const nextNumber = Math.max(0, ...extractVariableNumbers(value)) + 1;
    applyEdit((_, end) => insertText(end, end, `{{${nextNumber}}}`));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    const mark: TextMark | null =
      key === "b" ? "*" : key === "i" ? "_" : key === "x" && event.shiftKey ? "~" : null;
    if (!mark) return;
    event.preventDefault();
    event.stopPropagation();
    applyMark(mark);
  }

  return (
    <div
      className={cn(
        "rounded-2xl border border-input bg-card transition-shadow focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
        isInvalid && "border-destructive",
      )}
    >
      <div className="grid">
        <div aria-hidden className={cn(LAYER_CLASS, "pointer-events-none select-none")}>
          {highlightVariables(value)}
          {/* Sem isto, a última linha vazia não conta na altura. */}
          {"\u200b"}
        </div>
        <textarea
          ref={textareaRef}
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Escreva a mensagem. Use + Variável para personalizar."
          maxLength={TEMPLATE_LIMITS.bodyText}
          aria-invalid={isInvalid}
          className={cn(
            LAYER_CLASS,
            "resize-none overflow-hidden bg-transparent text-transparent caret-foreground outline-none selection:bg-info/30 selection:text-transparent placeholder:text-muted-foreground",
          )}
        />
      </div>

      <div className="flex flex-wrap items-center gap-0.5 border-t px-2 py-1.5">
        <Popover open={isEmojiOpen} onOpenChange={setIsEmojiOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Emoji" title="Emoji">
              <Smile className="size-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-fit p-0" onCloseAutoFocus={(event) => event.preventDefault()}>
            <EmojiPicker
              searchPlaceholder="Pesquisar emoji"
              skinTonesDisabled
              previewConfig={{ showPreview: false }}
              emojiData={pt as EmojiData}
              theme={resolvedTheme === "light" ? Theme.LIGHT : Theme.DARK}
              onEmojiClick={({ emoji }) => {
                setIsEmojiOpen(false);
                applyEdit((start, end) => insertText(start, end, emoji));
              }}
            />
          </PopoverContent>
        </Popover>
        {MARK_BUTTONS.map(({ mark, label, icon: Icon }) => (
          <Tooltip key={mark}>
            <TooltipTrigger asChild>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={label} onClick={() => applyMark(mark)}>
                <Icon className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        ))}
        <Button type="button" variant="ghost" size="sm" onClick={addVariable}>
          <Plus className="size-3.5" /> Variável
        </Button>
        <span className="ml-auto px-2 text-xs text-muted-foreground tabular-nums">
          {value.length}/{TEMPLATE_LIMITS.bodyText}
        </span>
      </div>
    </div>
  );
}
