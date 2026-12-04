"use client";

import { useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { emitTourResult } from "@/features/tour/store";
import { formatCentsToMoney } from "@/utils/mask-money";
import { useImportForgeProductsSheet } from "../../hooks/use-forge-quotes";
import { parseCatalogSheet, type CatalogSheetResult } from "../../lib/parse-catalog-sheet";
import { PRODUCT_KIND_LABELS } from "../../lib/quote-margin";

// Importar o catálogo de insumos, peças e mão de obra da planilha (spec 0161, RF-4).

const EXAMPLE_HEADER = "Nome;Código;Tipo;Unidade;Custo;Margem;Preço";

interface ImportCatalogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ServerPreview {
  newCount: number;
  updateCount: number;
}

export function ImportCatalogDialog({ open, onOpenChange }: ImportCatalogDialogProps) {
  const importSheet = useImportForgeProductsSheet();
  const [sheetText, setSheetText] = useState("");
  const [parsed, setParsed] = useState<CatalogSheetResult | null>(null);
  const [serverPreview, setServerPreview] = useState<ServerPreview | null>(null);

  const reset = () => {
    setSheetText("");
    setParsed(null);
    setServerPreview(null);
  };

  const handlePreview = (text: string) => {
    const result = parseCatalogSheet(text);
    setParsed(result);
    setServerPreview(null);
    if (result.rows.length === 0) return;
    importSheet.mutate(
      { rows: result.rows, apply: false },
      {
        onSuccess: (preview) => setServerPreview(preview),
        onError: (error) => toast.error(error.message || "Não foi possível conferir a planilha."),
      },
    );
  };

  const handleFile = async (file: File) => {
    const text = await file.text();
    setSheetText(text);
    handlePreview(text);
  };

  const handleApply = () => {
    if (!parsed?.rows.length) return;
    importSheet.mutate(
      { rows: parsed.rows, apply: true },
      {
        onSuccess: (result) => {
          toast.success(`Catálogo importado: ${result.newCount} novo(s) e ${result.updateCount} atualizado(s).`);
          emitTourResult({ kind: GUIDE_RESULT_KINDS.forgeCatalogImported });
          reset();
          onOpenChange(false);
        },
        onError: (error) => toast.error(error.message || "Não foi possível importar."),
      },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) reset();
        onOpenChange(isOpen);
      }}
    >
      <DialogContent className="rounded-[24px] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="size-5" /> Importar catálogo da planilha
          </DialogTitle>
          <DialogDescription>
            Cole as linhas da sua planilha ou envie um arquivo CSV. Colunas aceitas: <strong>{EXAMPLE_HEADER}</strong>. Só o
            nome e o custo ou o preço são obrigatórios. O mesmo código atualiza o item que já existe.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto">
          <Textarea
            value={sheetText}
            onChange={(event) => setSheetText(event.target.value)}
            placeholder={`${EXAMPLE_HEADER}\nTubo metalon 30x30;TM30;Material;barra;85,90;30;\nSoldador TIG;MO-TIG;Mão de obra;h;60;50;`}
            className="min-h-32 font-mono text-xs"
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="rounded-full" onClick={() => handlePreview(sheetText)} disabled={!sheetText.trim()}>
              Conferir
            </Button>
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium hover:bg-muted">
              <Upload className="size-4" /> Enviar CSV
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleFile(file);
                  event.target.value = "";
                }}
              />
            </label>
          </div>

          {parsed && (
            <div className="flex flex-col gap-2 rounded-[18px] bg-muted/50 p-3 text-sm">
              <p className="font-medium">
                {parsed.rows.length} item(ns) válido(s)
                {serverPreview && ` · ${serverPreview.newCount} novo(s) · ${serverPreview.updateCount} atualização(ões)`}
                {importSheet.isPending && !serverPreview && <Spinner className="ml-2 inline size-4" />}
              </p>
              {parsed.errors.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-destructive">
                  {parsed.errors.slice(0, 10).map((error) => (
                    <li key={error.line}>Linha {error.line}: {error.message}</li>
                  ))}
                  {parsed.errors.length > 10 && <li>… e mais {parsed.errors.length - 10}.</li>}
                </ul>
              )}
              {parsed.repeatedSkus.length > 0 && (
                <p className="text-xs text-warning">
                  Código repetido na planilha (vale a última linha): {parsed.repeatedSkus.join(", ")}
                </p>
              )}
              {parsed.rows.length > 0 && (
                <div className="max-h-48 overflow-y-auto rounded-[12px] border bg-background">
                  {parsed.rows.slice(0, 50).map((row) => (
                    <div key={row.sku} className="flex items-center justify-between gap-2 border-b px-3 py-1.5 text-xs last:border-b-0">
                      <span className="min-w-0 truncate">
                        <strong>{row.sku}</strong> · {row.name}
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        {PRODUCT_KIND_LABELS[row.kind]} · {row.unit} · custo{" "}
                        {row.costValue != null ? formatCentsToMoney(Math.round(row.costValue * 100)) : "—"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            className="h-11 w-full rounded-full"
            onClick={handleApply}
            disabled={!serverPreview || !parsed?.rows.length || importSheet.isPending}
            data-guide={GUIDE_ANCHORS.forgeImportCatalogConfirm.id}
          >
            {importSheet.isPending && serverPreview && <Spinner className="size-4" isOnBrandColor />}
            Importar {parsed?.rows.length ?? 0} item(ns)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
