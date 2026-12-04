"use client";

import { useState } from "react";
import { Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useForgeProducts, useForgeSettings } from "../../hooks/use-forge";
import { useUpdateForgeQuoteSettings } from "../../hooks/use-forge-quotes";
import { PRODUCT_KIND_LABELS, PRODUCT_KINDS, type ProductKind } from "../../lib/quote-margin";

// Ajustes da spec 0161: destaque "O.S. e Orçamentos" (RF-1) e margem padrão por tipo (RF-13).

type MarginField = "laborMarginBps" | "materialMarginBps" | "partMarginBps" | "serviceMarginBps";

const MARGIN_FIELD_BY_KIND: Record<ProductKind, MarginField> = {
  LABOR: "laborMarginBps",
  MATERIAL: "materialMarginBps",
  PART: "partMarginBps",
  SERVICE: "serviceMarginBps",
};

type QuoteSettings = { isServiceOrdersEnabled: boolean } & Record<MarginField, number>;

function QuoteSettingsForm({ initial }: { initial: QuoteSettings }) {
  const updateQuoteSettings = useUpdateForgeQuoteSettings();
  const [isEnabled, setIsEnabled] = useState(initial.isServiceOrdersEnabled);
  const [marginTexts, setMarginTexts] = useState<Record<ProductKind, string>>(() =>
    Object.fromEntries(
      PRODUCT_KINDS.map((kind) => [kind, String(initial[MARGIN_FIELD_BY_KIND[kind]] / 100).replace(".", ",")]),
    ) as Record<ProductKind, string>,
  );

  const handleSave = () => {
    const margins = Object.fromEntries(
      PRODUCT_KINDS.map((kind) => {
        const parsed = Number(marginTexts[kind].replace(",", "."));
        return [MARGIN_FIELD_BY_KIND[kind], Number.isFinite(parsed) ? Math.round(parsed * 100) : 0];
      }),
    ) as Record<MarginField, number>;
    updateQuoteSettings.mutate(
      { isServiceOrdersEnabled: isEnabled, ...margins },
      {
        onSuccess: () => toast.success("Ajustes de O.S. e margens salvos."),
        onError: (error) => toast.error(error.message || "Não foi possível salvar."),
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-center justify-between gap-3 rounded-[18px] bg-muted/50 p-4">
        <span>
          <span className="block text-sm font-medium">Trabalho com ordens de serviço</span>
          <span className="block text-xs text-muted-foreground">
            Mostra a aba &quot;O.S. e Orçamentos&quot; primeiro, com custo e margem de cada orçamento.
          </span>
        </span>
        <Switch checked={isEnabled} onCheckedChange={setIsEnabled} />
      </label>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Margem padrão por tipo</p>
        <p className="text-xs text-muted-foreground">
          Vale quando o item não tem margem própria. Você ainda pode mudar a margem na linha do orçamento.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {PRODUCT_KINDS.map((kind) => (
            <label key={kind} className="flex items-center justify-between gap-2 rounded-full bg-muted/50 py-1 pr-1 pl-4 text-sm">
              {PRODUCT_KIND_LABELS[kind]}
              <span className="relative">
                <Input
                  value={marginTexts[kind]}
                  onChange={(event) => setMarginTexts((current) => ({ ...current, [kind]: event.target.value }))}
                  inputMode="decimal"
                  className="h-8 w-20 rounded-full bg-background pr-6"
                />
                <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">%</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <Button className="rounded-full" onClick={handleSave} disabled={updateQuoteSettings.isPending}>
        {updateQuoteSettings.isPending && <Spinner className="size-4" isOnBrandColor />}
        Salvar O.S. e margens
      </Button>
    </div>
  );
}

export function QuoteSettingsCard() {
  const { data: productsData } = useForgeProducts();
  const { data, isLoading } = useForgeSettings();
  if (!productsData?.canSeeCost) return null;

  return (
    <section className="mx-4 mb-6 rounded-[20px] border p-4" data-guide={GUIDE_ANCHORS.forgeQuoteSettings.id}>
      <h3 className="mb-3 flex items-center gap-2 text-base font-semibold">
        <Wrench className="size-4 text-info" /> Ordens de serviço e margens
      </h3>
      {isLoading || !data?.settings ? (
        <div className="grid h-24 place-items-center">
          <Spinner className="size-5" />
        </div>
      ) : (
        <QuoteSettingsForm key={data.settings.updatedAt.toString()} initial={data.settings} />
      )}
    </section>
  );
}
