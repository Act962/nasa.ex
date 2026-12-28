import "server-only";
import { startOfTodayBrt } from "./draw-prize";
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
  online?: { accessTokenHash: string; ipHash: string };
  clientRoundId: string;
  responseJson: string | null;
  quick?: QuickRegistration | null;
  tracking?: TrackingParams;
}): Promise<RegisterOutcome> {
  // Fila offline reenviando o mesmo cadastro: devolve a jogada que já existe (caso de borda).
  const existing = await prisma.playRound.findUnique({
    where: { clientRoundId: params.clientRoundId },
    select: { id: true, gameId: true, lead: { select: { name: true } } },
  });
  if (existing && existing.gameId === params.game.id) {
    if (params.online) await prisma.playRound.update({ where: { id: existing.id }, data: { accessTokenHash: params.online.accessTokenHash } });
    return { kind: "registered", roundId: existing.id, playerName: existing.lead?.name ?? null };
  }

  const isQuick = params.game.registrationMode === "QUICK";
  const phoneDigits = isQuick ? normalizePhone(params.quick?.phone ?? "") : readPhoneDigits(params.responseJson);
  const phoneHash = phoneHashFor(params.game.id, phoneDigits);
  if (await hasReachedPlayLimit(params.game, phoneHash)) return { kind: "already_played" };

  // Quebra-cabeça (spec 0209): o mesmo telefone, no mesmo dia e no mesmo canal, continua a montagem salva.
  if (params.game.type === "PUZZLE" && phoneHash) {
    const unfinished = await prisma.playRound.findFirst({
      where: {
        gameId: params.game.id,
        channel: params.online ? "ONLINE" : "TOTEM",
        phoneHash,
        status: "REGISTERED",
        puzzleSavedAt: { not: null },
        createdAt: { gte: startOfTodayBrt() },
      },
      orderBy: { puzzleSavedAt: "desc" },
      select: { id: true, puzzleProgress: true, lead: { select: { name: true } } },
    });
    if (unfinished) {
      await prisma.playRound.update({
        where: { id: unfinished.id },
        data: params.online ? { accessTokenHash: params.online.accessTokenHash, ipHash: params.online.ipHash } : { deviceId: params.deviceId },
      });
      return { kind: "registered", roundId: unfinished.id, playerName: unfinished.lead?.name ?? null, puzzleProgress: unfinished.puzzleProgress };
    }
  }

  // Link aberto: o mesmo telefone cadastrando de novo na mesma hora reaproveita a jogada pendente,
  // para não multiplicar códigos de confirmação para um número (spec 0207, RS-3).
  if (params.online && phoneHash) {
    const pending = await prisma.playRound.findFirst({
      where: { gameId: params.game.id, channel: "ONLINE", phoneHash, status: "REGISTERED", createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
      orderBy: { createdAt: "desc" },
      select: { id: true, lead: { select: { name: true } } },
    });
    if (pending) {
      await prisma.playRound.update({ where: { id: pending.id }, data: { accessTokenHash: params.online.accessTokenHash, ipHash: params.online.ipHash } });
      return { kind: "registered", roundId: pending.id, playerName: pending.lead?.name ?? null };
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
    playerName = submitted.lead?.name ?? null;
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
