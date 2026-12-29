"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useLiveJoin, useLiveOverallRanking, useLivePlayer, useLivePlayerAction, useLiveRoom } from "../../hooks/use-play-totem";
import { BINGO_COLUMNS, BINGO_FREE_CELL } from "../../lib/bingo-card";
import { normalizeRoomCode } from "../../lib/live-room-code";
import { WORD_GAME_LEAVE_TOLERANCE_SECONDS } from "../../lib/play-settings";
import { newClientRoundId } from "../../lib/offline-queue";
import { isAccessRevoked } from "../../lib/play-request-error";
import { GameStage } from "../game-stage";
import { QuickRegistration, type QuickRegistrationPayload } from "../totem/quick-registration";
import { BingoBall, LiveRanking, useCountdown, useLiveChannel } from "./live-shared";

// Celular do jogador na partida ao vivo (spec 0205, RF-4, RF-6 a RF-11): entrar, cartela ou rodada, resultado.

type PlayerCredentials = { sessionId: string; roundId: string; playerToken: string };

const credentialsKey = (code: string) => `orbita-play-live:${code}`;

function readCredentials(code: string): PlayerCredentials | null {
  try {
    const stored = window.localStorage.getItem(credentialsKey(code));
    return stored ? (JSON.parse(stored) as PlayerCredentials) : null;
  } catch {
    return null;
  }
}

const JOIN_MESSAGES: Record<string, string> = {
  closed: "Esta partida já terminou.",
  late: "A partida já começou e não aceita novos jogadores.",
};

export function LivePlayerApp({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(normalizeRoomCode(initialCode));
  const [typedCode, setTypedCode] = useState(code);
  const [savedCredentials, setCredentials] = useState<PlayerCredentials | null>(() => (code.length === 4 ? readCredentials(code) : null));
  const room = useLiveRoom(code);
  const join = useLiveJoin();
  // Partida nova com o mesmo código: as credenciais antigas não valem mais.
  const credentials = savedCredentials && room.data && savedCredentials.sessionId === room.data.sessionId ? savedCredentials : null;

  if (code.length !== 4) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-slate-950 p-6 text-center text-white">
        <h1 className="text-3xl font-extrabold">Órbita Play</h1>
        <p className="text-lg opacity-80">Digite o código que aparece no telão</p>
        <input
          className="w-56 rounded-2xl bg-white px-4 py-4 text-center font-mono text-4xl font-extrabold uppercase tracking-[0.3em] text-slate-900"
          value={typedCode}
          maxLength={4}
          autoFocus
          onChange={(event) => setTypedCode(normalizeRoomCode(event.target.value))}
        />
        <button type="button" disabled={typedCode.length !== 4} onClick={() => setCode(typedCode)} className="rounded-full bg-white px-10 py-4 text-xl font-bold text-slate-900 disabled:opacity-40">
          Entrar
        </button>
      </div>
    );
  }

  if (room.error && !room.data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-950 p-6 text-center text-white">
        <p className="text-2xl font-bold">{room.error.message}</p>
        <button type="button" onClick={() => setCode("")} className="rounded-full bg-white px-8 py-3 font-bold text-slate-900">
          Digitar outro código
        </button>
      </div>
    );
  }
  if (!room.data) return <div className="flex min-h-dvh items-center justify-center bg-slate-950 text-xl text-white">Carregando…</div>;

  if (credentials) return <PlayerScreen credentials={credentials} />;

  const { game } = room.data;
  const handleJoin = (payload: QuickRegistrationPayload) =>
    join.mutate(
      {
        code,
        clientRoundId: newClientRoundId(),
        name: payload.name,
        phone: game.asksPhone ? payload.phone : null,
        email: payload.email,
        acceptsPrivacy: payload.acceptsPrivacy,
        acceptsContact: payload.acceptsContact,
      },
      {
        onSuccess: (result) => {
          if (result.kind === "joined") {
            const saved = { sessionId: result.sessionId, roundId: result.roundId, playerToken: result.playerToken };
            window.localStorage.setItem(credentialsKey(code), JSON.stringify(saved));
            return setCredentials(saved);
          }
          toast.error(result.kind === "invalid" ? result.message : JOIN_MESSAGES[result.kind]);
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <GameStage settings={game.settings} className="min-h-dvh w-full" isPageScroll>
      <div className="flex w-full flex-1 flex-col items-center justify-center gap-6 px-4 py-8 text-center">
        <h1 className="text-3xl font-extrabold">{game.settings.texts.title}</h1>
        {room.data.canJoin ? (
          <QuickRegistration settings={game.settings} isSubmitting={join.isPending} isPhoneHidden={!game.asksPhone} onSubmit={handleJoin} />
        ) : (
          <p className="text-xl font-semibold">{JOIN_MESSAGES.late}</p>
        )}
      </div>
    </GameStage>
  );
}

function PlayerScreen({ credentials }: { credentials: PlayerCredentials }) {
  const { data, refetch, error } = useLivePlayer(credentials);
  useLiveChannel(credentials.sessionId, () => void refetch());

  // Oscilação da internet não tira a cartela da tela: a próxima busca atualiza.
  if (error && (!data || isAccessRevoked(error))) return <div className="flex min-h-dvh items-center justify-center bg-slate-950 p-6 text-center text-xl text-white">{error.message}</div>;
  if (!data) return <div className="flex min-h-dvh items-center justify-center bg-slate-950 text-xl text-white">Carregando…</div>;
  const { game, session, me, scoreboard } = data;
  const settings = game.settings;

  return (
    <GameStage settings={settings} className="min-h-dvh w-full select-none" isPageScroll>
      <div className="flex w-full flex-1 flex-col items-center gap-4 px-3 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-5 text-center">
        <p className="text-lg font-semibold opacity-90">Olá, {me.name.split(" ")[0]}!</p>
        {session.status === "LOBBY" ? (
          <div className="mt-10 space-y-3">
            <p className="text-3xl font-extrabold">Você está na sala!</p>
            <p className="text-lg opacity-80">Fique de olho no telão: a partida já vai começar.</p>
            <p className="text-lg font-bold">{scoreboard.playerCount} {scoreboard.playerCount === 1 ? "jogador" : "jogadores"}</p>
          </div>
        ) : null}
        {session.status !== "LOBBY" && game.type === "BINGO" ? (
          <BingoPlayer credentials={credentials} session={session} me={me} markMode={settings.bingo.markMode} winRule={settings.bingo.winRule} color={settings.colors.button} onChanged={() => void refetch()} />
        ) : null}
        {session.status !== "LOBBY" && game.type === "WORD_GAME" ? (
          // Rodada nova monta os campos do zero; ao reabrir o celular no meio da rodada, voltam as respostas salvas.
          <WordPlayer key={session.roundNumber} credentials={credentials} session={session} me={me} categories={settings.wordGame.categories} rounds={settings.wordGame.rounds} ranking={scoreboard.ranking} answeredPercent={scoreboard.answeredPercent} leavePolicy={settings.wordGame.leavePolicy} color={settings.colors.button} />
        ) : null}
        {session.status === "FINISHED" ? (
          <div className="mt-4 space-y-2 rounded-3xl bg-white/95 p-5 text-slate-900">
            <p className="text-2xl font-extrabold">Partida encerrada!</p>
            {me.prizeName ? <p className="text-xl">🎉 Você ganhou: <strong>{me.prizeName}</strong></p> : me.hasWon ? <p className="text-xl">🎉 Você venceu!</p> : <p className="text-lg">Obrigado por jogar!</p>}
          </div>
        ) : null}
        {game.type === "WORD_GAME" && session.wordPhase !== "playing" ? <OverallRanking sessionId={session.id} /> : null}
      </div>
    </GameStage>
  );
}

type PlayerData = NonNullable<ReturnType<typeof useLivePlayer>["data"]>;

const WIN_RULE_LABEL = { line: "uma linha completa", corners: "os quatro cantos", full: "a cartela cheia" } as const;

function BingoPlayer({
  credentials,
  session,
  me,
  markMode,
  winRule,
  color,
  onChanged,
}: {
  credentials: PlayerCredentials;
  session: PlayerData["session"];
  me: PlayerData["me"];
  markMode: "auto" | "manual";
  winRule: keyof typeof WIN_RULE_LABEL;
  color: string;
  onChanged: () => void;
}) {
  const action = useLivePlayerAction();
  // Marcação otimista: aparece na hora; a resposta do servidor substitui.
  const [pendingMarked, setPendingMarked] = useState<number[] | null>(null);
  const marked = pendingMarked ?? me.marked;
  if (!me.card) return null;
  const drawnSet = new Set(session.drawnNumbers);
  const markedSet = new Set(marked);
  const lastNumber = session.drawnNumbers.at(-1) ?? null;

  const toggleMark = (number: number) => {
    if (markMode !== "manual" || number === BINGO_FREE_CELL) return;
    setPendingMarked(marked.includes(number) ? marked.filter((value) => value !== number) : [...marked, number]);
    action.mutate({ ...credentials, action: { type: "mark", number } }, { onSuccess: (result) => "marked" in result && setPendingMarked(result.marked) });
  };

  const claim = () =>
    action.mutate(
      { ...credentials, action: { type: "bingo" } },
      {
        onSuccess: (result) => {
          if (result.kind === "bingo") toast.success(result.draw.kind === "won" ? `BINGO! Você ganhou ${result.draw.prize.name}` : "BINGO! Você venceu!");
          if (result.kind === "not_yet") toast.error("Ainda não deu bingo. Confira a cartela!");
          if (result.kind === "wait") toast.info(`Espere ${result.seconds}s para tentar de novo.`);
          if (result.kind === "not_running") toast.info("A partida está pausada.");
          onChanged();
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-4">
      {lastNumber ? <BingoBall number={lastNumber} size="sm" color={color} /> : <p className="text-lg font-semibold">Esperando o primeiro número…</p>}
      <div className="w-full rounded-3xl bg-white p-3 text-slate-900 shadow-2xl">
        <div className="grid grid-cols-5 gap-1.5">
          {BINGO_COLUMNS.map((letter) => (
            <span key={letter} className="py-1 text-2xl font-extrabold" style={{ color }}>
              {letter}
            </span>
          ))}
          {me.card.flat().map((number, index) => {
            const isFree = number === BINGO_FREE_CELL;
            const isHit = isFree || (markMode === "auto" ? drawnSet.has(number) : markedSet.has(number));
            return (
              <button
                key={index}
                type="button"
                onClick={() => toggleMark(number)}
                className={`flex aspect-square items-center justify-center rounded-xl text-2xl font-extrabold transition active:scale-95 ${isHit ? "text-white" : "bg-slate-100"}`}
                style={isHit ? { backgroundColor: color } : undefined}
              >
                {isFree ? "★" : number}
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-sm opacity-90">Ganha quem fizer {WIN_RULE_LABEL[winRule]}.{markMode === "manual" ? " Toque nos números que saírem." : ""}</p>
      {me.hasWon ? (
        <p className="rounded-full bg-white px-6 py-3 text-xl font-extrabold text-slate-900">🎉 {me.prizeName ? `Você ganhou ${me.prizeName}!` : "Você venceu!"}</p>
      ) : session.status !== "FINISHED" ? (
        <button
          type="button"
          disabled={action.isPending || session.status !== "RUNNING"}
          onClick={claim}
          className="w-full rounded-full py-5 text-3xl font-extrabold shadow-2xl transition active:scale-95 disabled:opacity-50"
          style={{ backgroundColor: color, color: "#fff" }}
        >
          BINGO!
        </button>
      ) : null}
    </div>
  );
}

const SAVE_DEBOUNCE_MS = 800;

function WordPlayer({
  credentials,
  session,
  me,
  categories,
  rounds,
  ranking,
  answeredPercent,
  leavePolicy,
  color,
}: {
  credentials: PlayerCredentials;
  session: PlayerData["session"];
  me: PlayerData["me"];
  categories: string[];
  rounds: number;
  ranking: { position: number; name: string; score: number }[];
  answeredPercent: number | null;
  leavePolicy: "warn" | "zero";
  color: string;
}) {
  const action = useLivePlayerAction();
  const [answers, setAnswers] = useState<string[]>(() => categories.map((_category, index) => me.answers[index] ?? ""));
  const saveTimerRef = useRef<number | null>(null);
  const answersRef = useRef(answers);
  const isPlaying = session.wordPhase === "playing";
  const secondsLeft = useCountdown(isPlaying ? session.roundEndsAt : null, session.serverNow);

  const { mutate } = action;

  // Fechou (Stop! de alguém ou tempo): manda o que tinha na hora.
  const wasPlayingRef = useRef(isPlaying);
  useEffect(() => {
    if (wasPlayingRef.current && !isPlaying) mutate({ ...credentials, action: { type: "answers", answers: answersRef.current, stop: false } });
    wasPlayingRef.current = isPlaying;
  }, [mutate, credentials, isPlaying]);

  // Saiu da tela na rodada (outro app, outra aba): ao voltar, avisa o jogador e conta para a conferência no telão.
  useEffect(() => {
    if (!isPlaying) return;
    let hiddenAt: number | null = document.visibilityState === "hidden" ? Date.now() : null;
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt === null) return;
      const seconds = (Date.now() - hiddenAt) / 1000;
      hiddenAt = null;
      if (seconds < WORD_GAME_LEAVE_TOLERANCE_SECONDS) return;
      mutate({ ...credentials, action: { type: "leave", seconds } });
      toast.warning(leavePolicy === "zero" ? "Você saiu do jogo durante a rodada: seus pontos desta rodada vão zerar." : "Você saiu do jogo durante a rodada. Isso aparece no telão para o responsável.", { duration: 6000 });
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [isPlaying, mutate, credentials, leavePolicy]);

  const updateAnswer = (index: number, value: string) => {
    const next = answersRef.current.map((answer, position) => (position === index ? value : answer));
    answersRef.current = next;
    setAnswers(next);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => action.mutate({ ...credentials, action: { type: "answers", answers: answersRef.current, stop: false } }), SAVE_DEBOUNCE_MS);
  };

  const stop = () =>
    action.mutate(
      { ...credentials, action: { type: "answers", answers: answersRef.current, stop: true } },
      {
        onSuccess: (result) => {
          if (result.kind === "incomplete") toast.error("Preencha todas as categorias para pedir Stop!");
          if (result.kind === "closed") toast.info("A rodada já fechou.");
        },
      },
    );

  const isComplete = answers.every((answer) => answer.trim());

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-4">
      <p className="text-base font-semibold opacity-90">
        Rodada {Math.max(session.roundNumber, 1)} de {rounds} · {me.score} pts{me.position ? ` · ${me.position}º lugar` : ""}
      </p>
      {isPlaying ? (
        <>
          <div className="flex items-center gap-4">
            <span className="flex size-20 items-center justify-center rounded-2xl bg-white text-5xl font-extrabold text-slate-900" style={{ boxShadow: `0 0 0 5px ${color}` }}>
              {session.currentLetter}
            </span>
            <span className="text-4xl font-extrabold tabular-nums">{secondsLeft}s</span>
          </div>
          <p className="text-xs opacity-80">Não saia desta tela durante a rodada: sair para pesquisar aparece no telão.</p>
          {answeredPercent !== null ? (
            <div className="w-full space-y-1">
              <p className="text-sm font-semibold opacity-90">{answeredPercent}% das respostas de todos já preenchidas</p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/25">
                <div className="h-full rounded-full transition-all" style={{ width: `${answeredPercent}%`, backgroundColor: color }} />
              </div>
            </div>
          ) : null}
          <div className="w-full space-y-2 rounded-3xl bg-white p-4 text-left text-slate-900 shadow-2xl">
            {categories.map((category, index) => (
              <label key={category} className="block space-y-1">
                <span className="text-sm font-bold">{category}</span>
                <input
                  className="w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-lg outline-none focus:border-slate-900"
                  value={answers[index] ?? ""}
                  maxLength={40}
                  autoCapitalize="words"
                  onChange={(event) => updateAnswer(index, event.target.value)}
                  placeholder={`${session.currentLetter}…`}
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={!isComplete || action.isPending}
            onClick={stop}
            className="w-full rounded-full py-4 text-3xl font-extrabold shadow-2xl transition active:scale-95 disabled:opacity-40"
            style={{ backgroundColor: color, color: "#fff" }}
          >
            Stop!
          </button>
        </>
      ) : null}
      {session.wordPhase === "reviewing" ? <p className="mt-6 text-2xl font-bold">Stop! Conferindo as respostas no telão…</p> : null}
      {session.wordPhase === "waiting" && session.status !== "FINISHED" ? (
        <div className="mt-4 w-full space-y-4">
          {me.lastRoundPoints ? (
            <div className="rounded-3xl bg-white/95 p-4 text-left text-slate-900">
              <p className="mb-2 text-center font-bold">Seus pontos na última rodada</p>
              {categories.map((category, index) => (
                <p key={category} className="flex justify-between text-base">
                  <span>{category}</span>
                  <strong>{me.lastRoundPoints?.[index] ?? 0}</strong>
                </p>
              ))}
            </div>
          ) : (
            <p className="text-xl font-semibold">Esperando a próxima letra…</p>
          )}
          <LiveRanking ranking={ranking} title="Ranking" />
        </div>
      ) : null}
    </div>
  );
}

/** Ranking geral do jogo: soma de todas as partidas, pelo telefone de cada jogador. */
function OverallRanking({ sessionId }: { sessionId: string }) {
  const { data } = useLiveOverallRanking(sessionId);
  if (!data || data.ranking.length === 0) return null;
  return (
    <div className="w-full max-w-md">
      <LiveRanking ranking={data.ranking} title="Ranking geral do jogo" />
    </div>
  );
}
