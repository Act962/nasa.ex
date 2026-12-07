import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { z } from "zod";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { ORPCError } from "@orpc/server";
import { createTagRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";

export const createTag = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    path: "/tags",
  })
  .input(
    z.object({
      name: z.string().trim().min(2),
      color: z.string().nullable().default("#1447e6"),
      description: z.string().trim().nullable().default(null),
      icon: z.string().trim().nullable().default(null),
      /** Null/ausente = tag da empresa (todos os funis); com id = só daquele funil (modo antigo). */
      trackingId: z.string().nullable().optional(),
      /** Grupo opcional (TagGroup.id). Null = "Sem categoria". */
      tagGroupId: z.string().nullable().optional(),
    }),
  )
  .output(
    z.object({
      tagId: z.string(),
      tagName: z.string(),
      tagSlug: z.string(),
      trackingId: z.string().nullable(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    try {
      const tag = await createTagRecord({ actor: toTrackingActor(context.user), organizationId: context.org.id, ...input });
      return {
        tagId: tag.id,
        tagName: tag.name,
        tagSlug: tag.slug,
        trackingId: tag.trackingId,
      };
    } catch (error) {
      // Erro já tipado ("Tag já existe") sobe intacto; o resto vira 500 com a mensagem real.
      if (error instanceof ORPCError) throw error;
      console.error("[tags.createTag] erro inesperado:", error);
      const message = error instanceof Error ? error.message.slice(0, 300) : "Erro desconhecido ao criar tag";
      throw errors.INTERNAL_SERVER_ERROR({ message: `Erro ao criar tag: ${message}` });
    }
  });
