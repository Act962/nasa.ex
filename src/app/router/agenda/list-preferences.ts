import z from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { FULL_ACCESS_ROLES } from "@/features/permissions/lib/app-permission-catalog";
import { AGENDA_LIST_COLUMN_IDS, AGENDA_LIST_MAX_PINNED_COLUMNS } from "@/features/agenda/lib/agenda-list-columns";

// Colunas fixas da lista da Agenda: escolha de cada pessoa e padrão da empresa (só o Master grava).

const authed = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);
const pinnedColumnsSchema = z.array(z.enum(AGENDA_LIST_COLUMN_IDS)).max(AGENDA_LIST_MAX_PINNED_COLUMNS);

const uniqueColumns = (columns: string[]) => [...new Set(columns)];

export const getAgendaListPinnedColumns = authed.input(z.object({})).handler(async ({ context }) => {
  const [organization, member] = await Promise.all([
    prisma.organization.findUnique({ where: { id: context.org.id }, select: { agendaListPinnedColumns: true } }),
    prisma.member.findFirst({
      where: { organizationId: context.org.id, userId: context.user.id },
      select: { role: true, agendaListPinnedColumns: true, agendaListPinnedSetAt: true },
    }),
  ]);
  const orgDefault = organization?.agendaListPinnedColumns ?? [];
  const isCustom = Boolean(member?.agendaListPinnedSetAt);
  return {
    pinnedColumns: isCustom ? (member?.agendaListPinnedColumns ?? []) : orgDefault,
    orgDefault,
    isCustom,
    canSetOrgDefault: FULL_ACCESS_ROLES.has(member?.role ?? ""),
  };
});

export const setMyAgendaListPinnedColumns = authed
  .input(z.object({ pinnedColumns: pinnedColumnsSchema.nullable() }))
  .handler(async ({ input, context }) => {
    // Nulo = voltar ao padrão da empresa.
    await prisma.member.updateMany({
      where: { organizationId: context.org.id, userId: context.user.id },
      data:
        input.pinnedColumns === null
          ? { agendaListPinnedColumns: [], agendaListPinnedSetAt: null }
          : { agendaListPinnedColumns: uniqueColumns(input.pinnedColumns), agendaListPinnedSetAt: new Date() },
    });
    return { ok: true };
  });

export const setOrgAgendaListPinnedColumns = authed
  .input(z.object({ pinnedColumns: pinnedColumnsSchema }))
  .handler(async ({ input, context, errors }) => {
    const member = await prisma.member.findFirst({
      where: { organizationId: context.org.id, userId: context.user.id },
      select: { role: true },
    });
    if (!FULL_ACCESS_ROLES.has(member?.role ?? "")) {
      throw errors.FORBIDDEN({ message: "Só o Master define o padrão da empresa." });
    }
    await prisma.organization.update({
      where: { id: context.org.id },
      data: { agendaListPinnedColumns: uniqueColumns(input.pinnedColumns) },
    });
    return { ok: true };
  });
