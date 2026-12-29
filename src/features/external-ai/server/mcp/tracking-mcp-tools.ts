import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Prisma } from "@/generated/prisma/client";
import { Decimal } from "@prisma/client/runtime/client";
import prisma from "@/lib/prisma";
import { hasAppPermission } from "@/features/permissions/server/app-permission";
import type { PermissionAction } from "@/features/permissions/lib/app-permission-catalog";
import { normalizeWhatsappPhoneBr } from "@/utils/format-phone";
import { moveLeadToStage } from "@/features/leads/lib/move-lead";
import {
  addLeadNoteRecord,
  addLeadTagsRecord,
  createLeadRecord,
  removeLeadTagsRecord,
  updateLeadRecord,
  type LeadActor,
} from "@/features/leads/server/lead-commands";
import {
  addTrackingParticipantsRecord,
  archiveTagRecord,
  assertNotLastTrackingOwner,
  archiveTrackingRecord,
  closeLeadRecord,
  createStatusRecord,
  createTagRecord,
  createTrackingRecord,
  deleteStatusRecord,
  findStatusReferencedWorkflows,
  moveStatusRecord,
  removeTrackingParticipantRecord,
  trashLeadRecord,
  updateStatusRecord,
  updateTagRecord,
  updateTrackingRecord,
} from "@/features/trackings/server/tracking-commands";
import { ORG_MANAGER_ROLES } from "@/features/trackings/server/tracking-org-scope";
import { isAttendanceStateEnabled } from "@/features/org-defaults/lib/attendance/flag";
import { TRACKING_SCOPE, type ExternalAiCaller } from "../access-tokens";
import { createScopedToolRunner } from "./tool-runner";
import { assertMcpAppPermission } from "./mcp-guard";

// Tracking pelo MCP (specs 0145 e 0166): a IA da pessoa lê e mexe nos funis em que ela participa, com os efeitos da tela.

const LEADS_LIMIT = 100;
const HISTORY_LIMIT = 30;
const TAGS_PER_CALL = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_FOUND_LEAD = "Lead não encontrado.";
const NOT_FOUND_TRACKING = "Funil não encontrado, ou você não participa dele.";
const CONFIRM_REQUIRED = "Mostre ao usuário o que vai sair e chame de novo com confirm: true depois do \"sim\" dele.";

const TEMPERATURES = ["COLD", "WARM", "HOT", "VERY_HOT"] as const;
// Estado de atendimento da conversa (spec 0113): é o `Lead.statusFlow`, o mesmo das abas do chat.
const ATTENDANCE_STATES = ["NEW", "WAITING", "ACTIVE", "FINISHED"] as const;
const PARTICIPANT_ROLES = ["ADMIN", "MEMBER", "VIEWER"] as const;
const HEX_COLOR = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor no formato #RRGGBB");
const confirmInput = z.boolean().optional().describe("true só depois de o usuário confirmar");

/** O app aparece para quem participa de algum funil não arquivado ou gerencia uma empresa (para criar o primeiro funil). */
export async function hasAnyTrackingParticipation(userId: string, keyOrganizationIds?: string[]): Promise<boolean> {
  const organizationFilter = keyOrganizationIds ? { organizationId: { in: keyOrganizationIds } } : {};
  const participation = await prisma.trackingParticipant.findFirst({
    where: { userId, tracking: { isArchived: false, ...organizationFilter } },
    select: { id: true },
  });
  if (participation) return true;
  const managerMembership = await prisma.member.findFirst({ where: { userId, role: { in: ORG_MANAGER_ROLES }, ...organizationFilter }, select: { id: true } });
  return managerMembership !== null;
}

const keyOrganizationFilter = (caller: ExternalAiCaller): Prisma.TrackingWhereInput =>
  caller.credential === "key" ? { organizationId: { in: caller.organizationIds } } : {};

const isOrganizationAllowed = (caller: ExternalAiCaller, organizationId: string) =>
  caller.credential !== "key" || caller.organizationIds.includes(organizationId);

async function loadOrganizationRole(caller: ExternalAiCaller, organizationId: string): Promise<string | null> {
  if (!isOrganizationAllowed(caller, organizationId)) return null;
  const member = await prisma.member.findUnique({
    where: { userId_organizationId: { userId: caller.userId, organizationId } },
    select: { role: true },
  });
  if (member) await assertMcpAppPermission(caller, organizationId, "tracking");
  return member?.role ?? null;
}

type TrackingAccess = "read" | "edit" | "manage";

/**
 * Funil em que a pessoa participa, dentro de uma empresa permitida (RF-2).
 * edit = não ser VIEWER; manage = dono/admin do funil ou dono/admin/moderador da empresa (colunas, participantes, nome).
 */
async function loadTracking(caller: ExternalAiCaller, trackingId: string, options: { forEdit: boolean } | { access: TrackingAccess }) {
  const access: TrackingAccess = "access" in options ? options.access : options.forEdit ? "edit" : "read";
  const tracking = await prisma.tracking.findFirst({
    where: { id: trackingId, isArchived: false, ...keyOrganizationFilter(caller), participants: { some: { userId: caller.userId } } },
    select: { id: true, name: true, organizationId: true, participants: { where: { userId: caller.userId }, select: { role: true } } },
  });
  if (!tracking) throw new Error(NOT_FOUND_TRACKING);
  await assertMcpAppPermission(caller, tracking.organizationId, "tracking");
  const role = tracking.participants[0]?.role;
  if (access === "edit" && role === "VIEWER") {
    throw new Error(`Você só pode ver o funil "${tracking.name}", não mudar leads nele.`);
  }
  if (access === "manage" && role !== "OWNER" && role !== "ADMIN") {
    const organizationRole = await loadOrganizationRole(caller, tracking.organizationId);
    if (!organizationRole || !ORG_MANAGER_ROLES.includes(organizationRole)) {
      throw new Error(`Só o dono ou um administrador do funil "${tracking.name}" muda colunas, participantes e o nome dele.`);
    }
  }
  return tracking;
}

/** Etiquetas são da empresa: quem só vê funis (VIEWER em todos) não cria nem muda etiqueta. */
async function assertCanEditOrganizationTags(caller: ExternalAiCaller, organizationId: string, action: PermissionAction) {
  const organizationRole = await loadOrganizationRole(caller, organizationId);
  if (!organizationRole) throw new Error("Empresa não encontrada, ou esta chave não dá acesso a ela.");
  if (!(await hasAppPermission(organizationId, caller.userId, "etiquetas", action))) {
    throw new Error("Você não tem permissão para mexer nas etiquetas desta empresa. Peça ao Master em Configurações → Permissões → Etiquetas.");
  }
  if (ORG_MANAGER_ROLES.includes(organizationRole)) return;
  const editorParticipation = await prisma.trackingParticipant.findFirst({
    where: { userId: caller.userId, role: { not: "VIEWER" }, tracking: { organizationId, isArchived: false } },
    select: { id: true },
  });
  if (!editorParticipation) throw new Error("Você só pode ver os funis desta empresa, não mudar as etiquetas dela.");
}

async function loadTag(caller: ExternalAiCaller, tagId: string, action: PermissionAction) {
  const tag = await prisma.tag.findFirst({
    where: { id: tagId, ...(caller.credential === "key" ? { organizationId: { in: caller.organizationIds } } : {}) },
    select: { id: true, name: true, color: true, organizationId: true, trackingId: true, archivedAt: true },
  });
  if (!tag) throw new Error("Etiqueta não encontrada.");
  await assertCanEditOrganizationTags(caller, tag.organizationId, action);
  // Etiqueta do modo antigo (de um funil só): precisa mexer naquele funil.
  if (tag.trackingId) {
    await loadTracking(caller, tag.trackingId, { forEdit: true }).catch((error: unknown) => {
      if (error instanceof Error && error.message === NOT_FOUND_TRACKING) throw new Error("Etiqueta não encontrada.");
      throw error;
    });
  }
  return tag;
}

async function loadColumn(caller: ExternalAiCaller, statusId: string) {
  const status = await prisma.status.findUnique({ where: { id: statusId }, select: { id: true, name: true, trackingId: true, systemKey: true } });
  if (!status) throw new Error("Coluna não encontrada.");
  try {
    const tracking = await loadTracking(caller, status.trackingId, { access: "manage" });
    return { status, tracking };
  } catch (error) {
    if (error instanceof Error && error.message === NOT_FOUND_TRACKING) throw new Error("Coluna não encontrada.");
    throw error;
  }
}

async function loadLead(caller: ExternalAiCaller, leadId: string, options: { forEdit: boolean }) {
  const lead = await prisma.lead.findFirst({ where: { id: leadId }, select: { id: true, trackingId: true, statusId: true } });
  if (!lead) throw new Error(NOT_FOUND_LEAD);
  try {
    const tracking = await loadTracking(caller, lead.trackingId, options);
    return { lead, tracking };
  } catch (error) {
    if (error instanceof Error && error.message === NOT_FOUND_TRACKING) throw new Error(NOT_FOUND_LEAD);
    throw error;
  }
}

async function assertParticipants(trackingId: string, userIds: string[]) {
  if (userIds.length === 0) return;
  const participants = await prisma.trackingParticipant.findMany({ where: { trackingId, userId: { in: userIds } }, select: { userId: true } });
  const participantIds = new Set(participants.map((participant) => participant.userId));
  const outsiders = userIds.filter((userId) => !participantIds.has(userId));
  if (outsiders.length > 0) throw new Error(`Estas pessoas não participam do funil: ${outsiders.join(", ")}. Use os ids de tracking_list_trackings.`);
}

/** Etiquetas que o funil enxerga: as da empresa sem funil e as do próprio funil, não arquivadas. */
const trackingTagsWhere = (tracking: { id: string; organizationId: string }): Prisma.TagWhereInput => ({
  organizationId: tracking.organizationId,
  archivedAt: null,
  OR: [{ trackingId: null }, { trackingId: tracking.id }],
});

async function loadActor(caller: ExternalAiCaller): Promise<LeadActor> {
  return prisma.user.findUniqueOrThrow({ where: { id: caller.userId }, select: { id: true, name: true, email: true, image: true } });
}

function toPhone(value: string): string {
  const phone = normalizeWhatsappPhoneBr(value);
  if (!phone) throw new Error("Telefone inválido: mande com DDD, ex.: (86) 99999-0000 ou 5586999990000.");
  return phone;
}

const toDay = (date: Date | null | undefined) => (date ? date.toISOString() : null);
const userSummary = { select: { id: true, name: true } } as const;

const runTrackingTool = createScopedToolRunner({ scope: TRACKING_SCOPE, appName: "ao Tracking", rateLimitKey: "mcp-tracking" });

export function registerTrackingMcpTools(server: McpServer, caller: ExternalAiCaller) {
  server.registerTool(
    "tracking_list_trackings",
    {
      description:
        "Empresas e funis (Tracking) de que você participa, com as colunas em ordem (e SLA em horas), as etiquetas, os motivos de ganho/perda e os participantes de cada um. Comece por aqui.",
      inputSchema: {},
    },
    () =>
      runTrackingTool(caller, async () => {
        const trackings = await prisma.tracking.findMany({
          where: { isArchived: false, ...keyOrganizationFilter(caller), participants: { some: { userId: caller.userId } } },
          select: {
            id: true,
            name: true,
            organization: { select: { id: true, name: true } },
            status: { select: { id: true, name: true, color: true, slaHours: true }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] },
            winLossReasons: { where: { isActive: true }, select: { id: true, name: true, type: true }, orderBy: { name: "asc" } },
            participants: { select: { role: true, user: userSummary } },
          },
          orderBy: { name: "asc" },
        });
        const tags = await prisma.tag.findMany({
          where: {
            organizationId: { in: [...new Set(trackings.map((tracking) => tracking.organization.id))] },
            archivedAt: null,
            OR: [{ trackingId: null }, { trackingId: { in: trackings.map((tracking) => tracking.id) } }],
          },
          select: { id: true, name: true, organizationId: true, trackingId: true },
          orderBy: { name: "asc" },
        });
        return trackings.map((tracking) => ({
          trackingId: tracking.id,
          name: tracking.name,
          organization: tracking.organization,
          yourRole: tracking.participants.find((participant) => participant.user.id === caller.userId)?.role,
          columns: tracking.status.map((status) => ({ statusId: status.id, name: status.name, color: status.color, slaHours: status.slaHours })),
          reasons: tracking.winLossReasons.map((reason) => ({ reasonId: reason.id, name: reason.name, type: reason.type === "WIN" ? "ganho" : "perdido" })),
          tags: tags
            .filter((tag) => tag.organizationId === tracking.organization.id && (tag.trackingId === null || tag.trackingId === tracking.id))
            .map((tag) => ({ tagId: tag.id, name: tag.name })),
          participants: tracking.participants.map((participant) => ({ ...participant.user, role: participant.role })),
        }));
      }),
  );

  server.registerTool(
    "tracking_list_leads",
    {
      description: `Leads de um funil, com filtros, até ${LEADS_LIMIT}. Por padrão só os em andamento (não ganhos, perdidos nem arquivados), os parados há mais tempo primeiro. \`total\` é a contagem de todos que batem com os filtros, mesmo acima do limite: use para responder "quantos". Com isAttendanceStateAutomatic=false, a empresa não usa o estado de atendimento automático e attendanceState só reflete as abas do chat (leads antigos ficam em ACTIVE).`,
      inputSchema: {
        trackingId: z.string(),
        statusId: z.string().optional().describe("Só esta coluna"),
        search: z.string().max(200).optional().describe("Nome, telefone ou e-mail"),
        tagIds: z.array(z.string()).max(TAGS_PER_CALL).optional().describe("Leads com qualquer uma destas etiquetas"),
        responsibleId: z.string().optional(),
        temperature: z.enum(TEMPERATURES).optional(),
        attendanceState: z
          .enum(ATTENDANCE_STATES)
          .optional()
          .describe("Estado do atendimento da conversa: NEW = novo lead (ainda sem atendimento), WAITING = aguardando atendimento, ACTIVE = em atendimento, FINISHED = finalizado"),
        staleDays: z.number().int().min(1).max(3650).optional().describe("Só leads que entraram na coluna atual há mais de N dias"),
        includeClosed: z.boolean().optional().describe("Incluir ganhos e perdidos"),
        limit: z.number().int().min(1).max(LEADS_LIMIT).optional(),
      },
    },
    (input) =>
      runTrackingTool(caller, async () => {
        const tracking = await loadTracking(caller, input.trackingId, { forEdit: false });
        const digits = input.search?.replace(/\D/g, "");
        const staleBefore = input.staleDays ? new Date(Date.now() - input.staleDays * DAY_MS) : null;
        const where: Prisma.LeadWhereInput = {
          trackingId: tracking.id,
          isArchived: false,
          ...(input.includeClosed ? { currentAction: { not: "DELETED" } } : { currentAction: "ACTIVE" }),
          ...(input.statusId ? { statusId: input.statusId } : {}),
          ...(input.responsibleId ? { responsibleId: input.responsibleId } : {}),
          ...(input.temperature ? { temperature: input.temperature } : {}),
          ...(input.attendanceState ? { statusFlow: input.attendanceState } : {}),
          ...(input.tagIds?.length ? { leadTags: { some: { tagId: { in: input.tagIds } } } } : {}),
          AND: [
            ...(input.search
              ? [
                  {
                    OR: [
                      { name: { contains: input.search, mode: "insensitive" as const } },
                      { email: { contains: input.search, mode: "insensitive" as const } },
                      ...(digits ? [{ phone: { contains: digits } }] : []),
                    ],
                  },
                ]
              : []),
            // Lead antigo sem `statusEnteredAt` conta pela data de criação (CB-4).
            ...(staleBefore
              ? [{ OR: [{ statusEnteredAt: { lt: staleBefore } }, { statusEnteredAt: null, createdAt: { lt: staleBefore } }] }]
              : []),
          ],
        };
        const [total, leads] = await Promise.all([
          prisma.lead.count({ where }),
          prisma.lead.findMany({
            where,
            orderBy: [{ statusEnteredAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
            take: input.limit ?? 30,
            select: {
              id: true,
              name: true,
              phone: true,
              email: true,
              amount: true,
              temperature: true,
              currentAction: true,
              statusFlow: true,
              statusEnteredAt: true,
              createdAt: true,
              status: { select: { id: true, name: true } },
              responsible: userSummary,
              leadTags: { select: { tag: { select: { id: true, name: true } } } },
            },
          }),
        ]);
        const now = Date.now();
        return {
          total,
          isAttendanceStateAutomatic: isAttendanceStateEnabled(tracking.organizationId),
          leads: leads.map((lead) => {
            const enteredAt = lead.statusEnteredAt ?? lead.createdAt;
            return {
              leadId: lead.id,
              name: lead.name,
              phone: lead.phone,
              email: lead.email,
              amount: Number(lead.amount),
              temperature: lead.temperature,
              situation: lead.currentAction,
              attendanceState: lead.statusFlow,
              column: lead.status,
              daysInColumn: Math.floor((now - enteredAt.getTime()) / DAY_MS),
              responsible: lead.responsible,
              tags: lead.leadTags.map((leadTag) => leadTag.tag),
            };
          }),
        };
      }),
  );

  server.registerTool(
    "tracking_get_lead",
    {
      description: `A ficha do lead: contato, valor, temperatura, coluna, responsável, etiquetas e as últimas ${HISTORY_LIMIT} entradas do histórico.`,
      inputSchema: { leadId: z.string() },
    },
    ({ leadId }) =>
      runTrackingTool(caller, async () => {
        await loadLead(caller, leadId, { forEdit: false });
        const lead = await prisma.lead.findUniqueOrThrow({
          where: { id: leadId },
          select: {
            id: true,
            name: true,
            nickname: true,
            phone: true,
            email: true,
            document: true,
            description: true,
            amount: true,
            temperature: true,
            currentAction: true,
            source: true,
            statusEnteredAt: true,
            createdAt: true,
            tracking: { select: { id: true, name: true } },
            status: { select: { id: true, name: true } },
            responsible: userSummary,
            leadTags: { select: { tag: { select: { id: true, name: true } } } },
            history: {
              orderBy: { createdAt: "desc" },
              take: HISTORY_LIMIT,
              select: { createdAt: true, action: true, eventType: true, notes: true, user: userSummary },
            },
          },
        });
        return {
          leadId: lead.id,
          name: lead.name,
          nickname: lead.nickname,
          phone: lead.phone,
          email: lead.email,
          document: lead.document,
          description: lead.description,
          amount: Number(lead.amount),
          temperature: lead.temperature,
          situation: lead.currentAction,
          source: lead.source,
          tracking: lead.tracking,
          column: lead.status,
          inColumnSince: toDay(lead.statusEnteredAt ?? lead.createdAt),
          createdAt: toDay(lead.createdAt),
          responsible: lead.responsible,
          tags: lead.leadTags.map((leadTag) => leadTag.tag),
          history: lead.history.map((entry) => ({ at: toDay(entry.createdAt), type: entry.eventType ?? entry.action, notes: entry.notes, by: entry.user })),
          openPath: `/tracking/${lead.tracking.id}`,
        };
      }),
  );

  server.registerTool(
    "tracking_create_lead",
    {
      description:
        "Cria um lead no funil, com você de responsável. Sem coluna, entra na primeira. Se o telefone já existe no funil, devolve o lead que já existe (alreadyExisted: true) e não cria outro.",
      inputSchema: {
        trackingId: z.string(),
        name: z.string().trim().min(1).max(200),
        phone: z.string().min(8).max(30).describe("Com DDD, ex.: (86) 99999-0000"),
        statusId: z.string().optional(),
        email: z.string().email().max(200).optional(),
        description: z.string().max(5000).optional(),
      },
    },
    (input) =>
      runTrackingTool(caller, async () => {
        const tracking = await loadTracking(caller, input.trackingId, { forEdit: true });
        const status = await prisma.status.findFirst({
          where: { trackingId: tracking.id, ...(input.statusId ? { id: input.statusId } : {}) },
          orderBy: { order: "asc" },
          select: { id: true, name: true },
        });
        if (!status) throw new Error(input.statusId ? "Coluna não encontrada neste funil." : "Este funil não tem coluna.");
        const { lead, isNewLead } = await createLeadRecord({
          actor: await loadActor(caller),
          via: caller.label,
          input: { name: input.name, phone: toPhone(input.phone), email: input.email, description: input.description, statusId: status.id, trackingId: tracking.id },
        });
        const column = isNewLead ? status : await prisma.status.findUnique({ where: { id: lead.statusId }, select: { id: true, name: true } });
        return { leadId: lead.id, name: lead.name, phone: lead.phone, alreadyExisted: !isNewLead, column, openPath: `/tracking/${tracking.id}` };
      }),
  );

  server.registerTool(
    "tracking_update_lead",
    {
      description: "Muda nome, e-mail, descrição, valor (em reais), temperatura ou responsável do lead. Mande só o que muda. Para coluna use tracking_move_lead.",
      inputSchema: {
        leadId: z.string(),
        name: z.string().trim().min(1).max(200).optional(),
        email: z.string().email().max(200).optional(),
        description: z.string().max(5000).optional(),
        amount: z.number().min(0).max(1_000_000_000).optional().describe("Valor em reais, ex.: 1500.50"),
        temperature: z.enum(TEMPERATURES).optional(),
        responsibleId: z.string().optional().describe("Precisa participar do funil"),
      },
    },
    ({ leadId, ...fields }) =>
      runTrackingTool(caller, async () => {
        const { tracking } = await loadLead(caller, leadId, { forEdit: true });
        if (Object.values(fields).every((value) => value === undefined)) throw new Error("Nada para mudar: mande ao menos um campo.");
        if (fields.responsibleId) await assertParticipants(tracking.id, [fields.responsibleId]);
        const { lead } = await updateLeadRecord({ actor: await loadActor(caller), via: caller.label, input: { id: leadId, ...fields } });
        return { leadId: lead.id, name: lead.name, email: lead.email, responsibleId: lead.responsibleId };
      }),
  );

  server.registerTool(
    "tracking_move_lead",
    {
      description:
        "Move o lead para outra coluna, do mesmo funil ou de outro funil da mesma empresa (o statusId diz o destino). Pode disparar Gatilhos Automáticos da coluna, e alguns mandam mensagem ao cliente: confirme com o usuário antes.",
      inputSchema: { leadId: z.string(), statusId: z.string().describe("Coluna de destino, de tracking_list_trackings") },
    },
    ({ leadId, statusId }) =>
      runTrackingTool(caller, async () => {
        const { lead, tracking } = await loadLead(caller, leadId, { forEdit: true });
        const status = await prisma.status.findUnique({ where: { id: statusId }, select: { id: true, name: true, trackingId: true } });
        if (!status) throw new Error("Coluna não encontrada.");
        const actor = await loadActor(caller);
        if (status.trackingId === tracking.id) {
          const moved = await moveLeadToStage({ leadId: lead.id, toTrackingId: tracking.id, toStatusId: status.id, actor: { ...actor, via: caller.label } });
          return { leadId: moved.leadId, tracking: { id: tracking.id, name: tracking.name }, column: { id: status.id, name: status.name }, changed: moved.hasStatusChanged };
        }

        const destination = await loadTracking(caller, status.trackingId, { forEdit: true }).catch((error: unknown) => {
          if (error instanceof Error && error.message === NOT_FOUND_TRACKING) throw new Error("Coluna não encontrada em um funil de que você participa.");
          throw error;
        });
        if (destination.organizationId !== tracking.organizationId) throw new Error("Só dá para mover o lead entre funis da mesma empresa.");
        const { phone, responsibleId } = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id }, select: { phone: true, responsibleId: true } });
        if (phone) {
          const twin = await prisma.lead.findUnique({ where: { phone_trackingId: { phone, trackingId: destination.id } }, select: { id: true, name: true } });
          if (twin) throw new Error(`O funil "${destination.name}" já tem um lead com este telefone ("${twin.name}", ${twin.id}). Mova ou atualize aquele.`);
        }
        // Responsável fora do funil de destino perderia o próprio lead: quem move assume.
        const isResponsibleInDestination =
          responsibleId !== null &&
          (await prisma.trackingParticipant.findUnique({ where: { userId_trackingId: { userId: responsibleId, trackingId: destination.id } }, select: { id: true } })) !== null;
        const lastInColumn = await prisma.lead.findFirst({ where: { statusId: status.id }, orderBy: { order: "desc" }, select: { order: true } });
        await updateLeadRecord({
          actor,
          via: caller.label,
          input: {
            id: lead.id,
            trackingId: destination.id,
            statusId: status.id,
            order: lastInColumn ? new Decimal(lastInColumn.order).plus(1) : new Decimal(0),
            ...(isResponsibleInDestination ? {} : { responsibleId: actor.id }),
          },
        });
        return {
          leadId: lead.id,
          tracking: { id: destination.id, name: destination.name },
          column: { id: status.id, name: status.name },
          changed: true,
          ...(isResponsibleInDestination ? {} : { responsibleChangedTo: { id: actor.id, name: actor.name } }),
        };
      }),
  );

  server.registerTool(
    "tracking_update_tags",
    {
      description: "Põe e tira etiquetas do lead (as do funil, de tracking_list_trackings). Pôr etiqueta pode disparar Gatilhos Automáticos: confirme com o usuário antes.",
      inputSchema: {
        leadId: z.string(),
        addTagIds: z.array(z.string()).max(TAGS_PER_CALL).optional(),
        removeTagIds: z.array(z.string()).max(TAGS_PER_CALL).optional(),
      },
    },
    ({ leadId, addTagIds = [], removeTagIds = [] }) =>
      runTrackingTool(caller, async () => {
        const { tracking } = await loadLead(caller, leadId, { forEdit: true });
        const requestedIds = [...new Set([...addTagIds, ...removeTagIds])];
        const allowedIds = new Set(
          (await prisma.tag.findMany({ where: { id: { in: requestedIds }, ...trackingTagsWhere(tracking) }, select: { id: true } })).map((tag) => tag.id),
        );
        const unknownIds = requestedIds.filter((tagId) => !allowedIds.has(tagId));
        if (unknownIds.length > 0) throw new Error(`Etiqueta não encontrada neste funil: ${unknownIds.join(", ")}.`);

        const currentIds = new Set((await prisma.leadTag.findMany({ where: { leadId }, select: { tagId: true } })).map((leadTag) => leadTag.tagId));
        const toAdd = [...new Set(addTagIds)].filter((tagId) => !currentIds.has(tagId));
        const toRemove = [...new Set(removeTagIds)].filter((tagId) => currentIds.has(tagId));
        const actor = await loadActor(caller);
        if (toAdd.length > 0) await addLeadTagsRecord({ actor, via: caller.label, leadId, tagIds: toAdd });
        if (toRemove.length > 0) await removeLeadTagsRecord({ actor, via: caller.label, leadId, tagIds: toRemove });
        const tags = await prisma.leadTag.findMany({ where: { leadId }, select: { tag: { select: { id: true, name: true } } } });
        return { leadId, tags: tags.map((leadTag) => leadTag.tag) };
      }),
  );

  server.registerTool(
    "tracking_add_note",
    {
      description: "Anota no histórico do lead (aparece na jornada dele na tela). Não muda coluna nem situação.",
      inputSchema: { leadId: z.string(), notes: z.string().trim().min(1).max(5000) },
    },
    ({ leadId, notes }) =>
      runTrackingTool(caller, async () => {
        await loadLead(caller, leadId, { forEdit: true });
        const entry = await addLeadNoteRecord({ actor: await loadActor(caller), via: caller.label, leadId, notes });
        return { leadId, noteId: entry.id, at: toDay(entry.createdAt) };
      }),
  );

  registerLeadLifecycleTools(server, caller);
  registerTrackingStructureTools(server, caller);
  registerTagTools(server, caller);
}

function registerLeadLifecycleTools(server: McpServer, caller: ExternalAiCaller) {
  server.registerTool(
    "tracking_close_lead",
    {
      description:
        "Encerra o lead como ganho ou perdido. O motivo (reasonId de tracking_list_trackings) decide qual: motivo de ganho = ganho. Ganho cria a conta a receber no Financeiro e pode disparar Gatilhos Automáticos: confirme com o usuário antes.",
      inputSchema: { leadId: z.string(), reasonId: z.string(), observation: z.string().trim().max(2000).optional() },
    },
    ({ leadId, reasonId, observation }) =>
      runTrackingTool(caller, async () => {
        const { lead, tracking } = await loadLead(caller, leadId, { forEdit: true });
        const { currentAction } = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id }, select: { currentAction: true } });
        if (currentAction !== "ACTIVE") throw new Error(`Este lead não está em andamento (situação: ${currentAction}).`);
        const reason = await prisma.winLossReason.findFirst({ where: { id: reasonId, trackingId: tracking.id, isActive: true }, select: { id: true } });
        if (!reason) throw new Error("Motivo não encontrado neste funil. Use um reasonId de tracking_list_trackings.");
        const closed = await closeLeadRecord({ actor: await loadActor(caller), via: caller.label, leadId: lead.id, reasonId: reason.id, observation });
        return { leadId: lead.id, situation: closed.situation === "WON" ? "ganho" : "perdido", reason: closed.reason.name };
      }),
  );

  server.registerTool(
    "tracking_trash_lead",
    {
      description:
        "Manda o lead para a lixeira, como o \"Excluir\" da tela: some do funil, mas o histórico fica. Pede confirm: true depois do \"sim\" do usuário.",
      inputSchema: { leadId: z.string(), confirm: confirmInput },
    },
    ({ leadId, confirm }) =>
      runTrackingTool(caller, async () => {
        const { lead } = await loadLead(caller, leadId, { forEdit: true });
        const { currentAction } = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id }, select: { currentAction: true } });
        if (currentAction === "DELETED") throw new Error("Este lead já está na lixeira.");
        if (confirm !== true) throw new Error(CONFIRM_REQUIRED);
        const trashed = await trashLeadRecord({ actor: await loadActor(caller), via: caller.label, leadId: lead.id });
        return { leadId: trashed.id, name: trashed.name, situation: "lixeira" };
      }),
  );
}

function registerTrackingStructureTools(server: McpServer, caller: ExternalAiCaller) {
  server.registerTool(
    "tracking_create_tracking",
    {
      description:
        "Cria um funil com você de dono. Ele já nasce com 3 colunas (Início, Em andamento, Fim), motivos de ganho/perda e fluxos-padrão desligados; renomeie ou crie colunas depois. Sem organizationId, usa sua única empresa.",
      inputSchema: {
        name: z.string().trim().min(1).max(120),
        description: z.string().trim().max(2000).optional(),
        organizationId: z.string().optional(),
      },
    },
    (input) =>
      runTrackingTool(caller, async () => {
        const memberships = await prisma.member.findMany({
          where: { userId: caller.userId, ...(caller.credential === "key" ? { organizationId: { in: caller.organizationIds } } : {}) },
          select: { organization: { select: { id: true, name: true } } },
        });
        const organizations = memberships.map((membership) => membership.organization);
        const organization = input.organizationId
          ? organizations.find((candidate) => candidate.id === input.organizationId)
          : organizations.length === 1
            ? organizations[0]
            : undefined;
        if (!organization) {
          throw new Error(`Diga em qual empresa criar (organizationId): ${organizations.map((candidate) => `${candidate.name} (${candidate.id})`).join(", ") || "nenhuma disponível"}.`);
        }
        const tracking = await createTrackingRecord({
          actor: await loadActor(caller),
          via: caller.label,
          organizationId: organization.id,
          name: input.name,
          description: input.description,
        });
        const columns = await prisma.status.findMany({ where: { trackingId: tracking.id }, orderBy: { order: "asc" }, select: { id: true, name: true } });
        return { trackingId: tracking.id, name: tracking.name, organization, columns: columns.map((column) => ({ statusId: column.id, name: column.name })), openPath: `/tracking/${tracking.id}` };
      }),
  );

  server.registerTool(
    "tracking_update_tracking",
    {
      description: "Muda o nome ou a descrição do funil. Precisa ser dono ou administrador dele.",
      inputSchema: { trackingId: z.string(), name: z.string().trim().min(1).max(120).optional(), description: z.string().trim().max(2000).optional() },
    },
    ({ trackingId, name, description }) =>
      runTrackingTool(caller, async () => {
        const tracking = await loadTracking(caller, trackingId, { access: "manage" });
        if (name === undefined && description === undefined) throw new Error("Nada para mudar: mande name ou description.");
        const updated = await updateTrackingRecord({ actor: await loadActor(caller), via: caller.label, organizationId: tracking.organizationId, trackingId, data: { name, description } });
        return { trackingId: updated.id, name: updated.name, description: updated.description };
      }),
  );

  server.registerTool(
    "tracking_archive_tracking",
    {
      description:
        "Arquiva o funil: ele some da tela para todos. A regra é apagar de vez, com os leads, depois de 30 dias, mas não prometa a data ao usuário. Só dono, administrador ou moderador da empresa. Pede confirm: true depois do \"sim\" do usuário.",
      inputSchema: { trackingId: z.string(), confirm: confirmInput },
    },
    ({ trackingId, confirm }) =>
      runTrackingTool(caller, async () => {
        const tracking = await loadTracking(caller, trackingId, { forEdit: false });
        const organizationRole = await loadOrganizationRole(caller, tracking.organizationId);
        if (!organizationRole || !ORG_MANAGER_ROLES.includes(organizationRole)) {
          throw new Error("Só o dono, um administrador ou um moderador da empresa arquiva funil.");
        }
        if (confirm !== true) {
          const leadCount = await prisma.lead.count({ where: { trackingId, currentAction: { not: "DELETED" } } });
          throw new Error(`O funil "${tracking.name}" tem ${leadCount} lead(s), que serão apagados em 30 dias. ${CONFIRM_REQUIRED}`);
        }
        const archived = await archiveTrackingRecord({ actor: await loadActor(caller), via: caller.label, organizationId: tracking.organizationId, trackingId });
        return { trackingId: archived.id, name: archived.name, archived: true, deletedForeverInDays: 30 };
      }),
  );

  server.registerTool(
    "tracking_add_participants",
    {
      description:
        "Põe pessoas da empresa no funil. Papel: ADMIN (gerencia o funil), MEMBER (mexe nos leads) ou VIEWER (só vê). Quem já participa continua com o papel que tem (volta em alreadyParticipating, com o papel atual). Precisa ser dono ou administrador do funil.",
      inputSchema: { trackingId: z.string(), userIds: z.array(z.string()).min(1).max(20), role: z.enum(PARTICIPANT_ROLES) },
    },
    ({ trackingId, userIds, role }) =>
      runTrackingTool(caller, async () => {
        const tracking = await loadTracking(caller, trackingId, { access: "manage" });
        const uniqueUserIds = [...new Set(userIds)];
        const existing = await prisma.trackingParticipant.findMany({
          where: { trackingId, userId: { in: uniqueUserIds } },
          select: { userId: true, role: true, user: { select: { name: true } } },
        });
        const existingIds = new Set(existing.map((participant) => participant.userId));
        const newUserIds = uniqueUserIds.filter((userId) => !existingIds.has(userId));
        const added = newUserIds.length
          ? await addTrackingParticipantsRecord({ actor: await loadActor(caller), via: caller.label, organizationId: tracking.organizationId, trackingId, userIds: newUserIds, role })
          : [];
        const addedIds = new Set(added.map((participant) => participant.userId));
        const notMembers = newUserIds.filter((userId) => !addedIds.has(userId));
        return {
          trackingId,
          role,
          added,
          ...(existing.length
            ? { alreadyParticipating: existing.map((participant) => ({ userId: participant.userId, name: participant.user.name, currentRole: participant.role })) }
            : {}),
          ...(notMembers.length ? { notInOrganization: notMembers } : {}),
        };
      }),
  );

  server.registerTool(
    "tracking_remove_participant",
    {
      description: "Tira uma pessoa do funil (ela deixa de ver os leads dele). Não tira o último dono. Precisa ser dono ou administrador do funil. Pede confirm: true.",
      inputSchema: { trackingId: z.string(), userId: z.string(), confirm: confirmInput },
    },
    ({ trackingId, userId, confirm }) =>
      runTrackingTool(caller, async () => {
        await loadTracking(caller, trackingId, { access: "manage" });
        const participant = await prisma.trackingParticipant.findUnique({ where: { userId_trackingId: { userId, trackingId } }, select: { role: true } });
        if (!participant) throw new Error("Esta pessoa não participa do funil.");
        await assertNotLastTrackingOwner(trackingId, participant.role);
        if (confirm !== true) throw new Error(CONFIRM_REQUIRED);
        const removed = await removeTrackingParticipantRecord({ actor: await loadActor(caller), via: caller.label, trackingId, userId });
        return { trackingId, userId, name: removed.participantName, removed: true };
      }),
  );

  server.registerTool(
    "tracking_create_column",
    {
      description: "Cria uma coluna no fim do funil. Para pôr em outro lugar, use tracking_update_column com position. Precisa ser dono ou administrador do funil.",
      inputSchema: { trackingId: z.string(), name: z.string().trim().min(1).max(80), color: HEX_COLOR.optional() },
    },
    ({ trackingId, name, color }) =>
      runTrackingTool(caller, async () => {
        const tracking = await loadTracking(caller, trackingId, { access: "manage" });
        const status = await createStatusRecord({ actor: await loadActor(caller), via: caller.label, organizationId: tracking.organizationId, trackingId, name, color });
        return { statusId: status.id, name: status.name, trackingId };
      }),
  );

  server.registerTool(
    "tracking_update_column",
    {
      description:
        "Muda nome, cor, SLA (horas que o lead pode ficar na coluna; null tira) ou posição (1 = primeira) da coluna. Mande só o que muda. Precisa ser dono ou administrador do funil.",
      inputSchema: {
        statusId: z.string(),
        name: z.string().trim().min(1).max(80).optional(),
        color: HEX_COLOR.optional(),
        slaHours: z.number().int().min(1).max(8760).nullable().optional(),
        position: z.number().int().min(1).max(200).optional(),
      },
    },
    ({ statusId, position, ...fields }) =>
      runTrackingTool(caller, async () => {
        const { status, tracking } = await loadColumn(caller, statusId);
        if (position === undefined && Object.values(fields).every((value) => value === undefined)) {
          throw new Error("Nada para mudar: mande name, color, slaHours ou position.");
        }
        if (Object.values(fields).some((value) => value !== undefined)) await updateStatusRecord({ statusId: status.id, ...fields });
        if (position !== undefined) await moveStatusRecord({ statusId: status.id, trackingId: tracking.id, position });
        const columns = await prisma.status.findMany({
          where: { trackingId: tracking.id },
          orderBy: [{ order: "asc" }, { createdAt: "asc" }],
          select: { id: true, name: true, color: true, slaHours: true },
        });
        return { trackingId: tracking.id, columns: columns.map((column) => ({ statusId: column.id, name: column.name, color: column.color, slaHours: column.slaHours })) };
      }),
  );

  server.registerTool(
    "tracking_delete_column",
    {
      description:
        "Apaga uma coluna vazia. Recusa coluna com qualquer lead (mova antes), coluna usada por Gatilhos Automáticos e coluna do sistema. Precisa ser dono ou administrador do funil. Pede confirm: true.",
      inputSchema: { statusId: z.string(), confirm: confirmInput },
    },
    ({ statusId, confirm }) =>
      runTrackingTool(caller, async () => {
        const { status } = await loadColumn(caller, statusId);
        if (status.systemKey) throw new Error(`A coluna "${status.name}" é usada pelo sistema (${status.systemKey}) e não pode ser apagada.`);
        const leadCount = await prisma.lead.count({ where: { statusId } });
        if (leadCount > 0) throw new Error(`A coluna "${status.name}" tem ${leadCount} lead(s), contando ganhos, perdidos e lixeira. Mova-os antes.`);
        const workflows = await findStatusReferencedWorkflows(statusId);
        if (workflows.length > 0) {
          throw new Error(`A coluna "${status.name}" é usada nos Gatilhos Automáticos: ${workflows.map((workflow) => workflow.name).join(", ")}. Ajuste esses fluxos na tela antes.`);
        }
        if (confirm !== true) throw new Error(CONFIRM_REQUIRED);
        await deleteStatusRecord({ actor: await loadActor(caller), via: caller.label, statusId });
        return { statusId, name: status.name, deleted: true };
      }),
  );
}

function registerTagTools(server: McpServer, caller: ExternalAiCaller) {
  server.registerTool(
    "tracking_create_tag",
    {
      description: "Cria uma etiqueta da empresa, que vale em todos os funis dela. Recusa nome repetido.",
      inputSchema: {
        organizationId: z.string().describe("De tracking_list_trackings"),
        name: z.string().trim().min(2).max(60),
        color: HEX_COLOR.optional(),
        description: z.string().trim().max(500).optional(),
      },
    },
    (input) =>
      runTrackingTool(caller, async () => {
        await assertCanEditOrganizationTags(caller, input.organizationId, "canCreate");
        const tag = await createTagRecord({ actor: await loadActor(caller), via: caller.label, ...input });
        return { tagId: tag.id, name: tag.name, color: tag.color, organizationId: tag.organizationId };
      }),
  );

  server.registerTool(
    "tracking_update_tag",
    {
      description: "Muda nome, cor ou descrição da etiqueta, ou tira do arquivo (restore: true). Vale para todos os leads que já têm a etiqueta.",
      inputSchema: {
        tagId: z.string(),
        name: z.string().trim().min(2).max(60).optional(),
        color: HEX_COLOR.optional(),
        description: z.string().trim().max(500).nullable().optional(),
        restore: z.boolean().optional(),
      },
    },
    ({ tagId, ...fields }) =>
      runTrackingTool(caller, async () => {
        const tag = await loadTag(caller, tagId, "canEdit");
        if (Object.values(fields).every((value) => value === undefined)) throw new Error("Nada para mudar: mande name, color, description ou restore.");
        const updated = await updateTagRecord({ actor: await loadActor(caller), via: caller.label, tagId: tag.id, ...fields });
        return { tagId: updated.id, name: updated.name, color: updated.color, description: updated.description, archived: updated.archivedAt !== null };
      }),
  );

  server.registerTool(
    "tracking_archive_tag",
    {
      description:
        "Arquiva a etiqueta: ela deixa de aparecer para escolher, mas o histórico dos leads continua mostrando. Volta com tracking_update_tag restore: true. Pede confirm: true.",
      inputSchema: { tagId: z.string(), confirm: confirmInput },
    },
    ({ tagId, confirm }) =>
      runTrackingTool(caller, async () => {
        const tag = await loadTag(caller, tagId, "canDelete");
        if (tag.archivedAt) throw new Error(`A etiqueta "${tag.name}" já está arquivada.`);
        if (confirm !== true) {
          const leadCount = await prisma.leadTag.count({ where: { tagId } });
          throw new Error(`A etiqueta "${tag.name}" está em ${leadCount} lead(s). ${CONFIRM_REQUIRED}`);
        }
        await archiveTagRecord({ actor: await loadActor(caller), via: caller.label, tagId });
        return { tagId, name: tag.name, archived: true };
      }),
  );
}
