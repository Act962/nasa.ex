import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import prisma from "@/lib/prisma";
import z from "zod";
import { formResponsesWhere } from "@/features/form/server/responses-access";

export const getManyResponses = base
  .use(requiredAuthMiddleware)
  .route({
    method: "GET",
    path: "/forms/:id/responses",
    summary: "Fetch all submissions for a given form",
  })
  .input(
    z.object({
      id: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) {
      throw errors.BAD_REQUEST({ message: "Organization not found" });
    }

    const visibleWhere = await formResponsesWhere(input.id, context.user.id);

    const form = await prisma.form.findFirst({
      where: {
        id: input.id,
        organizationId,
      },
      include: {
        formSubmissions: {
          where: visibleWhere,
          orderBy: {
            createdAt: "desc",
          },
          select: {
            id: true,
            createdAt: true,
            jsonResponse: true,
            formId: true,
            leadId: true,
            form: {
              select: {
                settings: {
                  select: {
                    needLogin: true,
                    showEmail: true,
                    showName: true,
                    showPhone: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!form) {
      throw errors.NOT_FOUND({ message: "Form not found" });
    }

    return {
      message: "Form responses fetched successfully",
      form,
    };
  });
