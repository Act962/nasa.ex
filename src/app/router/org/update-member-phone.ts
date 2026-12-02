import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { describeProfilePhoneProblem, profilePhoneSchema } from "@/features/settings/schemas/profile-phone";

// Master/Admin colocam o telefone de um membro da empresa (spec 0157). O telefone é do usuário: vale para todas as empresas dele.

const PHONE_MANAGER_ROLES = ["owner", "admin"];
const VISIBLE_PHONE_SUFFIX_LENGTH = 4;

function toMaskedPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return `***${digits.slice(-VISIBLE_PHONE_SUFFIX_LENGTH)}`;
}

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
      select: { userId: true, user: { select: { name: true, phone: true } } },
    });
    if (!target) throw new ORPCError("NOT_FOUND", { message: "Membro não encontrado" });

    // O número também vale na empresa em que a pessoa é Master: lá, ninguém desta empresa pode trocá-lo (spec 0157, D-1).
    if (target.userId !== context.user.id) {
      const ownsAnotherOrg = await prisma.member.findFirst({
        where: { userId: target.userId, role: "owner", organizationId: { not: context.org.id } },
        select: { id: true },
      });
      if (ownsAnotherOrg) {
        throw new ORPCError("FORBIDDEN", {
          message: "Essa pessoa é Master de outra empresa. Peça para ela colocar o telefone no próprio perfil.",
        });
      }
    }

    const phoneProblem = describeProfilePhoneProblem(input.phone);
    if (phoneProblem) throw new ORPCError("BAD_REQUEST", { message: phoneProblem });

    const nextPhone = input.phone === "" ? null : input.phone;
    const updatedUser = await prisma.user.update({
      where: { id: target.userId },
      data: { phone: nextPhone },
      select: { phone: true },
    });

    await logActivity({
      organizationId: context.org.id,
      userId: context.user.id,
      userName: context.user.name,
      userEmail: context.user.email,
      userImage: context.user.image,
      appSlug: "settings",
      subAppSlug: "members",
      action: "org.member_phone.updated",
      actionLabel: `Alterou o telefone de ${target.user.name}`,
      featureKey: "members.phone.update",
      resource: "member",
      resourceId: input.memberId,
      metadata: {
        targetUserId: target.userId,
        previousPhone: toMaskedPhone(target.user.phone),
        nextPhone: toMaskedPhone(nextPhone),
      },
    });

    return { phone: updatedUser.phone };
  });
