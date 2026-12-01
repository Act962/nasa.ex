import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { createFormRecord } from "@/features/form/server/form-commands";
import z from "zod";

export const createForm = base
  .use(requiredAuthMiddleware)
  .route({
    method: "POST",
    path: "/forms",
    summary: "Create a new form",
  })
  .input(
    z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      trackingId: z.string().optional(),
      statusId: z.string().optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const { name, description, trackingId, statusId } = input;
    const organizationId = context.session.activeOrganizationId;

    if (!organizationId) {
      throw errors.BAD_REQUEST({ message: "Organization not found" });
    }

    const form = await createFormRecord({ organizationId, actor: {
        id: context.user.id,
        name: context.user.name,
        email: context.user.email,
        image: (context.user as { image?: string | null }).image,
      }, name, description, trackingId, statusId });

    return {
      message: "Formulário criado com sucesso",
      form,
    };
  });
