"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeftIcon, LayoutGridIcon, LockIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDeviceHome, useDeviceSwitchGame, useDeviceUnlock } from "../../hooks/use-play-totem";
import { rememberDeviceToken } from "../../lib/offline-queue";
import { isAccessRevoked } from "../../lib/play-request-error";
import { PLAY_DEVICE_TOKEN_PARAM } from "../../lib/play-constants";
import { PLAY_GAME_COVERS } from "../../lib/play-covers";
import type { PlayGameTypeValue } from "../../lib/play-settings";
import { TotemApp, TotemMessage } from "./totem-app";

// Tela do aparelho com vários jogos (spec 0208): jogo do momento ou menu de jogos.

const DEVICE_STORAGE_KEY = "aparelho";
const MENU_IDLE_MS = 90_000;

type DeviceGame = { id: string; name: string; type: string };

function GameCoverGrid({ games, onChoose }: { games: DeviceGame[]; onChoose: (gameId: string) => void }) {
  return (
    <div className="grid w-full max-w-5xl grid-cols-2 gap-4 md:grid-cols-3">
      {games.map((game) => (
        <button
          key={game.id}
          type="button"
          onClick={() => onChoose(game.id)}
          className="group overflow-hidden rounded-3xl bg-white/5 text-left shadow-2xl ring-1 ring-white/10 transition active:scale-95"
        >
          <img src={PLAY_GAME_COVERS[game.type as PlayGameTypeValue]} alt="" className="aspect-[4/3] w-full object-cover transition group-hover:scale-105" />
          <p className="truncate px-4 py-3 text-lg font-bold text-white">{game.name}</p>
        </button>
      ))}
    </div>
  );
}

function SwitchGameDialog({ deviceToken, games, currentGameId, onClose, onSwitched }: { deviceToken: string; games: DeviceGame[]; currentGameId: string | null; onClose: () => void; onSwitched: () => void }) {
  const unlock = useDeviceUnlock();
  const switchGame = useDeviceSwitchGame();
  const [pin, setPin] = useState("");
  const [unlockToken, setUnlockToken] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleUnlock = () =>
    unlock.mutate(
      { deviceToken, pin },
      {
        onSuccess: (result) => {
          if (result.kind === "unlocked") return setUnlockToken(result.unlockToken);
          if (result.kind === "no_pin") return setMessage("Este aparelho não tem senha. Troque o jogo pelo painel (Órbita Play → Aparelhos).");
          if (result.kind === "locked") return setMessage("Muitas tentativas. Tente de novo em alguns minutos.");
          setMessage(`Senha errada. Restam ${result.attemptsLeft} tentativas.`);
        },
        onError: (error) => setMessage(error.message),
      },
    );

  const handleSwitch = (gameId: string) => {
    if (!unlockToken) return;
    switchGame.mutate({ deviceToken, unlockToken, gameId }, { onSuccess: onSwitched, onError: (error) => setMessage(error.message) });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl bg-white p-6 text-slate-900 shadow-2xl [color-scheme:light] [&_input]:border-slate-300 [&_input]:bg-white [&_input]:text-slate-900">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-lg font-bold">
            <LockIcon className="size-5" /> Trocar o jogo
          </p>
          <button type="button" onClick={onClose} aria-label="Fechar">
            <XIcon className="size-5" />
          </button>
        </div>
        {!unlockToken ? (
          <>
            <Input
              type="password"
              inputMode="numeric"
              autoFocus
              maxLength={8}
              value={pin}
              placeholder="Senha do aparelho"
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
              onKeyDown={(event) => event.key === "Enter" && pin.length >= 4 && handleUnlock()}
            />
            <Button className="w-full bg-slate-900 text-white hover:bg-slate-800" disabled={pin.length < 4 || unlock.isPending} onClick={handleUnlock}>
              Entrar
            </Button>
          </>
        ) : (
          <div className="grid gap-2">
            {games.map((game) => (
              <button
                key={game.id}
                type="button"
                disabled={switchGame.isPending}
                onClick={() => handleSwitch(game.id)}
                className={`flex items-center gap-3 rounded-2xl border p-2 text-left transition hover:bg-slate-100 ${game.id === currentGameId ? "border-slate-900" : "border-slate-200"}`}
              >
                <img src={PLAY_GAME_COVERS[game.type as PlayGameTypeValue]} alt="" className="size-12 rounded-xl object-cover" />
                <span className="flex-1 font-semibold">{game.name}</span>
                {game.id === currentGameId ? <span className="text-xs text-slate-500">no momento</span> : null}
              </button>
            ))}
          </div>
        )}
        {message ? <p className="text-sm text-red-600">{message}</p> : null}
      </div>
    </div>
  );
}

export function DeviceHomeApp() {
  const searchParams = useSearchParams();
  const [deviceToken] = useState(() => rememberDeviceToken(DEVICE_STORAGE_KEY, searchParams.get(PLAY_DEVICE_TOKEN_PARAM)));
  const { data, error, refetch } = useDeviceHome(deviceToken);
  const [menuGameId, setMenuGameId] = useState<string | null>(null);
  const [isSwitchOpen, setIsSwitchOpen] = useState(false);
  const menuIdleRef = useRef<number | null>(null);

  useEffect(() => {
    // O APK reabre sempre na tela do aparelho.
    window.localStorage.setItem("orbita-play:last-game-url", `${window.location.pathname}${window.location.search}`);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/play-sw.js", { scope: "/totem" }).catch(() => undefined);
  }, []);

  const backToMenu = useCallback(() => setMenuGameId(null), []);

  // Modo menu: parado no jogo escolhido, volta sozinho ao menu (RF-3).
  useEffect(() => {
    if (!menuGameId) return;
    const restart = () => {
      if (menuIdleRef.current) window.clearTimeout(menuIdleRef.current);
      menuIdleRef.current = window.setTimeout(backToMenu, MENU_IDLE_MS);
    };
    restart();
    window.addEventListener("pointerdown", restart);
    return () => {
      if (menuIdleRef.current) window.clearTimeout(menuIdleRef.current);
      window.removeEventListener("pointerdown", restart);
    };
  }, [menuGameId, backToMenu]);

  if (!deviceToken) return <TotemMessage title="Aparelho não vinculado" subtitle="Abra o link do aparelho gerado no painel (Órbita Play → Aparelhos)." />;
  if (error && (!data || isAccessRevoked(error))) return <TotemMessage title="Aparelho desconectado" subtitle={error.message || "Chame o responsável."} />;
  if (!data) return <TotemMessage title="Carregando…" />;

  const switchButton = (
    <button
      type="button"
      onClick={() => setIsSwitchOpen(true)}
      className="fixed left-14 top-3 z-30 rounded-full p-2 text-white opacity-30 transition hover:opacity-80"
      aria-label="Trocar o jogo"
      title="Trocar o jogo"
    >
      <LayoutGridIcon className="size-6" />
    </button>
  );
  const switchDialog = isSwitchOpen ? (
    <SwitchGameDialog
      deviceToken={deviceToken}
      games={data.games}
      currentGameId={data.currentGameId}
      onClose={() => setIsSwitchOpen(false)}
      onSwitched={() => {
        setIsSwitchOpen(false);
        void refetch();
      }}
    />
  ) : null;

  if (data.mode === "MENU") {
    if (menuGameId && data.games.some((game) => game.id === menuGameId)) {
      return (
        <>
          <TotemApp key={menuGameId} gameId={menuGameId} deviceToken={deviceToken} onReturnToStart={backToMenu} />
          <button
            type="button"
            onClick={backToMenu}
            className="fixed left-14 top-3 z-30 flex items-center gap-1 rounded-full bg-black/30 px-3 py-2 text-sm font-semibold text-white backdrop-blur transition hover:bg-black/50"
          >
            <ArrowLeftIcon className="size-4" /> Jogos
          </button>
        </>
      );
    }
    return (
      <div className="flex min-h-dvh w-full flex-col items-center gap-8 overflow-y-auto bg-[url('/play/backgrounds/orbita-padrao.jpg')] bg-cover bg-center px-6 py-10">
        <h1 className="text-center text-4xl font-extrabold text-white md:text-6xl">Escolha seu jogo</h1>
        {data.games.length === 0 ? (
          <p className="text-xl text-white/80">Nenhum jogo liberado neste aparelho.</p>
        ) : (
          <GameCoverGrid games={data.games} onChoose={setMenuGameId} />
        )}
      </div>
    );
  }

  if (!data.currentGameId) {
    return (
      <>
        <TotemMessage title="Nenhum jogo escolhido" subtitle="O responsável escolhe o jogo pela engrenagem ou pelo painel." />
        {switchButton}
        {switchDialog}
      </>
    );
  }

  return (
    <>
      <TotemApp key={data.currentGameId} gameId={data.currentGameId} deviceToken={deviceToken} />
      {switchButton}
      {switchDialog}
    </>
  );
}
