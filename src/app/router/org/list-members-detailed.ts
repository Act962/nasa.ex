import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";

// O telefone dos colegas só vai para quem pode editá-lo (spec 0157, RNF-1).
const PHONE_VISIBLE_ROLES = ["owner", "admin"];

export const listMembersDetailed = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .handler(async ({ context }) => {
    const members = await prisma.member.findMany({
      where: { organizationId: context.org.id },
      select: {
        id: true,
        role: true,
        cargo: true,
        createdAt: true,
        userId: true,
        user: {
          select: { id: true, name: true, email: true, image: true, phone: true },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const actorRole = members.find((member) => member.userId === context.user.id)?.role;
    const canSeePhones = !!actorRole && PHONE_VISIBLE_ROLES.includes(actorRole);

    return {
      members: members.map((member) => ({
        ...member,
        user: { ...member.user, phone: canSeePhones ? member.user.phone : null },
      })),
      canEditPhones: canSeePhones,
    };
  });
