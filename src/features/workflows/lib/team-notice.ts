import "server-only";
import prisma from "@/lib/prisma";
import { resend } from "@/lib/email/resend";
import { createNotification, type NotifType } from "@/features/admin/lib/notification-service";
import type { Severity } from "@/features/alerts/lib/severity";
import { loadMemberPhones } from "@/features/attendance-flows/server/entry-contact";
import { resolveOutboundProvider } from "@/features/tracking-chat/lib/providers";
import { sendTeamNoticeWhatsApp } from "./team-notice-whatsapp";

// Aviso a membros da equipe: sino e push sempre; WhatsApp e e-mail por opção (agenda, spec 0167; proposta, spec 0175).

const EMAIL_FROM = "Nasaex <noreply@notifications.nasaex.com>";

export interface TeamNoticeParams {
  organizationId: string;
  recipientIds: string[];
  type: NotifType;
  appKey: string;
  title: string;
  body: string;
  /** Caminho dentro do app; o WhatsApp e o e-mail levam o endereço completo. */
  actionUrl: string;
  metadata: Record<string, unknown>;
  severity: Severity;
  /** Número do funil que envia; `null` = sem WhatsApp. */
  whatsApp: {
    trackingId: string;
    chargeDescription: string;
    /** Telefones do cliente: um membro com o mesmo número nunca recebe o aviso interno (spec 0168). */
    blockedPhones: ReadonlySet<string>;
  } | null;
  byEmail: boolean;
  logTag: string;
}

/** Best-effort: cada canal falha sozinho e nada aqui lança. Chamar depois de gravar, fora de transação (regra 18). */
export async function sendTeamNotice(params: TeamNoticeParams): Promise<void> {
  if (params.recipientIds.length === 0) return;
  const { organizationId, whatsApp } = params;
  const link = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}${params.actionUrl}`;

  const users = await prisma.user.findMany({ where: { id: { in: params.recipientIds } }, select: { id: true, email: true } });
  const phonesByUser = whatsApp
    ? await loadMemberPhones({ organizationId, userIds: params.recipientIds })
    : new Map<string, string[]>();
  const resolved = whatsApp
    ? await resolveOutboundProvider(whatsApp.trackingId).catch((error: unknown) => {
        console.warn(`[${params.logTag}] número para o WhatsApp indisponível`, error);
        return null;
      })
    : null;

  const notifyUser = async (user: (typeof users)[number]) => {
    await createNotification({
      userId: user.id,
      organizationId,
      type: params.type,
      title: params.title,
      body: params.body,
      appKey: params.appKey,
      actionUrl: params.actionUrl,
      metadata: params.metadata,
      severity: params.severity,
      skipWhatsApp: true,
    }).catch((error: unknown) => console.warn(`[${params.logTag}] aviso no sino falhou`, error));

    const memberPhone = phonesByUser.get(user.id)?.[0];
    if (whatsApp && resolved && memberPhone && !whatsApp.blockedPhones.has(memberPhone)) {
      await sendTeamNoticeWhatsApp({
        resolved,
        trackingId: whatsApp.trackingId,
        organizationId,
        phone: memberPhone,
        text: `*${params.title}*\n\n${params.body}\n\nAbrir: ${link}`,
        chargeDescription: whatsApp.chargeDescription,
      });
    }

    if (params.byEmail && user.email) {
      // O Resend devolve `error` em vez de lançar.
      const sent = await resend.emails
        .send({ from: EMAIL_FROM, to: user.email, subject: params.title, text: `${params.body}\n\nAbrir: ${link}` })
        .catch((error: unknown) => ({ error }));
      if (sent.error) console.warn(`[${params.logTag}] aviso por e-mail falhou`, sent.error);
    }
  };
  // Em paralelo: a página pública espera os avisos antes de responder ao cliente.
  await Promise.allSettled(users.map(notifyUser));
}
