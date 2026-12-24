import z from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { isAgendaManagerRole } from "@/features/agenda/lib/agenda-roles";
import { getAgendaVocabulary, listOrgRooms, listProcedureTags } from "@/features/agenda/server/agenda-rooms";

// Salas da clínica (spec 0192, RF-16 e RF-18), lista de procedimentos (RF-20) e os nomes que a empresa usa para eles.

const ROOM_NAME_MAX_LENGTH = 40;
const LABEL_MAX_LENGTH = 30;
const MANAGER_ONLY_MESSAGE = "Só dono, administrador ou moderador altera esta configuração.";

const authed = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);

async function assertCanManageRooms(organizationId: string, userId: string) {
  const member = await prisma.member.findFirst({ where: { organizationId, userId }, select: { role: true } });
  return isAgendaManagerRole(member?.role);
}

export const listAgendaRooms = authed
  .input(
    z.object({
      includeInactive: z.boolean().optional(),
      startsAt: z.coerce.date().optional(),
      endsAt: z.coerce.date().optional(),
      excludeAppointmentId: z.string().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const period =
      input.startsAt && input.endsAt && input.endsAt > input.startsAt
        ? { startsAt: input.startsAt, endsAt: input.endsAt, excludeAppointmentId: input.excludeAppointmentId }
        : undefined;
    const rooms = await listOrgRooms(context.org.id, { includeInactive: input.includeInactive, period });
    return { rooms };
  });

export const createAgendaRoom = authed
  .input(z.object({ name: z.string().trim().min(1, "Nome é obrigatório").max(ROOM_NAME_MAX_LENGTH) }))
  .handler(async ({ input, context, errors }) => {
    if (!(await assertCanManageRooms(context.org.id, context.user.id))) {
      throw errors.FORBIDDEN({ message: MANAGER_ONLY_MESSAGE });
    }
    const existing = await prisma.agendaRoom.findFirst({
      where: { organizationId: context.org.id, name: { equals: input.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (existing) throw errors.BAD_REQUEST({ message: "Já existe um local com esse nome." });
    const lastRoom = await prisma.agendaRoom.findFirst({
      where: { organizationId: context.org.id },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });
    const room = await prisma.agendaRoom.create({
      data: { organizationId: context.org.id, name: input.name, sortOrder: (lastRoom?.sortOrder ?? -1) + 1 },
      select: { id: true, name: true, isActive: true, sortOrder: true },
    });
    return { room };
  });

export const updateAgendaRoom = authed
  .input(
    z.object({
      roomId: z.string().min(1),
      name: z.string().trim().min(1).max(ROOM_NAME_MAX_LENGTH).optional(),
      isActive: z.boolean().optional(),
      sortOrder: z.number().int().min(0).optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    if (!(await assertCanManageRooms(context.org.id, context.user.id))) {
      throw errors.FORBIDDEN({ message: MANAGER_ONLY_MESSAGE });
    }
    const room = await prisma.agendaRoom.findFirst({ where: { id: input.roomId, organizationId: context.org.id }, select: { id: true } });
    if (!room) throw errors.NOT_FOUND({ message: "Local não encontrado." });
    if (input.name) {
      const duplicate = await prisma.agendaRoom.findFirst({
        where: { organizationId: context.org.id, id: { not: room.id }, name: { equals: input.name, mode: "insensitive" } },
        select: { id: true },
      });
      if (duplicate) throw errors.BAD_REQUEST({ message: "Já existe um local com esse nome." });
    }
    const updated = await prisma.agendaRoom.update({
      where: { id: room.id },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
      select: { id: true, name: true, isActive: true, sortOrder: true },
    });
    return { room: updated };
  });

export const listAgendaProcedures = authed.input(z.object({})).handler(async ({ context }) => {
  const procedures = await listProcedureTags(context.org.id);
  return { procedures };
});

export const getAgendaVocabularySettings = authed.input(z.object({})).handler(async ({ context }) => {
  const [vocabulary, tagGroups, canManage] = await Promise.all([
    getAgendaVocabulary(context.org.id),
    prisma.tagGroup.findMany({ where: { organizationId: context.org.id }, orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    assertCanManageRooms(context.org.id, context.user.id),
  ]);
  return { vocabulary, tagGroups, canManage };
});

export const updateAgendaVocabulary = authed
  .input(
    z.object({
      roomLabel: z.string().trim().max(LABEL_MAX_LENGTH).nullable(),
      roomLabelPlural: z.string().trim().max(LABEL_MAX_LENGTH).nullable(),
      procedureGroupId: z.string().min(1).nullable(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    if (!(await assertCanManageRooms(context.org.id, context.user.id))) {
      throw errors.FORBIDDEN({ message: MANAGER_ONLY_MESSAGE });
    }
    if (input.procedureGroupId) {
      const group = await prisma.tagGroup.findFirst({ where: { id: input.procedureGroupId, organizationId: context.org.id }, select: { id: true } });
      if (!group) throw errors.BAD_REQUEST({ message: "Grupo de etiquetas não encontrado." });
    }
    await prisma.organization.update({
      where: { id: context.org.id },
      data: {
        agendaRoomLabel: input.roomLabel || null,
        agendaRoomLabelPlural: input.roomLabelPlural || null,
        agendaProcedureGroupId: input.procedureGroupId,
      },
    });
    return { vocabulary: await getAgendaVocabulary(context.org.id) };
  });
