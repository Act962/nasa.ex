"use client";

import dayjs from "dayjs";
import { Button } from "@/components/ui/button";
import { formatClock } from "../../lib/audio-attachments";
import type { MeetingRecordingMeta } from "../../lib/meeting-recording-store";

interface Props {
  recordings: MeetingRecordingMeta[];
  onSave: (recording: MeetingRecordingMeta) => void;
  onDiscard: (recording: MeetingRecordingMeta) => void;
  disabled?: boolean;
}

export function PendingRecordingsNotice({
  recordings,
  onSave,
  onDiscard,
  disabled,
}: Props) {
  if (recordings.length === 0) return null;
  return (
    <div className="basis-full space-y-1.5 pt-1">
      {recordings.map((recording) => (
        <div
          key={recording.recordingId}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs"
        >
          <span className="flex-1">
            Gravação não salva de{" "}
            {dayjs(recording.startedAt).format("DD/MM HH:mm")} (
            {formatClock(recording.durationSeconds)})
          </span>
          <Button
            type="button"
            size="sm"
            className="h-7"
            onClick={() => onSave(recording)}
            disabled={disabled}
          >
            Salvar
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7"
            onClick={() => onDiscard(recording)}
            disabled={disabled}
          >
            Descartar
          </Button>
        </div>
      ))}
    </div>
  );
}
