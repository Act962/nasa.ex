import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";

// Grupos só existem na uazapi: a API oficial da Meta não envia para grupo.
export const listChecklistInstances = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.void())
  .handler(async ({ context }) => {
    const instances = await prisma.whatsAppInstance.findMany({
      where: {
        organizationId: context.org.id,
        provider: "UAZAPI",
        isActive: true,
        tracking: { participants: { some: { userId: context.user.id } } },
      },
      select: {
        id: true,
        instanceName: true,
        profileName: true,
        phoneNumber: true,
        status: true,
        tracking: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return instances.map((instance) => ({
      id: instance.id,
      label: instance.profileName || instance.instanceName,
      phoneNumber: instance.phoneNumber,
      isConnected: instance.status === "CONNECTED",
      trackingName: instance.tracking.name,
    }));
  });
