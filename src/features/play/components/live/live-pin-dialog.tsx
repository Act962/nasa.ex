"use client";

import { useState } from "react";
import { LockIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTotemUnlock } from "../../hooks/use-play-totem";

// Senha do admin no telão da partida ao vivo (spec 0205, seção 6). Reaproveita a trava de tentativas do totem.

export function LivePinDialog({ gameId, deviceToken, onUnlocked, onClose }: { gameId: string; deviceToken: string; onUnlocked: (unlockToken: string) => void; onClose: () => void }) {
  const unlock = useTotemUnlock();
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const handleUnlock = () =>
    unlock.mutate(
      { gameId, deviceToken, pin },
      {
        onSuccess: (result) => {
          setPin("");
          if (result.kind === "unlocked") return onUnlocked(result.unlockToken);
          if (result.kind === "wrong") setMessage(`Senha errada. Restam ${result.attemptsLeft} tentativas.`);
          if (result.kind === "locked") setMessage(`Bloqueado até ${new Date(result.lockedUntil).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`);
          if (result.kind === "no_pin") setMessage("Defina a senha do totem no painel do Órbita.");
        },
        onError: (error) => setMessage(error.message),
      },
    );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 text-slate-900 shadow-2xl [color-scheme:light] [&_input]:border-slate-300 [&_input]:bg-white [&_input]:text-slate-900 [&_input]:placeholder:text-slate-400 [&_textarea]:border-slate-300 [&_textarea]:bg-white [&_textarea]:text-slate-900">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-lg font-bold">
            <LockIcon className="size-5" /> Comandar a partida
          </p>
          <button type="button" onClick={onClose} aria-label="Fechar">
            <XIcon className="size-5" />
          </button>
        </div>
        <Input
          type="password"
          inputMode="numeric"
          autoFocus
          maxLength={8}
          value={pin}
          placeholder="Senha do admin"
          onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
          onKeyDown={(event) => event.key === "Enter" && pin.length >= 4 && handleUnlock()}
        />
        {message ? <p className="text-sm text-red-600">{message}</p> : null}
        <Button className="w-full bg-slate-900 text-white hover:bg-slate-800" disabled={pin.length < 4 || unlock.isPending} onClick={handleUnlock}>
          Entrar
        </Button>
      </div>
    </div>
  );
}
