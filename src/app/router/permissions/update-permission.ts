import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import { RESOURCES_BY_APP, isFullAccessRole, resourcesToKeepOnViewChange } from "@/features/permissions/lib/app-permission-catalog";

export const updatePermission = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({
    role: z.string(),
    appKey: z.string(),
    canView: z.boolean(),
    canCreate: z.boolean(),
    canEdit: z.boolean(),
    canDelete: z.boolean(),
    // Actions estendidas — opcionais; só interpretadas quando o app tá em
    // APPS_WITH_EXTENDED_ACTIONS (hoje "financeiro"). Pra outros apps a UI
    // não envia esses campos e o default `false` é gravado.
    canApprove: z.boolean().optional(),
    canPay:     z.boolean().optional(),
  }))
  .handler(async ({ input, context }) => {
    const orgId = context.org.id;

    // Só Master ou Moderador alteram permissões (spec 0201, RF-1)
    const currentMember = await prisma.member.findFirst({
      where: { organizationId: orgId, userId: context.user.id },
    });
    if (!currentMember || !isFullAccessRole(currentMember.role)) {
      throw new ORPCError("FORBIDDEN", { message: "Apenas o Master ou um Moderador pode alterar permissões" });
    }

    if (isFullAccessRole(input.role)) {
      throw new ORPCError("BAD_REQUEST", { message: "Master e Moderador sempre têm acesso a tudo" });
    }

    const canApprove = input.canApprove ?? false;
    const canPay     = input.canPay     ?? false;

    const appKeys = [input.appKey, ...(RESOURCES_BY_APP[input.appKey] ?? []).map((resource) => resource.key)];
    const savedRows = await prisma.orgPermission.findMany({
      where: { organizationId: orgId, role: input.role, appKey: { in: appKeys } },
      select: { appKey: true, canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canPay: true },
    });
    const keptResources = resourcesToKeepOnViewChange(
      input.role,
      input.appKey,
      { canView: input.canView, canCreate: input.canCreate, canEdit: input.canEdit, canDelete: input.canDelete, canApprove, canPay },
      Object.fromEntries(savedRows.map(({ appKey, ...permissions }) => [appKey, permissions])),
    );

    const saveApp = prisma.orgPermission.upsert({
      where: { organizationId_role_appKey: { organizationId: orgId, role: input.role, appKey: input.appKey } },
      create: {
        organizationId: orgId,
        role: input.role,
        appKey: input.appKey,
        canView: input.canView,
        canCreate: input.canCreate,
        canEdit: input.canEdit,
        canDelete: input.canDelete,
        canApprove,
        canPay,
      },
      update: {
        canView: input.canView,
        canCreate: input.canCreate,
        canEdit: input.canEdit,
        canDelete: input.canDelete,
        canApprove,
        canPay,
      },
    });
    const keepResources = prisma.orgPermission.createMany({
      data: keptResources.map(({ key, permissions }) => ({ organizationId: orgId, role: input.role, appKey: key, ...permissions })),
      skipDuplicates: true,
    });
    await prisma.$transaction([saveApp, keepResources]);

    // Log activity
    await prisma.orgActivityLog.create({
      data: {
        organizationId: orgId,
        userId: context.user.id,
        userName: context.user.name,
        userEmail: context.user.email,
        action: "permission_updated",
        resource: `${input.role}:${input.appKey}`,
        metadata: {
          canView:    input.canView,
          canCreate:  input.canCreate,
          canEdit:    input.canEdit,
          canDelete:  input.canDelete,
          canApprove,
          canPay,
        },
      },
    });

    return { success: true };
  });
