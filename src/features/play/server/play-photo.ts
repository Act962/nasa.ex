import "server-only";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { NasaPlannerPostSource, NasaPlannerPostStatus } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";
import { S3 } from "@/lib/s3-client";
import { getPublicMediaUrl } from "@/lib/r2-url";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { sendOrganizationWhatsAppTemplate } from "@/features/tracking-chat/lib/providers/send-org-document";
import { recordOutboundChatMessage } from "@/features/tracking-chat/lib/record-outbound-chat-message";
import { ensureDefaultPlanner } from "@/features/nasa-planner/server/cross-org";
import { findDefaultInstagramAccountId } from "@/features/nasa-planner/server/publishing/instagram-channels";
import { createPostsForInstagramAccounts } from "@/features/nasa-planner/server/publish-group";
import { submitPostForApproval } from "@/features/nasa-planner/server/approval";
import { normalizeWhatsappPhoneBr } from "@/utils/format-phone";
import { fillPlayPhotoVariables, parsePlayGameSettings } from "../lib/play-settings";
import { initialScreenStatus } from "./photo-slideshow";

// Foto Totem (spec 0206): guarda a foto, manda pelo WhatsApp (com aceite) e cria o post na fila de aprovação
// do Planner (com aceite de imagem). Nunca publica no Instagram sozinho.

/** Pasta das fotos de pessoas: a regra de validade de 90 dias do R2 vale só para ela (seção 5). */
export const PLAY_PHOTO_PREFIX = "play-photos/";
/** Cópia do post do Planner fica fora da pasta que expira: o post não perde a imagem antes da aprovação. */
const PLANNER_PHOTO_PREFIX = "play-planner/";
export const PLAY_PHOTO_MAX_BYTES = 4 * 1024 * 1024;
export const PLAY_PHOTO_RETENTION_DAYS = 90;

export function playPhotoPagePath(roundId: string): string {
  return `/foto/${roundId}`;
}

export function decodePhotoDataUrl(dataUrl: string): Buffer | null {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  const buffer = Buffer.from(match[1], "base64");
  // Assinatura do JPEG (FF D8 FF): não aceita outro tipo de arquivo disfarçado.
  const isJpeg = buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  return isJpeg && buffer.length <= PLAY_PHOTO_MAX_BYTES ? buffer : null;
}

async function putJpeg(key: string, body: Buffer): Promise<void> {
  await S3.send(new PutObjectCommand({ Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES!, Key: key, Body: body, ContentType: "image/jpeg" }));
}

export type SavePhotoOutcome = { kind: "saved"; photoPagePath: string } | { kind: "already_saved"; photoPagePath: string };

/** Fila offline reenviando a mesma foto: devolve a que já existe, sem segunda foto nem segundo post (CA-6). */
export async function savePlayPhoto(round: { id: string; organizationId: string; photoKey: string | null }, photo: Buffer): Promise<SavePhotoOutcome> {
  if (round.photoKey) return { kind: "already_saved", photoPagePath: playPhotoPagePath(round.id) };
  const key = `${PLAY_PHOTO_PREFIX}${round.organizationId}/${round.id}.jpg`;
  await putJpeg(key, photo);
  // Junto com a foto: o telão busca a cada poucos segundos e pularia a que ainda não tem situação.
  const screenStatus = await initialScreenStatus(round.id);
  const claimed = await prisma.playRound.updateMany({ where: { id: round.id, photoKey: null }, data: { photoKey: key, screenStatus, status: "PLAYED", playedAt: new Date() } });
  if (claimed.count === 0) return { kind: "already_saved", photoPagePath: playPhotoPagePath(round.id) };
  // Envios depois do commit, sem segurar a tela do totem (regra 18).
  void deliverPlayPhoto(round.id, photo).catch((deliveryError: unknown) => console.error("[orbita-play] entrega da foto falhou", deliveryError));
  return { kind: "saved", photoPagePath: playPhotoPagePath(round.id) };
}

async function deliverPlayPhoto(roundId: string, photo: Buffer): Promise<void> {
  await sendPlayPhotoWhatsApp(roundId).catch((whatsappError: unknown) => console.error("[orbita-play] foto pelo WhatsApp falhou", whatsappError));
  await createPlannerPhotoPost(roundId, photo).catch((plannerError: unknown) => console.error("[orbita-play] post da foto no Planner falhou", plannerError));
}

const SEND_FAILURE_TEXT: Record<string, string> = {
  invalid_phone: "Telefone inválido.",
  template_requires_official_number: "O número do funil não é da API oficial.",
};

/** WhatsApp só com o aceite de contato e pelo número oficial do funil (CA-4, Regras da Meta). */
export async function sendPlayPhotoWhatsApp(roundId: string): Promise<void> {
  const round = await prisma.playRound.findUnique({
    where: { id: roundId },
    select: {
      id: true,
      contactConsent: true,
      whatsappSentAt: true,
      photoKey: true,
      lead: { select: { name: true, phone: true } },
      game: { select: { name: true, settings: true, leadTrackingId: true, organizationId: true, organization: { select: { name: true } } } },
    },
  });
  if (!round?.lead || !round.photoKey || !round.contactConsent || round.whatsappSentAt) return;
  const whatsapp = parsePlayGameSettings(round.game.settings).photo.whatsapp;
  if (!whatsapp.isEnabled) return;

  const phone = normalizeWhatsappPhoneBr(round.lead.phone);
  const photoLink = `${resolvePublicOrigin()}${playPhotoPagePath(round.id)}`;
  let failure: string | null = null;
  if (!phone) failure = "Lead sem telefone válido.";
  else if (!round.game.leadTrackingId) failure = "Jogo sem funil escolhido.";
  else if (!whatsapp.templateName || !whatsapp.templateLanguage) failure = "Nenhum modelo escolhido para a foto.";
  else {
    const values = { nome: round.lead.name, jogo: round.game.name, empresa: round.game.organization.name, foto: photoLink };
    const sent = await sendOrganizationWhatsAppTemplate({
      organizationId: round.game.organizationId,
      phone,
      templateName: whatsapp.templateName,
      languageCode: whatsapp.templateLanguage,
      bodyParameters: whatsapp.templateParams.map((token) => fillPlayPhotoVariables(token, values)),
      senderTrackingId: round.game.leadTrackingId,
      // Modelo com imagem no cabeçalho recebe a foto; sem imagem, o link vai no texto ({{foto}}) (CA-5).
      headerImageUrl: whatsapp.hasImageHeader ? await getPublicMediaUrl(round.photoKey) : undefined,
    });
    if (sent.isSent) {
      await prisma.playRound.update({ where: { id: round.id }, data: { whatsappSentAt: new Date(), whatsappError: null } });
      await recordOutboundChatMessage({
        trackingId: sent.trackingId,
        phone,
        contactName: round.lead.name,
        externalMessageId: sent.externalMessageId,
        body: `Foto do ${round.game.name} enviada: ${photoLink}`,
        senderName: "Órbita Play",
        metadata: { source: "orbita-play", roundId: round.id },
        createLeadWithOrigin: null,
        shouldReopenFinished: false,
      }).catch((chatError: unknown) => console.warn("[orbita-play] foto enviada, mas não gravada no chat", chatError));
    } else failure = SEND_FAILURE_TEXT[sent.reason] ?? sent.reason;
  }
  if (failure) await prisma.playRound.update({ where: { id: round.id }, data: { whatsappError: failure.slice(0, 300) } });
}

/** Post no Planner, direto na fila de aprovação: só com o aceite de imagem e com o Instagram ligado no jogo (CA-2, CA-3). */
export async function createPlannerPhotoPost(roundId: string, photo: Buffer): Promise<void> {
  const round = await prisma.playRound.findUnique({
    where: { id: roundId },
    select: {
      id: true,
      organizationId: true,
      imageConsent: true,
      plannerPostId: true,
      lead: { select: { name: true } },
      game: { select: { name: true, settings: true, createdById: true, organization: { select: { name: true } } } },
    },
  });
  if (!round || !round.imageConsent || round.plannerPostId) return;
  const instagram = parsePlayGameSettings(round.game.settings).photo.instagram;
  if (!instagram.isEnabled) return;
  // Quem criou o jogo pode ter saído da empresa: o post fica no nome do dono, para não sumir sem aviso.
  const authorId =
    round.game.createdById ??
    (await prisma.member.findFirst({ where: { organizationId: round.organizationId, role: "owner" }, orderBy: { createdAt: "asc" }, select: { userId: true } }))?.userId;
  if (!authorId) return console.warn("[orbita-play] foto sem autor para o post do Planner", round.id);

  const plannerKey = `${PLANNER_PHOTO_PREFIX}${round.organizationId}/${round.id}.jpg`;
  await putJpeg(plannerKey, photo);
  const plannerId = await ensureDefaultPlanner(round.organizationId);
  const instagramAccountId = await findDefaultInstagramAccountId(round.organizationId);
  const caption = fillPlayPhotoVariables(instagram.caption, { nome: round.lead?.name ?? "", jogo: round.game.name, empresa: round.game.organization.name, foto: "" });
  const [post] = await createPostsForInstagramAccounts(
    {
      organizationId: round.organizationId,
      plannerId,
      createdById: authorId,
      type: instagram.format,
      status: NasaPlannerPostStatus.DRAFT,
      title: `Foto Totem · ${round.game.name}`,
      caption,
      thumbnail: await getPublicMediaUrl(plannerKey),
      targetNetworks: ["INSTAGRAM"],
      source: NasaPlannerPostSource.WEB,
      sourceActorLabel: "Órbita Play",
    },
    instagramAccountId ? [instagramAccountId] : [],
  );
  const claimed = await prisma.playRound.updateMany({ where: { id: round.id, plannerPostId: null }, data: { plannerPostId: post.id } });
  if (claimed.count === 0) return;
  await submitPostForApproval({ postId: post.id, actorId: authorId, note: "Foto tirada no Foto Totem. Confira antes de aprovar." });
}

/** Página pública da foto (QR): só a foto daquela jogada, e só enquanto não expirou (seção 5). */
export async function loadPublicPlayPhoto(roundId: string): Promise<{ imageUrl: string; gameName: string } | null> {
  const round = await prisma.playRound.findUnique({ where: { id: roundId }, select: { photoKey: true, playedAt: true, game: { select: { name: true } } } });
  if (!round?.photoKey || !round.playedAt) return null;
  const ageDays = (Date.now() - round.playedAt.getTime()) / (24 * 60 * 60 * 1000);
  if (ageDays > PLAY_PHOTO_RETENTION_DAYS) return null;
  return { imageUrl: await getPublicMediaUrl(round.photoKey), gameName: round.game.name };
}
