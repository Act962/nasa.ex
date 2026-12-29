import "server-only";
import prisma from "@/lib/prisma";
import { resend } from "@/lib/email/resend";
import { sendOrganizationWhatsAppTemplate } from "@/features/tracking-chat/lib/providers/send-org-document";
import { recordOutboundChatMessage } from "@/features/tracking-chat/lib/record-outbound-chat-message";
import { normalizeWhatsappPhoneBr } from "@/utils/format-phone";
import { fillPlayNoticeVariables, parsePlayGameSettings } from "../lib/play-settings";

// Aviso ao ganhar (spec 0204, RF-18 a RF-20). Roda depois do commit do sorteio e nunca desfaz a jogada:
// o resultado de cada canal fica gravado na jogada para a aba Jogadas.

const EMAIL_FROM = process.env.RESEND_FROM_EMAIL ?? "noreply@nasaex.com";
const CHAT_SENDER_NAME = "Órbita Play";

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function toEmailHtml(body: string): string {
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#0f172a">${escapeHtml(body).replace(/\n/g, "<br>")}</div>`;
}

const SEND_FAILURE_TEXT: Record<string, string> = {
  invalid_phone: "Telefone inválido.",
  template_requires_official_number: "O número do funil não é da API oficial.",
};

export async function sendPlayPrizeNotices(roundId: string): Promise<void> {
  const round = await prisma.playRound.findUnique({
    where: { id: roundId },
    select: {
      id: true,
      contactConsent: true,
      prizeCode: true,
      whatsappSentAt: true,
      emailSentAt: true,
      prize: { select: { name: true, isLosing: true } },
      lead: { select: { id: true, name: true, phone: true, email: true } },
      game: { select: { name: true, settings: true, leadTrackingId: true, registrationMode: true, organizationId: true, organization: { select: { name: true } } } },
    },
  });
  // Só prêmio de verdade, só cadastro rápido e só com o aceite de contato (CA-13, CA-14, Regras da Meta).
  if (!round?.lead || !round.prize || round.prize.isLosing || !round.contactConsent || round.game.registrationMode !== "QUICK") return;

  const settings = parsePlayGameSettings(round.game.settings);
  const values = { nome: round.lead.name, premio: round.prize.name, jogo: round.game.name, empresa: round.game.organization.name, codigo: round.prizeCode ?? "" };
  const whatsapp = settings.notices.whatsapp;
  const email = settings.notices.email;

  if (whatsapp.isEnabled && !round.whatsappSentAt) {
    const phone = normalizeWhatsappPhoneBr(round.lead.phone);
    let failure: string | null = null;
    if (!phone) failure = "Lead sem telefone válido.";
    else if (!round.game.leadTrackingId) failure = "Jogo sem funil escolhido.";
    else if (!whatsapp.templateName || !whatsapp.templateLanguage) failure = "Nenhum modelo escolhido no jogo.";
    else {
      const bodyParameters = whatsapp.templateParams.map((token) => fillPlayNoticeVariables(token, values));
      const sent = await sendOrganizationWhatsAppTemplate({
        organizationId: round.game.organizationId,
        phone,
        templateName: whatsapp.templateName,
        languageCode: whatsapp.templateLanguage,
        bodyParameters,
        senderTrackingId: round.game.leadTrackingId,
      });
      if (sent.isSent) {
        await prisma.playRound.update({ where: { id: round.id }, data: { whatsappSentAt: new Date(), whatsappError: null } });
        await recordOutboundChatMessage({
          trackingId: sent.trackingId,
          phone,
          contactName: round.lead.name,
          externalMessageId: sent.externalMessageId,
          body: `Modelo "${whatsapp.templateName}" enviado: ${round.lead.name} ganhou ${round.prize.name} no jogo ${round.game.name}.`,
          senderName: CHAT_SENDER_NAME,
          metadata: { source: "orbita-play", roundId: round.id },
          createLeadWithOrigin: null,
          shouldReopenFinished: false,
        }).catch((chatError: unknown) => console.warn("[orbita-play] aviso enviado, mas não gravado no chat", chatError));
      } else failure = SEND_FAILURE_TEXT[sent.reason] ?? sent.reason;
    }
    if (failure) await prisma.playRound.update({ where: { id: round.id }, data: { whatsappError: failure.slice(0, 300) } });
  }

  if (email.isEnabled && !round.emailSentAt) {
    if (!round.lead.email) {
      await prisma.playRound.update({ where: { id: round.id }, data: { emailError: "Jogador sem e-mail." } });
    } else {
      try {
        const result = await resend.emails.send({
          from: EMAIL_FROM,
          to: round.lead.email,
          subject: fillPlayNoticeVariables(email.subject, values),
          html: toEmailHtml(fillPlayNoticeVariables(email.body, values)),
        });
        if (result.error) throw new Error(result.error.message);
        await prisma.playRound.update({ where: { id: round.id }, data: { emailSentAt: new Date(), emailError: null } });
      } catch (emailError) {
        const message = emailError instanceof Error ? emailError.message : "Falha no envio do e-mail.";
        await prisma.playRound.update({ where: { id: round.id }, data: { emailError: message.slice(0, 300) } });
      }
    }
  }
}
