"use client";

import type { LucideIcon } from "lucide-react";
import { ChevronRight, FileBarChart2, Folder, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ViewMode } from "./reports-list";
import { ReportShareActions } from "./report-share-actions";

const PREVIEW_LIMIT = 3;

export interface FolderCardReport {
  id: string;
  name: string;
  createdAt: string;
}

interface ReportFolderCardProps {
  name: string;
  description: string;
  reports: FolderCardReport[];
  viewMode: ViewMode;
  onOpen: () => void;
  icon?: LucideIcon;
  onRename?: () => void;
  onDelete?: () => void;
  /** Versão para imprimir/baixar da pasta; pastas prontas (ex.: Evolução de campanhas) não têm. */
  printPath?: string;
}

/** Pasta no mesmo tamanho dos cards de relatório, mostrando os relatórios guardados nela (spec 0200). */
export function ReportFolderCard({
  name,
  description,
  reports,
  viewMode,
  onOpen,
  icon: Icon = Folder,
  onRename,
  onDelete,
  printPath,
}: ReportFolderCardProps) {
  const countLabel = `${reports.length} relatório${reports.length === 1 ? "" : "s"}`;
  const shareActions = printPath && reports.length > 0 && <ReportShareActions printPath={printPath} />;
  const menu = (onRename || onDelete) && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 text-xs" aria-label="Opções da pasta">
          <MoreHorizontal className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onRename && (
          <DropdownMenuItem onSelect={onRename}>
            <Pencil className="size-3.5" /> Renomear
          </DropdownMenuItem>
        )}
        {onDelete && (
          <DropdownMenuItem className="text-destructive" onSelect={onDelete}>
            <Trash2 className="size-3.5" /> Apagar pasta
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (viewMode === "list") {
    return (
      <div className="flex flex-wrap items-center gap-3 px-4 py-2.5">
        <Icon className="size-4 shrink-0 text-warning" />
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-[11px] text-muted-foreground">{countLabel}</p>
        </button>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={onOpen}>
            Abrir <ChevronRight className="size-3.5" />
          </Button>
          {shareActions}
          {menu}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <h3 className="truncate text-sm font-semibold">{name}</h3>
          <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{description}</p>
        </button>
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning/10">
          <Icon className="size-4 text-warning" />
        </div>
      </div>

      <ul className="flex-1 space-y-1">
        {reports.length === 0 && <li className="text-xs text-muted-foreground">Nenhum relatório ainda.</li>}
        {reports.slice(0, PREVIEW_LIMIT).map((report) => (
          <li key={report.id} className="flex items-center gap-1.5 text-xs">
            <FileBarChart2 className="size-3 shrink-0 text-info" />
            <span className="truncate">{report.name}</span>
            <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">
              {formatDistanceToNow(new Date(report.createdAt), { locale: ptBR, addSuffix: true })}
            </span>
          </li>
        ))}
        {reports.length > PREVIEW_LIMIT && (
          <li className="text-[11px] text-muted-foreground">+ {reports.length - PREVIEW_LIMIT} relatório(s)</li>
        )}
      </ul>

      <div className="flex items-center gap-1.5 border-t pt-1">
        <Button variant="ghost" size="sm" className="h-7 flex-1 gap-1 text-xs" onClick={onOpen}>
          Abrir pasta · {countLabel} <ChevronRight className="size-3.5" />
        </Button>
        {shareActions}
        {menu}
      </div>
    </div>
  );
}
