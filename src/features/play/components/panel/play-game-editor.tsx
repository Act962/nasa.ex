"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeftIcon, ClipboardListIcon, CopyPlusIcon, GlobeIcon, Gamepad2Icon, ExternalLinkIcon, GiftIcon, HelpCircleIcon, CameraIcon, ListChecksIcon, MonitorSmartphoneIcon, PaletteIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useDeletePlayGame, useDuplicatePlayGame, usePlayGame, usePlayGameOptions, useUpdatePlayGame } from "../../hooks/use-play";
import { PLAY_GAME_TYPE_LABEL, isOnlinePlayGame, type PlayGameSettings } from "../../lib/play-settings";
import { VisualTab } from "./visual-tab";
import { PrizesTab } from "./prizes-tab";
import { RulesTab, type RulesChanges } from "./rules-tab";
import { TotemTab } from "./totem-tab";
import { RoundsTab } from "./rounds-tab";
import { QuizTab } from "./quiz-tab";
import { PhotoTab } from "./photo-tab";
import { OnlineTab } from "./online-tab";
import { BingoTab, WordGameTab } from "./live-tab";
import { PlayGameCover } from "./play-game-cover";
import { GamePreviewPanel } from "./game-preview-panel";

// Editor de um jogo do Órbita Play (spec 0204, RF-3 a RF-7).

export function PlayGameEditor({ gameId }: { gameId: string }) {
  const { data, isLoading } = usePlayGame(gameId);
  if (isLoading || !data) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  return <PlayGameEditorBody key={data.game.id} gameId={gameId} data={data} />;
}

function PlayGameEditorBody({ gameId, data }: { gameId: string; data: NonNullable<ReturnType<typeof usePlayGame>["data"]> }) {
  const router = useRouter();
  const { data: options } = usePlayGameOptions();
  const updateGame = useUpdatePlayGame();
  const deleteGame = useDeletePlayGame();
  const duplicateGame = useDuplicatePlayGame();
  const [settings, setSettings] = useState<PlayGameSettings>(data.game.settings);
  const [name, setName] = useState(data.game.name);
  const { game, stats } = data;
  const isVisualDirty = JSON.stringify(settings) !== JSON.stringify(game.settings) || name.trim() !== game.name;

  const handleSaveVisual = () =>
    updateGame.mutate({ gameId, settings, name: name.trim() || game.name }, { onSuccess: () => toast.success("Visual salvo"), onError: (error) => toast.error(error.message) });

  const handleApplyBrandKit = (brandKitId: string) =>
    updateGame.mutate(
      { gameId, brandKitId, applyBrandKit: true, settings },
      {
        onSuccess: (result) => {
          if (result.settings) setSettings(result.settings);
          toast.success("Kit da marca aplicado");
        },
        onError: (error) => toast.error(error.message),
      },
    );

  const handleRulesChange = (changes: RulesChanges) => updateGame.mutate({ gameId, ...changes }, { onError: (error) => toast.error(error.message) });

  const handleDelete = () => {
    if (!window.confirm(`Excluir o jogo "${game.name}"? As jogadas também somem.`)) return;
    deleteGame.mutate({ gameId }, { onSuccess: () => router.push("/play") });
  };

  const handleDuplicate = () =>
    duplicateGame.mutate(
      { gameId },
      {
        onSuccess: ({ gameId: copyId }) => {
          toast.success("Cópia criada, com estoque cheio");
          router.push(`/play/${copyId}`);
        },
        onError: (error) => toast.error(error.message),
      },
    );

  const prizesView = game.prizes.filter((prize) => prize.isActive).map((prize) => ({ id: prize.id, name: prize.name, imageUrl: prize.imageUrl, color: prize.color, isLosing: prize.isLosing }));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.75fr)]">
      <div className="min-w-0 space-y-6">
      <div className="overflow-hidden rounded-3xl border bg-card shadow-sm">
        <div className="flex flex-col gap-0 sm:flex-row">
          <PlayGameCover type={game.type} label={PLAY_GAME_TYPE_LABEL[game.type]} className="h-40 w-full shrink-0 sm:h-auto sm:w-56" />
          <div className="flex min-w-0 flex-1 flex-col gap-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="icon" asChild className="-ml-2">
                <Link href="/play" aria-label="Voltar para Meus jogos">
                  <ArrowLeftIcon className="size-4" />
                </Link>
              </Button>
              <Input value={name} onChange={(event) => setName(event.target.value)} className="h-10 max-w-sm border-transparent px-2 text-xl font-bold shadow-none hover:border-input focus-visible:border-input" maxLength={80} />
              <Badge variant="outline">{PLAY_GAME_TYPE_LABEL[game.type]}</Badge>
              <Badge variant={game.isActive ? "default" : "secondary"}>{game.isActive ? "Ativo" : "Pausado"}</Badge>
              <Button variant="ghost" size="sm" onClick={handleDuplicate} disabled={duplicateGame.isPending} className="ml-auto gap-1 text-muted-foreground">
                <CopyPlusIcon className="size-4" /> Duplicar
              </Button>
              <Button variant="ghost" size="icon" onClick={handleDelete} aria-label="Excluir jogo" className="text-muted-foreground hover:text-destructive">
                <Trash2Icon className="size-4" />
              </Button>
            </div>
            <div className="flex flex-wrap gap-3">
              <div className="rounded-xl bg-muted/60 px-4 py-2">
                <p className="text-xs text-muted-foreground">Jogadas hoje</p>
                <p className="text-xl font-bold">{stats.playedToday}</p>
              </div>
              <div className="rounded-xl bg-muted/60 px-4 py-2">
                <p className="text-xs text-muted-foreground">No total</p>
                <p className="text-xl font-bold">{stats.playedTotal}</p>
              </div>
              {game.prizes
                .filter((prize) => !prize.isLosing && prize.isActive)
                .slice(0, 4)
                .map((prize) => (
                  <div key={prize.id} className="rounded-xl bg-muted/60 px-4 py-2">
                    <p className="max-w-32 truncate text-xs text-muted-foreground">{prize.name}</p>
                    <p className="text-xl font-bold">{prize.stockTotal === null ? "∞" : `${prize.stockLeft ?? 0}/${prize.stockTotal}`}</p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>

      <Tabs defaultValue="visual">
        <TabsList className="h-auto flex-wrap gap-1 rounded-2xl p-1">
          <TabsTrigger value="visual" className="gap-2 rounded-xl px-4 py-2">
            <PaletteIcon className="size-4" /> Visual
          </TabsTrigger>
          {game.type === "QUIZ" ? (
            <TabsTrigger value="quiz" className="gap-2 rounded-xl px-4 py-2">
              <HelpCircleIcon className="size-4" /> Perguntas
            </TabsTrigger>
          ) : null}
          {game.type === "BINGO" || game.type === "WORD_GAME" ? (
            <TabsTrigger value="live" data-guide={GUIDE_ANCHORS.playLiveTab.id} className="gap-2 rounded-xl px-4 py-2">
              <Gamepad2Icon className="size-4" /> Partida
            </TabsTrigger>
          ) : null}
          {game.type === "PHOTO" ? (
            <TabsTrigger value="photo" data-guide={GUIDE_ANCHORS.playPhotoTab.id} className="gap-2 rounded-xl px-4 py-2">
              <CameraIcon className="size-4" /> Foto
            </TabsTrigger>
          ) : (
            <TabsTrigger value="prizes" data-guide={GUIDE_ANCHORS.playPrizesTab.id} className="gap-2 rounded-xl px-4 py-2">
              <GiftIcon className="size-4" /> Prêmios
            </TabsTrigger>
          )}
          <TabsTrigger value="rules" className="gap-2 rounded-xl px-4 py-2">
            <ClipboardListIcon className="size-4" /> Cadastro e regras
          </TabsTrigger>
          <TabsTrigger value="totem" data-guide={GUIDE_ANCHORS.playTotemTab.id} className="gap-2 rounded-xl px-4 py-2">
            <MonitorSmartphoneIcon className="size-4" /> Totem
          </TabsTrigger>
          {isOnlinePlayGame(game.type) ? (
            <TabsTrigger value="online" data-guide={GUIDE_ANCHORS.playOnlineTab.id} className="gap-2 rounded-xl px-4 py-2">
              <GlobeIcon className="size-4" /> Online
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="rounds" className="gap-2 rounded-xl px-4 py-2">
            <ListChecksIcon className="size-4" /> Jogadas
          </TabsTrigger>
        </TabsList>
        <TabsContent value="visual" className="space-y-4 pt-4">
          {/* No celular a prévia fica no fim da página: o salvar acompanha a rolagem enquanto houver mudança. */}
          {isVisualDirty ? (
            <div className="sticky bottom-20 z-20 flex justify-end lg:hidden">
              <Button onClick={handleSaveVisual} disabled={updateGame.isPending} className="shadow-lg">
                Salvar visual
              </Button>
            </div>
          ) : null}
          <VisualTab
            type={game.type}
            settings={settings}
            brandKitId={game.brandKitId}
            brandKits={options?.brandKits ?? []}
            onChange={setSettings}
            onApplyBrandKit={handleApplyBrandKit}
          />
        </TabsContent>
        {game.type === "QUIZ" ? (
          <TabsContent value="quiz" className="pt-4">
            <QuizTab
              quiz={game.settings.quiz}
              isSaving={updateGame.isPending}
              onSave={(quiz) => updateGame.mutate({ gameId, extraSettings: { quiz } }, { onSuccess: () => toast.success("Perguntas salvas"), onError: (error) => toast.error(error.message) })}
            />
          </TabsContent>
        ) : null}
        {game.type === "BINGO" ? (
          <TabsContent value="live" className="pt-4">
            <BingoTab
              bingo={game.settings.bingo}
              isSaving={updateGame.isPending}
              onSave={(bingo) => updateGame.mutate({ gameId, extraSettings: { bingo } }, { onSuccess: () => toast.success("Regras do Bingo salvas"), onError: (error) => toast.error(error.message) })}
            />
          </TabsContent>
        ) : null}
        {game.type === "WORD_GAME" ? (
          <TabsContent value="live" className="pt-4">
            <WordGameTab
              wordGame={game.settings.wordGame}
              isSaving={updateGame.isPending}
              onSave={(wordGame) => updateGame.mutate({ gameId, extraSettings: { wordGame } }, { onSuccess: () => toast.success("Regras da Adedonha salvas"), onError: (error) => toast.error(error.message) })}
            />
          </TabsContent>
        ) : null}
        {game.type === "PHOTO" ? (
          <TabsContent value="photo" className="pt-4">
            <PhotoTab
              photo={game.settings.photo}
              leadTrackingId={game.leadTrackingId}
              hasOfficialNumber={Boolean(options?.trackings.find((tracking) => tracking.id === game.leadTrackingId)?.hasOfficialNumber)}
              isSaving={updateGame.isPending}
              onSave={(photo) => updateGame.mutate({ gameId, extraSettings: { photo } }, { onSuccess: () => toast.success("Foto salva"), onError: (error) => toast.error(error.message) })}
            />
          </TabsContent>
        ) : null}
        <TabsContent value="prizes" className="pt-4">
          <PrizesTab gameId={gameId} prizes={game.prizes} />
        </TabsContent>
        <TabsContent value="rules" className="pt-4">
          <RulesTab
            registrationMode={game.registrationMode}
            formId={game.formId}
            forms={options?.forms ?? []}
            trackings={options?.trackings ?? []}
            leadTrackingId={game.leadTrackingId}
            leadStatusId={game.leadStatusId}
            registration={game.settings.registration}
            notices={game.settings.notices}
            playLimit={game.playLimit}
            idleSeconds={game.idleSeconds}
            isActive={game.isActive}
            onChange={handleRulesChange}
          />
        </TabsContent>
        <TabsContent value="totem" className="pt-4">
          <TotemTab gameId={gameId} isQuiz={game.type === "QUIZ"} isLive={game.type === "BINGO" || game.type === "WORD_GAME"} hasAdminPin={game.hasAdminPin} devices={game.devices} />
          <p className="mt-6 flex items-center gap-1 text-xs text-muted-foreground">
            <ExternalLinkIcon className="size-3" /> Instalação do APK no totem: veja o guia em docs/orbita-play-totem.md.
          </p>
        </TabsContent>
        {isOnlinePlayGame(game.type) ? (
          <TabsContent value="online" className="pt-4">
            <OnlineTab
              gameId={gameId}
              online={game.settings.online}
              leadTrackingId={game.leadTrackingId}
              hasOfficialNumber={Boolean(options?.trackings.find((tracking) => tracking.id === game.leadTrackingId)?.hasOfficialNumber)}
              hasRegistration={game.registrationMode !== "NONE"}
              isSaving={updateGame.isPending}
              onSave={(online) => updateGame.mutate({ gameId, extraSettings: { online } }, { onSuccess: () => toast.success("Modo online salvo"), onError: (error) => toast.error(error.message) })}
            />
          </TabsContent>
        ) : null}
        <TabsContent value="rounds" className="pt-4">
          <RoundsTab gameId={gameId} />
        </TabsContent>
      </Tabs>
      </div>
      <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start">
        <GamePreviewPanel type={game.type} settings={settings} prizes={prizesView} isDirty={isVisualDirty} isSaving={updateGame.isPending} onSave={handleSaveVisual} />
      </aside>
    </div>
  );
}
