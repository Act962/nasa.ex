import { meterOrThrow } from "@/features/stars/lib/metering";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { requireStarsMiddleware } from "@/app/middlewares/require-stars";
import prisma from "@/lib/prisma";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { readStoredVideo } from "@/features/nasa-planner/server/video-storage";
import OpenAI from "openai";
import { platformKeyFor } from "@/features/ia/lib/router/platform-ai-settings";
import { toFile } from "openai";
import { StarTransactionType } from "@/generated/prisma/enums";
import { assertPostAccess } from "@/features/nasa-planner/server/cross-org";
import { buildVideoCaptions } from "@/features/nasa-planner/lib/video-captions";

export const transcribeVideo = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requireStarsMiddleware)
  .input(z.object({ postId: z.string() }))
  .handler(async ({ input, context }) => {
    // Post de cliente (agência) também vale: a cobrança segue na empresa ativa de quem pede.
    const { post: accessiblePost } = await assertPostAccess(context.user.id, input.postId, "create");
    const post = await prisma.nasaPlannerPost.findFirst({
      where: { id: input.postId, organizationId: accessiblePost.organizationId },
    });
    if (!post) throw new ORPCError("NOT_FOUND", { message: "Post não encontrado" });
    if (!post.videoKey) throw new ORPCError("BAD_REQUEST", { message: "Post não possui vídeo anexado" });

    const openaiKey = await platformKeyFor("openai");
    if (!openaiKey) {
      throw new ORPCError("PRECONDITION_FAILED", {
        message: "Transcrição precisa da chave OpenAI da plataforma (Admin → IA da plataforma).",
      });
    }

    // Chave do R2 ou link do armazenamento do ÓRBITA (vídeo vindo do MCP).
    const storedVideo = await readStoredVideo(post.videoKey);
    if (!storedVideo) throw new ORPCError("BAD_REQUEST", { message: "O vídeo deste post não está no armazenamento do ÓRBITA. Anexe de novo pelo Planner." });
    const videoBytes = storedVideo.bytes;

    // Cobrança proporcional aos minutos estimados. Whisper custa $0.006/min
    // (USD real). Estimamos ~6MB/min em vídeo médio (720p H.264) — boa
    // aproximação na ausência de metadado de duração. 1★/min com mínimo 1★.
    const sizeMB = videoBytes.byteLength / (1024 * 1024);
    const estimatedMinutes = Math.max(1, Math.ceil(sizeMB / 6));
    const charge = await meterOrThrow({
      organizationId: context.org.id,
      action: "planner_transcription",
      userId: context.user.id,
      quantity: { unit: "minute", amount: estimatedMinutes },
      appSlug: "transcribe_video",
      description: `Transcrição de vídeo (Whisper — ~${estimatedMinutes}min)`,
      feature: "planner.transcription",
      cost: { kind: "TRANSCRIPTION", provider: "openai", modelId: "whisper-1" },
    });

    const filename = `video.${storedVideo.extension}`;

    const openai = new OpenAI({ apiKey: openaiKey });
    const file = await toFile(Buffer.from(videoBytes), filename, {
      type: storedVideo.contentType,
    });

    const transcription = await openai.audio.transcriptions.create({
      file,
      model: "whisper-1",
      response_format: "verbose_json",
      timestamp_granularities: ["segment"],
      language: "pt",
    });

    // Trechos com tempo viram a legenda editável do post (spec 0177, RF-11).
    const captions = buildVideoCaptions(
      (transcription.segments ?? []).map((segment) => ({ start: segment.start, end: segment.end, text: segment.text })),
    );
    await prisma.nasaPlannerPost.update({
      where: { id: post.id },
      data: { videoTranscriptionData: captions },
    });

    return { transcript: transcription.text, segments: captions.segments };
  });
