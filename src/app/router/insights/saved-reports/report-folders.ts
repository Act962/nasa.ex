import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { readReportMetrics } from "@/features/insights/lib/report-metrics";
import {
  canMoveReportToFolder,
  FOLDER_EVOLUTION_MAX_REPORTS,
  REPORT_FOLDER_NAME_MAX,
} from "@/features/insights/lib/report-folder-rules";

const authed = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);
const folderName = z.string().trim().min(1).max(REPORT_FOLDER_NAME_MAX);

/** Pasta do próprio usuário nesta empresa; 404 para qualquer outra (CA-1, CA-10). */
export async function findOwnFolder(folderId: string, organizationId: string, userId: string) {
  const folder = await prisma.insightReportFolder.findFirst({
    where: { id: folderId, organizationId, userId },
    select: { id: true, name: true, userId: true },
  });
  if (!folder) throw new ORPCError("NOT_FOUND", { message: "Pasta não encontrada" });
  return folder;
}

export const listReportFolders = authed.handler(async ({ context }) => {
  const folders = await prisma.insightReportFolder.findMany({
    where: { organizationId: context.org.id, userId: context.user.id },
    orderBy: { name: "asc" },
    select: { id: true, name: true, _count: { select: { reports: true } } },
  });
  return {
    folders: folders.map((folder) => ({ id: folder.id, name: folder.name, reportCount: folder._count.reports })),
  };
});

export const createReportFolder = authed
  .input(z.object({ name: folderName }))
  .handler(async ({ input, context }) => {
    const folder = await prisma.insightReportFolder.create({
      data: { organizationId: context.org.id, userId: context.user.id, name: input.name },
      select: { id: true, name: true },
    });
    return { folder };
  });

export const renameReportFolder = authed
  .input(z.object({ folderId: z.string(), name: folderName }))
  .handler(async ({ input, context }) => {
    await findOwnFolder(input.folderId, context.org.id, context.user.id);
    const folder = await prisma.insightReportFolder.update({
      where: { id: input.folderId },
      data: { name: input.name },
      select: { id: true, name: true },
    });
    return { folder };
  });

export const deleteReportFolder = authed
  .input(z.object({ folderId: z.string() }))
  .handler(async ({ input, context }) => {
    await findOwnFolder(input.folderId, context.org.id, context.user.id);
    // onDelete: SetNull deixa os relatórios sem pasta (RF-4).
    await prisma.insightReportFolder.delete({ where: { id: input.folderId } });
    return { ok: true };
  });

export const moveReportToFolder = authed
  .input(z.object({ reportId: z.string(), folderId: z.string().nullable() }))
  .handler(async ({ input, context }) => {
    const report = await prisma.savedInsightReport.findFirst({
      where: { id: input.reportId, organizationId: context.org.id },
      select: { id: true, userId: true },
    });
    if (!report) throw new ORPCError("NOT_FOUND", { message: "Relatório não encontrado" });

    const folder = input.folderId ? await findOwnFolder(input.folderId, context.org.id, context.user.id) : null;
    const isAllowed = canMoveReportToFolder({
      sessionUserId: context.user.id,
      reportUserId: report.userId,
      folderUserId: folder?.userId ?? null,
    });
    if (!isAllowed) {
      throw new ORPCError("FORBIDDEN", { message: "Só quem criou o relatório pode colocá-lo numa pasta." });
    }

    await prisma.savedInsightReport.update({ where: { id: report.id }, data: { folderId: folder?.id ?? null } });
    return { ok: true };
  });

export const getReportFolderEvolution = authed
  .input(z.object({ folderId: z.string() }))
  .handler(async ({ input, context }) => {
    await findOwnFolder(input.folderId, context.org.id, context.user.id);
    const reports = await prisma.savedInsightReport.findMany({
      where: { organizationId: context.org.id, folderId: input.folderId },
      orderBy: { createdAt: "desc" },
      take: FOLDER_EVOLUTION_MAX_REPORTS,
      select: { id: true, name: true, createdAt: true, snapshot: true, modules: true },
    });
    return {
      points: reports
        .reverse()
        .map((report) => ({
          reportId: report.id,
          name: report.name,
          savedAt: report.createdAt.toISOString(),
          metrics: readReportMetrics(report.snapshot, report.modules),
        })),
    };
  });

export const renameSavedReport = authed
  .input(z.object({ reportId: z.string(), name: z.string().trim().min(1).max(120) }))
  .handler(async ({ input, context }) => {
    const report = await prisma.savedInsightReport.findFirst({
      where: { id: input.reportId, organizationId: context.org.id },
      select: { id: true, userId: true },
    });
    if (!report) throw new ORPCError("NOT_FOUND", { message: "Relatório não encontrado" });
    if (report.userId !== context.user.id) {
      throw new ORPCError("FORBIDDEN", { message: "Só quem criou o relatório pode mudar o nome." });
    }
    await prisma.savedInsightReport.update({ where: { id: report.id }, data: { name: input.name } });
    return { ok: true };
  });
