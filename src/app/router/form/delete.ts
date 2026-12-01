import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { ORPCError } from "@orpc/server";

import prisma from "@/lib/prisma";
import z from "zod";

export const deleteForm = base
  .use(requiredAuthMiddleware)
  .route({
    method: "POST",
    path: "/forms",
    summary: "Create a new form",
  })
  .input(
    z.object({
      id: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    try {
      const { id } = input;
      const organizationId = context.session.activeOrganizationId;
      if (!organizationId) {
        throw errors.BAD_REQUEST({ message: "Organization not found" });
      }

      const formFind = await prisma.form.findFirst({
        where: {
          id,
          organizationId,
        },
        select: { id: true },
      });

      if (!formFind) {
        throw errors.NOT_FOUND({ message: "Form not found" });
      }

      await prisma.form.delete({
        where: {
          id,
        },
      });

      return {
        message: "Form created successfully",
      };
    } catch (error) {
      if (error instanceof ORPCError) throw error;
      console.error("Error deleting form:", error);
      throw errors.INTERNAL_SERVER_ERROR();
    }
  });
