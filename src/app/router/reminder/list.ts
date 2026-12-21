import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import z from "zod";

export const listReminders = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "GET",
    path: "/reminder/list",
    summary: "List reminders by context",
  })
  .input(
    z.object({
      conversationId: z.string().optional(),
      leadId: z.string().optional(),
      trackingId: z.string().optional(),
      actionId: z.string().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const { conversationId, leadId, trackingId, actionId } = input;

    const reminders = await prisma.reminder.findMany({
      where: {
        // Só lembretes da empresa ativa; os personalizados do FlowAstro (spec 0188) têm a tela deles.
        OR: [
          { organizationId: context.org.id },
          { tracking: { organizationId: context.org.id } },
          { lead: { tracking: { organizationId: context.org.id } } },
          { action: { organizationId: context.org.id } },
          { conversation: { tracking: { organizationId: context.org.id } } },
        ],
        recipientPhones: { isEmpty: true },
        ...(actionId ? { actionId } : {}),
        ...(conversationId && !actionId ? { conversationId } : {}),
        ...(leadId && !conversationId && !actionId ? { leadId } : {}),
        ...(trackingId && !conversationId && !leadId && !actionId
          ? { trackingId }
          : {}),
      },
      include: {
        occurrences: {
          orderBy: { scheduledAt: "desc" },
          take: 1,
        },
      },
      orderBy: [
        { isActive: "desc" },
        { nextRemindAt: "asc" },
        { updatedAt: "desc" },
      ],
    });

    return { reminders };
  });
