"use client";

import { Copy, FileDown, ImageDown, Printer, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ReportExportAction } from "./report-export-bar";

interface ReportShareActionsProps {
  /** Endereço da versão para imprimir (relatório ou pasta). */
  printPath: string;
  /** Link público, quando o relatório tem. Pastas não têm. */
  publicUrl?: string | null;
}

/** Ícones de imprimir e compartilhar (PDF em A4 ou PNG) dos cards de relatório e de pasta. */
export function ReportShareActions({ printPath, publicUrl }: ReportShareActionsProps) {
  const openPrintVersion = (action: ReportExportAction) => window.open(`${printPath}?acao=${action}`, "_blank");

  return (
    <>
      <Button variant="ghost" size="sm" className="h-7 text-xs" aria-label="Imprimir" onClick={() => openPrintVersion("imprimir")}>
        <Printer className="size-3.5" />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7 text-xs" aria-label="Compartilhar">
            <Share2 className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel className="text-xs text-muted-foreground">Baixar em folha A4</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => openPrintVersion("pdf")}>
            <FileDown className="size-3.5" /> PDF (.pdf)
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openPrintVersion("png")}>
            <ImageDown className="size-3.5" /> Imagem (.png)
          </DropdownMenuItem>
          {publicUrl && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard.writeText(publicUrl);
                  toast.success("Link copiado!");
                }}
              >
                <Copy className="size-3.5" /> Copiar link público
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
