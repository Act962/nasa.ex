import { useCallback, useRef, useState } from "react";
import { RichtTextEditor } from "@/components/rich-text-editor/editor-lazy";
import { appendTextToDescriptionDoc } from "../../lib/description-doc";
import type { ActionAttachment } from "../../lib/audio-attachments";
import { DescriptionVoiceInput } from "../audio-notes/description-voice-input";

interface DescriptionProps {
  actionId: string;
  description?: string | null;
  onDescriptionChange: (value: string) => void;
  /** Áudio gravado pelo microfone da descrição, para guardar nos anexos. */
  onAudioAttached?: (audio: ActionAttachment) => void;
}

export function ActionDescription({
  actionId,
  description,
  onDescriptionChange,
  onAudioAttached,
}: DescriptionProps) {
  const descriptionSaveTimerRef = useRef<ReturnType<typeof setTimeout>>(null);
  const latestDescriptionRef = useRef<string | null | undefined>(description);
  const [editorContent, setEditorContent] = useState<{ version: number; value?: string }>({ version: 0 });

  const handleChange = useCallback(
    (value: string) => {
      latestDescriptionRef.current = value;
      if (descriptionSaveTimerRef.current) {
        clearTimeout(descriptionSaveTimerRef.current);
      }
      descriptionSaveTimerRef.current = setTimeout(() => {
        onDescriptionChange(value);
      }, 800);
    },
    [onDescriptionChange],
  );

  const appendTranscribedText = (text: string) => {
    if (descriptionSaveTimerRef.current) clearTimeout(descriptionSaveTimerRef.current);
    const nextDescription = appendTextToDescriptionDoc(latestDescriptionRef.current ?? description, text);
    latestDescriptionRef.current = nextDescription;
    // O editor só lê o conteúdo ao montar: trocar a key remonta com o texto novo.
    setEditorContent((previous) => ({ version: previous.version + 1, value: nextDescription }));
    onDescriptionChange(nextDescription);
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        Descrição
      </p>
      <RichtTextEditor
        key={editorContent.version}
        field={(editorContent.value ?? description) ?? undefined}
        onChange={handleChange}
        placeholder="Digite a descrição da ação"
      >
        {onAudioAttached && (
          <DescriptionVoiceInput
            scopeKey={`action:${actionId}`}
            onTranscribed={appendTranscribedText}
            onAudioAttached={onAudioAttached}
          />
        )}
      </RichtTextEditor>
    </div>
  );
}
