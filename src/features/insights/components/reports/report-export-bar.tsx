"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FileDown, ImageDown, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  exportElementAsA4Pdf,
  exportElementAsPng,
  toExportFileName,
} from "../../lib/export-element";

export type ReportExportAction = "imprimir" | "pdf" | "png";

const RENDER_SETTLE_MS = 1500;

interface ReportExportBarProps {
  targetId: string;
  fileName: string;
}

/** Barra da versão para imprimir: Imprimir, PDF (A4) e PNG. `?acao=` dispara uma delas ao abrir. */
export function ReportExportBar({ targetId, fileName }: ReportExportBarProps) {
  const searchParams = useSearchParams();
  const [runningAction, setRunningAction] = useState<ReportExportAction | null>(
    null,
  );
  const hasAutoRun = useRef(false);

  const run = async (action: ReportExportAction) => {
    const target = document.getElementById(targetId);
    if (!target) return;
    if (action === "imprimir") {
      window.print();
      return;
    }
    setRunningAction(action);
    try {
      const safeName = toExportFileName(fileName);
      if (action === "pdf") await exportElementAsA4Pdf(target, safeName);
      else await exportElementAsPng(target, safeName);
    } catch (error) {
      console.error("[insights-export]", error);
      toast.error(
        "Não foi possível gerar o arquivo. Tente Imprimir → Salvar como PDF.",
      );
    } finally {
      setRunningAction(null);
    }
  };

  useEffect(() => {
    const requested = searchParams.get("acao");
    if (
      hasAutoRun.current ||
      (requested !== "imprimir" && requested !== "pdf" && requested !== "png")
    )
      return;
    hasAutoRun.current = true;
    // Espera os gráficos terminarem de desenhar antes de imprimir ou capturar.
    const timer = window.setTimeout(
      () => void run(requested),
      RENDER_SETTLE_MS,
    );
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  return (
    <>
      {/* Na impressão do navegador, cartões e gráficos não podem ser partidos entre duas folhas. */}
      <style>{`@media print { #${targetId} .rounded-xl, #${targetId} .rounded-2xl, #${targetId} [data-slot="card"], #${targetId} header { break-inside: avoid; } }`}</style>
      <div className="forge-no-print sticky top-0 z-10 mb-6 flex flex-wrap items-center justify-end gap-2 border-b bg-background/95 py-3 backdrop-blur">
        <span className="mr-auto text-xs text-muted-foreground">
          Folha A4 · escolha o formato
        </span>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => void run("imprimir")}
        >
          <Printer className="size-4" /> Imprimir
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={!!runningAction}
          onClick={() => void run("pdf")}
        >
          {runningAction === "pdf" ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <FileDown className="size-4" />
          )}{" "}
          PDF
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={!!runningAction}
          onClick={() => void run("png")}
        >
          {runningAction === "png" ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <ImageDown className="size-4" />
          )}{" "}
          PNG
        </Button>
      </div>
    </>
  );
}
