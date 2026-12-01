"use client";

import { useEffect, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVerticalIcon, ZapOffIcon } from "lucide-react";
import { toast } from "sonner";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  usePlatformAiSettings,
  useResetPlatformAiCircuit,
  useSavePlatformAiSettings,
} from "@/features/ai-credits/hooks/use-ai-credits";

/** Ordem das IAs da plataforma, chaves e circuit breaker (spec 0154). */

type ProviderId = "openai" | "google" | "anthropic";

interface ProviderRow {
  provider: ProviderId;
  label: string;
  isEnabled: boolean;
  keyOrigin: "panel" | "env" | "none";
  keyLast4: string | null;
  hasPanelKey: boolean;
  breaker: { status: "closed" | "open" | "half-open"; openUntil: string | null; recentFailures: number; lastFailureMessage: string | null };
}

const KEY_ORIGIN_LABEL = { panel: "Chave do painel", env: "Chave do servidor (variável de ambiente)", none: "Sem chave" } as const;

function BreakerBadge({ breaker }: { breaker: ProviderRow["breaker"] }) {
  if (breaker.status === "open") {
    const reopenAt = breaker.openUntil ? new Date(breaker.openUntil).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : null;
    return (
      <span className="rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive" title={breaker.lastFailureMessage ?? undefined}>
        Pausada por falhas{reopenAt ? ` até ${reopenAt}` : ""}
      </span>
    );
  }
  if (breaker.status === "half-open") {
    return <span className="rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">Testando de novo</span>;
  }
  return (
    <span className="rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
      Funcionando{breaker.recentFailures > 0 ? ` · ${breaker.recentFailures} falha(s) no último minuto` : ""}
    </span>
  );
}

function SortableProviderRow(props: {
  row: ProviderRow;
  position: number | null;
  keyDraft: string;
  isKeyMarkedForRemoval: boolean;
  canStoreKeys: boolean;
  isResetting: boolean;
  onToggle: (isEnabled: boolean) => void;
  onKeyDraftChange: (value: string) => void;
  onToggleKeyRemoval: () => void;
  onResetBreaker: () => void;
}) {
  const { row } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row.provider });
  const keySummary = props.isKeyMarkedForRemoval
    ? "A chave do painel será removida ao salvar"
    : row.keyLast4
      ? `${KEY_ORIGIN_LABEL[row.keyOrigin]} · ••••${row.keyLast4}`
      : KEY_ORIGIN_LABEL.none;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex flex-col gap-3 rounded-2xl border bg-background p-4", isDragging && "z-10 shadow-lg", !row.isEnabled && "opacity-70")}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={`Arrastar ${row.label}`}
          className="cursor-grab touch-none rounded-md p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing"
          {...attributes}
          {...listeners}
        >
          <GripVerticalIcon className="size-4" />
        </button>
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold tabular-nums">
          {props.position ?? "–"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{row.label}</p>
          <p className="truncate text-xs text-muted-foreground">{keySummary}</p>
        </div>
        <BreakerBadge breaker={row.breaker} />
        <Switch checked={row.isEnabled} onCheckedChange={props.onToggle} aria-label={`Usar ${row.label}`} />
      </div>

      <div className="flex flex-col gap-2 pl-[4.25rem] sm:flex-row sm:items-center">
        <Input
          type="password"
          autoComplete="off"
          placeholder={row.keyLast4 ? "Nova chave (deixe vazio para manter)" : "Cole a chave da API"}
          value={props.keyDraft}
          disabled={!props.canStoreKeys}
          onChange={(event) => props.onKeyDraftChange(event.target.value)}
          className="h-8 text-xs sm:max-w-sm"
        />
        {row.hasPanelKey && (
          <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" onClick={props.onToggleKeyRemoval}>
            {props.isKeyMarkedForRemoval ? "Manter chave do painel" : "Remover chave do painel"}
          </Button>
        )}
        {row.breaker.status !== "closed" && (
          <Button type="button" size="sm" variant="secondary" className="h-8 text-xs" disabled={props.isResetting} onClick={props.onResetBreaker}>
            <ZapOffIcon className="size-3.5" />
            Voltar a usar agora
          </Button>
        )}
      </div>
    </li>
  );
}

export function PlatformAiPriorityCard({ className }: { className?: string }) {
  const { data: view, isLoading } = usePlatformAiSettings();
  const saveSettings = useSavePlatformAiSettings();
  const resetCircuit = useResetPlatformAiCircuit();
  const [rows, setRows] = useState<ProviderRow[]>([]);
  const [keyDrafts, setKeyDrafts] = useState<Partial<Record<ProviderId, string>>>({});
  const [keysToRemove, setKeysToRemove] = useState<ProviderId[]>([]);
  const [isDirty, setIsDirty] = useState(false);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  useEffect(() => {
    // A consulta se repete a cada 30 s para o estado do breaker; não apaga o que o admin está editando.
    if (!view || isDirty) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRows(view.providers);
  }, [view, isDirty]);

  if (isLoading || !view) {
    return (
      <div className={cn("grid place-items-center rounded-[24px] border bg-card p-6", className)}>
        <OrbitaSpinner className="size-5 text-muted-foreground" />
      </div>
    );
  }

  // O estado do breaker vem sempre do servidor, mesmo durante a edição.
  const breakerByProvider = new Map(view.providers.map((providerRow) => [providerRow.provider, providerRow.breaker]));
  const enabledProviders = rows.filter((row) => row.isEnabled).map((row) => row.provider);

  const handleDragEnd = (event: DragEndEvent) => {
    if (!event.over || event.active.id === event.over.id) return;
    setRows((current) => {
      const fromIndex = current.findIndex((row) => row.provider === event.active.id);
      const toIndex = current.findIndex((row) => row.provider === event.over?.id);
      return arrayMove(current, fromIndex, toIndex);
    });
    setIsDirty(true);
  };

  const updateRow = (provider: ProviderId, changes: Partial<ProviderRow>) => {
    setRows((current) => current.map((row) => (row.provider === provider ? { ...row, ...changes } : row)));
    setIsDirty(true);
  };

  const resetDraft = () => {
    setKeyDrafts({});
    setKeysToRemove([]);
    setIsDirty(false);
  };

  const handleSave = () => {
    if (enabledProviders.length === 0) {
      toast.error("Deixe pelo menos uma IA ligada.");
      return;
    }
    const keyUpdates = [
      ...Object.entries(keyDrafts)
        .filter((entry): entry is [ProviderId, string] => Boolean(entry[1]?.trim()))
        .map(([provider, apiKey]) => ({ provider, action: "set" as const, apiKey: apiKey.trim() })),
      ...keysToRemove.filter((provider) => !keyDrafts[provider]?.trim()).map((provider) => ({ provider, action: "clear" as const })),
    ];
    saveSettings.mutate(
      { providerOrder: enabledProviders, keyUpdates },
      {
        onSuccess: () => {
          resetDraft();
          toast.success("IA da plataforma salva. As outras instâncias do servidor recebem em até 30 segundos.");
        },
        onError: (saveError) => toast.error(saveError.message || "Não consegui salvar. A migração do banco foi aplicada?"),
      },
    );
  };

  return (
    <section className={cn("space-y-4 rounded-[24px] border bg-card p-5", className)}>
      <div>
        <h2 className="text-sm font-semibold">IA da plataforma</h2>
        <p className="text-xs text-muted-foreground">
          Arraste para definir a ordem. Toda função de texto e imagem usa a primeira IA ligada; se ela falhar 3 vezes em 1 minuto, o sistema passa
          para a próxima e volta a testar a primeira depois de 1 minuto. Empresas com chave própria continuam usando a delas.
        </p>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={handleDragEnd}>
        <SortableContext items={rows.map((row) => row.provider)} strategy={verticalListSortingStrategy}>
          <ol className="space-y-2">
            {rows.map((row) => (
              <SortableProviderRow
                key={row.provider}
                row={{ ...row, breaker: breakerByProvider.get(row.provider) ?? row.breaker }}
                position={row.isEnabled ? enabledProviders.indexOf(row.provider) + 1 : null}
                keyDraft={keyDrafts[row.provider] ?? ""}
                isKeyMarkedForRemoval={keysToRemove.includes(row.provider)}
                canStoreKeys={view.canStoreKeys}
                isResetting={resetCircuit.isPending}
                onToggle={(isEnabled) => updateRow(row.provider, { isEnabled })}
                onKeyDraftChange={(value) => {
                  setKeyDrafts((current) => ({ ...current, [row.provider]: value }));
                  setIsDirty(true);
                }}
                onToggleKeyRemoval={() => {
                  setKeysToRemove((current) =>
                    current.includes(row.provider) ? current.filter((provider) => provider !== row.provider) : [...current, row.provider],
                  );
                  setIsDirty(true);
                }}
                onResetBreaker={() =>
                  resetCircuit.mutate({ provider: row.provider }, { onSuccess: () => toast.success(`${row.label} volta a ser usada agora.`) })
                }
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      <ul className="space-y-1 text-xs text-muted-foreground">
        <li>Voz do Astro, chamadas pelo WhatsApp, transcrição e geração de imagem usam sempre a OpenAI (a Anthropic não oferece esses serviços).</li>
        <li>Sem chave no painel, vale a variável de ambiente do servidor. A chave é guardada cifrada e nunca é mostrada inteira.</li>
        <li>O estado &quot;Pausada por falhas&quot; é desta instância do servidor; cada instância decide sozinha.</li>
        {!view.canStoreKeys && <li className="text-warning">O servidor está sem AI_SECRETS_KEY: dá para mudar a ordem, mas não para guardar chave pelo painel.</li>}
      </ul>

      <div className="flex gap-2">
        <Button onClick={handleSave} disabled={saveSettings.isPending || !isDirty}>
          {saveSettings.isPending && <OrbitaSpinner className="size-4" />}
          Salvar
        </Button>
        {isDirty && (
          <Button variant="ghost" onClick={resetDraft} disabled={saveSettings.isPending}>
            Descartar mudanças
          </Button>
        )}
      </div>
    </section>
  );
}
