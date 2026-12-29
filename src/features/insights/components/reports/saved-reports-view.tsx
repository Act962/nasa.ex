"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Folder,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { REPORT_FOLDER_NAME_MAX } from "../../lib/report-folder-rules";
import {
  useCreateReportFolder,
  useDeleteReportFolder,
  useRenameReportFolder,
  useReportFolders,
  useSavedReports,
} from "../../hooks/use-insights-report-folders";
import { ReportFolderCard, type FolderCardReport } from "./report-folder-card";
import { ReportShareActions } from "./report-share-actions";
import { ReportsList } from "./reports-list";
import { FolderEvolutionChart } from "./folder-evolution-chart";
import { CampaignsEvolution } from "./campaigns-evolution";

const ALL_FOLDER = "todos";
const CAMPAIGNS_FOLDER = "campanhas";

type FolderDialogState =
  | { mode: "create" }
  | { mode: "rename"; folderId: string; name: string }
  | null;

export function SavedReportsView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: foldersData } = useReportFolders();
  const { data: allReportsData } = useSavedReports();
  const createFolder = useCreateReportFolder();
  const renameFolder = useRenameReportFolder();
  const deleteFolder = useDeleteReportFolder();
  const [folderDialog, setFolderDialog] = useState<FolderDialogState>(null);
  const [folderName, setFolderName] = useState("");

  const folders = foldersData?.folders ?? [];
  const allReports = allReportsData?.reports ?? [];
  const myFolderIds = new Set(folders.map((folder) => folder.id));
  const reportsByFolder = new Map<string, FolderCardReport[]>();
  for (const report of allReports) {
    if (!report.folderId || !myFolderIds.has(report.folderId)) continue;
    reportsByFolder.set(report.folderId, [
      ...(reportsByFolder.get(report.folderId) ?? []),
      report,
    ]);
  }
  const isCampaignReport = (report: { modules: unknown }) =>
    Array.isArray(report.modules) &&
    (report.modules as string[]).includes("integrations");
  const campaignReports = allReports.filter(isCampaignReport);
  const requestedFolder = searchParams.get("pasta") ?? ALL_FOLDER;
  const userFolder = folders.find((folder) => folder.id === requestedFolder);
  const selectedFolder =
    requestedFolder === CAMPAIGNS_FOLDER || userFolder
      ? requestedFolder
      : ALL_FOLDER;

  const selectFolder = (folderKey: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (folderKey === ALL_FOLDER) params.delete("pasta");
    else params.set("pasta", folderKey);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  };

  const openFolderDialog = (state: NonNullable<FolderDialogState>) => {
    setFolderName(state.mode === "rename" ? state.name : "");
    setFolderDialog(state);
  };

  const submitFolderDialog = () => {
    const name = folderName.trim();
    if (!name || !folderDialog) return;
    if (folderDialog.mode === "create") {
      createFolder.mutate(
        { name },
        {
          onSuccess: ({ folder }) => {
            setFolderDialog(null);
            selectFolder(folder.id);
            toast.success("Pasta criada");
          },
          onError: (error) => toast.error((error as Error).message),
        },
      );
      return;
    }
    renameFolder.mutate(
      { folderId: folderDialog.folderId, name },
      {
        onSuccess: () => {
          setFolderDialog(null);
          toast.success("Pasta renomeada");
        },
        onError: (error) => toast.error((error as Error).message),
      },
    );
  };

  const removeFolder = (folderId: string, name: string) => {
    if (
      !window.confirm(
        `Apagar a pasta "${name}"? Os relatórios dela continuam em "Todos os relatórios".`,
      )
    )
      return;
    deleteFolder.mutate(
      { folderId },
      {
        onSuccess: () => {
          selectFolder(ALL_FOLDER);
          toast.success("Pasta apagada");
        },
        onError: (error) => toast.error((error as Error).message),
      },
    );
  };

  const isSaving = createFolder.isPending || renameFolder.isPending;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {selectedFolder === ALL_FOLDER ? (
          <div>
            <h2 className="text-xl font-bold">Relatórios salvos</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Snapshots congelados dos dashboards da empresa. Organize os seus
              em pastas para ver a evolução.
            </p>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 gap-1.5"
            onClick={() => selectFolder(ALL_FOLDER)}
          >
            <ArrowLeft className="size-4" /> Todos os relatórios
          </Button>
        )}
        <Button
          size="sm"
          className="gap-1.5 rounded-full"
          data-guide={GUIDE_ANCHORS.insightsNewReportFolder.id}
          onClick={() => openFolderDialog({ mode: "create" })}
        >
          <FolderPlus className="size-4" /> Nova pasta
        </Button>
      </div>

      {userFolder ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-xl font-bold">
                <Folder className="size-5 text-info" /> {userFolder.name}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Pasta sua: só você vê.
              </p>
            </div>
            <div className="flex items-center gap-1">
              <ReportShareActions
                printPath={`/insights/imprimir/pasta/${userFolder.id}`}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Opções da pasta"
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() =>
                      openFolderDialog({
                        mode: "rename",
                        folderId: userFolder.id,
                        name: userFolder.name,
                      })
                    }
                  >
                    <Pencil className="size-3.5" /> Renomear
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive"
                    onSelect={() =>
                      removeFolder(userFolder.id, userFolder.name)
                    }
                  >
                    <Trash2 className="size-3.5" /> Apagar pasta
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
          <FolderEvolutionChart folderId={userFolder.id} />
          <ReportsList
            folderId={userFolder.id}
            emptyHint={
              <>
                Em <strong>Visão Geral</strong> →{" "}
                <strong>Salvar relatório</strong>, escolha esta pasta. Ou mova
                um relatório seu para cá pelo ícone de pasta.
              </>
            }
          />
        </section>
      ) : selectedFolder === CAMPAIGNS_FOLDER ? (
        <section className="space-y-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <TrendingUp className="size-5 text-info" /> Evolução de campanhas
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Junta sozinha os relatórios salvos com o app Satélites e compara
              as campanhas da Meta entre eles.
            </p>
          </div>
          <CampaignsEvolution />
          <ReportsList
            filterReport={isCampaignReport}
            emptyHint={
              <>
                Na <strong>Visão Geral</strong>, marque o app{" "}
                <strong>Satélites</strong> em Apps e salve o relatório.
              </>
            }
          />
        </section>
      ) : (
        <section data-guide={GUIDE_ANCHORS.insightsReportFolderList.id}>
          <ReportsList
            filterReport={(report) =>
              !report.folderId || !myFolderIds.has(report.folderId)
            }
            leadingCount={folders.length + 1}
            totalReportCount={allReports.length}
            renderLeading={(viewMode) => (
              <>
                <ReportFolderCard
                  name="Evolução de campanhas"
                  description="Relatórios salvos com o app Satélites"
                  icon={TrendingUp}
                  reports={campaignReports}
                  viewMode={viewMode}
                  onOpen={() => selectFolder(CAMPAIGNS_FOLDER)}
                />
                {folders.map((folder) => (
                  <ReportFolderCard
                    key={folder.id}
                    name={folder.name}
                    description="Pasta sua: só você vê"
                    reports={reportsByFolder.get(folder.id) ?? []}
                    viewMode={viewMode}
                    onOpen={() => selectFolder(folder.id)}
                    printPath={`/insights/imprimir/pasta/${folder.id}`}
                    onRename={() =>
                      openFolderDialog({
                        mode: "rename",
                        folderId: folder.id,
                        name: folder.name,
                      })
                    }
                    onDelete={() => removeFolder(folder.id, folder.name)}
                  />
                ))}
              </>
            )}
          />
        </section>
      )}

      <Dialog
        open={!!folderDialog}
        onOpenChange={(isOpen) => !isOpen && setFolderDialog(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {folderDialog?.mode === "rename"
                ? "Renomear pasta"
                : "Nova pasta"}
            </DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submitFolderDialog();
            }}
            className="space-y-4"
          >
            <Input
              autoFocus
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              placeholder="Ex.: Vendas do funil principal"
              maxLength={REPORT_FOLDER_NAME_MAX}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setFolderDialog(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={!folderName.trim() || isSaving}>
                {folderDialog?.mode === "rename" ? "Salvar" : "Criar pasta"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
