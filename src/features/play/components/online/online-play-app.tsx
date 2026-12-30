"use client";

import { useEffect, useRef, useState } from "react";
import { useOnlineAnswerQuiz, useOnlineDraw, useOnlineGame, useOnlineLoadPuzzle, useOnlineSavePuzzle, useOnlineSendCode, useOnlineStart, useOnlineVerifyCode } from "../../hooks/use-play-online";
import { newClientRoundId } from "../../lib/offline-queue";
import { mediaUrl } from "../../lib/media-url";
import type { PlayResult, QuizFinishResult } from "../../lib/play-types";
import { GameStage } from "../game-stage";
import { GameRenderer } from "../games/game-renderer";
import { QuickRegistration, type QuickRegistrationPayload } from "../totem/quick-registration";
import { TotemForm, TotemMessage } from "../totem/totem-app";

// Link aberto do Órbita Play (spec 0207): cadastro → código no WhatsApp (se ligado) → jogo → resultado com código do prêmio.

type Screen = "start" | "form" | "quick" | "code" | "game" | "result" | "notice";
type OnlineRound = { roundId: string; accessToken: string };
type Failure = { kind: "error"; message: string };

const roundStorageKey = (gameId: string) => `orbita-play:online:${gameId}`;

// Todo jogo guarda a jogada no navegador, para continuar ou rever o resultado depois de fechar (specs 0209 e 0210).
function roundStorage() {
  return window.localStorage;
}

function readSavedRound(gameId: string): OnlineRound | null {
  try {
    const saved = JSON.parse(roundStorage().getItem(roundStorageKey(gameId)) ?? "null") as OnlineRound | null;
    return saved?.roundId && saved.accessToken ? saved : null;
  } catch {
    return null;
  }
}

function isFailure(outcome: object): outcome is Failure {
  return "kind" in outcome && outcome.kind === "error";
}

export function OnlinePlayApp({ gameId }: { gameId: string }) {
  const { data, isLoading } = useOnlineGame(gameId);
  const start = useOnlineStart();
  const sendCode = useOnlineSendCode();
  const verifyCode = useOnlineVerifyCode();
  const draw = useOnlineDraw();
  const answerQuiz = useOnlineAnswerQuiz();
  const savePuzzle = useOnlineSavePuzzle();
  const loadPuzzle = useOnlineLoadPuzzle();
  const [puzzleProgress, setPuzzleProgress] = useState<unknown>(null);
  const [screen, setScreen] = useState<Screen>("start");
  const [round, setRound] = useState<OnlineRound | null>(null);
  const [result, setResult] = useState<PlayResult | null>(null);
  const [prizeCode, setPrizeCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeMessage, setCodeMessage] = useState<string | null>(null);
  const hasSentCodeRef = useRef(false);

  const game = data?.kind === "open" ? data.game : null;
  const requiresPhoneCode = data?.kind === "open" ? data.requiresPhoneCode : false;

  // Recarregou a página no meio: volta para a mesma jogada (o segredo fica só nesta aba).
  const gameType = game?.type;
  const { mutateAsync: loadPuzzleAsync } = loadPuzzle;
  useEffect(() => {
    if (!gameType) return;
    const saved = readSavedRound(gameId);
    if (!saved) return;
    void loadPuzzleAsync({ gameId, ...saved })
      .then((loaded) => {
        if (loaded.kind !== "loaded") return roundStorage().removeItem(roundStorageKey(gameId));
        if (loaded.drawn) {
          setRound(saved);
          setPrizeCode(loaded.drawn.prizeCode ?? null);
          setResult({ prize: loaded.drawn.prize });
          return setScreen("result");
        }
        if (!loaded.isOpen) return roundStorage().removeItem(roundStorageKey(gameId));
        setPuzzleProgress(loaded.puzzleProgress);
        setRound(saved);
        setScreen(requiresPhoneCode ? "code" : "game");
      })
      .catch(() => null);
  }, [gameId, gameType, requiresPhoneCode, loadPuzzleAsync]);

  const handlePuzzleSave = async (progress: string) => {
    if (!round) return;
    const saved = await savePuzzle.mutateAsync({ gameId, ...round, progress });
    // Salvou há pouco: devolve erro para o jogo tentar de novo em seguida, sem perder a última ação.
    if (saved.kind === "skipped" && saved.reason === "too_soon") throw new Error("too_soon");
  };

  // O servidor só entrega o andamento e o resultado depois do código (spec 0210).
  const enterConfirmedRound = async (current: OnlineRound) => {
    const loaded = await loadPuzzleAsync({ gameId, ...current }).catch(() => null);
    if (loaded?.kind !== "loaded") return showNotice("Não deu para abrir a sua jogada. Recarregue a página.");
    if (loaded.drawn) {
      setPrizeCode(loaded.drawn.prizeCode ?? null);
      setResult({ prize: loaded.drawn.prize });
      return setScreen("result");
    }
    if (!loaded.isOpen) return showNotice("Você já participou deste jogo.");
    setPuzzleProgress(loaded.puzzleProgress);
    setScreen("game");
  };

  // Outra pessoa no mesmo aparelho: a jogada de antes sai da tela e do navegador, e o telefone dela continua valendo.
  const playWithAnotherPhone = () => {
    finishRound();
    hasSentCodeRef.current = false;
    setRound(null);
    setResult(null);
    setPrizeCode(null);
    setPuzzleProgress(null);
    setCode("");
    setCodeMessage(null);
    setScreen("start");
  };

  const showNotice = (message: string) => {
    setNotice(message);
    setScreen("notice");
  };

  const finishRound = () => roundStorage().removeItem(roundStorageKey(gameId));

  const requestCode = async (current: OnlineRound) => {
    setCodeMessage(null);
    const outcome = await sendCode.mutateAsync({ gameId, ...current });
    if (!isFailure(outcome) && outcome.isAlreadyVerified) return enterConfirmedRound(current);
    setCodeMessage(isFailure(outcome) ? outcome.message : "Enviamos um código de 6 dígitos para o seu WhatsApp.");
  };

  useEffect(() => {
    if (screen !== "code" || !round || hasSentCodeRef.current) return;
    hasSentCodeRef.current = true;
    void requestCode(round);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, round]);

  const startRound = async (responseJson: string | null, tracking?: unknown, quick: QuickRegistrationPayload | null = null) => {
    const outcome = await start.mutateAsync({
      gameId,
      clientRoundId: newClientRoundId(),
      response: responseJson,
      quick: quick ? { name: quick.name, phone: quick.phone, email: quick.email, acceptsPrivacy: quick.acceptsPrivacy, acceptsContact: quick.acceptsContact } : null,
      tracking: tracking as never,
    });
    if (isFailure(outcome)) return showNotice(outcome.message);
    if (outcome.kind !== "registered") return showNotice("Cadastro indisponível no momento.");
    const current = { roundId: outcome.roundId, accessToken: outcome.accessToken };
    roundStorage().setItem(roundStorageKey(gameId), JSON.stringify(current));
    setPuzzleProgress(null);
    setRound(current);
    setScreen(outcome.requiresPhoneCode ? "code" : "game");
  };

  const confirmCode = async () => {
    if (!round) return;
    const outcome = await verifyCode.mutateAsync({ gameId, ...round, code });
    if (isFailure(outcome)) return setCodeMessage(outcome.message);
    void enterConfirmedRound(round);
  };

  const explainNoPrize = (kind: "sold_out" | "already_played" | "inactive") => {
    if (kind === "already_played") return showNotice("Você já participou deste jogo.");
    showNotice(kind === "sold_out" ? (game?.settings.texts.soldOut ?? "Prêmios esgotados") : "Este jogo não está disponível.");
  };

  const handlePlay = async (): Promise<PlayResult | null> => {
    if (!round) return null;
    const outcome = await draw.mutateAsync({ gameId, ...round });
    if (isFailure(outcome)) {
      showNotice(outcome.message);
      return null;
    }
    if (outcome.kind !== "won") {
      explainNoPrize(outcome.kind);
      return null;
    }
    setPrizeCode(outcome.prizeCode ?? null);
    return { prize: outcome.prize };
  };

  const handleQuizFinish = async (answers: { questionId: string; optionIndex: number | null; elapsedMs: number }[]): Promise<QuizFinishResult | null> => {
    if (!round) return null;
    const outcome = await answerQuiz.mutateAsync({ gameId, ...round, answers });
    if (isFailure(outcome)) {
      showNotice(outcome.message);
      return null;
    }
    if (outcome.draw.kind !== "won") {
      finishRound();
      explainNoPrize(outcome.draw.kind);
      return null;
    }
    setPrizeCode(outcome.draw.prizeCode ?? null);
    return { prize: outcome.draw.prize, correct: outcome.correct, total: outcome.total, rankPosition: outcome.rankPosition };
  };

  const handleStart = () => {
    if (!game) return;
    if (game.registrationMode === "QUICK") setScreen("quick");
    else if (game.registrationMode === "FORM" && game.formId) setScreen("form");
  };

  if (isLoading) return <TotemMessage title="Carregando…" />;
  if (!game) return <TotemMessage title="Este jogo não está disponível" subtitle={data?.kind === "error" ? data.message : undefined} />;

  const settings = game.settings;
  const startImage = mediaUrl(settings.startImageUrl);
  const isBlocked = !game.isFormAvailable || game.isSoldOut;
  const buttonStyle = { backgroundColor: settings.colors.button, color: settings.colors.buttonText };

  return (
    <GameStage settings={settings} className="h-dvh w-full select-none overflow-y-auto">
      <div className="flex w-full flex-1 flex-col items-center justify-center gap-8 px-5 py-10 text-center">
        {screen === "start" ? (
          <>
            {startImage ? <img src={startImage} alt="" className="max-h-[30vh] object-contain" /> : null}
            <h1 className="text-4xl font-extrabold md:text-6xl">{settings.texts.title}</h1>
            {isBlocked ? (
              <p className="text-2xl font-semibold">{game.isSoldOut ? settings.texts.soldOut : "Jogo indisponível"}</p>
            ) : (
              <button type="button" onClick={handleStart} className="rounded-full px-12 py-5 text-2xl font-extrabold shadow-2xl active:scale-95" style={buttonStyle}>
                {settings.texts.startButton}
              </button>
            )}
          </>
        ) : null}

        {screen === "form" && game.formId ? <TotemForm formId={game.formId} onSubmit={({ responseJson, tracking }) => startRound(responseJson, tracking)} /> : null}

        {screen === "quick" ? <QuickRegistration settings={settings} isSubmitting={start.isPending} onSubmit={(payload) => void startRound(null, undefined, payload)} /> : null}

        {screen === "code" ? (
          <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl bg-black/40 p-6">
            <p className="text-2xl font-bold">Confirme seu WhatsApp</p>
            {codeMessage ? <p className="text-base opacity-90">{codeMessage}</p> : null}
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              aria-label="Código de 6 dígitos"
              className="w-full rounded-2xl bg-white px-4 py-3 text-center text-3xl font-bold tracking-[0.4em] text-slate-900"
            />
            <button type="button" disabled={code.length !== 6 || verifyCode.isPending} onClick={() => void confirmCode()} className="w-full rounded-full px-8 py-4 text-xl font-bold disabled:opacity-50" style={buttonStyle}>
              Confirmar
            </button>
            <button type="button" disabled={sendCode.isPending} onClick={() => round && void requestCode(round)} className="text-sm underline opacity-80">
              Reenviar código
            </button>
            <button type="button" onClick={playWithAnotherPhone} className="text-sm underline opacity-80">
              Usar outro telefone
            </button>
          </div>
        ) : null}

        {screen === "game" ? (
          <GameRenderer
            type={game.type}
            prizes={game.prizes}
            settings={settings}
            onPlay={handlePlay}
            onQuizFinish={handleQuizFinish}
            savedProgress={puzzleProgress}
            onSaveProgress={handlePuzzleSave}
            onFinished={(played) => {
              setResult(played);
              setScreen("result");
            }}
          />
        ) : null}

        {screen === "result" && result ? (
          <div className="flex flex-col items-center gap-5">
            <h2 className="text-4xl font-extrabold md:text-5xl">{result.prize.isLosing ? settings.texts.loseTitle : settings.texts.winTitle}</h2>
            {mediaUrl(result.prize.imageUrl) ? <img src={mediaUrl(result.prize.imageUrl) ?? ""} alt="" className="max-h-[26vh] object-contain" /> : null}
            {!result.prize.isLosing ? <p className="text-3xl font-bold">{result.prize.name}</p> : null}
            {!result.prize.isLosing && prizeCode ? (
              <div className="rounded-3xl bg-white px-8 py-5 text-slate-900 shadow-2xl">
                <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Código do prêmio</p>
                <p className="font-mono text-4xl font-extrabold tracking-widest">{prizeCode}</p>
              </div>
            ) : null}
            {!result.prize.isLosing ? <p className="max-w-md text-lg opacity-90">Tire um print desta tela e mostre o código na loja para retirar o prêmio.</p> : null}
            <button type="button" onClick={playWithAnotherPhone} className="text-base underline opacity-80">
              Jogar com outro telefone
            </button>
          </div>
        ) : null}

        {screen === "notice" && notice ? (
          <>
            <p className="max-w-md text-2xl font-bold">{notice}</p>
            {round ? (
              <button type="button" onClick={playWithAnotherPhone} className="text-base underline opacity-80">
                Jogar com outro telefone
              </button>
            ) : null}
          </>
        ) : null}
      </div>
    </GameStage>
  );
}
