import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";

export const getAppointmentsByOrg = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      agendaId: z.string().optional(),
      // Período (spec 0184, RNF-1): sem ele vêm todas as datas.
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
    }),
  )
  .handler(async ({ context, input }) => {
    const appointments = await prisma.appointment.findMany({
      where: {
        agenda: {
          organizationId: context.org.id,
          id: input.agendaId,
        },
        ...(input.from || input.to ? { startsAt: { ...(input.from ? { gte: input.from } : {}), ...(input.to ? { lt: input.to } : {}) } } : {}),
      },
      orderBy: { startsAt: "asc" },
      include: {
        agenda: { select: { id: true, name: true } },
        lead: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            trackingId: true,
            tracking: { select: { id: true, name: true } },
            conversation: { select: { id: true } },
            leadTags: { select: { tag: { select: { id: true, name: true, color: true } } } },
          },
        },
        tracking: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        room: { select: { id: true, name: true } },
        procedures: { select: { tag: { select: { id: true, name: true, color: true } } } },
        orgProject: {
          select: {
            id: true,
            name: true,
            type: true,
            color: true,
            avatar: true,
          },
        },
      },
    });

    return { appointments };
  });
