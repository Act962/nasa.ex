"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

const SAVED_REPORTS_KEY = ["insights", "listSavedReports"] as const;
const FOLDERS_KEY = ["insights", "reportFolders"] as const;
const FOLDER_EVOLUTION_KEY = ["insights", "reportFolderEvolution"] as const;

export function useSavedReports(folderId?: string) {
  return useQuery({
    queryKey: [...SAVED_REPORTS_KEY, folderId ?? "all"],
    queryFn: () => orpc.insights.listSavedReports.call(folderId ? { folderId } : {}),
    refetchOnWindowFocus: false,
  });
}

export function useReportFolders() {
  return useQuery({
    queryKey: FOLDERS_KEY,
    queryFn: () => orpc.insights.listReportFolders.call({}),
    refetchOnWindowFocus: false,
  });
}

export function useReportFolderEvolution(folderId: string | undefined) {
  return useQuery({
    queryKey: [...FOLDER_EVOLUTION_KEY, folderId],
    queryFn: () => orpc.insights.getReportFolderEvolution.call({ folderId: folderId as string }),
    enabled: !!folderId,
    refetchOnWindowFocus: false,
  });
}

function useInvalidateReportFolders() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: SAVED_REPORTS_KEY }),
      queryClient.invalidateQueries({ queryKey: FOLDERS_KEY }),
      queryClient.invalidateQueries({ queryKey: FOLDER_EVOLUTION_KEY }),
    ]);
}

export function useCreateReportFolder() {
  const invalidate = useInvalidateReportFolders();
  return useMutation({
    mutationFn: (input: { name: string }) => orpc.insights.createReportFolder.call(input),
    onSettled: invalidate,
  });
}

export function useRenameReportFolder() {
  const invalidate = useInvalidateReportFolders();
  return useMutation({
    mutationFn: (input: { folderId: string; name: string }) => orpc.insights.renameReportFolder.call(input),
    onSettled: invalidate,
  });
}

export function useDeleteReportFolder() {
  const invalidate = useInvalidateReportFolders();
  return useMutation({
    mutationFn: (input: { folderId: string }) => orpc.insights.deleteReportFolder.call(input),
    onSettled: invalidate,
  });
}

export function useMoveReportToFolder() {
  const invalidate = useInvalidateReportFolders();
  return useMutation({
    mutationFn: (input: { reportId: string; folderId: string | null }) => orpc.insights.moveReportToFolder.call(input),
    onSettled: invalidate,
  });
}

export function useDeleteSavedReport() {
  const invalidate = useInvalidateReportFolders();
  return useMutation({
    mutationFn: (input: { id: string }) => orpc.insights.deleteSavedReport.call(input),
    onSettled: invalidate,
  });
}

export function useRenameSavedReport() {
  const invalidate = useInvalidateReportFolders();
  return useMutation({
    mutationFn: (input: { reportId: string; name: string }) => orpc.insights.renameSavedReport.call(input),
    onSettled: invalidate,
  });
}
