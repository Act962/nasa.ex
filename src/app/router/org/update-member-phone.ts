import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { describeProfilePhoneProblem, profilePhoneSchema } from "@/features/settings/schemas/profile-phone";

// Master/Admin colocam o telefone de um membro da empresa (spec 0157). O telefone é do usuário: vale para todas as empresas dele.

const PHONE_MANAGER_ROLES = ["owner", "admin"];

export const updateMemberPhone = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ memberId: z.string(), phone: profilePhoneSchema }))
  .handler(async ({ input, context }) => {
    const actor = await prisma.member.findFirst({
      where: { organizationId: context.org.id, userId: context.user.id },
      select: { role: true },
    });
    if (!actor || !PHONE_MANAGER_ROLES.includes(actor.role)) {
      throw new ORPCError("FORBIDDEN", { message: "Só Master ou Admin podem editar o telefone dos membros" });
    }

    const target = await prisma.member.findFirst({
      where: { id: input.memberId, organizationId: context.org.id },
      select: { userId: true },
    });
    if (!target) throw new ORPCError("NOT_FOUND", { message: "Membro não encontrado" });

    const phoneProblem = describeProfilePhoneProblem(input.phone);
    if (phoneProblem) throw new ORPCError("BAD_REQUEST", { message: phoneProblem });

    const updatedUser = await prisma.user.update({
      where: { id: target.userId },
      data: { phone: input.phone === "" ? null : input.phone },
      select: { phone: true },
    });
    return { phone: updatedUser.phone };
  });
