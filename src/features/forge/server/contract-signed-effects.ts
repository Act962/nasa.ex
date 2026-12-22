// Efeitos depois de gravar uma assinatura (spec 0189, RF-11 e RF-12): rodam após o commit e nunca desfazem a assinatura.
import "server-only";

import { resend } from "@/lib/email/resend";
import { sendLinkToLead } from "@/features/tracking-executions/lib/send-link-to-lead";
import { reactContractSignedEmail } from "@/features/forge/emails/contract-signed-email";

const EFFECT_TIMEOUT_MS = 8_000;

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${label}_timeout`)), EFFECT_TIMEOUT_MS)),
  ]);
}

const isEmailAddress = (value: string | null | undefined): value is string =>
  !!value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export async function sendSignedCopyEmail(params: {
  to: string | null | undefined;
  signerName: string;
  organizationName: string;
  contractNumber: number;
  contractTitle: string | null;
  signedAt: Date;
  contentSha256: string;
  documentUrl: string;
}): Promise<void> {
  if (!isEmailAddress(params.to)) {
    console.info("[forge/sign] copia_sem_email", { contractNumber: params.contractNumber });
    return;
  }
  const contractLabel = params.contractTitle ?? `Contrato nº ${params.contractNumber}`;
  const signedAtLabel = params.signedAt.toLocaleString("pt-BR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });
  try {
    const result = await withTimeout(
      resend.emails.send({
        from: process.env.RESEND_FROM_EMAIL ?? "noreply@nasaagents.com",
        to: params.to.trim(),
        subject: `Cópia do documento assinado: ${contractLabel}`,
        react: reactContractSignedEmail({
          signerName: params.signerName,
          organizationName: params.organizationName,
          contractLabel,
          signedAtLabel,
          contentSha256: params.contentSha256,
          documentUrl: params.documentUrl,
        }),
      }),
      "email",
    );
    if (result.error) throw new Error(result.error.message ?? "resend_failed");
  } catch (error) {
    console.error("[forge/sign] copia_email_falhou", { contractNumber: params.contractNumber, error });
  }
}

export async function sendSignedWhatsAppNotice(params: {
  leadId: string;
  trackingId: string;
  contractNumber: number;
  hasEmailCopy: boolean;
}): Promise<void> {
  const copyLine = params.hasEmailCopy ? " Enviamos uma cópia para o seu e-mail." : "";
  const body =
    `Recebemos a sua assinatura do contrato nº ${params.contractNumber}.${copyLine} ` +
    "Vamos dar continuidade ao seu atendimento por aqui.";
  try {
    await withTimeout(sendLinkToLead({ leadId: params.leadId, trackingId: params.trackingId, body }), "whatsapp");
  } catch (error) {
    // Ex.: janela de 24h fechada no WhatsApp oficial, lead sem conversa ou sem saldo de Stars.
    console.warn("[forge/sign] aviso_whatsapp_nao_enviado", {
      leadId: params.leadId,
      reason: error instanceof Error ? error.message : String(error),
    });
  }
}
