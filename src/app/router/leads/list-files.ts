import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import prisma from "@/lib/prisma";
import z from "zod";
import { findLeadForParticipant } from "@/features/leads/server/lead-file-access";

export const listLeadFiles = base
  .use(requiredAuthMiddleware)
  .route({
    method: "GET",
    path: "/leads/:leadId/files",
    summary: "List lead files",
    tags: ["Leads"],
  })
  .input(
    z.object({
      leadId: z.string(),
    }),
  )
  .handler(async ({ input, errors, context }) => {
    // Fora do try: senão o "não encontrado" vira erro 500.
    const lead = await findLeadForParticipant(input.leadId, context.user.id);
    if (!lead) throw errors.NOT_FOUND();
    try {
      const leadFiles = await prisma.leadFile.findMany({
        where: {
          leadId: lead.id,
        },
        select: {
          id: true,
          name: true,
          fileUrl: true,
          mimeType: true,
          createdAt: true,
          createdBy: true,
        },
      });

      return { leadFiles };
    } catch (error) {
      console.error(error);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });
