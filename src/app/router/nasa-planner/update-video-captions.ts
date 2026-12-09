import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { assertPostAccess } from "@/features/nasa-planner/server/cross-org";
import { buildVideoCaptions, captionSegmentSchema, MAX_CAPTION_SEGMENTS } from "@/features/nasa-planner/lib/video-captions";
import prisma from "@/lib/prisma";
import { ORPCError } from "@orpc/server";
import { z } from "zod";

/** Salva a legenda corrigida do vídeo do post (spec 0177, RF-11/RF-12). */
export const updateVideoCaptions = base
  .use(requiredAuthMiddleware)
  .input(
    z.object({
      postId: z.string(),
      segments: z.array(captionSegmentSchema).max(MAX_CAPTION_SEGMENTS),
    }),
  )
  .handler(async ({ input, context }) => {
    const { post } = await assertPostAccess(context.user.id, input.postId, "create");
    if (!post.videoKey) throw new ORPCError("BAD_REQUEST", { message: "O post não tem vídeo." });

    const captions = buildVideoCaptions(input.segments);
    await prisma.nasaPlannerPost.update({
      where: { id: post.id },
      data: { videoTranscriptionData: captions },
    });
    return { segments: captions.segments };
  });
