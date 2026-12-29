"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Uploader } from "@/components/file-uploader/uploader";
import {
  maskMoney,
  moneyToDecimalString,
  formatDecimalToMoney,
} from "@/utils/mask-money";
import {
  useCreateForgeProduct,
  useUpdateForgeProduct,
} from "../../hooks/use-forge";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { emitTourResult } from "@/features/tour/store";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { ProductTaxClassificationSelect } from "./product-tax-classification-select";
import {
  PRODUCT_KIND_LABELS,
  PRODUCT_KINDS,
  priceFromCost,
  type ProductKind,
} from "../../lib/quote-margin";

export const UNITS = ["un", "hr", "h", "dia", "diária", "mês", "km", "kg", "L", "m", "m²", "barra", "chapa", "peça", "serv", "outro"];

export const productSchema = z.object({
  name: z.string().min(1, "Nome obrigatório"),
  sku: z.string().min(1, "SKU obrigatório"),
  unit: z.string().default("un"),
  description: z.string().optional(),
  value: z
    .string()
    .min(1, "Valor obrigatório")
    .refine((value) => Number(moneyToDecimalString(value)) > 0, "Valor inválido"),
  imageUrl: z.string().optional(),
});

export type ProductFormData = z.infer<typeof productSchema>;

export interface Product {
  id: string;
  name: string;
  sku: string;
  unit: string;
  description: string | null;
  value: string;
  imageUrl: string | null;
  taxClassificationId?: string | null;
  kind?: ProductKind;
  costValue?: string | null;
  defaultMarginBps?: number | null;
}

function ProductImageUploader({
  value,
  onChange,
}: {
  value: string;
  onChange: (key: string) => void;
}) {
  return (
    <Uploader
      value={value || undefined}
      fileTypeAccepted="image"
      onConfirm={onChange}
    />
  );
}

interface ProductModalProps {
  open: boolean;
  onClose: () => void;
  product?: Product | null;
  /** Só quem tem "Editar" no Forge vê e grava custo e margem (spec 0161, RF-11). */
  canSeeCost?: boolean;
}

function toPercentText(marginBps: number | null | undefined): string {
  return marginBps == null ? "" : String(marginBps / 100).replace(".", ",");
}

function parsePercentText(text: string): number | null {
  const parsed = Number(text.replace(",", ".").replace("%", "").trim());
  return text.trim() === "" || !Number.isFinite(parsed) ? null : Math.round(parsed * 100);
}

export function ProductModal({ open, onClose, product, canSeeCost = false }: ProductModalProps) {
  const create = useCreateForgeProduct();
  const update = useUpdateForgeProduct();
  const [imageKey, setImageKey] = useState<string>(product?.imageUrl ?? "");
  const [taxClassificationId, setTaxClassificationId] = useState<string | null>(
    product?.taxClassificationId ?? null,
  );
  const [kind, setKind] = useState<ProductKind>(product?.kind ?? "SERVICE");
  const [costMasked, setCostMasked] = useState(product?.costValue ? formatDecimalToMoney(product.costValue) : "");
  const [marginText, setMarginText] = useState(toPercentText(product?.defaultMarginBps));

  const form = useForm<ProductFormData>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(productSchema) as any,
    defaultValues: {
      name: product?.name ?? "",
      sku: product?.sku ?? "",
      unit: product?.unit ?? "un",
      description: product?.description ?? "",
      value: product ? formatDecimalToMoney(product.value) : "",
      imageUrl: product?.imageUrl ?? "",
    },
  });

  // `useForm` só inicializa `defaultValues` na montagem. Como o modal é
  // mantido montado entre aberturas, precisamos sincronizar manualmente
  // quando `product` muda (ou quando troca de "novo" pra "editar X"
  // e vice-versa).
  useEffect(() => {
    if (!open) return;
    form.reset({
      name: product?.name ?? "",
      sku: product?.sku ?? "",
      unit: product?.unit ?? "un",
      description: product?.description ?? "",
      value: product ? formatDecimalToMoney(product.value) : "",
      imageUrl: product?.imageUrl ?? "",
    });
    setImageKey(product?.imageUrl ?? "");
    setTaxClassificationId(product?.taxClassificationId ?? null);
    setKind(product?.kind ?? "SERVICE");
    setCostMasked(product?.costValue ? formatDecimalToMoney(product.costValue) : "");
    setMarginText(toPercentText(product?.defaultMarginBps));
  }, [open, product, form]);

  const costValue = costMasked ? Number(moneyToDecimalString(costMasked)) : null;
  const marginBps = parsePercentText(marginText);
  const suggestedPrice = costValue != null && costValue > 0 && marginBps != null ? priceFromCost(costValue, marginBps) : null;

  const onSubmit = async (data: ProductFormData) => {
    try {
      const payload = {
        ...data,
        value: moneyToDecimalString(data.value),
        imageUrl: imageKey || undefined,
        taxClassificationId,
        kind,
        ...(canSeeCost
          ? { costValue: costValue != null ? costValue.toFixed(2) : null, defaultMarginBps: marginBps }
          : {}),
      };
      if (product) {
        await update.mutateAsync({ id: product.id, ...payload });
        toast.success("Produto atualizado");
      } else {
        await create.mutateAsync(payload);
        toast.success("Produto criado");
        emitTourResult({ kind: GUIDE_RESULT_KINDS.productCreated });
      }
      onClose();
    } catch {
      toast.error("Erro ao salvar produto");
    }
  };

  const isPending = create.isPending || update.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[95dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {product ? "Editar Produto" : "Novo Produto"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Nome *</Label>
              <Input
                {...form.register("name")}
                data-guide={GUIDE_ANCHORS.forgeProductName.id}
                placeholder="Ex: Gestão de Social Media"
              />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.name.message}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>SKU *</Label>
              <Input {...form.register("sku")} placeholder="Ex: SMS-001" data-guide={GUIDE_ANCHORS.forgeProductSku.id} />
              {form.formState.errors.sku && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.sku.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Unidade *</Label>
              <Select
                value={form.watch("unit")}
                onValueChange={(v) => form.setValue("unit", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNITS.map((u) => (
                    <SelectItem key={u} value={u}>
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Valor *</Label>
              <Input
                {...form.register("value")}
                data-guide={GUIDE_ANCHORS.forgeProductValue.id}
                value={form.watch("value") ?? ""}
                onChange={(e) =>
                  form.setValue("value", maskMoney(e.target.value), {
                    shouldDirty: true,
                  })
                }
                placeholder="R$ 0,00"
                type="text"
                inputMode="numeric"
              />
              {form.formState.errors.value && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.value.message}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Tipo</Label>
            <div className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
              {PRODUCT_KINDS.map((productKind) => (
                <button
                  key={productKind}
                  type="button"
                  onClick={() => setKind(productKind)}
                  className={
                    kind === productKind
                      ? "h-8 flex-1 rounded-full bg-foreground px-3 text-xs font-medium text-background"
                      : "h-8 flex-1 rounded-full px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
                  }
                >
                  {PRODUCT_KIND_LABELS[productKind]}
                </button>
              ))}
            </div>
          </div>

          {canSeeCost && (
            <div className="space-y-2 rounded-[18px] border border-dashed p-3" data-guide={GUIDE_ANCHORS.forgeProductCost.id}>
              <p className="text-xs font-medium text-muted-foreground">Custo e margem (só a sua equipe vê)</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Custo por unidade</Label>
                  <Input
                    value={costMasked}
                    onChange={(event) => setCostMasked(maskMoney(event.target.value))}
                    placeholder="R$ 0,00"
                    inputMode="numeric"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Margem padrão</Label>
                  <div className="relative">
                    <Input
                      value={marginText}
                      onChange={(event) => setMarginText(event.target.value)}
                      placeholder="Usa a do tipo"
                      inputMode="decimal"
                      className="pr-7"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                  </div>
                </div>
              </div>
              {suggestedPrice != null && (
                <button
                  type="button"
                  className="text-xs text-primary underline-offset-2 hover:underline"
                  onClick={() => form.setValue("value", formatDecimalToMoney(suggestedPrice), { shouldDirty: true })}
                >
                  Usar preço sugerido: {formatDecimalToMoney(suggestedPrice)}
                </button>
              )}
            </div>
          )}

          <ProductTaxClassificationSelect
            value={taxClassificationId}
            onChange={setTaxClassificationId}
          />

          <div className="space-y-1.5">
            <Label>Imagem do Produto</Label>
            <ProductImageUploader
              value={imageKey}
              onChange={(key) => setImageKey(key)}
            />
            <p className="text-[11px] text-muted-foreground">
              Arraste ou clique para enviar. Máximo 5MB.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>Descrição</Label>
            <Textarea
              className="min-h-[100px] max-h-48 overflow-y-auto rounded-[12px]"
              {...form.register("description")}
              placeholder="Descreva o produto ou serviço..."
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              data-guide={GUIDE_ANCHORS.forgeProductSave.id}
            >
              {isPending ? "Salvando..." : "Salvar Produto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
