import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { transcribeAudioBuffer } from "@/features/astro-bot/lib/audio-transcription";
import { isLongAudio } from "../../lib/audio-attachments";
import { meter } from "@/features/stars/lib/metering/meter";

// Áudio gravado na descrição da ação vira texto da descrição. Recebe o arquivo
// direto (não a key do R2) para não ler arquivo do storage de outra empresa.

const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // Whisper aceita até 25 MB.
const SECONDS_PER_MINUTE = 60;
const TRANSCRIPTION_ACTION = "workspace_action_transcription";

export const transcribeActionAudio = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      audio: z.instanceof(Blob).refine((audio) => audio.size > 0 && audio.size <= MAX_AUDIO_BYTES, "Áudio vazio ou maior que 20 MB"),
      fileName: z.string().trim().min(1).max(200),
      durationSeconds: z.number().nonnegative().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const mimeType = input.audio.type || "audio/webm";
    if (!mimeType.startsWith("audio/")) {
      throw new ORPCError("BAD_REQUEST", { message: "O arquivo não é um áudio" });
    }

    if (isLongAudio({ durationSeconds: input.durationSeconds, size: input.audio.size })) {
      throw new ORPCError("BAD_REQUEST", { message: "O ÓRBITA transcreve áudios de até 10 minutos. Baixe e envie para o ChatGPT ou o Claude." });
    }

    const buffer = Buffer.from(await input.audio.arrayBuffer());
    let transcription: Awaited<ReturnType<typeof transcribeAudioBuffer>>;
    try {
      transcription = await transcribeAudioBuffer(buffer, input.fileName, mimeType);
    } catch (error) {
      console.error("[action.transcribeAudio] transcrição falhou", error);
      throw new ORPCError("BAD_GATEWAY", { message: "Não foi possível transcrever o áudio agora" });
    }
    if (!transcription) {
      throw new ORPCError("PRECONDITION_FAILED", {
        message: "Transcrição precisa da chave OpenAI da plataforma (Admin → IA da plataforma).",
      });
    }

    if (transcription.text) {
      const minutes = Math.max(1, Math.ceil(transcription.seconds / SECONDS_PER_MINUTE));
      try {
        await meter({
          organizationId: context.org.id,
          action: TRANSCRIPTION_ACTION,
          userId: context.user.id,
          quantity: { unit: "minute", amount: minutes },
          appSlug: "workspace",
          description: `Workspace — transcrição de ${minutes} min de áudio na descrição da ação`,
          feature: "workspace.action.audio_transcription",
          cost: { kind: "TRANSCRIPTION", provider: "openai", modelId: "whisper-1" },
        });
      } catch (chargeError) {
        console.warn("[action.transcribeAudio] cobrança da transcrição falhou", chargeError);
      }
    }

    return { text: transcription.text };
  });
