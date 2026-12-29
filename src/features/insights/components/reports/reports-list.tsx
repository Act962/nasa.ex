"use client";

import { useState, useSyncExternalStore } from "react";
import { Trash2, FileBarChart2, Eye, FolderInput, LayoutGrid, List, Pencil } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ReportShareActions } from "./report-share-actions";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { authClient } from "@/lib/auth-client";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import {
  useDeleteSavedReport,
  useMoveReportToFolder,
  useRenameSavedReport,
  useReportFolders,
  useSavedReports,
} from "../../hooks/use-insights-report-folders";

export type ViewMode = "grid" | "list";
const VIEW_MODE_STORAGE_KEY = "insights-saved-reports-view";

type SavedReport = NonNullable<ReturnType<typeof useSavedReports>["data"]>["reports"][number];

const VIEW_MODE_EVENT = "insights-saved-reports-view-change";

function subscribeViewMode(onChange: () => void) {
  window.addEventListener(VIEW_MODE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(VIEW_MODE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readStoredViewMode(): ViewMode {
  return window.localStorage.getItem(VIEW_MODE_STORAGE_KEY) === "list" ? "list" : "grid";
}

interface ReportsListProps {
  /** Pasta do usuário; ausente = todos os relatórios da empresa. */
  folderId?: string;
  /** Filtra a lista (ex.: pasta "Evolução de campanhas" mostra só relatórios com Satélites). */
  filterReport?: (report: SavedReport) => boolean;
  emptyHint?: React.ReactNode;
  /** Itens que vêm antes dos relatórios (ex.: cards das pastas), no mesmo formato da visão escolhida. */
  renderLeading?: (viewMode: ViewMode) => React.ReactNode;
  /** Quantos itens o renderLeading desenha, para o vazio e a contagem. */
  leadingCount?: number;
  /** Total a mostrar na contagem quando a lista esconde parte dos relatórios (ex.: os que já estão em pastas). */
  totalReportCount?: number;
}

export function ReportsList({ folderId, filterReport, emptyHint, renderLeading, leadingCount = 0, totalReportCount }: ReportsListProps) {
  const viewMode = useSyncExternalStore(subscribeViewMode, readStoredViewMode, () => "grid" as ViewMode);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null);
  const { data: session } = authClient.useSession();
  const { data, isLoading } = useSavedReports(folderId);
  const { data: foldersData } = useReportFolders();
  const deleteReport = useDeleteSavedReport();
  const moveReport = useMoveReportToFolder();
  const renameReport = useRenameSavedReport();
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const changeViewMode = (mode: ViewMode) => {
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    window.dispatchEvent(new Event(VIEW_MODE_EVENT));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <OrbitaSpinner className="size-5 text-muted-foreground" />
      </div>
    );
  }

  const reports = (data?.reports ?? []).filter((report) => (filterReport ? filterReport(report) : true));
  const folders = foldersData?.folders ?? [];
  const currentUserId = session?.user.id;

  // Relatório sem link público também abre: a versão para imprimir exige login na empresa.
  const openReport = (report: SavedReport) => window.open(`/insights/imprimir/relatorio/${report.id}`, "_blank");
  const moveTo = (report: SavedReport, targetFolderId: string | null) =>
    moveReport.mutate(
      { reportId: report.id, folderId: targetFolderId },
      {
        onSuccess: () => toast.success(targetFolderId ? "Relatório movido" : "Relatório tirado da pasta"),
        onError: (error) => toast.error((error as Error).message),
      },
    );

  const renderActions = (report: SavedReport) => (
    <>
      <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => openReport(report)}>
        <Eye className="size-3.5" /> Ver
      </Button>
      <ReportShareActions
        printPath={`/insights/imprimir/relatorio/${report.id}`}
        publicUrl={report.shareToken ? `${window.location.origin}/insights/r/${report.shareToken}` : null}
      />
      {report.author?.id === currentUserId && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs"
          aria-label="Editar nome"
          onClick={() => setRenaming({ id: report.id, name: report.name })}
        >
          <Pencil className="size-3.5" />
        </Button>
      )}
      {report.author?.id === currentUserId && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 text-xs" aria-label="Mover para pasta">
              <FolderInput className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Mover para pasta</DropdownMenuLabel>
            {folders.length === 0 && (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">Crie uma pasta em “Nova pasta”.</p>
            )}
            {folders.map((folder) => (
              <DropdownMenuItem
                key={folder.id}
                disabled={folder.id === report.folderId}
                onSelect={() => moveTo(report, folder.id)}
              >
                {folder.name}
              </DropdownMenuItem>
            ))}
            {report.folderId && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => moveTo(report, null)}>Tirar da pasta</DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="h-7 text-xs text-destructive hover:text-destructive"
        aria-label="Excluir"
        onClick={() => setConfirmDelete({ id: report.id, name: report.name })}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </>
  );

  const renderModules = (report: SavedReport) =>
    Array.isArray(report.modules) &&
    (report.modules as string[]).slice(0, 4).map((moduleId) => (
      <span key={moduleId} className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
        {moduleId}
      </span>
    ));

  const renderMeta = (report: SavedReport) => (
    <>
      {report.author?.name ?? "Anônimo"} ·{" "}
      {formatDistanceToNow(new Date(report.createdAt), { locale: ptBR, addSuffix: true })}
    </>
  );

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {leadingCount > 0 && `${leadingCount} pasta${leadingCount === 1 ? "" : "s"} · `}
          {totalReportCount ?? reports.length} relatório{(totalReportCount ?? reports.length) === 1 ? "" : "s"}
        </span>
        <div className="flex items-center rounded-full border p-0.5" data-guide={GUIDE_ANCHORS.insightsReportsViewMode.id}>
          {(
            [
              { mode: "grid", label: "Blocos", icon: LayoutGrid },
              { mode: "list", label: "Lista", icon: List },
            ] as const
          ).map(({ mode, label, icon: Icon }) => (
            <button
              key={mode}
              type="button"
              aria-label={label}
              aria-pressed={viewMode === mode}
              onClick={() => changeViewMode(mode)}
              className={cn(
                "flex items-center gap-1 rounded-full px-2.5 py-1 text-xs",
                viewMode === mode ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent",
              )}
            >
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {reports.length === 0 && leadingCount === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
          <div className="flex size-14 items-center justify-center rounded-full bg-info/15">
            <FileBarChart2 className="size-7 text-info" />
          </div>
          <div>
            <h3 className="text-base font-semibold">Nenhum relatório aqui ainda</h3>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              {emptyHint ?? (
                <>
                  Vá em <strong>Visão Geral</strong>, configure os filtros e clique em <strong>Salvar relatório</strong>.
                </>
              )}
            </p>
          </div>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {renderLeading?.("grid")}
          {reports.map((report) => (
            <div key={report.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4 transition-shadow hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold">{report.name}</h3>
                  {report.description && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{report.description}</p>
                  )}
                </div>
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-info/10">
                  <FileBarChart2 className="size-4 text-info" />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">{renderModules(report)}</div>
              <div className="text-[11px] text-muted-foreground">{renderMeta(report)}</div>
              <div className="flex items-center gap-1.5 border-t pt-1 [&>button:first-child]:flex-1">{renderActions(report)}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="divide-y rounded-xl border bg-card">
          {renderLeading?.("list")}
          {reports.map((report) => (
            <div key={report.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <FileBarChart2 className="size-4 shrink-0 text-info" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{report.name}</p>
                <p className="text-[11px] text-muted-foreground">{renderMeta(report)}</p>
              </div>
              <div className="hidden flex-wrap gap-1.5 md:flex">{renderModules(report)}</div>
              <div className="flex items-center gap-1">{renderActions(report)}</div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!renaming} onOpenChange={(isOpen) => !isOpen && setRenaming(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Editar nome do relatório</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              const name = renaming?.name.trim();
              if (!renaming || !name) return;
              renameReport.mutate(
                { reportId: renaming.id, name },
                {
                  onSuccess: () => {
                    toast.success("Nome atualizado");
                    setRenaming(null);
                  },
                  onError: (error) => toast.error((error as Error).message),
                },
              );
            }}
          >
            <Input
              autoFocus
              maxLength={120}
              value={renaming?.name ?? ""}
              onChange={(event) => setRenaming((current) => (current ? { ...current, name: event.target.value } : current))}
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setRenaming(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={!renaming?.name.trim() || renameReport.isPending}>
                Salvar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(isOpen) => !isOpen && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir relatório?</AlertDialogTitle>
            <AlertDialogDescription>
              O relatório &quot;{confirmDelete?.name}&quot; será excluído permanentemente. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteReport.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteReport.isPending}
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() =>
                confirmDelete &&
                deleteReport.mutate(
                  { id: confirmDelete.id },
                  {
                    onSuccess: () => {
                      toast.success("Relatório excluído");
                      setConfirmDelete(null);
                    },
                    onError: (error) => toast.error(`Erro: ${(error as Error).message}`),
                  },
                )
              }
            >
              {deleteReport.isPending ? <OrbitaSpinner className="size-4" /> : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
