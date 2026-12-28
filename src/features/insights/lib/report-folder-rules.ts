// Quem pode arquivar um relatório numa pasta (spec 0200): só o autor, e só em pasta dele.

export interface ReportFolderMoveInput {
  sessionUserId: string;
  reportUserId: string;
  /** Dono da pasta de destino; null = tirar da pasta. */
  folderUserId: string | null;
}

export function canMoveReportToFolder({ sessionUserId, reportUserId, folderUserId }: ReportFolderMoveInput): boolean {
  if (reportUserId !== sessionUserId) return false;
  return folderUserId === null || folderUserId === sessionUserId;
}

export const REPORT_FOLDER_NAME_MAX = 60;
export const FOLDER_EVOLUTION_MAX_REPORTS = 120;
