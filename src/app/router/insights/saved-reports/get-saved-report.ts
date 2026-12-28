import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { ORPCError } from "@orpc/server";
import { z } from "zod";

// Só relatórios da empresa ativa de quem está logado. A página pública lê pelo token direto no servidor.
export const getSavedReport = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      id: z.string().optional(),
      shareToken: z.string().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    if (!input.id && !input.shareToken) {
      throw new ORPCError("BAD_REQUEST", { message: "id ou shareToken obrigatório" });
    }

    const report = await prisma.savedInsightReport.findFirst({
      where: {
        organizationId: context.org.id,
        ...(input.shareToken ? { shareToken: input.shareToken } : { id: input.id }),
      },
      include: {
        createdBy: { select: { id: true, name: true, image: true } },
        organization: { select: { id: true, name: true, logo: true } },
      },
    });

    if (!report) {
      throw new ORPCError("NOT_FOUND", { message: "Relatório não encontrado" });
    }

    return {
      report: {
        id: report.id,
        name: report.name,
        description: report.description,
        filters: report.filters,
        modules: report.modules,
        snapshot: report.snapshot,
        aiNarrative: report.aiNarrative,
        shareToken: report.shareToken,
        createdAt: report.createdAt.toISOString(),
        updatedAt: report.updatedAt.toISOString(),
        author: report.createdBy,
        organization: report.organization,
      },
    };
  });
