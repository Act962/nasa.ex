"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { FallbackTemplateSection, type OfficialNumber } from "@/features/attendance-flows/components/editor/message-template-fields";
import {
  INCOMPLETE_TEMPLATE_MESSAGE,
  isTemplateSelectionComplete,
  readTemplateSelection,
  type WorkflowTemplateSelection,
} from "@/features/tracking-executions/components/send-message/template-fields";
import { CLIENT_MESSAGE_VARIABLES, type ClientJourneyMessage, renderClientMessage } from "../../lib/client-journey-template";

// Mensagem que o cliente recebe quando o item é concluído (spec 0193, RF-19).

interface ItemMessageDialogProps {
  itemTitle: string;
  stageName: string;
  message: ClientJourneyMessage | null;
  /** Números oficiais por onde a mensagem pode sair; vazio = só texto. */
  officialNumbers: OfficialNumber[];
  isSaving: boolean;
  onSave: (message: ClientJourneyMessage | null, onSaved: () => void) => void;
}

export function ItemMessageDialog({ itemTitle, stageName, message, officialNumbers, isSaving, onSave }: ItemMessageDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState(message?.text ?? "");
  const [template, setTemplate] = useState<Partial<WorkflowTemplateSelection> | null>(message?.template ?? null);

  const handleOpenChange = (open: boolean) => {
    if (open) {
      setText(message?.text ?? "");
      setTemplate(message?.template ?? null);
    }
    setIsOpen(open);
  };
  const isTemplateIncomplete = template !== null && !isTemplateSelectionComplete(template);
  const isEmpty = !text.trim() && template === null;
  const save = () =>
    onSave(isEmpty ? null : { text: text.trim(), template: template ? readTemplateSelection(template) : null }, () => setIsOpen(false));
  const preview = renderClientMessage(text, { nome: "Maria", item: itemTitle || "Item", etapa: stageName });

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="shrink-0">
          {message ? "Editar" : "Criar mensagem"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Mensagem ao concluir “{itemTitle || "item"}”</DialogTitle>
          <DialogDescription>Vai para o WhatsApp do cliente assim que alguém marcar o item como feito. Sai uma vez só e consome Stars.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={4}
            maxLength={1000}
            aria-label="Texto da mensagem"
            placeholder="Olá, {{nome}}! Recebemos seus dados e já vamos para o próximo passo."
          />
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            Incluir:
            {CLIENT_MESSAGE_VARIABLES.map((variable) => (
              <Button key={variable.key} type="button" variant="outline" size="xs" onClick={() => setText((current) => `${current}{{${variable.key}}}`)}>
                {variable.label}
              </Button>
            ))}
          </div>
          {preview.trim() && (
            <div className="rounded-2xl rounded-bl-sm border border-success/30 bg-success/10 px-3 py-2 text-sm">
              <span className="block text-[11px] text-success">Prévia</span>
              <span className="whitespace-pre-wrap">{preview}</span>
            </div>
          )}
          {officialNumbers.length > 0 ? (
            <FallbackTemplateSection
              numbers={officialNumbers}
              value={template}
              onChange={setTemplate}
              disabledHint="Sem modelo, a mensagem não sai quando o cliente está há mais de 24h sem escrever."
            />
          ) : (
            <p className="text-xs text-muted-foreground">Sem número da API oficial, a mensagem sai sempre como texto.</p>
          )}
          {isTemplateIncomplete && <p className="text-xs text-destructive">{INCOMPLETE_TEMPLATE_MESSAGE}</p>}
        </div>
        <DialogFooter>
          <Button type="button" disabled={isSaving || isTemplateIncomplete} onClick={save}>
            {isEmpty ? "Salvar sem mensagem" : "Salvar mensagem"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
