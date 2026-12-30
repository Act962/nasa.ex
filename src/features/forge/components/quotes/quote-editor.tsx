"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardList, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useIsMobile } from "@/hooks/use-mobile";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { emitTourResult } from "@/features/tour/store";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { useCreateForgeProposal, useForgeProducts, useForgeSettings, useUpdateForgeProposal } from "../../hooks/use-forge";
import { useForgeProposal, useNextForgeProposalNumber, useSyncForgeServiceOrder } from "../../hooks/use-forge-quotes";
import { proposalNumberLabel } from "../public/proposal-document/format";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { serviceOrderUrl } from "./approve-quote-dialog";
import {
  PRODUCT_KIND_LABELS,
  applyGeneralAdjustment,
  resolveDefaultMarginBps,
  summarizeQuote,
  type KindMargins,
  type ProductKind,
} from "../../lib/quote-margin";
import { QuoteClientPicker, type QuoteClient } from "./quote-client-picker";
import {
  applyFooterEdit,
  marginTextFromBps,
  parseInputNumber,
  toDateKey,
  toDecimalString,
  toInputText,
  toQuoteLine,
  withCost,
  withMargin,
  withPrice,
  type EditableQuoteLine,
} from "./quote-lines";
import { QuoteMarginFooter } from "./quote-margin-footer";

// Editor do orçamento com custo e margem (spec 0161, RF-6 a RF-9, RF-13 e RF-14).

type CatalogProduct = NonNullable<ReturnType<typeof useForgeProducts>["data"]>["products"][number];

interface QuoteDraft {
  title: string;
  description: string;
  client: QuoteClient | null;
  showItemPricesToClient: boolean;
  executionDueDateKey: string;
  lines: EditableQuoteLine[];
}

let lineSequence = 0;
const nextLineKey = () => `line-${++lineSequence}`;

function lineFromProduct(product: CatalogProduct, kindMargins: KindMargins): EditableQuoteLine {
  const unitCost = product.costValue != null ? Number(product.costValue) : null;
  const marginBps = resolveDefaultMarginBps({ productMarginBps: product.defaultMarginBps, kind: product.kind, kindMargins });
  const base: EditableQuoteLine = {
    key: nextLineKey(),
    productId: product.id,
    kind: product.kind,
    quantityText: "1",
    unitCostText: toInputText(unitCost),
    marginText: marginTextFromBps(marginBps),
    unitPriceText: toInputText(Number(product.value)),
    description: "",
    dueDateKey: "",
  };
  return unitCost != null && unitCost > 0 ? withMargin(base, base.marginText) : withPrice(base, base.unitPriceText);
}

interface QuoteEditorBodyProps {
  proposalId: string | null;
  serviceOrder: { id: string; workspaceId: string } | null;
  initialDraft: QuoteDraft;
  products: CatalogProduct[];
  kindMargins: KindMargins;
  onClose: () => void;
}

function QuoteEditorBody({ proposalId, serviceOrder, initialDraft, products, kindMargins, onClose }: QuoteEditorBodyProps) {
  const syncServiceOrder = useSyncForgeServiceOrder();
  const [draft, setDraft] = useState<QuoteDraft>(initialDraft);
  const [adjustText, setAdjustText] = useState("");
  const createProposal = useCreateForgeProposal();
  const updateProposal = useUpdateForgeProposal();
  const { data: session } = authClient.useSession();
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const summary = summarizeQuote(draft.lines.map(toQuoteLine));

  const setLines = (update: (lines: EditableQuoteLine[]) => EditableQuoteLine[]) =>
    setDraft((current) => ({ ...current, lines: update(current.lines) }));
  const updateLine = (key: string, update: (line: EditableQuoteLine) => EditableQuoteLine) =>
    setLines((lines) => lines.map((line) => (line.key === key ? update(line) : line)));

  const handleAddProduct = (productId: string) => {
    const product = productById.get(productId);
    if (product) setLines((lines) => [...lines, lineFromProduct(product, kindMargins)]);
  };

  const handleRefreshCosts = () =>
    setLines((lines) =>
      lines.map((line) => {
        const product = productById.get(line.productId);
        return product?.costValue != null ? withCost(line, toInputText(Number(product.costValue))) : line;
      }),
    );

  const handleApplyDefaultMargins = () =>
    setLines((lines) =>
      lines.map((line) => {
        const product = productById.get(line.productId);
        const marginBps = resolveDefaultMarginBps({ productMarginBps: product?.defaultMarginBps, kind: line.kind, kindMargins });
        return withMargin(line, marginTextFromBps(marginBps));
      }),
    );

  const handleGeneralAdjustment = () => {
    const percent = parseInputNumber(adjustText);
    if (percent == null) return;
    setLines((lines) => {
      const adjusted = applyGeneralAdjustment(lines.map((line) => parseInputNumber(line.unitPriceText) ?? 0), percent);
      return lines.map((line, index) => withPrice(line, toInputText(adjusted[index])));
    });
    setAdjustText("");
  };

  const itemsAfterService = draft.executionDueDateKey
    ? draft.lines.filter((line) => line.dueDateKey && line.dueDateKey > draft.executionDueDateKey).length
    : 0;

  const handleSave = (options: { shouldSyncServiceOrder?: boolean } = {}) => {
    if (!draft.title.trim()) {
      toast.error("Dê um título ao orçamento.");
      return;
    }
    const lines = draft.lines.map((line, index) => ({
      productId: line.productId,
      quantity: toDecimalString(line.quantityText) ?? "1",
      unitValue: toDecimalString(line.unitPriceText) ?? "0",
      unitCost: toDecimalString(line.unitCostText),
      description: line.description.trim() || undefined,
      dueDate: line.dueDateKey || null,
      order: index,
    }));
    const common = {
      title: draft.title.trim(),
      description: draft.description.trim() || undefined,
      showItemPricesToClient: draft.showItemPricesToClient,
      executionDueDate: draft.executionDueDateKey || null,
      products: lines,
    };
    const callbacks = {
      onSuccess: () => {
        if (options.shouldSyncServiceOrder && proposalId) {
          syncServiceOrder.mutate(
            { proposalId },
            {
              onSuccess: (result) =>
                toast.success(`O.S. atualizada: ${result.createdCount} subtarefa(s) nova(s) e ${result.updatedCount} ajustada(s).`),
              onError: (error) => toast.error(error.message || "Não foi possível atualizar a O.S."),
            },
          );
        }
        toast.success("Orçamento salvo.");
        emitTourResult({ kind: GUIDE_RESULT_KINDS.forgeQuoteSaved });
        onClose();
      },
      onError: (error: Error) => toast.error(error.message || "Não foi possível salvar o orçamento."),
    };
    if (proposalId) {
      updateProposal.mutate({ id: proposalId, ...common, clientId: draft.client?.id ?? null }, callbacks);
    } else {
      createProposal.mutate(
        { ...common, clientId: draft.client?.id, responsibleId: session?.user.id ?? "", participants: [] },
        callbacks,
      );
    }
  };

  const isSaving = createProposal.isPending || updateProposal.isPending;
  const inputClass = "h-9 text-right tabular-nums";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="quote-title">Título</Label>
            <Input
              id="quote-title"
              value={draft.title}
              onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
              placeholder="Ex.: Manutenção da linha de envase"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Cliente</Label>
            <QuoteClientPicker value={draft.client} onChange={(client) => setDraft((current) => ({ ...current, client }))} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="quote-description">Descrição do serviço (o cliente vê)</Label>
          <Textarea
            id="quote-description"
            rows={2}
            value={draft.description}
            onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
          />
        </div>

        <div className="space-y-1.5">
          <Label>O que o cliente vê</Label>
          <div className="flex rounded-full bg-muted p-1">
            {[
              { isItemized: false, label: "Só o valor final" },
              { isItemized: true, label: "Itens com preço final" },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                onClick={() => setDraft((current) => ({ ...current, showItemPricesToClient: option.isItemized }))}
                className={cn(
                  "h-9 flex-1 rounded-full px-3 text-sm font-medium transition-colors",
                  draft.showItemPricesToClient === option.isItemized ? "bg-foreground text-background" : "text-muted-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Custo e margem nunca aparecem para o cliente.</p>
        </div>

        <div className="space-y-1.5" data-guide={GUIDE_ANCHORS.forgeQuoteDueDate.id}>
          <Label htmlFor="quote-due-date">Prazo do serviço completo</Label>
          <Input
            id="quote-due-date"
            type="date"
            className="md:max-w-56"
            value={draft.executionDueDateKey}
            onChange={(event) => setDraft((current) => ({ ...current, executionDueDateKey: event.target.value }))}
          />
          <p className="text-xs text-muted-foreground">O cliente vê como &quot;Prazo de entrega&quot;. Itens sem prazo próprio terminam nesta data.</p>
          {itemsAfterService > 0 && (
            <p className="text-xs text-warning">{itemsAfterService} item(ns) terminam depois do prazo do serviço.</p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label>Itens</Label>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="sm" variant="ghost" className="rounded-full text-xs" onClick={handleRefreshCosts}>
                <RefreshCw className="size-3.5" /> Atualizar custos pelo catálogo
              </Button>
              <Button type="button" size="sm" variant="ghost" className="rounded-full text-xs" onClick={handleApplyDefaultMargins}>
                Aplicar margens padrão
              </Button>
            </div>
          </div>

          <div className="hidden grid-cols-[minmax(0,1fr)_4.5rem_6rem_4.5rem_6rem_8.5rem_6.5rem_2.25rem] gap-2 px-1 text-[11px] text-muted-foreground md:grid">
            <span>Item</span>
            <span className="text-right">Qtd</span>
            <span className="text-right">Custo un.</span>
            <span className="text-right">Margem %</span>
            <span className="text-right">Preço un.</span>
            <span>Prazo</span>
            <span className="text-right">Total</span>
            <span />
          </div>

          {draft.lines.map((line) => {
            const product = productById.get(line.productId);
            const quoteLine = toQuoteLine(line);
            const marginPercent = parseInputNumber(line.marginText);
            return (
              <div
                key={line.key}
                className="grid grid-cols-2 gap-2 rounded-[16px] border p-2 md:grid-cols-[minmax(0,1fr)_4.5rem_6rem_4.5rem_6rem_8.5rem_6.5rem_2.25rem] md:items-center md:rounded-none md:border-0 md:border-b md:p-1"
              >
                <div className="col-span-2 min-w-0 md:col-span-1">
                  <p className="truncate text-sm font-medium">{product?.name ?? "Item removido do catálogo"}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {PRODUCT_KIND_LABELS[line.kind]} · {product?.unit ?? "un"}
                  </p>
                </div>
                <label className="text-[11px] text-muted-foreground md:contents">
                  <span className="md:hidden">Qtd</span>
                  <Input className={inputClass} inputMode="decimal" value={line.quantityText} onChange={(event) => updateLine(line.key, (current) => ({ ...current, quantityText: event.target.value }))} />
                </label>
                <label className="text-[11px] text-muted-foreground md:contents">
                  <span className="md:hidden">Custo un.</span>
                  <Input className={inputClass} inputMode="decimal" placeholder="sem custo" value={line.unitCostText} onChange={(event) => updateLine(line.key, (current) => withCost(current, event.target.value))} />
                </label>
                <label className="text-[11px] text-muted-foreground md:contents">
                  <span className="md:hidden">Margem %</span>
                  <Input
                    className={cn(inputClass, marginPercent != null && marginPercent < 0 && "text-destructive")}
                    inputMode="decimal"
                    placeholder="—"
                    value={line.marginText}
                    onChange={(event) => updateLine(line.key, (current) => withMargin(current, event.target.value))}
                  />
                </label>
                <label className="text-[11px] text-muted-foreground md:contents">
                  <span className="md:hidden">Preço un.</span>
                  <Input className={inputClass} inputMode="decimal" value={line.unitPriceText} onChange={(event) => updateLine(line.key, (current) => withPrice(current, event.target.value))} />
                </label>
                <label className="col-span-2 text-[11px] text-muted-foreground md:contents">
                  <span className="md:hidden">Prazo do item</span>
                  <Input
                    type="date"
                    className="h-9 text-xs"
                    value={line.dueDateKey}
                    onChange={(event) => updateLine(line.key, (current) => ({ ...current, dueDateKey: event.target.value }))}
                  />
                </label>
                <p className="self-center text-right text-sm font-semibold tabular-nums">
                  {(quoteLine.quantity * quoteLine.unitPrice).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                </p>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-9 justify-self-end rounded-full text-destructive"
                  aria-label="Remover item"
                  onClick={() => setLines((lines) => lines.filter((current) => current.key !== line.key))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            );
          })}

          <Select value="" onValueChange={handleAddProduct}>
            <SelectTrigger className="w-full rounded-full">
              <span className="flex items-center gap-2 text-muted-foreground">
                <Plus className="size-4" /> <SelectValue placeholder="Adicionar item do catálogo" />
              </span>
            </SelectTrigger>
            <SelectContent>
              {products.filter((product) => !product.archivedAt).map((product) => (
                <SelectItem key={product.id} value={product.id}>
                  {product.name} · {PRODUCT_KIND_LABELS[product.kind]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {draft.lines.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Ajustar todos os preços em</span>
            <div className="relative">
              <Input value={adjustText} onChange={(event) => setAdjustText(event.target.value)} placeholder="+10 ou -5" inputMode="decimal" className="h-9 w-28 pr-7" />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
            </div>
            <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={handleGeneralAdjustment} disabled={parseInputNumber(adjustText) == null}>
              Aplicar
            </Button>
          </div>
        )}

        {draft.lines.length > 0 && (
          <QuoteMarginFooter summary={summary} onEdit={(scope, field, value) => setLines((lines) => applyFooterEdit(lines, scope, field, value))} />
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t px-5 py-3">
        {serviceOrder && (
          <Button asChild variant="outline" className="h-11 flex-1 rounded-full border-success/40 text-success">
            <Link href={serviceOrderUrl({ workspaceId: serviceOrder.workspaceId, actionId: serviceOrder.id })}>
              <ClipboardList className="size-4" /> Abrir O.S.
            </Link>
          </Button>
        )}
        {serviceOrder && (
          <Button
            type="button"
            variant="outline"
            className="h-11 flex-1 rounded-full"
            onClick={() => handleSave({ shouldSyncServiceOrder: true })}
            disabled={isSaving || syncServiceOrder.isPending}
          >
            <RefreshCw className="size-4" /> Salvar e atualizar O.S.
          </Button>
        )}
        <Button type="button" variant="outline" className="h-11 flex-1 rounded-full" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="button" className="h-11 flex-1 rounded-full" onClick={() => handleSave()} disabled={isSaving}>
          {isSaving && <Spinner className="size-4" isOnBrandColor />}
          Salvar orçamento
        </Button>
      </div>
    </div>
  );
}

interface QuoteEditorProps {
  open: boolean;
  proposalId: string | null;
  onClose: () => void;
}

export function QuoteEditor({ open, proposalId, onClose }: QuoteEditorProps) {
  const isMobile = useIsMobile();
  const { data: settingsData, isLoading: isLoadingSettings } = useForgeSettings();
  const { data: proposalData, isLoading: isLoadingProposal } = useForgeProposal(open ? proposalId : null);
  const usedProductIds = proposalId ? (proposalData?.proposal?.products.map((line) => line.productId) ?? []) : [];
  const { data: productsData, isLoading: isLoadingProducts } = useForgeProducts(undefined, false, usedProductIds);
  const { data: nextNumberData } = useNextForgeProposalNumber(open && proposalId == null);

  const products = productsData?.products ?? [];
  const settings = settingsData?.settings;
  const kindMargins: KindMargins = {
    LABOR: settings?.laborMarginBps ?? 0,
    MATERIAL: settings?.materialMarginBps ?? 0,
    PART: settings?.partMarginBps ?? 0,
    SERVICE: settings?.serviceMarginBps ?? 0,
  };
  const isLoading = isLoadingProducts || isLoadingSettings || (proposalId != null && isLoadingProposal);

  const existing = proposalData?.proposal;
  const serviceOrderNumber = proposalId ? existing?.number ?? null : nextNumberData?.number ?? null;
  const initialDraft: QuoteDraft = existing
    ? {
        title: existing.title,
        description: existing.description ?? "",
        client: existing.client ? { id: existing.client.id, name: existing.client.name, phone: existing.client.phone } : null,
        showItemPricesToClient: existing.showItemPricesToClient,
        executionDueDateKey: toDateKey(existing.executionDueDate),
        lines: existing.products.map((line) => {
          const base: EditableQuoteLine = {
            key: nextLineKey(),
            productId: line.productId,
            kind: line.product.kind as ProductKind,
            quantityText: toInputText(Number(line.quantity), 4),
            unitCostText: toInputText(line.unitCost != null ? Number(line.unitCost) : null),
            marginText: "",
            unitPriceText: toInputText(Number(line.unitValue)),
            description: line.description ?? "",
            dueDateKey: toDateKey(line.dueDate),
          };
          return withPrice(base, base.unitPriceText);
        }),
      }
    : { title: "", description: "", client: null, showItemPricesToClient: false, executionDueDateKey: "", lines: [] };

  return (
    <Sheet open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={cn("flex flex-col gap-0 p-0", isMobile ? "max-h-[92dvh] rounded-t-[26px]" : "rounded-[24px] sm:max-w-4xl")}
      >
        <SheetHeader className="border-b px-5 py-4 text-left">
          <SheetTitle className="flex flex-wrap items-center gap-2">
            {proposalId ? "Orçamento" : "Novo orçamento"}
            {serviceOrderNumber != null && (
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
                Nº O.S. {proposalNumberLabel(serviceOrderNumber)}
              </span>
            )}
          </SheetTitle>
        </SheetHeader>
        {isLoading ? (
          <div className="grid h-48 place-items-center">
            <Spinner className="size-6" />
          </div>
        ) : (
          <QuoteEditorBody
            key={proposalId ?? "new"}
            proposalId={proposalId}
            serviceOrder={existing?.serviceOrderAction ?? null}
            initialDraft={initialDraft}
            products={products}
            kindMargins={kindMargins}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
