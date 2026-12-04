import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { getUserAppPermissions } from "@/features/permissions/server/app-permission";
import { TIME_CLOCK_APP_KEY } from "@/features/time-clock/lib/constants";
import prisma from "@/lib/prisma";

// Base das procedures do Ponto (spec 0164, RF-1): "Ver" marca o próprio ponto;
// "Editar" gerencia a equipe, as regras e o relatório.

export const timeClockProcedure = base.use(requiredAuthMiddleware).use(async ({ context, next, errors }) => {
  const organizationId = context.session.activeOrganizationId;
  if (!organizationId) throw errors.BAD_REQUEST({ message: "Escolha uma empresa para usar o Ponto." });

  const member = await prisma.member.findFirst({
    where: { organizationId, userId: context.user.id },
    select: { id: true, cargo: true },
  });
  if (!member) throw errors.FORBIDDEN({ message: "Você não faz parte desta empresa." });

  const permissions = await getUserAppPermissions(organizationId, context.user.id, TIME_CLOCK_APP_KEY);
  if (!permissions?.canView) {
    throw errors.FORBIDDEN({
      message: "Seu papel não tem permissão para usar o Ponto. Fale com o Master (Configurações → Permissões).",
    });
  }

  return next({ context: { organizationId, member, canManage: permissions.canEdit } });
});

export const timeClockManagerProcedure = timeClockProcedure.use(async ({ context, next, errors }) => {
  if (!context.canManage) {
    throw errors.FORBIDDEN({
      message: "Só quem pode editar o Ponto vê a equipe, as regras e os valores.",
    });
  }
  return next();
});
