"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { CheckCircle2Icon, LogOutIcon, SettingsIcon, SparklesIcon, UsersIcon, XCircleIcon } from "lucide-react";
import { useCheckWordAnswers, useLiveCommand, useLiveOverallRanking, useLiveTelao } from "../../hooks/use-play-totem";
import { BINGO_MAX_NUMBER, bingoLetterFor } from "../../lib/bingo-card";
import { GameStage } from "../game-stage";
import { LivePinDialog } from "./live-pin-dialog";
import { BingoBall, LiveRanking, useCountdown, useLiveChannel } from "./live-shared";

// Telão da partida ao vivo (spec 0205, RF-3, RF-5 a RF-10): QR da sala, sorteio, letra, ranking. Comandos atrás da senha.

type Command = "open" | "start" | "pause" | "resume" | "continue" | "draw_number" | "draw_letter" | "close_round" | "confirm_round" | "finish";

type WordVerdict = { answer: string; isValid: boolean; reason: string };

const CHECK_MESSAGES: Record<string, string> = {
  no_answers: "Ninguém respondeu esta categoria.",
  no_stars: "Saldo de Stars insuficiente para conferir com o Astro.",
  ai_error: "O Astro não conseguiu responder agora. Tente de novo.",
  not_reviewing: "A rodada não está em conferência.",
};

const COMMAND_MESSAGES: Record<string, string> = {
  not_running: "A partida não está rodando.",
  all_drawn: "Todos os números já saíram.",
  round_open: "Feche a rodada antes de sortear outra letra.",
  no_rounds_left: "Todas as rodadas já foram jogadas.",
  too_soon: "Espere alguns segundos: os celulares ainda estão enviando as respostas.",
  not_reviewing: "Não há rodada para confirmar.",
  no_session: "Abra uma partida primeiro.",
  inactive: "Jogo pausado no painel.",
};

const unlockStorageKey = (gameId: string) => `orbita-play-live-admin:${gameId}`;

export function LiveTelao({ gameId, deviceToken }: { gameId: string; deviceToken: string }) {
  const [unlockToken, setUnlockToken] = useState<string | null>(() => (typeof window === "undefined" ? null : window.sessionStorage.getItem(unlockStorageKey(gameId))));
  const [isPinOpen, setIsPinOpen] = useState(false);
  const { data, refetch } = useLiveTelao(gameId, deviceToken, unlockToken);
  const command = useLiveCommand();
  const checkAnswers = useCheckWordAnswers();
  useLiveChannel(data?.session?.id, () => void refetch());

  if (!data) return <div className="flex h-dvh items-center justify-center bg-slate-950 text-2xl text-white">Carregando…</div>;
  const { game, session, scoreboard, review, isAdmin, isReviewReady } = data;
  const settings = game.settings;
  const isBingo = game.type === "BINGO";
  const joinUrl = session && typeof window !== "undefined" ? `${window.location.origin}/jogar/${session.code}` : "";
  const allowLateJoin = isBingo ? settings.bingo.allowLateJoin : settings.wordGame.allowLateJoin;

  const run = (name: Command) =>
    unlockToken &&
    command.mutate(
      { gameId, deviceToken, unlockToken, action: { command: name } },
      {
        onSuccess: (result) => {
          if (result.kind in COMMAND_MESSAGES) toast.info(COMMAND_MESSAGES[result.kind]);
          void refetch();
        },
        onError: (error) => toast.error(error.message),
      },
    );

  const annul = (playerRoundId: string, categoryIndex: number, isAnnulled: boolean) =>
    unlockToken &&
    command.mutate(
      { gameId, deviceToken, unlockToken, action: { command: "annul", playerRoundId, categoryIndex, isAnnulled } },
      { onSuccess: () => void refetch(), onError: (error) => toast.error(error.message) },
    );

  const checkCategory = (categoryIndex: number, onVerdicts: (verdicts: WordVerdict[]) => void) =>
    unlockToken &&
    checkAnswers.mutate(
      { gameId, deviceToken, unlockToken, categoryIndex },
      {
        onSuccess: (result) => {
          if (result.kind === "checked") onVerdicts(result.verdicts);
          else toast.error(CHECK_MESSAGES[result.kind] ?? (result.kind === "no_ai" ? result.message : "Não foi possível conferir agora."));
        },
        onError: (error) => toast.error(error.message),
      },
    );

  const handleUnlocked = (token: string) => {
    window.sessionStorage.setItem(unlockStorageKey(gameId), token);
    setUnlockToken(token);
    setIsPinOpen(false);
  };

  const status = session?.status ?? null;
  const isOpen = status !== null && status !== "FINISHED";
  const lastNumber = session?.drawnNumbers.at(-1) ?? null;
  const latestWinner = scoreboard?.winners.at(-1) ?? null;

  return (
    <GameStage settings={settings} className="h-dvh w-full select-none">
      <button type="button" onClick={() => {
          if (!isAdmin) return setIsPinOpen(true);
          window.sessionStorage.removeItem(unlockStorageKey(gameId));
          setUnlockToken(null);
        }} className="absolute left-3 top-3 z-20 rounded-full p-2 opacity-40 transition hover:opacity-90" aria-label="Comandar a partida">
        <SettingsIcon className="size-6" />
      </button>
      {isPinOpen ? <LivePinDialog gameId={gameId} deviceToken={deviceToken} onUnlocked={handleUnlocked} onClose={() => setIsPinOpen(false)} /> : null}

      <div className="flex w-full flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-6 pb-28 pt-2 text-center">
        <h1 className="text-[min(7cqmin,64px)] font-extrabold leading-tight">{settings.texts.title}</h1>

        {!isOpen ? (
          <div className="space-y-4">
            {status === "FINISHED" ? <FinishedSummary isBingo={isBingo} scoreboard={scoreboard} sessionId={session?.id} /> : <p className="text-2xl font-semibold opacity-80">Aguardando o responsável abrir a partida.</p>}
            {!isAdmin ? (
              <button type="button" onClick={() => setIsPinOpen(true)} className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-5 py-2 text-base font-semibold backdrop-blur transition hover:bg-white/20">
                <SettingsIcon className="size-4" /> Sou o responsável
              </button>
            ) : null}
          </div>
        ) : null}

        {session && status === "LOBBY" ? (
          <div className="flex flex-col items-center gap-5 md:flex-row md:gap-10">
            <div className="rounded-3xl bg-white p-5 shadow-2xl">
              <QRCodeSVG value={joinUrl} size={260} className="size-[min(36cqmin,300px)]" />
            </div>
            <div className="space-y-3">
              <p className="text-xl font-semibold opacity-90">Aponte a câmera do celular ou acesse</p>
              <p className="text-2xl font-bold">{joinUrl.replace(/^https?:\/\//, "").replace(/\/[A-Z0-9]{4}$/, "")}</p>
              <p className="text-lg opacity-80">e digite o código</p>
              <p className="font-mono text-[min(11cqmin,96px)] font-extrabold tracking-[0.2em]">{session.code}</p>
              <PlayerCount count={scoreboard?.playerCount ?? 0} names={scoreboard?.recentPlayers ?? []} />
            </div>
          </div>
        ) : null}

        {session && isOpen && status !== "LOBBY" && isBingo ? (
          <div className="flex w-full max-w-5xl flex-col items-center gap-6">
            {status === "PAUSED" && latestWinner ? (
              <div className="rounded-3xl bg-white/95 px-8 py-6 text-slate-900 shadow-2xl">
                <p className="text-5xl font-extrabold">BINGO!</p>
                <p className="mt-2 text-2xl font-bold">{latestWinner.name}</p>
                {latestWinner.prizeName ? <p className="text-xl">ganhou {latestWinner.prizeName}</p> : null}
              </div>
            ) : lastNumber ? (
              <BingoBall number={lastNumber} color={settings.colors.button} />
            ) : (
              <p className="text-3xl font-bold opacity-80">Prontos? O primeiro número vem aí!</p>
            )}
            {status === "PAUSED" && !latestWinner ? <p className="text-2xl font-bold">Partida pausada</p> : null}
            <BingoBoard drawn={session.drawnNumbers} color={settings.colors.button} />
            <PlayerCount count={scoreboard?.playerCount ?? 0} names={[]} />
          </div>
        ) : null}

        {session && isOpen && status !== "LOBBY" && !isBingo ? (
          <WordGameStage
            session={session}
            rounds={settings.wordGame.rounds}
            categories={settings.wordGame.categories}
            color={settings.colors.button}
            ranking={scoreboard?.ranking ?? []}
            review={review}
            isAdmin={isAdmin}
            isReviewReady={isReviewReady}
            onAnnul={annul}
            answeredPercent={scoreboard?.answeredPercent ?? null}
            onCheckCategory={checkCategory}
            checkingCategory={checkAnswers.isPending ? (checkAnswers.variables?.categoryIndex ?? null) : null}
          />
        ) : null}

        {session && isOpen && status !== "LOBBY" && allowLateJoin ? (
          <div className="absolute bottom-24 left-4 hidden items-center gap-3 rounded-2xl bg-white p-3 text-slate-900 shadow-xl md:flex">
            <QRCodeSVG value={joinUrl} size={88} />
            <div className="text-left">
              <p className="text-xs font-semibold">Ainda dá para entrar</p>
              <p className="font-mono text-2xl font-extrabold tracking-widest">{session.code}</p>
            </div>
          </div>
        ) : null}
      </div>

      {isAdmin ? (
        <AdminBar isBingo={isBingo} status={status} wordPhase={session?.wordPhase ?? null} isBusy={command.isPending} onCommand={run} isReviewReady={isReviewReady} />
      ) : null}
    </GameStage>
  );
}

function PlayerCount({ count, names }: { count: number; names: string[] }) {
  return (
    <div className="space-y-2">
      <p className="flex items-center justify-center gap-2 text-2xl font-bold">
        <UsersIcon className="size-7" /> {count} {count === 1 ? "jogador" : "jogadores"}
      </p>
      {names.length > 0 ? <p className="max-w-xl text-lg opacity-80">{names.join(" · ")}</p> : null}
    </div>
  );
}

function BingoBoard({ drawn, color }: { drawn: number[]; color: string }) {
  const drawnSet = new Set(drawn);
  return (
    <div className="grid w-full max-w-4xl grid-cols-[auto_repeat(15,minmax(0,1fr))] gap-1 rounded-3xl bg-black/30 p-3 backdrop-blur">
      {[0, 1, 2, 3, 4].map((columnIndex) => (
        <div key={columnIndex} className="contents">
          <span className="flex w-8 items-center justify-center text-xl font-extrabold">{bingoLetterFor(columnIndex * 15 + 1)}</span>
          {Array.from({ length: 15 }, (_unused, offset) => columnIndex * 15 + offset + 1).map((number) => (
            <span
              key={number}
              className={`flex aspect-square items-center justify-center rounded-full text-[min(2.2cqmin,18px)] font-bold transition ${drawnSet.has(number) ? "text-white" : "bg-white/10 opacity-50"}`}
              style={drawnSet.has(number) ? { backgroundColor: color } : undefined}
            >
              {number}
            </span>
          ))}
        </div>
      ))}
      <span className="col-span-full pt-1 text-center text-sm opacity-80">
        {drawn.length} de {BINGO_MAX_NUMBER} números sorteados
      </span>
    </div>
  );
}

type TelaoData = NonNullable<ReturnType<typeof useLiveTelao>["data"]>;

function WordGameStage({
  session,
  rounds,
  categories,
  color,
  ranking,
  review,
  isAdmin,
  isReviewReady,
  onAnnul,
  answeredPercent,
  onCheckCategory,
  checkingCategory,
}: {
  session: NonNullable<TelaoData["session"]>;
  rounds: number;
  categories: string[];
  color: string;
  ranking: { position: number; name: string; score: number }[];
  review: TelaoData["review"];
  isAdmin: boolean;
  isReviewReady: boolean;
  onAnnul: (playerRoundId: string, categoryIndex: number, isAnnulled: boolean) => void;
  answeredPercent: number | null;
  onCheckCategory: (categoryIndex: number, onVerdicts: (verdicts: WordVerdict[]) => void) => void;
  checkingCategory: number | null;
}) {
  const secondsLeft = useCountdown(session.wordPhase === "playing" ? session.roundEndsAt : null, session.serverNow);
  return (
    <div className="flex w-full max-w-6xl flex-col items-center gap-6">
      <p className="text-2xl font-bold opacity-90">
        Rodada {Math.max(session.roundNumber, 1)} de {rounds}
      </p>
      {session.wordPhase === "playing" ? (
        <div className="flex flex-col items-center gap-4">
          <div className="flex size-[min(36cqmin,260px)] items-center justify-center rounded-[2rem] bg-white text-[min(26cqmin,190px)] font-extrabold leading-none text-slate-900 shadow-2xl" style={{ boxShadow: `0 0 0 10px ${color}` }}>
            {session.currentLetter}
          </div>
          <p className="text-5xl font-extrabold tabular-nums">{secondsLeft}s</p>
          <p className="max-w-3xl text-xl opacity-90">{categories.join(" · ")}</p>
          {answeredPercent !== null ? <p className="text-xl font-semibold opacity-90">{answeredPercent}% das respostas já preenchidas</p> : null}
        </div>
      ) : null}
      {session.wordPhase === "reviewing" ? (
        isAdmin && review ? (
          <ReviewBoard key={`${session.roundNumber}`} review={review} onAnnul={onAnnul} onCheckCategory={onCheckCategory} checkingCategory={checkingCategory} />
        ) : (
          <p className="text-3xl font-bold">Stop! Letra {session.currentLetter}. {isReviewReady ? "Conferindo as respostas…" : "Recebendo as respostas…"}</p>
        )
      ) : null}
      {session.wordPhase === "waiting" ? (
        <>
          <p className="text-3xl font-bold">{session.roundNumber === 0 ? "Prontos? A primeira letra vem aí!" : "Próxima letra vem aí!"}</p>
          <LiveRanking ranking={ranking} title="Ranking" />
        </>
      ) : null}
    </div>
  );
}

function ReviewBoard({
  review,
  onAnnul,
  onCheckCategory,
  checkingCategory,
}: {
  review: NonNullable<TelaoData["review"]>;
  onAnnul: (playerRoundId: string, categoryIndex: number, isAnnulled: boolean) => void;
  onCheckCategory: (categoryIndex: number, onVerdicts: (verdicts: WordVerdict[]) => void) => void;
  checkingCategory: number | null;
}) {
  const [verdictsByCategory, setVerdictsByCategory] = useState<Record<number, Map<string, WordVerdict>>>({});
  const verdictOf = (categoryIndex: number, answer: string) => verdictsByCategory[categoryIndex]?.get(answer.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR"));
  const check = (categoryIndex: number) =>
    onCheckCategory(categoryIndex, (verdicts) =>
      setVerdictsByCategory((current) => ({ ...current, [categoryIndex]: new Map(verdicts.map((verdict) => [verdict.answer.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR"), verdict])) })),
    );
  return (
    <div className="grid max-h-[55cqh] w-full gap-3 overflow-y-auto rounded-3xl bg-white/95 p-4 text-left text-slate-900 shadow-2xl md:grid-cols-3">
      <p className="col-span-full text-center text-lg font-bold">Letra {review.letter}: toque numa resposta para anular (vale 0). O Astro só sugere; quem decide é você.</p>
      {review.categories.map((category, categoryIndex) => (
        <div key={category.category} className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold">{category.category}</p>
            <button
              type="button"
              disabled={checkingCategory !== null || category.answers.every((answer) => !answer.answer)}
              onClick={() => check(categoryIndex)}
              className="flex shrink-0 items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40"
            >
              <SparklesIcon className="size-3.5" /> {checkingCategory === categoryIndex ? "Conferindo…" : "Conferir com o Astro"}
            </button>
          </div>
          {category.answers.map((answer) => {
            const verdict = answer.answer ? verdictOf(categoryIndex, answer.answer) : undefined;
            return (
              <button
                key={answer.playerRoundId}
                type="button"
                disabled={!answer.answer}
                onClick={() => onAnnul(answer.playerRoundId, categoryIndex, !answer.isAnnulled)}
                title={verdict?.reason}
                className={`w-full rounded-lg px-2 py-1 text-left text-sm ${answer.isAnnulled ? "bg-red-100 line-through" : verdict && !verdict.isValid ? "bg-amber-100 ring-1 ring-amber-400" : "bg-slate-100"} disabled:opacity-40`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1">
                    {verdict ? verdict.isValid ? <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" /> : <XCircleIcon className="size-3.5 shrink-0 text-amber-600" /> : null}
                    <span className="truncate">{answer.answer || "—"}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-slate-500">
                    {answer.leaves ? (
                      <span className="flex items-center gap-0.5 rounded-full bg-orange-100 px-1.5 py-0.5 font-semibold text-orange-700" title="Saiu da tela do jogo durante a rodada">
                        <LogOutIcon className="size-3" /> saiu {answer.leaves.count}× · {answer.leaves.seconds}s
                      </span>
                    ) : null}
                    {answer.name.split(" ")[0]}
                  </span>
                </span>
                {verdict && !verdict.isValid ? <span className="mt-0.5 block text-xs text-amber-700 no-underline">Astro: {verdict.reason}</span> : null}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function TelaoOverallRanking({ sessionId }: { sessionId: string }) {
  const { data } = useLiveOverallRanking(sessionId);
  return data ? <LiveRanking ranking={data.ranking} title="Ranking geral do jogo" /> : null;
}

function FinishedSummary({ isBingo, scoreboard, sessionId }: { isBingo: boolean; scoreboard: TelaoData["scoreboard"]; sessionId?: string }) {
  if (!scoreboard) return null;
  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-3xl font-extrabold">Partida encerrada!</p>
      {scoreboard.winners.length > 0 ? (
        <div className="space-y-1 text-2xl">
          {scoreboard.winners.map((winner) => (
            <p key={winner.id}>
              🏆 <strong>{winner.name}</strong>
              {winner.prizeName ? ` · ${winner.prizeName}` : ""}
            </p>
          ))}
        </div>
      ) : null}
      {!isBingo ? <LiveRanking ranking={scoreboard.ranking} title="Ranking final" /> : null}
      {!isBingo && sessionId ? <TelaoOverallRanking sessionId={sessionId} /> : null}
    </div>
  );
}

function AdminBar({
  isBingo,
  status,
  wordPhase,
  isBusy,
  isReviewReady,
  onCommand,
}: {
  isBingo: boolean;
  status: "LOBBY" | "RUNNING" | "PAUSED" | "FINISHED" | null;
  wordPhase: "waiting" | "playing" | "reviewing" | null;
  isBusy: boolean;
  isReviewReady: boolean;
  onCommand: (command: Command) => void;
}) {
  const buttons: { command: Command; label: string; isMain?: boolean }[] = [];
  if (status === null || status === "FINISHED") buttons.push({ command: "open", label: "Abrir partida", isMain: true });
  if (status === "LOBBY") buttons.push({ command: "start", label: "Começar", isMain: true });
  if (status === "RUNNING" && isBingo) buttons.push({ command: "draw_number", label: "Sortear número", isMain: true }, { command: "pause", label: "Pausar" });
  if (status === "RUNNING" && !isBingo) {
    if (wordPhase === "waiting") buttons.push({ command: "draw_letter", label: "Sortear letra", isMain: true });
    if (wordPhase === "playing") buttons.push({ command: "close_round", label: "Stop! (fechar rodada)", isMain: true });
    if (wordPhase === "reviewing") buttons.push({ command: "confirm_round", label: isReviewReady ? "Confirmar pontos" : "Recebendo respostas…", isMain: true });
  }
  if (status === "PAUSED") buttons.push({ command: "continue", label: "Continuar", isMain: true });
  if (status && status !== "FINISHED") buttons.push({ command: "finish", label: "Encerrar" });

  return (
    <div className="absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-center justify-center gap-3 bg-black/60 p-4 backdrop-blur">
      {buttons.map((button) => (
        <button
          key={button.command}
          type="button"
          disabled={isBusy || (button.command === "confirm_round" && !isReviewReady)}
          onClick={() => {
            if (button.command === "finish" && !window.confirm("Encerrar a partida?")) return;
            onCommand(button.command);
          }}
          className={`rounded-full px-6 py-3 text-lg font-bold shadow-lg transition active:scale-95 disabled:opacity-50 ${button.isMain ? "bg-white text-slate-900" : "bg-white/15 text-white"}`}
        >
          {button.label}
        </button>
      ))}
    </div>
  );
}
