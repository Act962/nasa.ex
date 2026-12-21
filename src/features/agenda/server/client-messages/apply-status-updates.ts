// "Entregue", "lida" e "falhou" do WhatsApp oficial nas mensagens ao cliente da agenda (spec 0185, RF-10).
// Roda no webhook oficial ao lado do chat e da régua de cobrança. Status nunca volta.
import "server-only";
import prisma from "@/lib/prisma";
import type { CanonicalInboundStatusUpdate } from "@/features/tracking-chat/lib/providers";

function describeMetaFailure(errorReason: string | undefined): string {
  if (!errorReason) return "A Meta recusou a mensagem";
  try {
    const parsed = JSON.parse(errorReason) as { code?: number | string; title?: string; message?: string };
    const detail = parsed.title ?? parsed.message;
    return detail ? `A Meta recusou a mensagem: ${detail}` : `A Meta recusou a mensagem (código ${parsed.code ?? "?"})`;
  } catch {
    return "A Meta recusou a mensagem";
  }
}

export async function applyAppointmentMessageStatusUpdates(
  statusUpdates: ReadonlyArray<CanonicalInboundStatusUpdate> | undefined,
): Promise<{ applied: number }> {
  const relevantUpdates = (statusUpdates ?? []).filter((update) => update.status !== "sent");
  if (relevantUpdates.length === 0) return { applied: 0 };

  const messages = await prisma.appointmentMessage.findMany({
    where: { externalMessageId: { in: relevantUpdates.map((update) => update.externalMessageId) } },
    select: { id: true, externalMessageId: true, status: true, deliveredAt: true },
  });
  if (messages.length === 0) return { applied: 0 };

  let applied = 0;
  for (const update of relevantUpdates) {
    const message = messages.find((candidate) => candidate.externalMessageId === update.externalMessageId);
    if (!message) continue;

    if (update.status === "delivered" && message.status === "SENT") {
      await prisma.appointmentMessage.update({ where: { id: message.id }, data: { status: "DELIVERED", deliveredAt: update.at } });
      message.status = "DELIVERED";
      message.deliveredAt = update.at;
      applied += 1;
    } else if (update.status === "read" && (message.status === "SENT" || message.status === "DELIVERED")) {
      // "Lida" sem "entregue" antes acontece quando a Meta reordena os webhooks.
      await prisma.appointmentMessage.update({
        where: { id: message.id },
        data: { status: "READ", readAt: update.at, deliveredAt: message.deliveredAt ?? update.at },
      });
      message.status = "READ";
      applied += 1;
    } else if (update.status === "failed" && message.status === "SENT") {
      await prisma.appointmentMessage.update({
        where: { id: message.id },
        data: { status: "FAILED", reason: describeMetaFailure(update.errorReason) },
      });
      message.status = "FAILED";
      applied += 1;
    }
  }
  return { applied };
}
