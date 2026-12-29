import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import prisma from "@/lib/prisma";
import { loadApprovedTemplates } from "@/app/router/integrations/list-whatsapp-templates";
import { createWorkspaceAction, moveWorkspaceAction } from "@/features/actions/server/lib/action-commands";
import { resolveActionAccess } from "@/features/actions/server/lib/can-edit-action";
import type { ChecklistTemplateItem, ClientJourneyMessage } from "@/features/leads/lib/client-journey-template";
import { assertOrgManager, getClientPanel, requireVisibleLead, startClientJourney, updateClientJourneyItem, updateOrgPanelLabels } from "@/features/leads/server/client-journey";
import {
  addJourneyStage,
  createJourneyBoard,
  deleteJourneyStage,
  getJourneyConfig,
  reorderJourneyStages,
  saveJourneyStage,
  setBoardAsJourney,
  updateJourneyBoard,
} from "@/features/leads/server/client-journey-config";
import { notifyClientJourneyItemDone } from "@/features/leads/server/client-journey-messages";
import { getJourneyBoard, getJourneyHome } from "@/features/leads/server/client-journey-overview";
import type { ExternalAiCaller } from "../access-tokens";
import {
  dateField,
  listPermittedOrganizationIds,
  loadActor,
  loadOrganizationContext,
  logWorkspaceActivity,
  type OrganizationContext,
  parseOptionalDate,
  runWorkspaceTool,
} from "./workspace-mcp-tools";

// Acompanhamento de clientes pelo MCP (spec 0193, RF-25). Fica no app Workspace: a jornada é um quadro dele, e quem já
// está conectado não precisa gerar chave nova. As regras são as mesmas funções usadas pelas telas.

const STAGES_PER_JOURNEY = 20;
const ITEMS_PER_STAGE = 60;
const CLIENTS_PER_CALL = 20;
const JOURNEY_NOT_FOUND = "Jornada não encontrada. Use journey_list para ver os ids.";

const messageInput = z
  .object({
    text: z.string().trim().max(1000).optional().describe("Texto do WhatsApp. Aceita {{nome}}, {{item}} e {{etapa}}"),
    template: z
      .object({
        templateName: z.string().min(1),
        languageCode: z.string().min(1).describe("Ex.: pt_BR"),
        headerParameters: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
        bodyParameters: z.array(z.string().trim().min(1).max(500)).max(50).optional().describe("Um por variável, na ordem. Texto fixo ou {{nome}}, {{item}}, {{etapa}}"),
      })
      .optional()
      .describe("Modelo aprovado da Meta para quando a janela de 24h estiver fechada (só número oficial). Veja em flowastro_list_templates"),
  })
  .describe("Mensagem que o cliente recebe quando o item é concluído");
type MessageInput = z.infer<typeof messageInput>;

const itemFields = {
  title: z.string().trim().min(1).max(200),
  dueInDays: z.number().int().min(0).max(3650).nullable().optional().describe("Prazo em dias, contado da chegada do cliente na etapa. null = sem prazo"),
  responsibleId: z.string().nullable().optional().describe("Id de uma pessoa da equipe (people em journey_get_config)"),
  isClientVisible: z.boolean().optional().describe("Aparece no link de acompanhamento do cliente. Padrão: não"),
  formId: z.string().nullable().optional().describe("Formulário que conclui o item quando o cliente responde (forms_list_forms)"),
  message: messageInput.nullable().optional().describe("null tira a mensagem"),
};
const itemInput = z.object(itemFields);
type ItemInput = z.infer<typeof itemInput>;
const stageName = z.string().trim().min(1).max(80);

async function loadOrganization(caller: ExternalAiCaller, organizationId: string): Promise<OrganizationContext> {
  const organization = await loadOrganizationContext(caller, organizationId);
  if (!organization) throw new Error("Empresa não encontrada, ou você não faz parte dela.");
  return organization;
}

async function loadBoardOrganization(caller: ExternalAiCaller, workspaceId: string, options: { forConfig: boolean }): Promise<OrganizationContext> {
  const workspace = await prisma.workspace.findFirst({ where: { id: workspaceId, isArchived: false }, select: { organizationId: true } });
  const organization = workspace && (await loadOrganizationContext(caller, workspace.organizationId));
  if (!organization) throw new Error(JOURNEY_NOT_FOUND);
  if (options.forConfig) assertOrgManager(organization, caller.userId);
  return organization;
}

/** Etapa de uma jornada, com a configuração atual dela, para quem pode configurar. */
async function loadStage(caller: ExternalAiCaller, stageId: string) {
  const column = await prisma.workspaceColumn.findUnique({ where: { id: stageId }, select: { workspaceId: true } });
  if (!column) throw new Error("Etapa não encontrada. Use journey_get_config para ver os ids.");
  const organization = await loadBoardOrganization(caller, column.workspaceId, { forConfig: true });
  const { board } = await getJourneyConfig({ org: organization, workspaceId: column.workspaceId });
  const stage = board.stages.find((candidate) => candidate.id === stageId);
  if (!stage) throw new Error("Etapa não encontrada. Use journey_get_config para ver os ids.");
  return { organization, board, stage };
}

/** Confere o modelo no número que envia e completa os textos dele; sem número fixo, procura nos números oficiais da empresa. */
async function resolveTemplate(organizationId: string, senderTrackingId: string | null, input: NonNullable<MessageInput["template"]>): Promise<NonNullable<ClientJourneyMessage["template"]>> {
  const numbers = await prisma.whatsAppInstance.findMany({
    where: { organizationId, provider: "META_CLOUD", ...(senderTrackingId ? { trackingId: senderTrackingId } : {}) },
    select: { trackingId: true },
  });
  if (numbers.length === 0) {
    throw new Error(senderTrackingId ? "O número que envia as mensagens desta jornada não é da API oficial: tire o template e use só o texto." : "A empresa não tem número da API oficial: tire o template e use só o texto.");
  }
  const lists = await Promise.allSettled(numbers.map(({ trackingId }) => loadApprovedTemplates({ trackingId, organizationId })));
  const templates = lists.flatMap((list) => (list.status === "fulfilled" ? list.value : []));
  if (lists.every((list) => list.status === "rejected")) throw new Error("Não consegui ler os templates na Meta agora. Tente de novo em instantes, ou grave só o texto.");
  const template = templates.find((candidate) => candidate.name === input.templateName && candidate.language === input.languageCode);
  if (!template) throw new Error(`O template "${input.templateName}" (${input.languageCode}) não está aprovado no número que envia. Veja a lista em flowastro_list_templates.`);
  if (!template.flowSendable) throw new Error(`O template "${input.templateName}" usa mídia ou botão com variável e não pode ser enviado aqui.`);
  const headerParameters = input.headerParameters ?? [];
  const bodyParameters = input.bodyParameters ?? [];
  if (headerParameters.length !== template.headerVariableCount || bodyParameters.length !== template.bodyVariableCount) {
    throw new Error(
      `O template "${input.templateName}" pede ${template.headerVariableCount} variável(is) no título e ${template.bodyVariableCount} no corpo ("${template.bodyText}"). Mande uma por posição em headerParameters e bodyParameters.`,
    );
  }
  return { templateName: template.name, languageCode: template.language, headerText: template.headerText, bodyText: template.bodyText, headerParameters, bodyParameters };
}

async function toMessage(organizationId: string, senderTrackingId: string | null, input: MessageInput | null | undefined): Promise<ClientJourneyMessage | null> {
  if (!input || (!input.text && !input.template)) return null;
  return { text: input.text ?? "", template: input.template ? await resolveTemplate(organizationId, senderTrackingId, input.template) : null };
}

function assertResponsible(peopleIds: string[], responsibleId: string | null | undefined) {
  if (responsibleId && !peopleIds.includes(responsibleId)) throw new Error("O responsável precisa ser uma pessoa da equipe com acesso a este quadro.");
}

async function toTemplateItem(context: { organizationId: string; senderTrackingId: string | null; peopleIds: string[] }, input: ItemInput): Promise<ChecklistTemplateItem> {
  assertResponsible(context.peopleIds, input.responsibleId);
  return { ...input, message: await toMessage(context.organizationId, context.senderTrackingId, input.message) };
}

async function describeConfig(organization: OrganizationContext, workspaceId: string) {
  const { board, labels, trackings } = await getJourneyConfig({ org: organization, workspaceId });
  return {
    journeyId: board.id,
    name: board.name,
    labels,
    sender: board.senderTrackingId
      ? { trackingId: board.senderTrackingId, name: trackings.find((tracking) => tracking.id === board.senderTrackingId)?.name ?? null }
      : "automático: o número da conversa de cada cliente",
    stages: board.stages.map((stage) => ({ stageId: stage.id, name: stage.name, clientCount: stage.clientCount, items: stage.items.map(({ id, ...item }) => ({ itemId: id, ...item })) })),
    people: board.members,
    numbers: trackings.filter((tracking) => tracking.hasNumber).map(({ id, name, phoneNumber, isOfficial }) => ({ trackingId: id, name, phoneNumber, isOfficial })),
    openPath: `/acompanhamento/${board.id}/configurar`,
  };
}

export function registerClientJourneyMcpTools(server: McpServer, caller: ExternalAiCaller) {
  const logConfig = (organizationId: string, action: string, label: string, journey: { id: string; name: string }) =>
    logWorkspaceActivity(caller, organizationId, { action, label, resource: journey.name, resourceId: journey.id });

  // ── Configuração ────────────────────────────────────────────────────────
  server.registerTool(
    "journey_list",
    {
      description:
        "Jornadas de acompanhamento de clientes das suas empresas: etapas com os ids, quantos clientes há em cada uma e quantos têm item vencido. Comece por aqui. canConfigure diz se você pode criar e mudar jornadas nessa empresa.",
      inputSchema: { organizationId: z.string().optional().describe("Só esta empresa") },
    },
    ({ organizationId }) =>
      runWorkspaceTool(caller, async () => {
        const organizationIds = organizationId ? [organizationId] : await listPermittedOrganizationIds(caller);
        const names = new Map(
          (await prisma.organization.findMany({ where: { id: { in: organizationIds } }, select: { id: true, name: true } })).map((organization) => [organization.id, organization.name]),
        );
        return Promise.all(
          organizationIds.map(async (id) => {
            const home = await getJourneyHome({ org: await loadOrganization(caller, id), userId: caller.userId });
            return {
              organizationId: id,
              organizationName: names.get(id),
              canConfigure: home.canConfigure,
              journeys: home.boards.map((board) => ({
                journeyId: board.id,
                name: board.name,
                clientCount: board.clientCount,
                overdueCount: board.overdueCount,
                stages: board.stages.map((stage) => ({ stageId: stage.id, name: stage.name, clientCount: stage.clientCount })),
              })),
            };
          }),
        );
      }),
  );

  server.registerTool(
    "journey_get_config",
    {
      description:
        "Configuração completa de uma jornada: etapas, itens do checklist com ids, prazos, responsáveis e mensagens, pessoas da equipe, números de WhatsApp e quem envia. Leia antes de mudar qualquer coisa.",
      inputSchema: { journeyId: z.string() },
    },
    ({ journeyId }) => runWorkspaceTool(caller, async () => describeConfig(await loadBoardOrganization(caller, journeyId, { forConfig: true }), journeyId)),
  );

  server.registerTool(
    "journey_create",
    {
      description:
        "Cria uma jornada de acompanhamento inteira numa chamada: nome, etapas na ordem, itens do checklist de cada etapa e as mensagens. Ou copia outra jornada com copyFromJourneyId. Vira um quadro do Workspace com todos da empresa. ANTES: mostre ao usuário as etapas, os itens e principalmente os textos das mensagens, e espere o sim dele.",
      inputSchema: {
        organizationId: z.string(),
        name: stageName,
        stages: z
          .array(z.object({ name: stageName, items: z.array(itemInput).max(ITEMS_PER_STAGE).default([]) }))
          .min(1)
          .max(STAGES_PER_JOURNEY)
          .optional(),
        copyFromJourneyId: z.string().optional(),
        senderTrackingId: z.string().optional().describe("Tracking cujo número manda todas as mensagens. Sem ele, cada cliente recebe pelo número em que já conversa"),
      },
    },
    ({ organizationId, name, stages, copyFromJourneyId, senderTrackingId }) =>
      runWorkspaceTool(caller, async () => {
        const organization = await loadOrganization(caller, organizationId);
        assertOrgManager(organization, caller.userId);
        if (stages && copyFromJourneyId) throw new Error("Mande stages ou copyFromJourneyId, não os dois.");
        if (senderTrackingId && !(await prisma.whatsAppInstance.count({ where: { trackingId: senderTrackingId, organizationId } }))) {
          throw new Error("Esse tracking não tem número de WhatsApp conectado.");
        }
        // Tudo conferido antes de gravar: um item errado não deixa meia jornada criada.
        const context = { organizationId, senderTrackingId: senderTrackingId ?? null, peopleIds: organization.members.map((member) => member.userId) };
        const readyStages: { name: string; items: ChecklistTemplateItem[] }[] = [];
        for (const stage of stages ?? []) {
          const items: ChecklistTemplateItem[] = [];
          for (const item of stage.items) items.push(await toTemplateItem(context, item));
          readyStages.push({ name: stage.name, items });
        }
        const { workspaceId } = await createJourneyBoard({ org: organization, userId: caller.userId, name, copyFromId: copyFromJourneyId, stages: stages ? readyStages : undefined });
        if (senderTrackingId) await updateJourneyBoard({ org: organization, workspaceId, senderTrackingId });
        await logConfig(organizationId, "journey.created", `Criou a jornada "${name}"`, { id: workspaceId, name });
        return describeConfig(organization, workspaceId);
      }),
  );

  server.registerTool(
    "journey_update",
    {
      description:
        "Muda o nome da jornada ou o tracking que envia as mensagens (null = o número da conversa de cada cliente). Trocar o número vale para os clientes que já estão nela: confirme com o usuário. Os templates já escolhidos precisam existir no número novo.",
      inputSchema: { journeyId: z.string(), name: stageName.optional(), senderTrackingId: z.string().nullable().optional() },
    },
    ({ journeyId, name, senderTrackingId }) =>
      runWorkspaceTool(caller, async () => {
        if (name === undefined && senderTrackingId === undefined) throw new Error("Nada para mudar: mande name ou senderTrackingId.");
        const organization = await loadBoardOrganization(caller, journeyId, { forConfig: true });
        await updateJourneyBoard({ org: organization, workspaceId: journeyId, name, senderTrackingId });
        const config = await describeConfig(organization, journeyId);
        await logConfig(organization.id, "journey.updated", `Mudou a jornada "${config.name}"`, { id: journeyId, name: config.name });
        return config;
      }),
  );

  server.registerTool(
    "journey_set_active",
    {
      description:
        "Liga um quadro do Workspace como jornada (workspaceId de workspace_list_workspaces; as colunas viram etapas) ou desliga uma jornada. Desligar tira do acompanhamento e do link do cliente, mas o quadro e os cards continuam no Workspace. Para desligar, chame sem confirm, mostre o resumo e só mande confirm: true depois do sim do usuário.",
      inputSchema: { workspaceId: z.string(), isActive: z.boolean(), confirm: z.boolean().optional() },
    },
    ({ workspaceId, isActive, confirm }) =>
      runWorkspaceTool(caller, async () => {
        const organization = await loadBoardOrganization(caller, workspaceId, { forConfig: true });
        const workspace = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true } });
        if (!isActive && !confirm) {
          const clientCount = await prisma.action.count({ where: { workspaceId, isArchived: false, leadId: { not: null } } });
          return { needsConfirmation: true, summary: `Desligar a jornada "${workspace.name}", com ${clientCount} cliente(s). Eles saem do acompanhamento e do link do cliente; os cards continuam no Workspace.` };
        }
        await setBoardAsJourney({ org: organization, workspaceId, isClientJourney: isActive });
        await logConfig(organization.id, isActive ? "journey.enabled" : "journey.disabled", `${isActive ? "Ligou" : "Desligou"} a jornada "${workspace.name}"`, { id: workspaceId, name: workspace.name });
        return isActive ? describeConfig(organization, workspaceId) : { workspaceId, isActive: false, openPath: `/workspaces/${workspaceId}` };
      }),
  );

  server.registerTool(
    "journey_create_stage",
    {
      description: "Cria uma etapa no fim da jornada, já com os itens do checklist se quiser. Clientes que já estão na jornada recebem os itens quando chegarem nela. Para mudar a posição, journey_reorder.",
      inputSchema: { journeyId: z.string(), name: stageName, items: z.array(itemInput).max(ITEMS_PER_STAGE).optional() },
    },
    ({ journeyId, name, items }) =>
      runWorkspaceTool(caller, async () => {
        const organization = await loadBoardOrganization(caller, journeyId, { forConfig: true });
        const { board } = await getJourneyConfig({ org: organization, workspaceId: journeyId });
        if (board.stages.length >= STAGES_PER_JOURNEY) throw new Error(`Cada jornada tem no máximo ${STAGES_PER_JOURNEY} etapas.`);
        const context = { organizationId: organization.id, senderTrackingId: board.senderTrackingId, peopleIds: board.members.map((member) => member.id) };
        const readyItems: ChecklistTemplateItem[] = [];
        for (const item of items ?? []) readyItems.push(await toTemplateItem(context, item));
        const { stageId } = await addJourneyStage({ org: organization, workspaceId: journeyId, name });
        if (readyItems.length > 0) await saveJourneyStage({ org: organization, stageId, items: { previous: [], next: readyItems } });
        await logConfig(organization.id, "journey.stage.created", `Criou a etapa "${name}" na jornada "${board.name}"`, board);
        return { stageId, name, itemCount: readyItems.length };
      }),
  );

  server.registerTool(
    "journey_update_stage",
    {
      description: "Muda o nome de uma etapa. Os itens dela mudam em journey_save_item e journey_delete_item.",
      inputSchema: { stageId: z.string(), name: stageName },
    },
    ({ stageId, name }) =>
      runWorkspaceTool(caller, async () => {
        const { organization, board, stage } = await loadStage(caller, stageId);
        await saveJourneyStage({ org: organization, stageId, name });
        await logConfig(organization.id, "journey.stage.updated", `Renomeou a etapa "${stage.name}" para "${name}"`, board);
        return { stageId, name };
      }),
  );

  server.registerTool(
    "journey_delete_stage",
    {
      description: "Apaga uma etapa com os itens e as mensagens dela. Só etapa sem clientes (mova antes com journey_move_client). Chame sem confirm, mostre o resumo e só mande confirm: true depois do sim: não tem volta.",
      inputSchema: { stageId: z.string(), confirm: z.boolean().optional() },
    },
    ({ stageId, confirm }) =>
      runWorkspaceTool(caller, async () => {
        const { organization, board, stage } = await loadStage(caller, stageId);
        if (!confirm) return { needsConfirmation: true, summary: `Apagar a etapa "${stage.name}" da jornada "${board.name}", com ${stage.items.length} item(ns) e ${stage.clientCount} cliente(s) nela. Não tem volta.` };
        await deleteJourneyStage({ org: organization, stageId });
        await logConfig(organization.id, "journey.stage.deleted", `Apagou a etapa "${stage.name}" da jornada "${board.name}"`, board);
        return { stageId, deleted: true };
      }),
  );

  server.registerTool(
    "journey_save_item",
    {
      description:
        "Cria um item no checklist de uma etapa (sem itemId) ou muda um que existe (com itemId, só os campos enviados). A mensagem sai para o cliente assim que alguém conclui o item, uma vez por cliente. Mudar a mensagem vale também para quem já está na jornada; os outros campos, só para quem entrar depois. ANTES de gravar mensagem, mostre o texto ao usuário e espere o sim.",
      inputSchema: { stageId: z.string(), itemId: z.string().optional(), ...itemFields, title: itemFields.title.optional().describe("Obrigatório ao criar") },
    },
    ({ stageId, itemId, ...changes }) =>
      runWorkspaceTool(caller, async () => {
        const { organization, board, stage } = await loadStage(caller, stageId);
        const existing = itemId ? stage.items.find((item) => item.id === itemId) : undefined;
        if (itemId && !existing) throw new Error("Item não encontrado nesta etapa. Use journey_get_config para ver os ids.");
        const title = changes.title ?? existing?.title;
        if (!title) throw new Error("Diga o título do item.");
        if (!existing && stage.items.length >= ITEMS_PER_STAGE) throw new Error(`Cada etapa tem no máximo ${ITEMS_PER_STAGE} itens.`);
        assertResponsible(board.members.map((member) => member.id), changes.responsibleId);
        const { message, ...fields } = changes;
        const definedFields = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
        const saved: ChecklistTemplateItem = {
          ...existing,
          ...definedFields,
          title,
          message: message === undefined ? (existing?.message ?? null) : await toMessage(organization.id, board.senderTrackingId, message),
        };
        await saveJourneyStage({ org: organization, stageId, items: { previous: stage.items, next: existing ? stage.items.map((item) => (item.id === itemId ? saved : item)) : [...stage.items, saved] } });
        await logConfig(organization.id, "journey.item.saved", `${existing ? "Mudou" : "Criou"} o item "${title}" na etapa "${stage.name}"`, board);
        const { stage: updatedStage } = await loadStage(caller, stageId);
        const { id, ...item } = existing ? updatedStage.items.find((candidate) => candidate.id === itemId)! : updatedStage.items.at(-1)!;
        const form = changes.formId ? await prisma.form.findUnique({ where: { id: changes.formId }, select: { published: true } }) : null;
        const warning = form && !form.published ? "O formulário ainda é rascunho: o cliente só vê o botão de preencher depois que ele for publicado." : undefined;
        return { stageId, itemId: id, ...item, warning };
      }),
  );

  server.registerTool(
    "journey_delete_item",
    {
      description: "Tira um item do checklist da etapa. Quem já está na jornada continua com ele no card, mas sem a mensagem. Chame sem confirm, mostre o resumo e só mande confirm: true depois do sim.",
      inputSchema: { stageId: z.string(), itemId: z.string(), confirm: z.boolean().optional() },
    },
    ({ stageId, itemId, confirm }) =>
      runWorkspaceTool(caller, async () => {
        const { organization, board, stage } = await loadStage(caller, stageId);
        const item = stage.items.find((candidate) => candidate.id === itemId);
        if (!item) throw new Error("Item não encontrado nesta etapa. Use journey_get_config para ver os ids.");
        if (!confirm) return { needsConfirmation: true, summary: `Tirar "${item.title}" do checklist da etapa "${stage.name}"${item.message ? ", junto com a mensagem ao cliente" : ""}.` };
        await saveJourneyStage({ org: organization, stageId, items: { previous: stage.items, next: stage.items.filter((candidate) => candidate.id !== itemId) } });
        await logConfig(organization.id, "journey.item.deleted", `Tirou o item "${item.title}" da etapa "${stage.name}"`, board);
        return { itemId, deleted: true };
      }),
  );

  server.registerTool(
    "journey_reorder",
    {
      description: "Muda a ordem das etapas (journeyId + stageIds) ou dos itens de uma etapa (stageId + itemIds). Mande todos os ids, na ordem nova.",
      inputSchema: {
        journeyId: z.string().optional(),
        stageIds: z.array(z.string()).max(STAGES_PER_JOURNEY).optional(),
        stageId: z.string().optional(),
        itemIds: z.array(z.string()).max(ITEMS_PER_STAGE).optional(),
      },
    },
    ({ journeyId, stageIds, stageId, itemIds }) =>
      runWorkspaceTool(caller, async () => {
        if (journeyId && stageIds) {
          const organization = await loadBoardOrganization(caller, journeyId, { forConfig: true });
          await reorderJourneyStages({ org: organization, workspaceId: journeyId, stageIds });
          return { journeyId, stageIds };
        }
        if (!stageId || !itemIds) throw new Error("Mande journeyId com stageIds, ou stageId com itemIds.");
        const { organization, stage } = await loadStage(caller, stageId);
        const items = itemIds.flatMap((id) => stage.items.filter((item) => item.id === id));
        if (items.length !== stage.items.length || new Set(itemIds).size !== itemIds.length) throw new Error("Mande todos os itens da etapa, uma vez cada. Veja os ids em journey_get_config.");
        await saveJourneyStage({ org: organization, stageId, items: { previous: stage.items, next: items } });
        return { stageId, itemIds };
      }),
  );

  server.registerTool(
    "journey_update_labels",
    {
      description: "Muda como a empresa chama a área (ex.: Acompanhamento, Prontuário) e cada etapa (ex.: Etapa, Fase). Vale para todas as jornadas da empresa. null volta ao nome padrão.",
      inputSchema: { organizationId: z.string(), panelLabel: z.string().trim().max(30).nullable(), stageLabel: z.string().trim().max(30).nullable() },
    },
    ({ organizationId, panelLabel, stageLabel }) =>
      runWorkspaceTool(caller, async () => {
        const organization = await loadOrganization(caller, organizationId);
        assertOrgManager(organization, caller.userId);
        return updateOrgPanelLabels(organizationId, { panelLabel, stageLabel });
      }),
  );

  // ── Clientes na jornada ─────────────────────────────────────────────────
  server.registerTool(
    "journey_list_clients",
    {
      description: "Clientes de uma jornada, os mais atrasados primeiro, 20 por página: etapa, próximo item, prazo e progresso.",
      inputSchema: {
        journeyId: z.string(),
        stageId: z.string().optional(),
        search: z.string().max(80).optional().describe("Nome ou telefone"),
        onlyOverdue: z.boolean().optional().describe("Só quem tem item vencido"),
        page: z.number().int().min(1).optional(),
      },
    },
    ({ journeyId, stageId, search, onlyOverdue, page }) =>
      runWorkspaceTool(caller, async () => {
        const organization = await loadBoardOrganization(caller, journeyId, { forConfig: false });
        const board = await getJourneyBoard({ org: organization, userId: caller.userId, workspaceId: journeyId, filters: { stageId, search, page, to: onlyOverdue ? new Date() : null } });
        return {
          journeyId,
          name: board.name,
          total: board.rowCount,
          page: board.page,
          pageCount: board.pageCount,
          clients: board.rows.map((row) => ({ leadId: row.leadId, name: row.name, stage: row.stageName, done: row.done, total: row.total, nextItem: row.nextItem, isOverdue: row.isOverdue, addedAt: row.addedAt })),
        };
      }),
  );

  server.registerTool(
    "journey_get_client",
    {
      description: "O acompanhamento de um cliente: jornadas em que ele está, etapa atual e o checklist inteiro com os ids. hasClientMessage diz se concluir o item manda WhatsApp ao cliente; clientNotifiedAt, se já mandou.",
      inputSchema: { leadId: z.string().describe("Id do cliente (journey_list_clients ou tracking_list_leads)"), journeyId: z.string().optional().describe("Se ele está em mais de uma") },
    },
    ({ leadId, journeyId }) =>
      runWorkspaceTool(caller, async () => {
        const organization = await loadLeadOrganization(caller, leadId);
        const panel = await getClientPanel({ org: organization, userId: caller.userId, leadId, workspaceId: journeyId, canSeeValues: false });
        return {
          client: panel.lead,
          journeys: panel.journeys.active,
          current: panel.journey && panel.board
            ? {
                journeyId: panel.board.id,
                name: panel.board.name,
                actionId: panel.journey.actionId,
                currentStageId: panel.journey.currentStageId,
                stages: panel.board.stages.map(({ id, name }) => ({ stageId: id, name })),
                checklist: panel.journey.groups.map((group) => ({
                  stage: group.name,
                  items: group.subActions.map((item) => ({
                    itemId: item.id,
                    title: item.title,
                    description: item.description,
                    steps: item.steps,
                    isDone: item.isDone,
                    finishDate: item.finishDate,
                    responsibles: item.responsibles.map((responsible) => responsible.user.name),
                    isClientVisible: item.isClientVisible,
                    hasClientMessage: item.hasClientMessage,
                    clientNotifiedAt: item.clientNotifiedAt,
                  })),
                })),
              }
            : null,
          openPath: `/contatos/${leadId}?tab=client-panel${panel.board ? `&journey=${panel.board.id}` : ""}`,
        };
      }),
  );

  server.registerTool(
    "journey_add_clients",
    {
      description: `Coloca clientes numa jornada (até ${CLIENTS_PER_CALL} por vez): cria o card de cada um com o checklist completo. Sem stageId, entram na primeira etapa. Não manda mensagem. ANTES: mostre a lista de nomes ao usuário e espere o sim.`,
      inputSchema: { journeyId: z.string(), leadIds: z.array(z.string()).min(1).max(CLIENTS_PER_CALL).describe("Ids de tracking_list_leads"), stageId: z.string().optional() },
    },
    ({ journeyId, leadIds, stageId }) =>
      runWorkspaceTool(caller, async () => {
        const organization = await loadBoardOrganization(caller, journeyId, { forConfig: false });
        const actor = await loadActor(caller);
        const results = [];
        for (const leadId of new Set(leadIds)) {
          try {
            const lead = await requireVisibleLead(organization, caller.userId, leadId);
            if (stageId) {
              const card = await createWorkspaceAction({
                organizationId: organization.id,
                actor,
                via: caller.label,
                input: { title: lead.name, priority: "MEDIUM", workspaceId: journeyId, columnId: stageId, leadId },
              });
              results.push({ leadId, name: lead.name, status: "added", actionId: card.id });
            } else {
              const { actionId, isNew } = await startClientJourney({ org: organization, actor, leadId, workspaceId: journeyId });
              results.push({ leadId, name: lead.name, status: isNew ? "added" : "already_there", actionId });
            }
          } catch (error) {
            results.push({ leadId, status: "failed", reason: error instanceof Error ? error.message : "Erro inesperado." });
          }
        }
        return { journeyId, results, openPath: `/acompanhamento/${journeyId}` };
      }),
  );

  server.registerTool(
    "journey_move_client",
    {
      description: "Move um cliente para outra etapa da jornada. Os itens da etapa ganham o prazo a partir de agora. Não manda mensagem, mas pode disparar automações do quadro.",
      inputSchema: { journeyId: z.string(), leadId: z.string(), stageId: z.string() },
    },
    ({ journeyId, leadId, stageId }) =>
      runWorkspaceTool(caller, async () => {
        const organization = await loadBoardOrganization(caller, journeyId, { forConfig: false });
        const lead = await requireVisibleLead(organization, caller.userId, leadId);
        const card = await prisma.action.findFirst({
          where: { leadId, workspaceId: journeyId, isArchived: false, workspace: { isClientJourney: true } },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });
        if (!card) throw new Error(`${lead.name} não está nesta jornada. Use journey_add_clients.`);
        await moveWorkspaceAction({ organizationId: organization.id, actor: await loadActor(caller), via: caller.label, actionId: card.id, columnId: stageId, workspaceId: journeyId });
        return { leadId, name: lead.name, stageId, actionId: card.id };
      }),
  );

  server.registerTool(
    "journey_update_client_item",
    {
      description:
        "Muda um item do checklist de um cliente só (ids em journey_get_client): concluir ou reabrir (isDone), título, data, responsável ou se aparece no link dele. Concluir item com hasClientMessage manda WhatsApp ao cliente na hora e consome Stars: ANTES, mostre ao usuário qual cliente e qual item e espere o sim. clientMessage diz se saiu ou o motivo. Para tirar o cliente da jornada, workspace_archive_action com o actionId dele.",
      inputSchema: {
        itemId: z.string(),
        isDone: z.boolean().optional(),
        title: z.string().trim().min(1).max(200).optional(),
        finishDate: dateField("Prazo do item").nullable().optional(),
        responsibleId: z.string().nullable().optional(),
        isClientVisible: z.boolean().optional(),
      },
    },
    ({ itemId, isDone, finishDate, ...fields }) =>
      runWorkspaceTool(caller, async () => {
        const item = await prisma.subActions.findFirst({
          where: { id: itemId, action: { isArchived: false, leadId: { not: null }, workspace: { isClientJourney: true, isArchived: false } } },
          select: { title: true, actionId: true, action: { select: { leadId: true, workspace: { select: { organizationId: true } } } } },
        });
        const leadId = item?.action.leadId;
        if (!item || !leadId) throw new Error("Item não encontrado. Use journey_get_client para ver os ids.");
        const organization = await loadOrganizationContext(caller, item.action.workspace.organizationId);
        if (!organization) throw new Error("Item não encontrado. Use journey_get_client para ver os ids.");
        const lead = await requireVisibleLead(organization, caller.userId, leadId);
        const hasFieldChanges = finishDate !== undefined || Object.values(fields).some((value) => value !== undefined);
        if (isDone === undefined && !hasFieldChanges) throw new Error("Nada para mudar.");
        const access = await resolveActionAccess(item.actionId, { userId: caller.userId, org: organization });
        if (!access?.canEdit) throw new Error("Você não pode editar este acompanhamento.");
        if (hasFieldChanges) {
          await updateClientJourneyItem({ org: organization, userId: caller.userId, leadId, subActionId: itemId, finishDate: parseOptionalDate(finishDate, "finishDate"), ...fields });
        }
        let clientMessage = null;
        if (isDone !== undefined) {
          await prisma.subActions.update({ where: { id: itemId }, data: { isDone } });
          await logWorkspaceActivity(caller, organization.id, {
            action: "workspace.action.checklist.updated",
            label: `${isDone ? "Concluiu" : "Reabriu"} o item "${item.title}" de ${lead.name}`,
            resource: item.title,
            resourceId: itemId,
          });
          if (isDone) clientMessage = await notifyClientJourneyItemDone(itemId, caller.userId);
        }
        return { itemId, leadId, client: lead.name, isDone, clientMessage };
      }),
  );
}

async function loadLeadOrganization(caller: ExternalAiCaller, leadId: string): Promise<OrganizationContext> {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { tracking: { select: { organizationId: true } } } });
  const organization = lead && (await loadOrganizationContext(caller, lead.tracking.organizationId));
  if (!organization) throw new Error("Cliente não encontrado.");
  return organization;
}
