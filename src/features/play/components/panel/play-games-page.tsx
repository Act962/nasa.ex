"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CheckIcon, Gamepad2Icon, MonitorSmartphoneIcon, PlusIcon, SparklesIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { emitTourResult } from "@/features/tour/store";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { useCreatePlayGame, usePlayGameOptions, usePlayGames } from "../../hooks/use-play";
import { PLAY_GAME_HINTS } from "../../lib/play-covers";
import { PLAY_GAME_TYPES, PLAY_GAME_TYPE_LABEL, type PlayGameTypeValue } from "../../lib/play-settings";
import { OpenGamePopover } from "./open-game-popover";
import { PlayGameCover } from "./play-game-cover";

// Órbita Play: galeria para adicionar jogos e "Meus jogos" (spec 0204, RF-1 e RF-2).

const NO_BRAND_KIT = "none";
const ADDED_BADGE_MS = 2800;

export function PlayGamesPage() {
  const { data, isLoading } = usePlayGames();
  const { data: options } = usePlayGameOptions();
  const createGame = useCreatePlayGame();
  const [brandKitId, setBrandKitId] = useState<string>(NO_BRAND_KIT);
  const [addingType, setAddingType] = useState<PlayGameTypeValue | null>(null);
  const [addedTypes, setAddedTypes] = useState<PlayGameTypeValue[]>([]);
  const games = data?.games ?? [];

  const handleAdd = (type: PlayGameTypeValue) => {
    if (createGame.isPending) return;
    const sameTypeCount = games.filter((game) => game.type === type).length;
    const name = sameTypeCount === 0 ? PLAY_GAME_TYPE_LABEL[type] : `${PLAY_GAME_TYPE_LABEL[type]} ${sameTypeCount + 1}`;
    setAddingType(type);
    createGame.mutate(
      { name, type, brandKitId: brandKitId === NO_BRAND_KIT ? null : brandKitId },
      {
        onSuccess: ({ gameId }) => {
          emitTourResult({ kind: GUIDE_RESULT_KINDS.playGameCreated, href: `/play/${gameId}` });
          setAddedTypes((current) => [...current, type]);
          window.setTimeout(() => setAddedTypes((current) => current.filter((addedType) => addedType !== type)), ADDED_BADGE_MS);
          toast.success(`${name} adicionado em Meus jogos`, { action: { label: "Abrir", onClick: () => window.location.assign(`/play/${gameId}`) } });
        },
        onError: (error) => toast.error(error.message || "Não foi possível adicionar o jogo."),
        onSettled: () => setAddingType(null),
      },
    );
  };

  return (
    <div className="space-y-10">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-900 p-6 text-white md:p-8">
        <div className="relative z-10 max-w-2xl space-y-2">
          <p className="flex items-center gap-2 text-sm font-medium text-violet-200">
            <SparklesIcon className="size-4" /> Órbita Play
          </p>
          <h1 className="text-3xl font-extrabold md:text-4xl">Jogos de prêmio para o seu totem</h1>
          <p className="text-white/75">Escolha um jogo, coloque a marca do cliente e os prêmios com estoque. Os cadastros caem direto no funil.</p>
          <Link href="/play/aparelhos" className="mt-2 inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold backdrop-blur transition hover:bg-white/25">
            <MonitorSmartphoneIcon className="size-4" /> Aparelhos (totem com vários jogos)
          </Link>
        </div>
      </div>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Adicionar jogo</h2>
            <p className="text-sm text-muted-foreground">Toque em um jogo para colocar em Meus jogos.</p>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Kit da Marca:</span>
            <Select value={brandKitId} onValueChange={setBrandKitId}>
              <SelectTrigger className="h-9 w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_BRAND_KIT}>Sem kit (cores padrão)</SelectItem>
                {options?.brandKits.map((brandKit) => (
                  <SelectItem key={brandKit.id} value={brandKit.id}>
                    {brandKit.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4" data-guide={GUIDE_ANCHORS.playNewGame.id}>
          {PLAY_GAME_TYPES.map((type) => {
            const isAdded = addedTypes.includes(type);
            const isAdding = addingType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => handleAdd(type)}
                disabled={createGame.isPending}
                className="group relative overflow-hidden rounded-2xl border bg-card text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-wait"
              >
                <PlayGameCover type={type} label={PLAY_GAME_TYPE_LABEL[type]} className="aspect-[4/3] w-full" />
                <div className="space-y-0.5 p-3">
                  <p className="font-semibold">{PLAY_GAME_TYPE_LABEL[type]}</p>
                  <p className="line-clamp-1 text-xs text-muted-foreground">{PLAY_GAME_HINTS[type]}</p>
                </div>
                <span
                  className={`absolute right-2 top-2 flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold shadow-lg transition ${
                    isAdded ? "bg-emerald-500 text-white" : "bg-white/90 text-slate-900 opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {isAdded ? <CheckIcon className="size-3.5" /> : <PlusIcon className="size-3.5" />}
                  {isAdded ? "Adicionado" : isAdding ? "Adicionando…" : "Adicionar"}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold">Meus jogos</h2>
          <p className="text-sm text-muted-foreground">{games.length === 0 ? "Os jogos que você adicionar aparecem aqui." : `${games.length} ${games.length === 1 ? "jogo" : "jogos"}`}</p>
        </div>
        {isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : null}
        {!isLoading && games.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-10 text-center">
            <Gamepad2Icon className="size-9 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Nenhum jogo ainda. Escolha um acima.</p>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {games.map((game) => (
            <div key={game.id} className="group relative flex overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:shadow-md">
              <Link href={`/play/${game.id}`} className="flex min-w-0 flex-1">
                <PlayGameCover type={game.type} label={PLAY_GAME_TYPE_LABEL[game.type]} className="w-32 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 p-4 pr-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{game.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {PLAY_GAME_TYPE_LABEL[game.type]} · {game.playedCount} {game.playedCount === 1 ? "jogada" : "jogadas"}
                    </p>
                  </div>
                  <Badge variant={game.isActive ? "default" : "secondary"} className="w-fit">
                    {game.isActive ? "Ativo" : "Pausado"}
                  </Badge>
                </div>
              </Link>
              <div className="flex items-center pr-4">
                <OpenGamePopover gameId={game.id} gameType={game.type} online={game.settings.online} hasRegistration={game.registrationMode === "QUICK" || game.registrationMode === "FORM"} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
