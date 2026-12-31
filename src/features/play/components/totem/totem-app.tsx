"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SettingsIcon, WifiOffIcon } from "lucide-react";
import { useQueryPublicForm } from "@/features/form/hooks/use-form";
import { FormSubmitComponent } from "@/features/form/components/public/form-submit/form-submit-component";
import type { FormBlockInstance } from "@/features/form/types";
import { useTotemAnswerQuiz, useTotemDraw, useTotemGame, useTotemPhotoUpload, useTotemRegister, useTotemSavePuzzle } from "../../hooks/use-play-totem";
import { PUZZLE_TOTEM_MAX_PIECES } from "../../lib/puzzle-cut";
import { enqueueRegistration, newClientRoundId, pendingRegistrations, rememberDeviceToken, removeRegistration, setAsideRegistration } from "../../lib/offline-queue";
import { PLAY_DEVICE_TOKEN_PARAM } from "../../lib/play-constants";
import { isAccessRevoked, isRejectedRequest, isServerFailure } from "../../lib/play-request-error";
import { mediaUrl } from "../../lib/media-url";
import type { PlayResult, QuizFinishResult } from "../../lib/play-types";
import { GameStage } from "../game-stage";
import { GameRenderer } from "../games/game-renderer";
import { TotemAdminPanel } from "./totem-admin-panel";
import { PhotoSlideshowOverlay } from "./photo-slideshow";
import { VisitorPhotoScreen } from "./visitor-photo-screen";
import { QuickRegistration, type QuickRegistrationPayload } from "./quick-registration";
import { LiveTelao } from "../live/live-telao";
import { isLivePlayGame } from "../../lib/play-settings";

// Tela do totem (spec 0204, RF-8 a RF-14): início → cadastro → jogo → resultado → início.

type Screen = "start" | "form" | "quick" | "game" | "result" | "already_played" | "offline_saved" | "rejected";

const OFFLINE_FLUSH_MS = 30_000;
const MAX_FLUSH_SERVER_FAILURES = 3;

type TotemAppProps = {
  gameId: string;
  /** Tela do aparelho com vários jogos (spec 0208): a chave vem dela, não do link do jogo. */
  deviceToken?: string;
  /** Modo menu: depois da jogada ou do tempo parado, volta ao menu de jogos. */
  onReturnToStart?: () => void;
};

export function TotemApp({ gameId, deviceToken: deviceTokenFromDevice, onReturnToStart }: TotemAppProps) {
  const searchParams = useSearchParams();
  // Só roda no navegador (a página carrega o totem sem SSR): o token vem do link ou do que o aparelho guardou.
  const [deviceToken] = useState(() => deviceTokenFromDevice ?? rememberDeviceToken(gameId, searchParams.get(PLAY_DEVICE_TOKEN_PARAM)));
  const isInsideDevice = Boolean(deviceTokenFromDevice);
  useEffect(() => {
    // O APK reabre sempre neste jogo; o service worker deixa a tela abrir mesmo sem internet.
    if (!isInsideDevice) window.localStorage.setItem("orbita-play:last-game-url", `${window.location.pathname}${window.location.search}`);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/play-sw.js", { scope: "/totem" }).catch(() => undefined);
  }, [gameId, searchParams, isInsideDevice]);

  const { data, error, refetch } = useTotemGame(gameId, deviceToken);
  const register = useTotemRegister();
  const { mutateAsync: registerAsync } = register;
  const isFlushingRef = useRef(false);
  const [rejectedMessage, setRejectedMessage] = useState<string | null>(null);
  const draw = useTotemDraw();
  const photoUpload = useTotemPhotoUpload();
  const answerQuiz = useTotemAnswerQuiz();
  const [screen, setScreen] = useState<Screen>("start");
  const [roundId, setRoundId] = useState<string | null>(null);
  const [puzzleProgress, setPuzzleProgress] = useState<unknown>(null);
  const savePuzzle = useTotemSavePuzzle();
  const [result, setResult] = useState<PlayResult | null>(null);
  /** Prêmio que já saiu pelo link online: quem retira no balcão precisa do código dele. */
  const [prizeCode, setPrizeCode] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [hideScreenPhotoSignal, setHideScreenPhotoSignal] = useState(0);
  const [formKey, setFormKey] = useState(0);
  const idleTimerRef = useRef<number | null>(null);
  const game = data?.game;

  const resetToStart = useCallback(() => {
    setScreen("start");
    setRoundId(null);
    setResult(null);
    setPrizeCode(null);
    setFormKey((key) => key + 1);
    onReturnToStart?.();
  }, [onReturnToStart]);

  // Parado por muito tempo: volta ao início (RF-8) ou, no aparelho em modo menu, à lista de jogos (spec 0208, RF-3).
  // Bingo e Adedonha ficam de fora: a partida ao vivo passa minutos sem ninguém tocar no telão.
  const isMenuGame = Boolean(onReturnToStart);
  useEffect(() => {
    if (!game || isLivePlayGame(game.type) || (screen === "start" && !isMenuGame) || isAdminOpen) return;
    const restart = () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(resetToStart, game.idleSeconds * 1000);
    };
    restart();
    window.addEventListener("pointerdown", restart);
    window.addEventListener("keydown", restart);
    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      window.removeEventListener("pointerdown", restart);
      window.removeEventListener("keydown", restart);
    };
  }, [game, screen, isMenuGame, isAdminOpen, resetToStart]);

  // Sobe os cadastros guardados quando a internet volta (RF-14).
  const flushQueue = useCallback(async () => {
    if (!deviceToken || !navigator.onLine || isFlushingRef.current) return;
    isFlushingRef.current = true;
    let serverFailures = 0;
    for (const item of pendingRegistrations(gameId)) {
      try {
        await registerAsync({ gameId, deviceToken, clientRoundId: item.clientRoundId, response: item.responseJson, quick: item.quick ?? null, tracking: item.tracking as never });
        removeRegistration(item.clientRoundId);
      } catch (registerError) {
        // Um cadastro recusado não pode travar os que vêm depois; sem conexão ou sem acesso, para e tenta mais tarde.
        if (isRejectedRequest(registerError)) {
          console.error("[orbita-play] cadastro guardado foi recusado", registerError.message);
          setAsideRegistration(item.clientRoundId);
          continue;
        }
        serverFailures += 1;
        if (!isServerFailure(registerError) || isAccessRevoked(registerError) || serverFailures >= MAX_FLUSH_SERVER_FAILURES) break;
      }
    }
    isFlushingRef.current = false;
  }, [deviceToken, gameId, registerAsync]);

  useEffect(() => {
    const updateOnline = () => {
      setIsOnline(navigator.onLine);
      if (navigator.onLine) void flushQueue();
    };
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    const interval = window.setInterval(() => void flushQueue(), OFFLINE_FLUSH_MS);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
      window.clearInterval(interval);
    };
  }, [flushQueue]);

  const startRound = async (responseJson: string | null, tracking?: unknown, quick: QuickRegistrationPayload | null = null) => {
    const clientRoundId = newClientRoundId();
    if (!navigator.onLine) {
      enqueueRegistration({ gameId, clientRoundId, responseJson, quick, tracking: tracking ?? null, queuedAt: Date.now() });
      setScreen("offline_saved");
      return;
    }
    try {
      const outcome = await register.mutateAsync({ gameId, deviceToken, clientRoundId, response: responseJson, quick, tracking: tracking as never });
      if (outcome.kind === "registered") {
        setRoundId(outcome.roundId);
        // Já sorteado há pouco com esse telefone (spec 0210): mostra o mesmo resultado, sem novo sorteio.
        if (outcome.drawn) {
          setResult({ prize: outcome.drawn.prize });
          setPrizeCode(outcome.drawn.prizeCode);
          setScreen("result");
          return;
        }
        setPuzzleProgress(outcome.puzzleProgress ?? null);
        setScreen("game");
      } else if (outcome.kind === "already_played") setScreen("already_played");
      else void refetch();
    } catch (registerError) {
      if (isRejectedRequest(registerError)) {
        setRejectedMessage(registerError.message);
        setScreen("rejected");
        return;
      }
      // Caiu no meio do envio: guarda e sobe depois, sem perder o lead.
      enqueueRegistration({ gameId, clientRoundId, responseJson, quick, tracking: tracking ?? null, queuedAt: Date.now() });
      setScreen("offline_saved");
    }
  };

  const handlePuzzleSave = async (progress: string) => {
    if (!roundId) return;
    // Sem internet, o erro faz o jogo guardar o andamento e tentar de novo.
    if (!navigator.onLine) throw new Error("offline");
    const saved = await savePuzzle.mutateAsync({ gameId, deviceToken, roundId, progress });
    // Salvou há pouco: devolve erro para o jogo tentar de novo em seguida, sem perder a última ação.
    if (saved.kind === "skipped" && saved.reason === "too_soon") throw new Error("too_soon");
  };

  // Esgotou ou foi pausado no meio da jogada: a tela inicial mostra o motivo.
  const showNoPrize = (kind: "sold_out" | "already_played" | "inactive") => {
    void refetch();
    if (kind === "already_played") setScreen("already_played");
    else resetToStart();
  };

  const handlePlay = async (): Promise<PlayResult | null> => {
    if (!roundId) return null;
    if (!navigator.onLine) return null;
    const outcome = await draw.mutateAsync({ gameId, deviceToken, roundId });
    if (outcome.kind === "won") return { prize: outcome.prize };
    showNoPrize(outcome.kind);
    return null;
  };

  const handleQuizFinish = async (answers: { questionId: string; optionIndex: number | null; elapsedMs: number }[]): Promise<QuizFinishResult | null> => {
    if (!roundId || !navigator.onLine) return null;
    const outcome = await answerQuiz.mutateAsync({ gameId, deviceToken, roundId, answers });
    if (outcome.draw.kind !== "won") {
      showNoPrize(outcome.draw.kind);
      return null;
    }
    return { prize: outcome.draw.prize, correct: outcome.correct, total: outcome.total, rankPosition: outcome.rankPosition };
  };

  const handlePhotoUpload = async (jpegDataUrl: string, options: { acceptsScreen: boolean }): Promise<string | null> => {
    if (!roundId || !navigator.onLine) return null;
    try {
      const outcome = await photoUpload.mutateAsync({ gameId, deviceToken, roundId, photo: jpegDataUrl, acceptsScreen: options.acceptsScreen });
      return `${window.location.origin}${outcome.photoPagePath}`;
    } catch {
      return null;
    }
  };

  const handleStart = () => {
    if (!game) return;
    if (game.registrationMode === "QUICK") setScreen("quick");
    else if (game.registrationMode === "FORM" && game.formId) setScreen("form");
    else void startRound(null);
  };

  if (!deviceToken) return <TotemMessage title="Aparelho não vinculado" subtitle="Abra o link do totem gerado no painel do Órbita Play." />;
  // Queda de internet não derruba o totem: com o jogo já carregado, só o acesso cortado bloqueia.
  if (error && (!data || isAccessRevoked(error))) return <TotemMessage title="Aparelho desconectado" subtitle={error.message || "Chame o responsável."} />;
  if (!game) return <TotemMessage title="Carregando…" />;
  // Bingo e Adedonha: o totem vira o telão da partida ao vivo (spec 0205).
  if (isLivePlayGame(game.type)) return <LiveTelao gameId={gameId} deviceToken={deviceToken} />;

  const settings = game.settings;
  const startImage = mediaUrl(settings.startImageUrl);
  const isBlocked = !game.isActive || !game.isFormAvailable || game.isSoldOut;
  const blockedText = !game.isActive ? "Jogo pausado" : !game.isFormAvailable ? "Jogo indisponível" : settings.texts.soldOut;
  // Foto Totem com o celular do visitante (spec 0211): o totem vira telão com QR.
  const isVisitorPhone = game.type === "PHOTO" && settings.photo.cameraSource === "VISITOR_PHONE";

  return (
    <GameStage settings={settings} className="h-dvh w-full select-none">
      <button
        type="button"
        onClick={() => setIsAdminOpen(true)}
        className="absolute left-3 top-3 z-20 rounded-full p-2 opacity-30 transition hover:opacity-80"
        aria-label="Ajustes do totem"
      >
        <SettingsIcon className="size-6" />
      </button>
      {!isOnline ? (
        <div className="absolute left-28 top-3 z-20 flex items-center gap-2 rounded-full bg-black/50 px-3 py-1 text-sm text-white">
          <WifiOffIcon className="size-4" /> Sem conexão
        </div>
      ) : null}

      <div className="flex w-full flex-1 flex-col items-center justify-center gap-8 px-6 pb-10 text-center">
        {isVisitorPhone ? (
          isBlocked ? (
            <p className="text-2xl font-semibold">{blockedText}</p>
          ) : (
            <VisitorPhotoScreen gameId={gameId} deviceToken={deviceToken} settings={settings} hideSignal={hideScreenPhotoSignal} idleSeconds={game.idleSeconds} />
          )
        ) : null}
        {isVisitorPhone ? null : screen === "start" ? (
          <>
            {startImage ? <img src={startImage} alt="" className="max-h-[30vh] object-contain" /> : null}
            <h1 className="text-4xl font-extrabold md:text-6xl">{settings.texts.title}</h1>
            {isBlocked ? (
              <p className="text-2xl font-semibold">{blockedText}</p>
            ) : (
              <button
                type="button"
                onClick={handleStart}
                className="animate-pulse rounded-full px-14 py-6 text-3xl font-extrabold shadow-2xl active:scale-95"
                style={{ backgroundColor: settings.colors.button, color: settings.colors.buttonText }}
              >
                {settings.texts.startButton}
              </button>
            )}
          </>
        ) : null}

        {screen === "form" && game.formId ? (
          <TotemForm key={formKey} formId={game.formId} onSubmit={({ responseJson, tracking }) => startRound(responseJson, tracking)} />
        ) : null}

        {screen === "quick" ? (
          <QuickRegistration
            key={formKey}
            settings={settings}
            isSubmitting={register.isPending}
            imageConsentText={game.type === "PHOTO" ? settings.photo.imageConsentText : undefined}
            screenConsentText={game.type === "PHOTO" && settings.photo.slideshow.isEnabled ? settings.photo.screenConsentText : undefined}
            onSubmit={(payload) => void startRound(null, undefined, payload)}
          />
        ) : null}

        {screen === "game" ? (
          <GameRenderer
            type={game.type}
            prizes={game.prizes}
            settings={settings}
            onPlay={handlePlay}
            onQuizFinish={handleQuizFinish}
            onPhotoUpload={handlePhotoUpload}
            photoScreenConsentText={game.registrationMode === "NONE" && settings.photo.slideshow.isEnabled ? settings.photo.screenConsentText : null}
            onPhotoDone={resetToStart}
            savedProgress={puzzleProgress}
            onSaveProgress={handlePuzzleSave}
            maxPuzzlePieces={PUZZLE_TOTEM_MAX_PIECES}
            onExit={resetToStart}
            onFinished={(played) => {
              // O Baú já mostra o resultado no popover dele: "Concluir" volta direto ao início.
              if (game.type === "CHEST") return resetToStart();
              // Quiz no modo ranking: o resumo (acertos e posição) já foi o resultado.
              if (game.type === "QUIZ" && settings.quiz.prizeMode === "ranking") return resetToStart();
              setResult(played);
              setScreen("result");
            }}
            isDisabled={!isOnline}
          />
        ) : null}

        {screen === "result" && result ? (
          <div className="flex flex-col items-center gap-6">
            <h2 className="text-5xl font-extrabold">{result.prize.isLosing ? settings.texts.loseTitle : settings.texts.winTitle}</h2>
            {mediaUrl(result.prize.imageUrl) ? <img src={mediaUrl(result.prize.imageUrl) ?? ""} alt="" className="max-h-[28vh] object-contain" /> : null}
            {!result.prize.isLosing ? <p className="text-4xl font-bold">{result.prize.name}</p> : null}
            {!result.prize.isLosing && prizeCode ? <p className="rounded-3xl bg-white px-8 py-4 font-mono text-4xl font-extrabold tracking-widest text-slate-900">{prizeCode}</p> : null}
            {!result.prize.isLosing ? <p className="text-xl opacity-90">{settings.texts.resultHint}</p> : null}
            <button type="button" onClick={resetToStart} className="mt-4 rounded-full px-10 py-4 text-xl font-bold" style={{ backgroundColor: settings.colors.button, color: settings.colors.buttonText }}>
              Concluir
            </button>
          </div>
        ) : null}

        {screen === "already_played" ? <TotemNotice text={settings.texts.alreadyPlayed} onDone={resetToStart} /> : null}
        {screen === "rejected" ? <TotemNotice text={rejectedMessage ?? "Confira os dados do cadastro."} onDone={resetToStart} /> : null}
        {screen === "offline_saved" ? <TotemNotice text="Cadastro guardado! Assim que a internet voltar, você pode jogar." onDone={resetToStart} /> : null}
      </div>

      {game.type === "PHOTO" && !isVisitorPhone ? (
        <PhotoSlideshowOverlay gameId={gameId} deviceToken={deviceToken} settings={settings} isActive={screen === "start" && !isAdminOpen && !isBlocked} idleSeconds={game.idleSeconds} />
      ) : null}

      {isAdminOpen ? (
        <TotemAdminPanel
          gameId={gameId}
          deviceToken={deviceToken}
          isPhotoGame={game.type === "PHOTO"}
          onHideScreenPhoto={isVisitorPhone ? () => setHideScreenPhotoSignal((signal) => signal + 1) : undefined}
          onClose={() => setIsAdminOpen(false)}
          onSaved={() => {
            void refetch();
            resetToStart();
          }}
        />
      ) : null}
    </GameStage>
  );
}

export function TotemForm({ formId, onSubmit }: { formId: string; onSubmit: (payload: { responseJson: string; tracking: unknown }) => Promise<void> }) {
  const { form, isLoading } = useQueryPublicForm({ id: formId });
  if (isLoading) return <p className="text-xl">Carregando cadastro…</p>;
  if (!form) return <p className="text-xl">Cadastro indisponível.</p>;
  const blocks = JSON.parse(form.jsonBlock) as FormBlockInstance[];
  return (
    <div className="max-h-[78dvh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white text-left text-slate-900 shadow-2xl">
      <FormSubmitComponent id={formId} blocks={blocks} settings={form.settings} submitLabel="Continuar" onPublicSubmit={onSubmit} />
    </div>
  );
}

function TotemNotice({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 6000);
    return () => window.clearTimeout(timer);
  }, [onDone]);
  return <p className="max-w-xl text-3xl font-bold">{text}</p>;
}

export function TotemMessage({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="flex h-dvh w-full flex-col items-center justify-center gap-3 bg-slate-950 p-8 text-center text-white">
      <p className="text-3xl font-bold">{title}</p>
      {subtitle ? <p className="max-w-md text-lg text-white/70">{subtitle}</p> : null}
    </div>
  );
}
