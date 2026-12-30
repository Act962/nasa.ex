import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";

export const getAppointment = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      appointmentId: z.string().min(1, "Tracking é obrigatório"),
    }),
  )
  .handler(async ({ input, context }) => {
    const { appointmentId } = input;

    // Só agendamento da empresa ativa: um id de outra empresa não é lido.
    const appointment = await prisma.appointment.findFirst({
      where: {
        id: appointmentId,
        agenda: { organizationId: context.org.id },
      },
      include: {
        agenda: {
          include: {
            organization: { select: { slug: true } },
            responsibles: {
              select: {
                userId: true,
              },
            },
          },
        },
        lead: {
          include: {
            leadTags: { select: { tag: { select: { id: true, name: true, color: true } } } },
            conversation: { select: { id: true } },
          },
        },
        tracking: true,
        user: true,
        room: { select: { id: true, name: true } },
        procedures: { select: { tag: { select: { id: true, name: true, color: true } } } },
      },
    });

    return { appointment };
  });
