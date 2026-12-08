"use client";

import { useState } from "react";
import { Check, MessageCircle, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { formatPhoneWithCountry } from "@/utils/format-phone";
import { useForgeNoticeNumbers, useSaveForgeNoticeNumbers } from "../../hooks/use-forge-event-rules";

// Números dos avisos da proposta e do contrato (spec 0175, RF-16): cada função (equipe, cliente) fica com um número só.

type NoticeUse = "team" | "client";
type NoticeNumber = { trackingId: string; trackingName: string; phoneNumber: string | null; isOfficial: boolean; isConnected: boolean };
type NoticeRow = { key: number; trackingId: string | null; uses: NoticeUse[] };
type SavedNumbers = { teamTrackingId: string | null; clientTrackingId: string | null };

const LEAD_FUNNEL_VALUE = "lead-funnel";
const USE_LABELS: Record<NoticeUse, string> = { team: "Avisos à equipe", client: "Mensagens ao cliente" };
const NOTICE_USES: NoticeUse[] = ["team", "client"];

function toRows(saved: SavedNumbers): NoticeRow[] {
  if (saved.teamTrackingId === saved.clientTrackingId) return [{ key: 0, trackingId: saved.teamTrackingId, uses: ["team", "client"] }];
  return [
    { key: 0, trackingId: saved.clientTrackingId, uses: ["client"] },
    { key: 1, trackingId: saved.teamTrackingId, uses: ["team"] },
  ];
}

function holderOf(rows: NoticeRow[], use: NoticeUse): string | null {
  return rows.find((row) => row.uses.includes(use))?.trackingId ?? null;
}

function NoticeNumbersForm({ saved, numbers, canEdit }: { saved: SavedNumbers; numbers: NoticeNumber[]; canEdit: boolean }) {
  const saveNumbers = useSaveForgeNoticeNumbers();
  const [rows, setRows] = useState<NoticeRow[]>(() => toRows(saved));

  const persist = (nextRows: NoticeRow[]) => {
    setRows(nextRows);
    const payload = { teamTrackingId: holderOf(nextRows, "team"), clientTrackingId: holderOf(nextRows, "client") };
    const isUnchanged = payload.teamTrackingId === holderOf(rows, "team") && payload.clientTrackingId === holderOf(rows, "client");
    if (isUnchanged) return;
    saveNumbers.mutate(payload, {
      onSuccess: () => toast.success("Números dos avisos salvos."),
      onError: (error) => toast.error(error.message || "Não foi possível salvar os números."),
    });
  };

  const changeNumber = (rowKey: number, value: string) =>
    persist(
      rows.map((row) => (row.key === rowKey ? { ...row, trackingId: value === LEAD_FUNNEL_VALUE ? null : value } : row)),
    );

  // Marcar uma função num número tira do outro: cada função tem um número só.
  const takeUse = (rowKey: number, use: NoticeUse) =>
    persist(
      rows.map((row) =>
        row.key === rowKey ? { ...row, uses: [...new Set([...row.uses, use])] } : { ...row, uses: row.uses.filter((current) => current !== use) },
      ),
    );

  const addRow = () => {
    const usedIds = new Set(rows.map((row) => row.trackingId));
    const nextNumber = numbers.find((number) => number.isConnected && !usedIds.has(number.trackingId));
    setRows([...rows, { key: Math.max(...rows.map((row) => row.key)) + 1, trackingId: nextNumber?.trackingId ?? null, uses: [] }]);
  };

  // As funções do número removido voltam para o primeiro.
  const removeRow = (rowKey: number) => {
    const removed = rows.find((row) => row.key === rowKey);
    const remaining = rows.filter((row) => row.key !== rowKey);
    persist(
      remaining.map((row, index) => (index === 0 ? { ...row, uses: [...new Set([...row.uses, ...(removed?.uses ?? [])])] } : row)),
    );
  };

  const numberById = new Map(numbers.map((number) => [number.trackingId, number]));
  const isUnavailable = (trackingId: string | null) => trackingId !== null && !numberById.get(trackingId)?.isConnected;

  return (
    <div className="flex flex-col gap-2.5">
      {rows.map((row, index) => (
        <div key={row.key} className="rounded-[18px] border bg-card p-3">
          <div className="flex items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-success/15 text-success">
              <MessageCircle className="size-4" />
            </span>
            <Select value={row.trackingId ?? LEAD_FUNNEL_VALUE} onValueChange={(value) => changeNumber(row.key, value)} disabled={!canEdit}>
              <SelectTrigger className="h-9 min-w-0 flex-1 rounded-full" aria-label="Número">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={LEAD_FUNNEL_VALUE}>Número do funil do lead</SelectItem>
                {numbers.map((number) => (
                  <SelectItem key={number.trackingId} value={number.trackingId} disabled={!number.isConnected}>
                    {number.trackingName}
                    {number.phoneNumber ? ` · ${formatPhoneWithCountry(number.phoneNumber)}` : ""}
                    {number.isOfficial ? " · oficial" : ""}
                    {!number.isConnected ? " · desconectado" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {index > 0 && canEdit && (
              <Button type="button" size="icon" variant="ghost" className="size-8 rounded-full" aria-label="Remover número" onClick={() => removeRow(row.key)}>
                <X className="size-4" />
              </Button>
            )}
          </div>
          <p className="mt-2.5 mb-1.5 pl-10 text-xs text-muted-foreground">Usado para</p>
          <div className="flex flex-wrap gap-1.5 pl-10">
            {NOTICE_USES.map((use) => {
              const isOn = row.uses.includes(use);
              return (
                <button
                  key={use}
                  type="button"
                  disabled={!canEdit || isOn}
                  aria-pressed={isOn}
                  title={isOn && rows.length > 1 ? "Para trocar, marque no outro número." : undefined}
                  onClick={() => takeUse(row.key, use)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors",
                    isOn ? "border-info/50 bg-info/10 text-foreground" : "text-muted-foreground hover:bg-muted",
                    !canEdit && "opacity-60",
                  )}
                >
                  {isOn ? <Check className="size-3" /> : <Plus className="size-3" />}
                  {USE_LABELS[use]}
                </button>
              );
            })}
          </div>
          {isUnavailable(row.trackingId) && (
            <p className="mt-2 pl-10 text-xs text-warning">Este número está desconectado ou desativado: enquanto isso, os avisos saem pelo número do funil do lead.</p>
          )}
          {rows.length > 1 && row.uses.length === 0 && (
            <p className="mt-2 pl-10 text-xs text-muted-foreground">Marque o que este número vai fazer.</p>
          )}
        </div>
      ))}

      {canEdit && rows.length < 2 && (
        <button
          type="button"
          onClick={addRow}
          className="flex items-center gap-2 rounded-[18px] border-[1.5px] border-dashed px-3.5 py-3 text-left text-sm font-medium text-info transition-colors hover:bg-info/5"
        >
          <Plus className="size-4" /> Adicionar outro número
        </button>
      )}

      <p className="text-xs text-muted-foreground">
        A mensagem ao cliente sai pela conversa que ele já tem, para a resposta cair no mesmo lugar. O número escolhido
        para o cliente só é usado com quem ainda não tem conversa.
      </p>

      {saveNumbers.isPending && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3" /> Salvando...
        </p>
      )}
      {!canEdit && <p className="text-xs text-muted-foreground">Só o dono, um administrador ou um moderador muda os números.</p>}
    </div>
  );
}

export function NoticeNumbersCard() {
  const { data, isLoading } = useForgeNoticeNumbers();

  return (
    <section className="mx-4 mb-6 rounded-[20px] border p-4">
      <h3 className="flex items-center gap-2 text-base font-semibold">
        <MessageCircle className="size-4 text-info" /> Números dos avisos
      </h3>
      <p className="mt-0.5 mb-3 text-xs text-muted-foreground">Por onde saem os WhatsApps da proposta e do contrato.</p>
      {isLoading || !data ? (
        <div className="grid h-20 place-items-center">
          <Spinner className="size-5" />
        </div>
      ) : data.numbers.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum funil com WhatsApp conectado. Os avisos saem pelo número do funil do lead.</p>
      ) : (
        <NoticeNumbersForm
          saved={data}
          numbers={data.numbers}
          canEdit={data.canEdit}
        />
      )}
    </section>
  );
}
