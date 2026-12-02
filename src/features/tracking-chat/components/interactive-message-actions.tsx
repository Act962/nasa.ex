"use client";

import { useState } from "react";
import { CheckIcon, ListIcon, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { InteractiveMessageContent } from "../utils/interactive-message";

const OWN_BUBBLE_BACKGROUND = "var(--chat-own-bg, var(--chat-own-bg-default, #d9fdd3))";
const THEIR_BUBBLE_BACKGROUND = "var(--chat-their-bg, var(--chat-their-bg-default, #ffffff))";
const OWN_BUBBLE_TEXT = "var(--chat-own-text, var(--chat-own-text-default, #18181b))";
const THEIR_BUBBLE_TEXT = "var(--chat-their-text, var(--chat-their-text-default, #18181b))";
// O azul de link só vale na cor padrão; com cor personalizada, segue o texto de auto-contraste.
const OWN_ACTION_TEXT = "var(--chat-own-text, var(--info))";
const THEIR_ACTION_TEXT = "var(--chat-their-text, var(--info))";

// Botões colados embaixo do balão, como no WhatsApp. Só visualização: quem toca é o cliente.
export function InteractiveMessageActions({
  content,
  chosenOptionIndex,
  isOwn,
}: {
  content: InteractiveMessageContent;
  chosenOptionIndex: number | null;
  isOwn: boolean;
}) {
  const [isListOpen, setIsListOpen] = useState(false);
  const actionStyle = {
    background: isOwn ? OWN_BUBBLE_BACKGROUND : THEIR_BUBBLE_BACKGROUND,
    color: isOwn ? OWN_ACTION_TEXT : THEIR_ACTION_TEXT,
  };
  const chosenTextColor = isOwn ? OWN_BUBBLE_TEXT : THEIR_BUBBLE_TEXT;
  const actionClassName =
    "flex w-full items-center justify-center gap-2 px-3 py-2 text-center text-sm font-medium last:rounded-b-[14px]";

  if (content.kind === "list") {
    return (
      <div className="mt-0.5 flex flex-col gap-0.5">
        <button
          type="button"
          onClick={() => setIsListOpen(true)}
          className={cn(actionClassName, "cursor-pointer hover:brightness-95")}
          style={actionStyle}
        >
          <ListIcon className="size-4 shrink-0" />
          <span className="truncate">{content.listLabel}</span>
        </button>
        <Dialog open={isListOpen} onOpenChange={setIsListOpen}>
          <DialogContent showCloseButton={false} className="max-w-sm gap-0 p-0">
            <DialogHeader className="flex-row items-center gap-2 space-y-0 border-b px-3 py-2">
              <span aria-hidden className="size-8 shrink-0" />
              <DialogTitle className="flex-1 truncate text-center text-base">{content.listLabel}</DialogTitle>
              <DialogClose className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                <XIcon className="size-4" />
                <span className="sr-only">Fechar</span>
              </DialogClose>
              <DialogDescription className="sr-only">Opções da lista enviada ao cliente</DialogDescription>
            </DialogHeader>
            <ul className="max-h-[60vh] overflow-y-auto">
              {content.options.map((option, optionIndex) => {
                const isChosen = optionIndex === chosenOptionIndex;
                return (
                  <li key={`${optionIndex}-${option}`} className="flex items-center gap-3 border-b px-4 py-3 text-sm">
                    <span className="flex-1">{option}</span>
                    <span
                      aria-label={isChosen ? "Escolhida pelo cliente" : undefined}
                      className={cn(
                        "size-4 shrink-0 rounded-full border-2 border-muted-foreground/60",
                        isChosen && "border-success bg-success shadow-[inset_0_0_0_3px_var(--background)]",
                      )}
                    />
                  </li>
                );
              })}
            </ul>
            <p className="px-4 py-3 text-center text-xs text-muted-foreground">
              Só visualização: quem escolhe é o cliente.
              {chosenOptionIndex !== null ? " A marcada é a que ele respondeu." : ""}
            </p>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="mt-0.5 flex flex-col gap-0.5">
      {content.options.map((option, optionIndex) => {
        const isChosen = optionIndex === chosenOptionIndex;
        return (
          <div
            key={`${optionIndex}-${option}`}
            className={actionClassName}
            style={isChosen ? { ...actionStyle, color: chosenTextColor } : actionStyle}
          >
            <span className="min-w-0 break-words">{option}</span>
            {isChosen && <CheckIcon aria-label="Tocado pelo cliente" className="size-4 shrink-0 text-success" />}
          </div>
        );
      })}
    </div>
  );
}
