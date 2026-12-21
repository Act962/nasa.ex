// "Entregue", "lida" e "falhou" do WhatsApp oficial nos lembretes personalizados (spec 0188, D-7). Status nunca volta.
import "server-only";
import prisma from "@/lib/prisma";
import type { CanonicalInboundStatusUpdate } from "@/features/tracking-chat/lib/providers";

function describeMetaFailure(errorReason: string | undefined): string {
  if (!errorReason) return "A Meta recusou a mensagem";
  try {
    const parsed = JSON.parse(errorReason) as {
      code?: number | string;
      title?: string;
      message?: string;
    };
    const detail = parsed.title ?? parsed.message;
    return detail
      ? `A Meta recusou a mensagem: ${detail}`
      : `A Meta recusou a mensagem (código ${parsed.code ?? "?"})`;
  } catch {
    return "A Meta recusou a mensagem";
  }
}

export async function applyReminderOccurrenceStatusUpdates(
  statusUpdates: ReadonlyArray<CanonicalInboundStatusUpdate> | undefined,
): Promise<{ applied: number }> {
  const relevantUpdates = (statusUpdates ?? []).filter(
    (update) => update.status !== "sent",
  );
  if (relevantUpdates.length === 0) return { applied: 0 };

  const occurrences = await prisma.reminderOccurrence.findMany({
    where: {
      externalMessageId: {
        in: relevantUpdates.map((update) => update.externalMessageId),
      },
    },
    select: {
      id: true,
      externalMessageId: true,
      status: true,
      deliveredAt: true,
    },
  });
  if (occurrences.length === 0) return { applied: 0 };

  let applied = 0;
  for (const update of relevantUpdates) {
    const occurrence = occurrences.find(
      (candidate) => candidate.externalMessageId === update.externalMessageId,
    );
    if (!occurrence) continue;

    if (update.status === "delivered" && occurrence.status === "SENT") {
      await prisma.reminderOccurrence.update({
        where: { id: occurrence.id },
        data: { status: "DELIVERED", deliveredAt: update.at },
      });
      occurrence.status = "DELIVERED";
      occurrence.deliveredAt = update.at;
      applied += 1;
    } else if (
      update.status === "read" &&
      (occurrence.status === "SENT" || occurrence.status === "DELIVERED")
    ) {
      await prisma.reminderOccurrence.update({
        where: { id: occurrence.id },
        data: {
          status: "READ",
          readAt: update.at,
          deliveredAt: occurrence.deliveredAt ?? update.at,
        },
      });
      occurrence.status = "READ";
      applied += 1;
    } else if (update.status === "failed" && occurrence.status === "SENT") {
      await prisma.reminderOccurrence.update({
        where: { id: occurrence.id },
        data: {
          status: "FAILED",
          reason: describeMetaFailure(update.errorReason),
        },
      });
      occurrence.status = "FAILED";
      applied += 1;
    }
  }
  return { applied };
}
