import { meterOrThrow } from "@/features/stars/lib/metering";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { requireStarsMiddleware } from "@/app/middlewares/require-stars";
import prisma from "@/lib/prisma";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { S3 } from "@/lib/s3-client";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import OpenAI from "openai";
import { platformKeyFor } from "@/features/ia/lib/router/platform-ai-settings";
import { toFile } from "openai";
import { StarTransactionType } from "@/generated/prisma/enums";

export const transcribeVideo = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requireStarsMiddleware)
  .input(z.object({ postId: z.string() }))
  .handler(async ({ input, context }) => {
    const post = await prisma.nasaPlannerPost.findFirst({
      where: { id: input.postId, organizationId: context.org.id },
    });
    if (!post) throw new ORPCError("NOT_FOUND", { message: "Post não encontrado" });
    if (!post.videoKey) throw new ORPCError("BAD_REQUEST", { message: "Post não possui vídeo anexado" });

    const openaiKey = await platformKeyFor("openai");
    if (!openaiKey) {
      throw new ORPCError("PRECONDITION_FAILED", {
        message: "Transcrição precisa da chave OpenAI da plataforma (Admin → IA da plataforma).",
      });
    }

    // Download video from R2
    const s3Obj = await S3.send(
      new GetObjectCommand({
        Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES!,
        Key: post.videoKey,
      }),
    );
    const videoBytes = await s3Obj.Body?.transformToByteArray();
    if (!videoBytes) throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Vídeo não encontrado no storage" });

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

    const ext = post.videoKey.split(".").pop() ?? "mp4";
    const filename = `video.${ext}`;

    const openai = new OpenAI({ apiKey: openaiKey });
    const file = await toFile(Buffer.from(videoBytes), filename, {
      type: s3Obj.ContentType ?? "video/mp4",
    });

    const transcription = await openai.audio.transcriptions.create({
      file,
      model: "whisper-1",
      response_format: "text",
      language: "pt",
    });

    return { transcript: transcription as unknown as string };
  });
