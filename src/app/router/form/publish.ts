import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { setFormPublished } from "@/features/form/server/form-commands";
import prisma from "@/lib/prisma";
import z from "zod";

export const PublishForm = base
  .use(requiredAuthMiddleware)
  .route({
    method: "PATCH",
    path: "/forms/:formId/publish",
    summary: "Toggle publish status of a form",
  })
  .input(
    z.object({
      id: z.string(),
      published: z.boolean(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const { id, published } = input;
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) {
      throw errors.BAD_REQUEST({ message: "Organization not found" });
    }

    const existingForm = await prisma.form.findFirst({
      where: { id, organizationId },
      select: { id: true },
    });
    if (!existingForm) {
      throw errors.NOT_FOUND({ message: "Form not found" });
    }

    const form = await setFormPublished({ formId: id, published, actor: {
        id: context.user.id,
        name: context.user.name,
        email: context.user.email,
        image: (context.user as { image?: string | null }).image,
      } });

    return {
      message: `Formulário ${published ? "publicado" : "despublicado"} com sucesso`,
      published: form.published,
    };
  });
