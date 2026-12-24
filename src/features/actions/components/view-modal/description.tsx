import { useCallback, useRef, useState } from "react";
import { RichtTextEditor } from "@/components/rich-text-editor/editor-lazy";
import { useAppendActionDescription } from "../../hooks/use-action-audio-transcription";
import { appendTextToDescriptionDoc } from "../../lib/description-doc";
import type { ActionAttachment } from "../../lib/audio-attachments";
import { DescriptionVoiceInput } from "../audio-notes/description-voice-input";

interface DescriptionProps {
  actionId: string;
  description?: string | null;
  /** Rejeita quando não conseguiu salvar. */
  onDescriptionChange: (value: string) => Promise<unknown>;
  /** Áudio gravado pelo microfone, para guardar nos anexos. Sem ele, o microfone não aparece. */
  onAudioAttached?: (audio: ActionAttachment) => Promise<unknown>;
}

export function ActionDescription({
  actionId,
  description,
  onDescriptionChange,
  onAudioAttached,
}: DescriptionProps) {
  const descriptionSaveTimerRef = useRef<ReturnType<typeof setTimeout>>(null);
  const latestDescriptionRef = useRef<string | null | undefined>(description);
  const pendingSaveRef = useRef<Promise<void>>(Promise.resolve());
  const hasUnsavedEditsRef = useRef(false);
  const isAppendingRef = useRef(false);
  const appendDescription = useAppendActionDescription(actionId);
  const [editorContent, setEditorContent] = useState<{ version: number; value?: string }>({ version: 0 });

  const saveDescription = useCallback(
    (value: string) => {
      descriptionSaveTimerRef.current = null;
      pendingSaveRef.current = onDescriptionChange(value).then(
        () => {
          if (latestDescriptionRef.current === value) hasUnsavedEditsRef.current = false;
        },
        () => undefined,
      );
      return pendingSaveRef.current;
    },
    [onDescriptionChange],
  );

  const handleChange = useCallback(
    (value: string) => {
      latestDescriptionRef.current = value;
      hasUnsavedEditsRef.current = true;
      // A transcrição está entrando no banco: o que for digitado agora é salvo junto, no fim.
      if (isAppendingRef.current) return;
      if (descriptionSaveTimerRef.current) {
        clearTimeout(descriptionSaveTimerRef.current);
      }
      descriptionSaveTimerRef.current = setTimeout(() => {
        void saveDescription(value);
      }, 800);
    },
    [saveDescription],
  );

  const appendTranscribedText = async (text: string) => {
    isAppendingRef.current = true;
    try {
      if (descriptionSaveTimerRef.current) {
        clearTimeout(descriptionSaveTimerRef.current);
        void saveDescription(latestDescriptionRef.current ?? "");
      }
      await pendingSaveRef.current;
      // O servidor acrescenta sobre a versão atual do banco, com o que um colega tenha escrito.
      const { description: savedDescription } = await appendDescription.mutateAsync({ actionId, text });
      const nextDescription = hasUnsavedEditsRef.current
        ? appendTextToDescriptionDoc(latestDescriptionRef.current, text)
        : savedDescription;
      latestDescriptionRef.current = nextDescription;
      // O editor só lê o conteúdo ao montar: trocar a key remonta com o texto novo.
      setEditorContent((previous) => ({ version: previous.version + 1, value: nextDescription }));
    } finally {
      isAppendingRef.current = false;
      if (hasUnsavedEditsRef.current) void saveDescription(latestDescriptionRef.current ?? "");
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          Descrição
        </p>
        {/* Fora do editor: a troca de key dele apagaria o estado da gravação e do envio. */}
        {onAudioAttached && (
          <DescriptionVoiceInput
            scopeKey={`action:${actionId}`}
            onTranscribed={appendTranscribedText}
            onAudioAttached={async (audio) => {
              await onAudioAttached(audio);
              return "saved";
            }}
          />
        )}
      </div>
      <RichtTextEditor
        key={editorContent.version}
        field={(editorContent.value ?? description) ?? undefined}
        onChange={handleChange}
        placeholder="Digite a descrição da ação"
      />
    </div>
  );
}
