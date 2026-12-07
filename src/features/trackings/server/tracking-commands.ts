import "server-only";
import { ORPCError } from "@orpc/server";
import { Decimal } from "@prisma/client/runtime/client";
import prisma from "@/lib/prisma";
import { slugify } from "@/lib/utils";
import type { ParticipantRole } from "@/generated/prisma/enums";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { applyDefaultAgentPresets } from "@/features/workflows/lib/agent-presets/apply-default-presets";
import { createReceivableFromWonLead } from "@/features/payment/server/entries/create-receivable-from-won-lead";
import { awardPoints } from "@/app/router/space-point/utils";
import { trackLeadEvent } from "@/lib/lead-journey/track";

// Funis, colunas, participantes, encerrar/excluir lead e etiquetas: usados pela tela e pelo MCP (spec 0166, D-1).
// Quem chama confere permissão e empresa; aqui ficam só a escrita e os efeitos.

export interface TrackingActor {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

/** Usuário da sessão (rotas oRPC) no formato do ator. */
export const toTrackingActor = (user: { id: string; name: string; email: string }): TrackingActor => ({
  id: user.id,
  name: user.name,
  email: user.email,
  image: (user as { image?: string | null }).image ?? null,
});

interface ActorContext {
  actor: TrackingActor;
  /** Nome da IA externa: entra no histórico de atividades. */
  via?: string;
}

const withVia = (label: string, via?: string) => (via ? `${label} (via ${via})` : label);
const viaMetadata = (via?: string) => (via ? { via } : {});

function logTrackingActivity(
  { actor, via }: ActorContext,
  entry: { organizationId: string; action: string; label: string; resource: string; resourceId: string; subAppSlug?: string; metadata?: Record<string, unknown> },
) {
  return logActivity({
    organizationId: entry.organizationId,
    userId: actor.id,
    userName: actor.name,
    userEmail: actor.email,
    userImage: actor.image,
    appSlug: "tracking",
    subAppSlug: entry.subAppSlug,
    featureKey: entry.action,
    action: entry.action,
    actionLabel: withVia(entry.label, via),
    resource: entry.resource,
    resourceId: entry.resourceId,
    metadata: { ...entry.metadata, ...viaMetadata(via) },
  });
}

const DEFAULT_COLUMNS = [
  { name: "Início", color: "#FF0000" },
  { name: "Em andamento", color: "#FFA500" },
  { name: "Fim", color: "#00FF00" },
];

const DEFAULT_REASONS = [
  { name: "Atendimento", type: "WIN" as const },
  { name: "Produto flexível", type: "WIN" as const },
  { name: "Preço acessível", type: "WIN" as const },
  { name: "Atendimento ruim", type: "LOSS" as const },
  { name: "Produto não atendeu", type: "LOSS" as const },
  { name: "Não atendeu", type: "LOSS" as const },
];

/** Funil novo já sai com 3 colunas, motivos de ganho/perda, IA e os fluxos-padrão desligados. */
export async function createTrackingRecord(context: ActorContext & { organizationId: string; name: string; description?: string }) {
  const { actor, organizationId, name, description } = context;
  const tracking = await prisma.tracking.create({
    data: {
      name,
      description,
      organizationId,
      participants: { create: { userId: actor.id, role: "OWNER" } },
      status: { createMany: { data: DEFAULT_COLUMNS.map((column, index) => ({ ...column, order: new Decimal(index) })) } },
      winLossReasons: { createMany: { data: DEFAULT_REASONS } },
      aiSettings: {
        create: {
          assistantName: "John",
          prompt: `Você é a assistente de IA da ${name}`,
          finishSentence: "Quando o cliente quiser conversar com um consultou ou atendente humano",
        },
      },
    },
    select: { id: true, name: true },
  });

  await logTrackingActivity(context, {
    organizationId,
    action: "lead_tracking_create",
    label: `Criou o tracking "${tracking.name}"`,
    resource: tracking.name,
    resourceId: tracking.id,
  });
  await chargeStarsByAction(organizationId, "lead_tracking_create", { userId: actor.id, description: `Criou tracking "${tracking.name}"`, appSlug: "tracking" });

  // Best-effort: um preset com problema não desfaz o funil criado.
  await applyDefaultAgentPresets({ prisma, organizationId, trackingId: tracking.id, userId: actor.id });
  return tracking;
}

export type TrackingUpdateData = Partial<{
  name: string;
  description: string;
  cardBorderColor: string | null;
  cardBackgroundImage: string | null;
  cardBackgroundBlur: number;
  cardBackgroundOpacity: number;
  kanbanCardBackgroundColor: string | null;
  kanbanCardBorderColor: string | null;
  kanbanCardBackgroundOpacity: number;
  kanbanColumnBackgroundColor: string | null;
  kanbanColumnBorderColor: string | null;
  kanbanColumnBackgroundOpacity: number;
  kanbanBackgroundColor: string | null;
  kanbanBackgroundImage: string | null;
  kanbanBackgroundBlur: number;
  kanbanBackgroundOpacity: number;
}>;

export async function updateTrackingRecord(context: ActorContext & { organizationId: string; trackingId: string; data: TrackingUpdateData }) {
  const definedData = Object.fromEntries(Object.entries(context.data).filter(([, value]) => value !== undefined));
  const tracking = await prisma.tracking.update({
    where: { id: context.trackingId, organizationId: context.organizationId },
    data: definedData,
    select: { id: true, name: true, description: true },
  });
  await logTrackingActivity(context, {
    organizationId: context.organizationId,
    action: "tracking.updated",
    label: `Atualizou o tracking "${tracking.name}"`,
    resource: tracking.name,
    resourceId: tracking.id,
  });
  return tracking;
}

/** Arquiva: some da tela e é apagado de vez depois de 30 dias (cron delete-archived-trackings). */
export async function archiveTrackingRecord(
  context: ActorContext & { organizationId: string; trackingId: string; metadata?: Record<string, unknown> },
) {
  const tracking = await prisma.tracking.update({
    where: { id: context.trackingId, organizationId: context.organizationId },
    data: { isArchived: true, archivedAt: new Date() },
    select: { id: true, name: true },
  });
  await logTrackingActivity(context, {
    organizationId: context.organizationId,
    action: "tracking.archived",
    label: `Arquivou o tracking "${tracking.name}"`,
    resource: tracking.name,
    resourceId: tracking.id,
    metadata: context.metadata,
  });
  return tracking;
}

export async function addTrackingParticipantsRecord(
  context: ActorContext & { organizationId: string; trackingId: string; userIds: string[]; role: ParticipantRole },
) {
  const members = await prisma.member.findMany({
    where: { organizationId: context.organizationId, userId: { in: context.userIds } },
    select: { userId: true, user: { select: { name: true } } },
  });
  await prisma.trackingParticipant.createMany({
    data: members.map((member) => ({ trackingId: context.trackingId, userId: member.userId, role: context.role })),
    skipDuplicates: true,
  });
  if (members.length > 0) {
    const tracking = await prisma.tracking.findUnique({ where: { id: context.trackingId }, select: { name: true } });
    const names = members.map((member) => member.user.name).join(", ");
    await logTrackingActivity(context, {
      organizationId: context.organizationId,
      subAppSlug: "tracking-participants",
      action: "tracking.participant.added",
      label: `Vinculou ${names} ao tracking "${tracking?.name ?? context.trackingId}" (${context.role})`,
      resource: names,
      resourceId: context.trackingId,
      metadata: { trackingId: context.trackingId, userIds: members.map((member) => member.userId), role: context.role },
    });
  }
  return members.map((member) => ({ userId: member.userId, name: member.user.name }));
}

/** O último dono não sai: o funil ficaria sem ninguém que o gerencie. */
export async function assertNotLastTrackingOwner(trackingId: string, role: ParticipantRole) {
  if (role !== "OWNER") return;
  const ownerCount = await prisma.trackingParticipant.count({ where: { trackingId, role: "OWNER" } });
  if (ownerCount <= 1) throw new ORPCError("FORBIDDEN", { message: "Esta pessoa é o único dono do funil: ponha outro dono antes de tirá-la." });
}

export async function removeTrackingParticipantRecord(context: ActorContext & { trackingId: string; userId: string }) {
  const participant = await prisma.trackingParticipant.findUnique({
    where: { userId_trackingId: { userId: context.userId, trackingId: context.trackingId } },
    select: { role: true, tracking: { select: { name: true, organizationId: true } }, user: { select: { name: true } } },
  });
  if (!participant) throw new ORPCError("NOT_FOUND", { message: "Participante não encontrado" });
  await assertNotLastTrackingOwner(context.trackingId, participant.role);

  await prisma.trackingParticipant.delete({ where: { userId_trackingId: { userId: context.userId, trackingId: context.trackingId } } });
  await logTrackingActivity(context, {
    organizationId: participant.tracking.organizationId,
    subAppSlug: "tracking-participants",
    action: "tracking.participant.removed",
    label: `Desvinculou ${participant.user.name} do tracking "${participant.tracking.name}"`,
    resource: participant.user.name,
    resourceId: context.userId,
    metadata: { trackingId: context.trackingId, trackingName: participant.tracking.name, previousRole: participant.role },
  });
  return { trackingName: participant.tracking.name, participantName: participant.user.name, role: participant.role };
}

export async function createStatusRecord(context: ActorContext & { organizationId: string; trackingId: string; name: string; color?: string }) {
  const lastStatus = await prisma.status.findFirst({ where: { trackingId: context.trackingId }, orderBy: { order: "desc" }, select: { order: true } });
  const status = await prisma.status.create({
    data: {
      name: context.name,
      color: context.color,
      trackingId: context.trackingId,
      order: lastStatus ? new Decimal(lastStatus.order).plus(1) : new Decimal(0),
    },
    select: { id: true, name: true, trackingId: true },
  });
  await logTrackingActivity(context, {
    organizationId: context.organizationId,
    subAppSlug: "tracking-pipeline",
    action: "status.created",
    label: `Criou a coluna "${status.name}"`,
    resource: status.name,
    resourceId: status.id,
    metadata: { trackingId: status.trackingId },
  });
  return status;
}

/** `slaHours` null limpa o SLA; mudar o SLA recalcula o prazo dos leads em andamento na coluna. */
export async function updateStatusRecord(input: { statusId: string; name?: string; color?: string; slaHours?: number | null }) {
  const status = await prisma.status.update({
    where: { id: input.statusId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.slaHours !== undefined ? { slaHours: input.slaHours } : {}),
    },
    select: { id: true, name: true, color: true, slaHours: true, trackingId: true },
  });

  if (input.slaHours === null) {
    await prisma.lead.updateMany({ where: { statusId: input.statusId, currentAction: "ACTIVE" }, data: { slaDeadline: null } });
  } else if (input.slaHours !== undefined) {
    // Uma escrita só, mesma conta do computeSlaDeadline: entrada na coluna (ou criação) + horas de SLA.
    await prisma.$executeRaw`
      UPDATE leads
      SET sla_deadline = COALESCE(status_entered_at, created_at) + make_interval(hours => ${input.slaHours}::int), updated_at = NOW()
      WHERE status_id = ${input.statusId} AND current_action = 'ACTIVE'
    `;
  }
  return status;
}

/** Põe a coluna na posição pedida (1 = primeira), entre as vizinhas, sem renumerar as outras. */
export async function moveStatusRecord(input: { statusId: string; trackingId: string; position: number }) {
  const columns = await prisma.status.findMany({
    where: { trackingId: input.trackingId },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    select: { id: true, order: true },
  });
  // Funis antigos nasceram com todas as colunas na ordem 0: sem renumerar, não há "entre" para pôr a coluna.
  const hasRepeatedOrder = new Set(columns.map((column) => column.order.toString())).size < columns.length;
  if (hasRepeatedOrder) {
    await prisma.$transaction(columns.map((column, index) => prisma.status.update({ where: { id: column.id }, data: { order: new Decimal(index) } })));
    columns.forEach((column, index) => (column.order = new Decimal(index)));
  }
  const otherColumns = columns.filter((column) => column.id !== input.statusId);
  const index = Math.min(Math.max(input.position - 1, 0), otherColumns.length);
  const previous = otherColumns[index - 1]?.order;
  const next = otherColumns[index]?.order;
  const order =
    previous !== undefined && next !== undefined
      ? new Decimal(previous).plus(next).dividedBy(2)
      : previous !== undefined
        ? new Decimal(previous).plus(1)
        : next !== undefined
          ? new Decimal(next).minus(1)
          : new Decimal(0);
  await prisma.status.update({ where: { id: input.statusId }, data: { order } });
}

/** Fluxos com um passo "mover para esta coluna" ou gatilho "entrou nesta coluna". */
export async function findStatusReferencedWorkflows(statusId: string) {
  const rows = await prisma.$queryRaw<
    Array<{ workflow_id: string; name: string; tracking_id: string | null; tracking_name: string | null; node_type: string; is_active: boolean }>
  >`
    SELECT DISTINCT w.id AS workflow_id, w.name, w.tracking_id, t.name AS tracking_name, n.type AS node_type, w.is_active
    FROM workflows w
    JOIN nodes n ON n.workflow_id = w.id
    LEFT JOIN tracking t ON t.id = w.tracking_id
    WHERE n.type IN ('MOVE_LEAD', 'MOVE_LEAD_STATUS')
      AND (n.data::jsonb->>'statusId') = ${statusId}
    ORDER BY w.is_active DESC, w.name ASC
  `;
  return rows.map((row) => ({
    workflowId: row.workflow_id,
    name: row.name,
    trackingId: row.tracking_id,
    trackingName: row.tracking_name,
    nodeType: row.node_type,
    isActive: row.is_active,
  }));
}

/** Coluna com qualquer lead (até ganho, perdido ou na lixeira) não sai: o lead ficaria sem coluna. */
export async function deleteStatusRecord(context: ActorContext & { statusId: string }) {
  const status = await prisma.status.findUnique({
    where: { id: context.statusId },
    select: { name: true, trackingId: true, tracking: { select: { name: true, organizationId: true } }, _count: { select: { leads: true } } },
  });
  if (!status) throw new ORPCError("NOT_FOUND", { message: "Status não encontrado" });
  if (status._count.leads > 0) throw new ORPCError("BAD_REQUEST", { message: "Não é possível deletar uma coluna que possui leads" });

  const deleted = await prisma.status.delete({ where: { id: context.statusId } });
  await logTrackingActivity(context, {
    organizationId: status.tracking.organizationId,
    subAppSlug: "tracking-pipeline",
    action: "status.deleted",
    label: `Excluiu o status "${status.name}" do tracking "${status.tracking.name}"`,
    resource: status.name,
    resourceId: context.statusId,
    metadata: { trackingId: status.trackingId, trackingName: status.tracking.name },
  });
  return deleted;
}

/** Ganho ou perdido vem do motivo escolhido; ganho também gera a conta a receber no Financeiro. */
export async function closeLeadRecord(context: ActorContext & { leadId: string; reasonId: string; observation?: string }) {
  const { actor, leadId, reasonId, observation } = context;
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: { id: true, name: true, statusId: true, trackingId: true, tracking: { select: { organizationId: true, name: true } } },
  });
  if (!lead) throw new ORPCError("NOT_FOUND", { message: "Lead não encontrado" });
  const reason = await prisma.winLossReason.findFirst({ where: { id: reasonId, trackingId: lead.trackingId }, select: { id: true, name: true, type: true } });
  if (!reason) throw new ORPCError("NOT_FOUND", { message: "Motivo não encontrado neste funil" });

  const leadAction = reason.type === "WIN" ? "WON" : "LOST";
  await prisma.$transaction([
    prisma.leadHistory.create({ data: { leadId, reasonId, notes: observation, userId: actor.id, action: leadAction } }),
    prisma.lead.update({ where: { id: leadId }, data: { currentAction: leadAction, closedAt: new Date() }, select: { id: true } }),
  ]);

  try {
    await awardPoints(
      actor.id,
      lead.tracking.organizationId,
      leadAction === "WON" ? "lead_won" : "penalty_lead_lost_nofollowup",
      leadAction === "WON" ? "Lead marcado como ganho 🎉" : "Lead marcado como perdido ❌",
    );
  } catch (pointsError) {
    console.error("[closeLeadRecord] SpacePoint award error:", pointsError);
  }
  await trackLeadEvent({
    leadId,
    kind: leadAction === "WON" ? "won" : "lost",
    actorId: actor.id,
    metadata: { reasonId, reasonName: reason.name, notes: observation, ...viaMetadata(context.via) },
  });
  if (leadAction === "WON") await createReceivableFromWonLead({ leadId, actor });
  await logTrackingActivity(context, {
    organizationId: lead.tracking.organizationId,
    subAppSlug: "tracking-pipeline",
    action: leadAction === "WON" ? "lead.won" : "lead.lost",
    label: `Marcou o lead "${lead.name}" como ${leadAction === "WON" ? "ganho" : "perdido"} (${reason.name})`,
    resource: lead.name,
    resourceId: lead.id,
    metadata: { trackingName: lead.tracking.name },
  });
  return { lead, situation: leadAction, reason };
}

/** "Excluir" da tela: o lead vai para a lixeira (currentAction DELETED), não é apagado do banco. */
export async function trashLeadRecord(context: ActorContext & { leadId: string }) {
  const lead = await prisma.lead.findUnique({
    where: { id: context.leadId },
    select: { id: true, name: true, statusId: true, trackingId: true, tracking: { select: { organizationId: true, name: true } } },
  });
  if (!lead) throw new ORPCError("NOT_FOUND", { message: "Lead não encontrado" });

  await prisma.$transaction([
    prisma.leadHistory.create({ data: { leadId: lead.id, notes: withVia("Lead arquivado", context.via), userId: context.actor.id, action: "DELETED" } }),
    prisma.lead.update({ where: { id: lead.id }, data: { currentAction: "DELETED" }, select: { id: true } }),
  ]);
  await logTrackingActivity(context, {
    organizationId: lead.tracking.organizationId,
    subAppSlug: "tracking-pipeline",
    action: "lead.archived",
    label: `Arquivou o lead "${lead.name}"`,
    resource: lead.name,
    resourceId: lead.id,
    metadata: { trackingName: lead.tracking.name },
  });
  return lead;
}

const findSameNameTag = (organizationId: string, name: string, trackingId: string | null, exceptTagId?: string) =>
  prisma.tag.findFirst({
    where: { organizationId, trackingId, name, ...(exceptTagId ? { id: { not: exceptTagId } } : {}) },
    select: { id: true },
  });

export async function createTagRecord(
  context: ActorContext & {
    organizationId: string;
    name: string;
    color?: string | null;
    description?: string | null;
    icon?: string | null;
    trackingId?: string | null;
    tagGroupId?: string | null;
  },
) {
  const trackingId = context.trackingId ?? null;
  if (await findSameNameTag(context.organizationId, context.name, trackingId)) {
    throw new ORPCError("BAD_REQUEST", { message: "Tag já existe", cause: "TAG_ALREADY_EXISTS" });
  }
  const tag = await prisma.tag.create({
    data: {
      name: context.name,
      slug: slugify(context.name),
      color: context.color ?? "#1447e6",
      description: context.description ?? null,
      icon: context.icon ?? null,
      organizationId: context.organizationId,
      trackingId,
      tagGroupId: context.tagGroupId ?? null,
    },
  });
  await logTrackingActivity(context, {
    organizationId: context.organizationId,
    action: "tag.created",
    label: `Criou a tag "${tag.name}"`,
    resource: tag.name,
    resourceId: tag.id,
  });
  return tag;
}

/** `restore` tira a tag do arquivo e não mexe no resto. */
export async function updateTagRecord(
  context: ActorContext & { tagId: string; name?: string; color?: string; description?: string | null; tagGroupId?: string | null; restore?: boolean },
) {
  const tag = await prisma.tag.findUnique({ where: { id: context.tagId } });
  if (!tag) throw new ORPCError("BAD_REQUEST", { message: "Tag não encontrada" });
  if (context.restore) return prisma.tag.update({ where: { id: tag.id }, data: { archivedAt: null, archivedById: null } });

  if (context.name !== undefined && context.name !== tag.name && (await findSameNameTag(tag.organizationId, context.name, tag.trackingId, tag.id))) {
    throw new ORPCError("BAD_REQUEST", { message: "Já existe uma tag com esse nome", cause: "TAG_ALREADY_EXISTS" });
  }
  const updated = await prisma.tag.update({
    where: { id: tag.id },
    data: {
      ...(context.name !== undefined ? { name: context.name, slug: slugify(context.name) } : {}),
      ...(context.color !== undefined ? { color: context.color } : {}),
      ...(context.description !== undefined ? { description: context.description } : {}),
      ...(context.tagGroupId !== undefined ? { tagGroupId: context.tagGroupId } : {}),
    },
  });
  await logTrackingActivity(context, {
    organizationId: tag.organizationId,
    subAppSlug: "tracking-tags",
    action: "tag.updated",
    label: `Editou a tag "${updated.name}"`,
    resource: updated.name,
    resourceId: tag.id,
  });
  return updated;
}

export async function archiveTagRecord(context: ActorContext & { tagId: string }) {
  const tag = await prisma.tag.findUnique({ where: { id: context.tagId } });
  if (!tag) throw new ORPCError("BAD_REQUEST", { message: "Tag não encontrada" });

  const archived = await prisma.tag.update({ where: { id: tag.id }, data: { archivedAt: new Date(), archivedById: context.actor.id } });
  await logTrackingActivity(context, {
    organizationId: tag.organizationId,
    subAppSlug: "tracking-tags",
    action: "tag.archived",
    label: `Arquivou a tag "${tag.name}"`,
    resource: tag.name,
    resourceId: tag.id,
    metadata: { trackingId: tag.trackingId ?? undefined, color: tag.color ?? undefined },
  });
  return archived;
}
