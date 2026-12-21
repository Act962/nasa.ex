import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import z from "zod";

export const listReminderOccurrences = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "GET",
    path: "/reminder/occurrences",
    summary: "List sent occurrences for a reminder",
  })
  .input(
    z.object({
      reminderId: z.string(),
    }),
  )
  .handler(async ({ input, context }) => {
    const occurrences = await prisma.reminderOccurrence.findMany({
      where: {
        reminderId: input.reminderId,
        reminder: {
          OR: [
            { organizationId: context.org.id },
            { tracking: { organizationId: context.org.id } },
            { lead: { tracking: { organizationId: context.org.id } } },
            { action: { organizationId: context.org.id } },
            { conversation: { tracking: { organizationId: context.org.id } } },
          ],
        },
      },
      orderBy: { scheduledAt: "desc" },
    });

    return { occurrences };
  });
