import "server-only";
import { call } from "@orpc/server";
import type { z } from "zod";
import type { trackingParamsSchema } from "@/lib/tracking/tracking-params";
import prisma from "@/lib/prisma";
import { normalizePhone } from "@/utils/format-phone";
import { submitResponse } from "@/app/router/form/public/submut-response";
import { phoneHashFor } from "./play-secrets";
import { hasReachedPlayLimit } from "./draw-prize";
import { findOrCreatePlayLead, type QuickPlayer } from "./play-quick-lead";

// Cadastro do visitante: reaproveita o envio público do formulário, que já cria o lead no funil
// e grava o aceite da LGPD (spec 0204, "Reaproveitado"). A jogada nasce aqui, como REGISTERED.

type TrackingParams = z.infer<typeof trackingParamsSchema>;

export type RegisterOutcome =
  | { kind: "registered"; roundId: string; playerName: string | null; puzzleProgress?: unknown }
  | { kind: "already_played" }
  | { kind: "form_unavailable" };

function readPhoneDigits(responseJson: string | null): string {
  if (!responseJson) return "";
  try {
    const parsed = JSON.parse(responseJson) as Record<string, unknown>;
    return typeof parsed.user_phone === "string" ? normalizePhone(parsed.user_phone) : "";
  } catch {
    return "";
  }
}

function readFormPlayerName(responseJson: string | null): string | null {
  if (!responseJson) return null;
  try {
    const parsed = JSON.parse(responseJson) as Record<string, unknown>;
    return typeof parsed.user_name === "string" && parsed.user_name.trim() ? parsed.user_name.trim() : null;
  } catch {
    return null;
  }
}

const ONLINE_SEND_WINDOW_MS = 60 * 60 * 1000;

/**
 * Outro navegador assume a jogada aberta daquele telefone (spec 0207, RS-1): a confirmação do navegador anterior
 * não vale para ele. A contagem de envios fica (RS-3) e só zera depois de uma hora.
 */
async function takeOverOnlineRound(roundId: string, online: { accessTokenHash: string; ipHash: string }): Promise<void> {
  await prisma.playRound.update({
    where: { id: roundId },
    data: { accessTokenHash: online.accessTokenHash, ipHash: online.ipHash, phoneVerifiedAt: null, otpHash: null, otpExpiresAt: null },
  });
  await prisma.playRound.updateMany({ where: { id: roundId, otpSentAt: { lt: new Date(Date.now() - ONLINE_SEND_WINDOW_MS) } }, data: { otpSendCount: 0 } });
}

/** `acceptsImage`: uso de imagem, só no Foto Totem (spec 0206). */
export type QuickRegistration = QuickPlayer & { acceptsPrivacy: boolean; acceptsContact: boolean; acceptsImage?: boolean };

export async function registerPlayer(params: {
  headers: Headers;
  game: {
    id: string;
    organizationId: string;
    formId: string | null;
    registrationMode: "NONE" | "QUICK" | "FORM";
    leadTrackingId: string | null;
    leadStatusId: string | null;
    playLimit: "ONCE" | "DAILY" | "UNLIMITED";
    type?: string;
  };
  /** Totem: aparelho vinculado. Link aberto (spec 0207): sem aparelho, com segredo da jogada e hash do IP. */
  deviceId: string | null;
  online?: { accessTokenHash: string; ipHash: string; requirePhoneCode?: boolean };
  clientRoundId: string;
  responseJson: string | null;
  quick?: QuickRegistration | null;
  tracking?: TrackingParams;
}): Promise<RegisterOutcome> {
  // Link aberto: devolve o nome digitado, nunca o do cadastro, que pode ser de outra pessoa com aquele telefone.
  const typedName = params.quick?.name ?? readFormPlayerName(params.responseJson);
  // Fila offline reenviando o mesmo cadastro: devolve a jogada que já existe (caso de borda).
  const existing = await prisma.playRound.findUnique({
    where: { clientRoundId: params.clientRoundId },
    select: { id: true, gameId: true, lead: { select: { name: true } } },
  });
  if (existing && existing.gameId === params.game.id) {
    if (params.online) await takeOverOnlineRound(existing.id, params.online);
    return { kind: "registered", roundId: existing.id, playerName: params.online ? typedName : (existing.lead?.name ?? null) };
  }

  const isQuick = params.game.registrationMode === "QUICK";
  const phoneDigits = isQuick ? normalizePhone(params.quick?.phone ?? "") : readPhoneDigits(params.responseJson);
  const phoneHash = phoneHashFor(params.game.id, phoneDigits);
  if (await hasReachedPlayLimit(params.game, phoneHash)) return { kind: "already_played" };

  // Quebra-cabeça (spec 0209): o mesmo telefone, no mesmo canal e em qualquer dia, continua a montagem salva.
  // No link online, só com o código do WhatsApp: sem ele, quem soubesse o telefone pegaria a montagem de outra pessoa.
  const canResumeByPhone = !params.online || params.online.requirePhoneCode === true;
  if (params.game.type === "PUZZLE" && phoneHash && canResumeByPhone) {
    const unfinished = await prisma.playRound.findFirst({
      where: {
        gameId: params.game.id,
        channel: params.online ? "ONLINE" : "TOTEM",
        phoneHash,
        status: "REGISTERED",
        puzzleSavedAt: { not: null },
      },
      orderBy: { puzzleSavedAt: "desc" },
      select: { id: true, puzzleProgress: true, lead: { select: { name: true } } },
    });
    if (unfinished) {
      if (params.online) await takeOverOnlineRound(unfinished.id, params.online);
      else await prisma.playRound.update({ where: { id: unfinished.id }, data: { deviceId: params.deviceId } });
      return { kind: "registered", roundId: unfinished.id, playerName: params.online ? typedName : (unfinished.lead?.name ?? null), puzzleProgress: unfinished.puzzleProgress };
    }
  }

  // Link aberto: o mesmo telefone cadastrando de novo na mesma hora reaproveita a jogada pendente,
  // para não multiplicar códigos de confirmação para um número (spec 0207, RS-3).
  if (params.online && phoneHash) {
    const pending = await prisma.playRound.findFirst({
      where: { gameId: params.game.id, channel: "ONLINE", phoneHash, status: "REGISTERED", createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    if (pending) {
      await takeOverOnlineRound(pending.id, params.online);
      return { kind: "registered", roundId: pending.id, playerName: typedName };
    }
  }

  let leadId: string | null = null;
  let playerName: string | null = null;
  let consent = { privacyAcceptedAt: null as Date | null, contactConsent: false, imageConsent: false };
  if (isQuick) {
    const quick = params.quick;
    if (!quick || !quick.acceptsPrivacy || !params.game.leadTrackingId) return { kind: "form_unavailable" };
    const lead = await findOrCreatePlayLead({
      organizationId: params.game.organizationId,
      trackingId: params.game.leadTrackingId,
      statusId: params.game.leadStatusId,
      player: { name: quick.name, phone: quick.phone, email: quick.email },
    });
    if (!lead) return { kind: "form_unavailable" };
    leadId = lead.leadId;
    playerName = quick.name;
    consent = { privacyAcceptedAt: new Date(), contactConsent: quick.acceptsContact, imageConsent: quick.acceptsImage ?? false };
  } else if (params.game.registrationMode === "FORM" && params.game.formId) {
    if (!params.responseJson) return { kind: "form_unavailable" };
    const form = await prisma.form.findFirst({ where: { id: params.game.formId, published: true }, select: { id: true } });
    if (!form) return { kind: "form_unavailable" };
    const submitted = await call(submitResponse, { id: form.id, response: params.responseJson, tracking: params.tracking }, { context: { headers: params.headers } });
    leadId = submitted.lead?.id ?? null;
    playerName = params.online ? typedName : (submitted.lead?.name ?? null);
  }

  const round = await prisma.playRound.create({
    data: {
      gameId: params.game.id,
      organizationId: params.game.organizationId,
      deviceId: params.deviceId,
      clientRoundId: params.clientRoundId,
      leadId,
      phoneHash,
      ...consent,
      ...(params.online ? { channel: "ONLINE" as const, accessTokenHash: params.online.accessTokenHash, ipHash: params.online.ipHash } : {}),
    },
    select: { id: true },
  });
  return { kind: "registered", roundId: round.id, playerName };
}
