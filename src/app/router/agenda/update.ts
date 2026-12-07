import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { logActivity } from "@/features/admin/lib/activity-logger";
import z from "zod";
import { isAgendaManagerRole } from "@/features/agenda/lib/agenda-roles";

export const updateAgenda = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "PUT",
    summary: "Update agenda",
    tags: ["Agenda"],
  })
  .input(
    z.object({
      agendaId: z.string(),
      name: z.string().optional(),
      description: z.string().optional().nullable(),
      slug: z.string().optional(),
      slotDuration: z.coerce.number().optional(),
      // Níveis do agendamento por botões e ficha do profissional (spec 0099). Vazio apaga.
      specialty: z.string().max(60).optional().nullable(),
      unit: z.string().max(60).optional().nullable(),
      professionalNotes: z.string().max(900).optional().nullable(),
      trackingId: z.string().optional(),
      statusId: z.string().nullable().optional(),
      tagIds: z.array(z.string()).optional(),
      isActive: z.boolean().optional(),
      // Regras da agenda (spec 0167): coluna por mudança (nulo = não mover) e avisos à equipe.
      bookedStatusId: z.string().nullable().optional(),
      rescheduledStatusId: z.string().nullable().optional(),
      cancelledStatusId: z.string().nullable().optional(),
      doneStatusId: z.string().nullable().optional(),
      notifyOnBooked: z.boolean().optional(),
      notifyOnRescheduled: z.boolean().optional(),
      notifyOnCancelled: z.boolean().optional(),
      notifyByWhatsApp: z.boolean().optional(),
      notifyByEmail: z.boolean().optional(),
      // Quem recebe o aviso e o texto dele (spec 0168). Lista vazia = cai no responsável pelo lead ou nos admins.
      responsibleIds: z.array(z.string()).max(50).optional(),
      noticeMessage: z.string().max(1000).nullable().optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const agenda = await prisma.agenda.findUnique({
      where: {
        id: input.agendaId,
        organizationId: context.org.id,
      },
    });

    if (!agenda) {
      throw errors.NOT_FOUND({
        message: "Agenda não encontrada",
      });
    }

    if (input.slug && input.slug !== agenda.slug) {
      const slugExists = await prisma.agenda.findFirst({
        where: {
          slug: input.slug,
          organizationId: context.org.id,
          id: {
            not: agenda.id,
          },
        },
      });

      if (slugExists) {
        throw errors.BAD_REQUEST({
          message: "Este link já está em uso, por favor escolha outro.",
        });
      }
    }

    if (input.trackingId) {
      const tracking = await prisma.tracking.findUnique({
        where: {
          id: input.trackingId,
          organizationId: context.org.id,
        },
      });

      if (!tracking) {
        throw errors.NOT_FOUND({
          message: "Tracking não encontrado no sistema.",
        });
      }
    }

    const trackingChanged =
      input.trackingId !== undefined && input.trackingId !== agenda.trackingId;
    const effectiveTrackingId = input.trackingId ?? agenda.trackingId;

    // Status precisa pertencer ao tracking efetivo (o novo, se houve troca).
    if (input.statusId) {
      const status = await prisma.status.findUnique({
        where: { id: input.statusId },
      });
      if (!status || status.trackingId !== effectiveTrackingId) {
        throw errors.BAD_REQUEST({
          message: "Status não pertence ao tracking selecionado.",
        });
      }
    }

    // Colunas das regras precisam ser do funil efetivo da agenda (spec 0167, RF-11).
    const ruleStatusIds = [input.bookedStatusId, input.rescheduledStatusId, input.cancelledStatusId, input.doneStatusId].filter(
      (statusId): statusId is string => Boolean(statusId),
    );
    if (ruleStatusIds.length > 0) {
      const ruleStatuses = await prisma.status.findMany({
        where: { id: { in: ruleStatusIds }, trackingId: effectiveTrackingId },
        select: { id: true },
      });
      if (ruleStatuses.length !== new Set(ruleStatusIds).size) {
        throw errors.BAD_REQUEST({ message: "A coluna escolhida não pertence ao tracking da agenda." });
      }
    }
    // Trocou o funil: coluna não enviada some, porque a antiga é de outro funil.
    const ruleStatusValue = (value: string | null | undefined) =>
      value !== undefined ? value : trackingChanged ? null : undefined;

    // Quem recebe o aviso precisa ser membro da empresa.
    const requestedResponsibleIds = input.responsibleIds ? [...new Set(input.responsibleIds)] : undefined;
    let responsibleIds: string[] | undefined;
    if (requestedResponsibleIds) {
      const current = await prisma.agendaResponsible.findMany({ where: { agendaId: agenda.id }, select: { userId: true } });
      const currentIds = new Set(current.map((responsible) => responsible.userId));
      const isUnchanged =
        currentIds.size === requestedResponsibleIds.length && requestedResponsibleIds.every((userId) => currentIds.has(userId));
      if (!isUnchanged) {
        // Responsável também pode apagar agendamentos da agenda: só quem gerencia a empresa muda a lista.
        const actorMember = await prisma.member.findFirst({
          where: { organizationId: context.org.id, userId: context.user.id },
          select: { role: true },
        });
        if (!isAgendaManagerRole(actorMember?.role)) {
          throw errors.FORBIDDEN({ message: "Só dono, administrador ou moderador muda quem recebe o aviso." });
        }
        responsibleIds = requestedResponsibleIds;
      }
    }
    if (responsibleIds && responsibleIds.length > 0) {
      const memberCount = await prisma.member.count({
        where: { organizationId: context.org.id, userId: { in: responsibleIds } },
      });
      if (memberCount !== responsibleIds.length) {
        throw errors.BAD_REQUEST({ message: "Quem recebe o aviso precisa ser membro da empresa." });
      }
    }

    // Tags precisam ser da organização.
    if (input.tagIds && input.tagIds.length > 0) {
      const tags = await prisma.tag.findMany({
        where: {
          id: { in: input.tagIds },
          organizationId: context.org.id,
        },
        select: { id: true },
      });
      if (tags.length !== input.tagIds.length) {
        throw errors.BAD_REQUEST({
          message: "Uma ou mais tags não pertencem à organização.",
        });
      }
    }

    const updatedAgenda = await prisma.$transaction(async (tx) => {
      const updated = await tx.agenda.update({
        where: { id: input.agendaId },
        data: {
          name: input.name,
          description: input.description,
          slug: input.slug,
          slotDuration: input.slotDuration,
          ...(input.specialty !== undefined ? { specialty: input.specialty?.trim() || null } : {}),
          ...(input.unit !== undefined ? { unit: input.unit?.trim() || null } : {}),
          ...(input.professionalNotes !== undefined ? { professionalNotes: input.professionalNotes?.trim() || null } : {}),
          trackingId: input.trackingId,
          isActive: input.isActive,
          bookedStatusId: ruleStatusValue(input.bookedStatusId),
          rescheduledStatusId: ruleStatusValue(input.rescheduledStatusId),
          cancelledStatusId: ruleStatusValue(input.cancelledStatusId),
          doneStatusId: ruleStatusValue(input.doneStatusId),
          notifyOnBooked: input.notifyOnBooked,
          notifyOnRescheduled: input.notifyOnRescheduled,
          notifyOnCancelled: input.notifyOnCancelled,
          notifyByWhatsApp: input.notifyByWhatsApp,
          notifyByEmail: input.notifyByEmail,
          ...(input.noticeMessage !== undefined ? { noticeMessage: input.noticeMessage?.trim() || null } : {}),
          // Se trackingId mudou, força reset do status (mesmo se o cliente
          // não enviou statusId). Caso contrário, só aplica se foi enviado.
          ...(trackingChanged
            ? { statusId: input.statusId ?? null }
            : input.statusId !== undefined
              ? { statusId: input.statusId }
              : {}),
        },
      });

      if (responsibleIds !== undefined) {
        await tx.agendaResponsible.deleteMany({ where: { agendaId: input.agendaId, userId: { notIn: responsibleIds } } });
        await tx.agendaResponsible.createMany({
          data: responsibleIds.map((userId) => ({ agendaId: input.agendaId, userId })),
          skipDuplicates: true,
        });
      }

      // Se o tracking mudou, desvincula todas as tags da agenda antiga antes
      // de aplicar a nova lista. Tags do tracking antigo não fazem sentido.
      if (trackingChanged) {
        await tx.tag.updateMany({
          where: { agendaId: input.agendaId },
          data: { agendaId: null },
        });
      }

      if (input.tagIds !== undefined) {
        // Desvincula tags que estavam ligadas a esta agenda mas não estão
        // mais na lista (essa updateMany é segura mesmo se já zerou acima).
        await tx.tag.updateMany({
          where: {
            agendaId: input.agendaId,
            id: { notIn: input.tagIds },
          },
          data: { agendaId: null },
        });

        if (input.tagIds.length > 0) {
          await tx.tag.updateMany({
            where: {
              id: { in: input.tagIds },
              organizationId: context.org.id,
            },
            data: { agendaId: input.agendaId },
          });
        }
      }

      return updated;
    });

    await logActivity({
      organizationId: context.org.id,
      userId: context.user.id,
      userName: context.user.name,
      userEmail: context.user.email,
      userImage: (context.user as any).image,
      appSlug: "spacetime",
      action: "agenda.updated",
      actionLabel: `Atualizou a agenda "${updatedAgenda.name}"`,
      resource: updatedAgenda.name,
      resourceId: updatedAgenda.id,
    });

    return { agenda: updatedAgenda };
  });

