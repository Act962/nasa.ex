import "server-only";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { realtimePublisher } from "@/lib/realtime";
import { normalizePhone } from "@/utils/format-phone";
import { newRoomCode } from "../lib/live-room-code";
import { generateBingoCard, type BingoCard } from "../lib/bingo-card";
import { rankingDisplayName } from "../lib/quiz-scoring";
import { parsePlayGameSettings } from "../lib/play-settings";
import { findOrCreatePlayLead } from "./play-quick-lead";
import { phoneHashFor, signPlayerToken } from "./play-secrets";

// Partida ao vivo do Bingo e da Adedonha (spec 0205): abrir, entrar, estado. O banco é a fonte da verdade;
// o evento do canal só avisa "mudou" e telão e celular buscam o estado de novo.

export const LIVE_STALE_MS = 12 * 60 * 60 * 1000;
/** Respostas da Adedonha ainda valem alguns segundos depois do "Stop!", para os celulares mandarem o que tinham. */
export const WORD_ANSWER_GRACE_MS = 5_000;
export const BINGO_CLAIM_COOLDOWN_MS = 5_000;

/** `leaves`: quantas vezes o jogador saiu da tela na rodada e por quanto tempo no total (só saídas acima da tolerância). */
export type WordRoundEntry = { answers: string[]; annulled: number[]; savedAt: number; points?: number[]; leaves?: { count: number; seconds: number } };

export type LivePlayerData = {
  name: string;
  card?: BingoCard;
  marked?: number[];
  lastClaimAt?: number;
  wonAt?: number;
  wordRounds?: Record<string, WordRoundEntry>;
};

export function readLiveData(raw: unknown): LivePlayerData {
  if (!raw || typeof raw !== "object") return { name: "" };
  const data = raw as Partial<LivePlayerData>;
  return { ...data, name: typeof data.name === "string" ? data.name : "" };
}

export function toLiveJson(data: LivePlayerData): Prisma.InputJsonValue {
  return data as unknown as Prisma.InputJsonValue;
}

/** Trava a jogada: `liveData` é lido e gravado inteiro, então dois pedidos ao mesmo tempo apagariam um ao outro. */
export async function lockPlayRound(tx: Prisma.TransactionClient, roundId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM play_rounds WHERE id = ${roundId} FOR UPDATE`;
}

export function liveChannelFor(sessionId: string): string {
  return `play-live-${sessionId}`;
}

/** Só avisa que mudou: nada de dado pessoal no canal público (spec 0205, seção 5). */
export async function notifyLiveChanged(sessionId: string): Promise<void> {
  await realtimePublisher.publish(liveChannelFor(sessionId), "changed", { at: Date.now() });
}

const sessionSelect = {
  id: true,
  gameId: true,
  organizationId: true,
  code: true,
  status: true,
  drawnNumbers: true,
  currentLetter: true,
  usedLetters: true,
  roundNumber: true,
  roundStartedAt: true,
  roundEndsAt: true,
  roundClosedAt: true,
  startedAt: true,
  finishedAt: true,
  updatedAt: true,
} satisfies Prisma.PlayLiveSessionSelect;

export type LiveSessionRow = Prisma.PlayLiveSessionGetPayload<{ select: typeof sessionSelect }>;

/** Partida parada há mais de 12 h é dada como encerrada na leitura (sem cron). Cronômetro vencido fecha a rodada. */
async function settleSession(session: LiveSessionRow): Promise<LiveSessionRow> {
  const now = Date.now();
  if (session.status !== "FINISHED" && now - session.updatedAt.getTime() > LIVE_STALE_MS) {
    return prisma.playLiveSession.update({ where: { id: session.id }, data: { status: "FINISHED", finishedAt: new Date() }, select: sessionSelect });
  }
  if (session.currentLetter && !session.roundClosedAt && session.roundEndsAt && session.roundEndsAt.getTime() <= now) {
    await prisma.playLiveSession.updateMany({ where: { id: session.id, roundClosedAt: null }, data: { roundClosedAt: session.roundEndsAt } });
    return { ...session, roundClosedAt: session.roundEndsAt };
  }
  return session;
}

export async function loadLiveSession(where: Prisma.PlayLiveSessionWhereInput): Promise<LiveSessionRow | null> {
  const session = await prisma.playLiveSession.findFirst({ where, orderBy: { createdAt: "desc" }, select: sessionSelect });
  return session ? settleSession(session) : null;
}

export function openSessionOfGame(gameId: string) {
  return loadLiveSession({ gameId, status: { not: "FINISHED" } });
}

export type WordPhase = "waiting" | "playing" | "reviewing";

export function wordPhaseOf(session: Pick<LiveSessionRow, "currentLetter" | "roundClosedAt">): WordPhase {
  if (!session.currentLetter) return "waiting";
  return session.roundClosedAt ? "reviewing" : "playing";
}

/** Abre uma partida nova: encerra a que estiver aberta e cria o código da sala (único entre as abertas). */
export async function openLiveSession(game: { id: string; organizationId: string }): Promise<LiveSessionRow> {
  await prisma.playLiveSession.updateMany({ where: { gameId: game.id, status: { not: "FINISHED" } }, data: { status: "FINISHED", finishedAt: new Date() } });
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await prisma.playLiveSession.create({ data: { gameId: game.id, organizationId: game.organizationId, code: newRoomCode() }, select: sessionSelect });
    } catch (createError) {
      const isCodeTaken = createError instanceof Prisma.PrismaClientKnownRequestError && createError.code === "P2002";
      if (!isCodeTaken) throw createError;
    }
  }
  throw new Error("Não foi possível gerar o código da sala");
}

export type JoinInput = {
  clientRoundId: string;
  name: string;
  phone: string | null;
  email: string | null;
  acceptsPrivacy: boolean;
  acceptsContact: boolean;
};

export type JoinOutcome =
  | { kind: "joined"; roundId: string; playerToken: string }
  | { kind: "closed" }
  | { kind: "late" }
  | { kind: "invalid"; message: string };

/** Entrada pelo celular (RF-4): mesmo telefone na mesma partida volta para a mesma cartela (RF-11). */
export async function joinLiveSession(session: LiveSessionRow, input: JoinInput): Promise<JoinOutcome> {
  if (session.status === "FINISHED") return { kind: "closed" };
  const game = await prisma.playGame.findUniqueOrThrow({
    where: { id: session.gameId },
    select: { id: true, type: true, organizationId: true, registrationMode: true, leadTrackingId: true, leadStatusId: true, settings: true, isActive: true },
  });
  if (!game.isActive) return { kind: "closed" };

  const byClientId = await prisma.playRound.findUnique({ where: { clientRoundId: input.clientRoundId }, select: { id: true, liveSessionId: true } });
  if (byClientId?.liveSessionId === session.id) return { kind: "joined", roundId: byClientId.id, playerToken: signPlayerToken(byClientId.id) };

  const isQuick = game.registrationMode === "QUICK";
  const phoneDigits = normalizePhone(input.phone ?? "");
  if (isQuick && (phoneDigits.length < 10 || !input.acceptsPrivacy)) return { kind: "invalid", message: "Informe o telefone e aceite a política de privacidade." };
  const phoneHash = phoneHashFor(session.id, phoneDigits);
  if (phoneHash) {
    const previous = await prisma.playRound.findFirst({ where: { liveSessionId: session.id, phoneHash }, select: { id: true } });
    if (previous) return { kind: "joined", roundId: previous.id, playerToken: signPlayerToken(previous.id) };
  }

  const settings = parsePlayGameSettings(game.settings);
  const allowLateJoin = game.type === "BINGO" ? settings.bingo.allowLateJoin : settings.wordGame.allowLateJoin;
  if (session.status !== "LOBBY" && !allowLateJoin) return { kind: "late" };

  let leadId: string | null = null;
  if (isQuick && game.leadTrackingId && input.phone) {
    const lead = await findOrCreatePlayLead({
      organizationId: game.organizationId,
      trackingId: game.leadTrackingId,
      statusId: game.leadStatusId,
      player: { name: input.name, phone: input.phone, email: input.email },
    });
    leadId = lead?.leadId ?? null;
  }

  const liveData: LivePlayerData = { name: input.name, ...(game.type === "BINGO" ? { card: generateBingoCard(), marked: [] } : { wordRounds: {} }) };
  const round = await prisma.playRound.create({
    data: {
      gameId: game.id,
      organizationId: game.organizationId,
      liveSessionId: session.id,
      clientRoundId: input.clientRoundId,
      leadId,
      phoneHash,
      privacyAcceptedAt: input.acceptsPrivacy ? new Date() : null,
      contactConsent: input.acceptsContact,
      score: game.type === "WORD_GAME" ? 0 : null,
      durationMs: game.type === "WORD_GAME" ? 0 : null,
      liveData: toLiveJson(liveData),
    },
    select: { id: true },
  });
  await prisma.playLiveSession.update({ where: { id: session.id }, data: { updatedAt: new Date() } });
  void notifyLiveChanged(session.id);
  return { kind: "joined", roundId: round.id, playerToken: signPlayerToken(round.id) };
}

/** Vencedores e ranking para o telão: nome abreviado (LGPD), nunca telefone. */
export async function liveScoreboard(session: LiveSessionRow, wordCategoriesCount = 0) {
  const players = await prisma.playRound.findMany({
    where: { liveSessionId: session.id },
    orderBy: [{ score: "desc" }, { durationMs: "asc" }, { createdAt: "asc" }],
    take: 500,
    select: { id: true, score: true, durationMs: true, liveData: true, createdAt: true, prize: { select: { name: true, isLosing: true } } },
  });
  const entries = players.map((player) => {
    const data = readLiveData(player.liveData);
    return {
      id: player.id,
      name: rankingDisplayName(data.name),
      score: player.score ?? 0,
      joinedAt: player.createdAt.getTime(),
      wonAt: data.wonAt ?? null,
      prizeName: player.prize && !player.prize.isLosing ? player.prize.name : null,
    };
  });
  const winners = entries.filter((entry) => entry.wonAt !== null).sort((left, right) => (left.wonAt ?? 0) - (right.wonAt ?? 0));
  return {
    playerCount: entries.length,
    answeredPercent: wordAnsweredPercent(session, players, wordCategoriesCount),
    recentPlayers: [...entries].sort((left, right) => right.joinedAt - left.joinedAt).slice(0, 12).map((entry) => entry.name),
    ranking: entries.slice(0, 10).map((entry, index) => ({ position: index + 1, name: entry.name, score: entry.score })),
    winners: winners.map((entry) => ({ id: entry.id, name: entry.name, prizeName: entry.prizeName })),
  };
}

/** Adedonha: quanto de todas as respostas da rodada já foi preenchido (todos os jogadores × categorias). */
function wordAnsweredPercent(session: LiveSessionRow, players: { liveData: unknown }[], categoriesCount: number): number | null {
  if (!session.currentLetter || categoriesCount <= 0 || players.length === 0) return null;
  const roundKey = String(session.roundNumber);
  const filled = players.reduce((total, player) => {
    const answers = readLiveData(player.liveData).wordRounds?.[roundKey]?.answers ?? [];
    return total + answers.slice(0, categoriesCount).filter((answer) => answer.trim()).length;
  }, 0);
  return Math.round((filled / (players.length * categoriesCount)) * 100);
}

/** Estado público da partida: o que o telão e qualquer celular da sala podem ver. */
export function publicLiveState(session: LiveSessionRow) {
  return {
    id: session.id,
    code: session.code,
    status: session.status,
    drawnNumbers: session.drawnNumbers,
    currentLetter: session.currentLetter,
    roundNumber: session.roundNumber,
    roundEndsAt: session.roundEndsAt?.toISOString() ?? null,
    wordPhase: wordPhaseOf(session),
    serverNow: new Date().toISOString(),
  };
}
