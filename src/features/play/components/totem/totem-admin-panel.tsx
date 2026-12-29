"use client";

import { useState } from "react";
import { toast } from "sonner";
import { SlideshowModeration } from "./slideshow-moderation";
import { LockIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CameraPicker } from "./camera-picker";
import { useTotemAdminData, useTotemQuickEdit, useTotemUnlock } from "../../hooks/use-play-totem";

// Engrenagem do totem com senha do admin (spec 0204, RF-10, RS-3).

type AdminData = {
  isActive: boolean;
  texts: { title: string; startButton: string };
  prizes: { id: string; name: string; stockTotal: number | null; stockLeft: number | null; isLosing: boolean; isActive: boolean }[];
};

export function TotemAdminPanel({
  gameId,
  deviceToken,
  isPhotoGame = false,
  onHideScreenPhoto,
  onClose,
  onSaved,
}: {
  gameId: string;
  deviceToken: string;
  isPhotoGame?: boolean;
  /** Celular do visitante (spec 0211, RF-8): tira do telão a foto que está aparecendo. */
  onHideScreenPhoto?: () => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const unlock = useTotemUnlock();
  const loadAdmin = useTotemAdminData();
  const quickEdit = useTotemQuickEdit();
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [unlockToken, setUnlockToken] = useState<string | null>(null);
  const [draft, setDraft] = useState<AdminData | null>(null);

  const handleUnlock = () =>
    unlock.mutate(
      { gameId, deviceToken, pin },
      {
        onSuccess: (result) => {
          setPin("");
          if (result.kind === "unlocked") {
            setUnlockToken(result.unlockToken);
            loadAdmin.mutate({ gameId, deviceToken, unlockToken: result.unlockToken }, { onSuccess: (data) => setDraft(data) });
            return;
          }
          if (result.kind === "wrong") setMessage(`Senha errada. Restam ${result.attemptsLeft} tentativas.`);
          if (result.kind === "locked") setMessage(`Bloqueado até ${new Date(result.lockedUntil).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`);
          if (result.kind === "no_pin") setMessage("Defina a senha do totem no painel do Órbita.");
        },
        onError: (error) => setMessage(error.message),
      },
    );

  const handleSave = () => {
    if (!draft || !unlockToken) return;
    quickEdit.mutate(
      {
        gameId,
        deviceToken,
        unlockToken,
        isActive: draft.isActive,
        texts: { title: draft.texts.title, startButton: draft.texts.startButton },
        prizes: draft.prizes.map((prize) => ({ id: prize.id, name: prize.name, stockTotal: prize.isLosing ? undefined : prize.stockTotal, isActive: prize.isActive })),
      },
      {
        onSuccess: () => {
          toast.success("Ajustes salvos");
          onSaved();
          onClose();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 text-slate-900">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl [color-scheme:light] [&_input]:border-slate-300 [&_input]:bg-white [&_input]:text-slate-900 [&_input]:placeholder:text-slate-400 [&_textarea]:border-slate-300 [&_textarea]:bg-white [&_textarea]:text-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <LockIcon className="size-5" /> Ajustes do totem
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar">
            <XIcon className="size-5" />
          </Button>
        </div>

        {!draft ? (
          <div className="space-y-3">
            <Input
              type="password"
              inputMode="numeric"
              autoFocus
              maxLength={8}
              placeholder="Senha do admin"
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
              onKeyDown={(event) => event.key === "Enter" && pin.length >= 4 && handleUnlock()}
              className="h-14 text-center text-2xl tracking-widest"
            />
            {message ? <p className="text-center text-sm text-red-600">{message}</p> : null}
            <Button className="h-12 w-full" onClick={handleUnlock} disabled={pin.length < 4 || unlock.isPending}>
              Entrar
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            <label className="flex items-center gap-3">
              <Switch checked={draft.isActive} onCheckedChange={(isActive) => setDraft({ ...draft, isActive })} />
              <span className="text-sm">Jogo ativo</span>
            </label>
            <div className="space-y-2">
              <p className="text-xs text-slate-500">Título</p>
              <Input value={draft.texts.title} onChange={(event) => setDraft({ ...draft, texts: { ...draft.texts, title: event.target.value } })} />
              <p className="text-xs text-slate-500">Botão de começar</p>
              <Input value={draft.texts.startButton} onChange={(event) => setDraft({ ...draft, texts: { ...draft.texts, startButton: event.target.value } })} />
            </div>
            {onHideScreenPhoto ? (
              <Button
                variant="destructive"
                className="h-12 w-full"
                onClick={() => {
                  onHideScreenPhoto();
                  toast.success("Foto tirada do telão");
                  onClose();
                }}
              >
                Esconder a foto do telão
              </Button>
            ) : null}
            {isPhotoGame && !onHideScreenPhoto ? <CameraPicker /> : null}
            {isPhotoGame && !onHideScreenPhoto && unlockToken ? <SlideshowModeration gameId={gameId} deviceToken={deviceToken} unlockToken={unlockToken} /> : null}
            <div className="space-y-2">
              <p className="text-sm font-semibold">Prêmios e estoque</p>
              {draft.prizes.map((prize, index) => (
                <div key={prize.id} className="grid grid-cols-[1fr_96px_auto] items-center gap-2">
                  <Input
                    value={prize.name}
                    onChange={(event) => setDraft({ ...draft, prizes: draft.prizes.map((item, itemIndex) => (itemIndex === index ? { ...item, name: event.target.value } : item)) })}
                  />
                  <Input
                    type="number"
                    min={0}
                    disabled={prize.isLosing}
                    placeholder="∞"
                    value={prize.stockTotal ?? ""}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        prizes: draft.prizes.map((item, itemIndex) => (itemIndex === index ? { ...item, stockTotal: event.target.value === "" ? null : Math.max(0, Number(event.target.value) || 0) } : item)),
                      })
                    }
                  />
                  <Switch
                    checked={prize.isActive}
                    onCheckedChange={(isActive) => setDraft({ ...draft, prizes: draft.prizes.map((item, itemIndex) => (itemIndex === index ? { ...item, isActive } : item)) })}
                    aria-label="Prêmio ativo"
                  />
                  {prize.stockTotal !== null ? <p className="col-span-3 -mt-1 text-xs text-slate-500">Restam {prize.stockLeft ?? 0} de {prize.stockTotal}</p> : null}
                </div>
              ))}
            </div>
            <Button className="h-12 w-full" onClick={handleSave} disabled={quickEdit.isPending}>
              Salvar ajustes
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
