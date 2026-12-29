import "server-only";
import prisma from "@/lib/prisma";
import { addLeadNoteRecord } from "@/features/leads/server/lead-commands";
import { applyTagsByAi } from "@/features/tracking-chat-ai/lib/apply-tags-by-ai";

// Resultado do jogo no lead: nota e tag "Órbita Play" (spec 0204, RF-13).

const PLAY_TAG = { name: "Órbita Play", slug: "orbita-play", color: "#7c3aed" };

async function ensurePlayTagId(organizationId: string): Promise<string> {
  const existing = await prisma.tag.findFirst({ where: { organizationId, trackingId: null, slug: PLAY_TAG.slug }, select: { id: true, archivedAt: true } });
  if (existing) {
    if (existing.archivedAt) await prisma.tag.update({ where: { id: existing.id }, data: { archivedAt: null, archivedById: null } });
    return existing.id;
  }
  const created = await prisma.tag.create({ data: { ...PLAY_TAG, organizationId, trackingId: null }, select: { id: true } });
  return created.id;
}

export async function recordPlayResultOnLead(params: {
  leadId: string;
  organizationId: string;
  actorUserId: string | null;
  gameName: string;
  prize: { name: string; isLosing: boolean };
}) {
  const tagId = await ensurePlayTagId(params.organizationId);
  await applyTagsByAi({ leadId: params.leadId, tagIds: [tagId] });
  if (!params.actorUserId) return;
  const actor = await prisma.user.findUnique({ where: { id: params.actorUserId }, select: { id: true, name: true, email: true, image: true } });
  if (!actor) return;
  const notes = params.prize.isLosing
    ? `Órbita Play: jogou "${params.gameName}" e não ganhou prêmio.`
    : `Órbita Play: ganhou "${params.prize.name}" no jogo "${params.gameName}".`;
  await addLeadNoteRecord({ actor, via: "Órbita Play", leadId: params.leadId, notes });
}
