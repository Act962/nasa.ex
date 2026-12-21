import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { parseAttendanceEntry } from "@/features/attendance-flows/lib/entry-rules";
import { FLOW_TEMPLATES } from "@/features/attendance-flows/lib/flow-templates";
import { buildBlockCatalog, fromMcpBlocks, toMcpBlocks, warningsOfStoredFlow, type McpBlock } from "@/features/attendance-flows/lib/mcp-format";
import { trackingIdsOfFlow } from "@/features/attendance-flows/server/flow-scope";
import { loadMemberPhones } from "@/features/attendance-flows/server/entry-contact";
import { createAttendanceFlow, setAttendanceFlowActive, setAttendanceFlowNumbers } from "@/features/attendance-flows/server/flow-commands";
import { deleteWorkflowWithEffects } from "@/features/workflows/server/delete-workflow";
import { saveWorkflowGraph } from "@/features/workflows/server/save-workflow-graph";
import { checkOrganizationAttendanceAccess, type AutomationAction } from "@/features/workflows/server/workflow-access";
import prisma from "@/lib/prisma";
import { loadApprovedTemplates, TemplateListError } from "@/app/router/integrations/list-whatsapp-templates";
import { templateBodySchema, templateButtonSchema, templateNameSchema } from "@/features/campanhas/schema/template-schemas";
import { createWhatsAppTemplate } from "@/features/campanhas/server/lib/create-whatsapp-template";
import { FLOWASTRO_SCOPE, type ExternalAiCaller } from "../access-tokens";
import { createScopedToolRunner } from "./tool-runner";

// FlowAstro pelo MCP (spec 0142): a IA da pessoa monta, revisa e liga fluxos com as permissões que ela tem na tela.

const TAGS_PER_ORGANIZATION = 200;
const FLOWS_LISTED = 200;
const FLOW_TEMPLATE_KEYS = FLOW_TEMPLATES.map((template) => template.key) as [(typeof FLOW_TEMPLATES)[number]["key"], ...(typeof FLOW_TEMPLATES)[number]["key"][]];


/** Empresas em que a pessoa tem a permissão de Automações do Tracking (a da tela). Na chave, só as gravadas nela. */
async function listAttendanceOrganizationIds(userId: string, action: AutomationAction, keyOrganizationIds?: string[]): Promise<string[]> {
  const memberships = await prisma.member.findMany({ where: { userId }, select: { organizationId: true } });
  const candidates = memberships.map((membership) => membership.organizationId).filter((id) => !keyOrganizationIds || keyOrganizationIds.includes(id));
  const accesses = await Promise.all(candidates.map((organizationId) => checkOrganizationAttendanceAccess(organizationId, userId, action)));
  return candidates.filter((_, index) => accesses[index] === "allowed");
}

/** O app aparece no MCP se a pessoa pode ver Automações em alguma empresa: para no primeiro "sim". */
export async function hasAnyAttendanceOrganization(userId: string): Promise<boolean> {
  const memberships = await prisma.member.findMany({ where: { userId }, select: { organizationId: true } });
  for (const membership of memberships) {
    if ((await checkOrganizationAttendanceAccess(membership.organizationId, userId, "canView")) === "allowed") return true;
  }
  return false;
}

function organizationsOf(caller: ExternalAiCaller, action: AutomationAction): Promise<string[]> {
  return listAttendanceOrganizationIds(caller.userId, action, caller.credential === "key" ? caller.organizationIds : undefined);
}

export async function assertOrganization(caller: ExternalAiCaller, organizationId: string, action: AutomationAction): Promise<void> {
  const isOutsideKey = caller.credential === "key" && !caller.organizationIds.includes(organizationId);
  if (isOutsideKey || (await checkOrganizationAttendanceAccess(organizationId, caller.userId, action)) !== "allowed") {
    throw new Error("Empresa não encontrada, ou você não tem permissão de Automações nela (Configurações › Permissões).");
  }
}

async function loadFlow(caller: ExternalAiCaller, flowId: string, action: AutomationAction) {
  const flow = await prisma.workflow.findFirst({
    where: { id: flowId, kind: "ATTENDANCE" },
    select: { id: true, name: true, isActive: true, organizationId: true, updatedAt: true, trackingId: true, trackingLinks: { select: { trackingId: true } } },
  });
  if (!flow?.organizationId) throw new Error("Fluxo não encontrado.");
  await assertOrganization(caller, flow.organizationId, action);
  return { ...flow, organizationId: flow.organizationId };
}

async function loadGraph(workflowId: string) {
  const [nodes, connections] = await Promise.all([
    prisma.node.findMany({ where: { workflowId }, select: { id: true, type: true, data: true, position: true }, orderBy: { createdAt: "asc" } }),
    prisma.connection.findMany({ where: { workflowId }, select: { fromNodeId: true, toNodeId: true, fromOutput: true } }),
  ]);
  return {
    nodes: nodes.map((node) => ({ id: node.id, type: String(node.type), data: node.data, position: (node.position ?? undefined) as { x: number; y: number } | undefined })),
    connections,
  };
}

export async function actorOf(caller: ExternalAiCaller) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: caller.userId }, select: { name: true, email: true, image: true } });
  return { userId: caller.userId, userName: user.name, userEmail: user.email, userImage: user.image };
}

async function logFlowActivity(caller: ExternalAiCaller, params: { organizationId: string; action: string; label: string; flowId: string; flowName: string }) {
  const actor = await actorOf(caller);
  await logActivity({
    organizationId: params.organizationId,
    userId: actor.userId,
    userName: actor.userName,
    userEmail: actor.userEmail,
    appSlug: "flowastro",
    action: params.action,
    actionLabel: `${params.label} "${params.flowName}" pela IA (${caller.label})`,
    resource: params.flowName,
    resourceId: params.flowId,
    metadata: { via: caller.label, credential: caller.credential },
  }).catch((error: unknown) => console.warn("[mcp/flowastro] activity log failed", error));
}

type GraphNode = { id: string; type: string; data: unknown; position?: { x: number; y: number } };

/**
 * A IA manda só o id do fluxo ou da automação de destino; o editor grava também o nome, que o cartão mostra. Só nomeia
 * destinos da mesma empresa: um id de fora segue sem nome e é recusado ao ligar.
 */
async function withTargetNames<TNode extends GraphNode>(flowId: string, nodes: TNode[]): Promise<TNode[]> {
  const targetIds = nodes
    .filter((node) => node.type === "CALL_WORKFLOW")
    .map((node) => (node.data as { workflowId?: unknown } | null)?.workflowId)
    .filter((workflowId): workflowId is string => typeof workflowId === "string" && workflowId.length > 0);
  if (targetIds.length === 0) return nodes;
  const flow = await prisma.workflow.findUnique({ where: { id: flowId }, select: { organizationId: true, tracking: { select: { organizationId: true } } } });
  const organizationId = flow?.organizationId ?? flow?.tracking?.organizationId;
  if (!organizationId) return nodes;
  const targets = await prisma.workflow.findMany({
    where: { id: { in: targetIds }, OR: [{ organizationId }, { tracking: { organizationId } }] },
    select: { id: true, name: true },
  });
  const nameById = new Map(targets.map((target) => [target.id, target.name]));
  return nodes.map((node) => {
    const data = node.data as Record<string, unknown> | null;
    const targetName = node.type === "CALL_WORKFLOW" && typeof data?.workflowId === "string" ? nameById.get(data.workflowId) : undefined;
    return targetName ? { ...node, data: { ...data, workflowName: targetName } } : node;
  });
}

/** Grava os blocos da IA no fluxo, pelo mesmo salvamento do editor (D-3). */
async function saveBlocks(caller: ExternalAiCaller, flowId: string, blocks: McpBlock[], expectedVersion?: string) {
  const previous = await loadGraph(flowId);
  const converted = fromMcpBlocks(blocks, previous.nodes);
  if (!converted.ok) throw new Error(converted.error);
  const nodes = await withTargetNames(flowId, converted.graph.nodes);
  const saved = await saveWorkflowGraph({ workflowId: flowId, nodes, edges: converted.graph.edges, actor: await actorOf(caller), expectedVersion });
  const warnings = [...converted.warnings];
  if (saved.entryConflict) warnings.unshift(`O bloco inicial não mudou: ${saved.entryConflict.message}`);
  return { version: saved.version, warnings };
}

export const runFlowTool = createScopedToolRunner({ scope: FLOWASTRO_SCOPE, appName: "ao FlowAstro", rateLimitKey: "mcp-flowastro" });

const blockSchema = z.object({
  id: z.string().describe("Apelido do bloco, único no fluxo (letras, números, _ e -)"),
  type: z.string().describe("Tipo do catálogo: start, message, question, condition, aiAgent..."),
  data: z.record(z.string(), z.unknown()).optional().describe("Configuração do bloco, no formato do catálogo"),
  next: z.record(z.string(), z.string()).optional().describe('Saída → apelido do próximo bloco. Ex.: {"main": "pergunta"} ou {"btn:promo": "inscricao"}'),
});

export function registerFlowAstroMcpTools(server: McpServer, caller: ExternalAiCaller) {
  server.registerTool(
    "flowastro_list_numbers",
    {
      description:
        "Empresas e números de WhatsApp em que você pode montar fluxo, com as colunas de cada número, as etiquetas e os membros da equipe (para o público do bloco inicial; quem não tem telefone não é reconhecido). Comece por aqui.",
      inputSchema: {},
    },
    () =>
      runFlowTool(caller, async () => {
        const organizationIds = await organizationsOf(caller, "canView");
        const organizations = await prisma.organization.findMany({
          where: { id: { in: organizationIds } },
          select: {
            id: true,
            name: true,
            trackings: {
              select: {
                id: true,
                name: true,
                status: { select: { id: true, name: true }, orderBy: { order: "asc" } },
                whatsappInstance: { select: { provider: true } },
              },
              orderBy: { name: "asc" },
            },
          },
        });
        // Uma consulta por empresa: o limite vale para cada uma, sem uma empresa com muitas etiquetas esconder as outras.
        const tagsByOrganization = new Map(
          await Promise.all(
            organizationIds.map(
              async (organizationId) =>
                [
                  organizationId,
                  await prisma.tag.findMany({ where: { organizationId, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: TAGS_PER_ORGANIZATION }),
                ] as const,
            ),
          ),
        );
        const membersByOrganization = new Map(
          await Promise.all(
            organizationIds.map(async (organizationId) => {
              const [members, phonesByUser] = await Promise.all([
                prisma.member.findMany({ where: { organizationId }, select: { userId: true, user: { select: { name: true } } }, orderBy: { user: { name: "asc" } } }),
                loadMemberPhones({ organizationId }),
              ]);
              return [organizationId, members.map((member) => ({ userId: member.userId, name: member.user.name, hasPhone: (phonesByUser.get(member.userId)?.length ?? 0) > 0 }))] as const;
            }),
          ),
        );
        return organizations.map((organization) => ({
          organizationId: organization.id,
          name: organization.name,
          numbers: organization.trackings.map((tracking) => ({
            trackingId: tracking.id,
            name: tracking.name,
            columns: tracking.status,
            // API oficial: tem janela de 24h e template (flowastro_list_templates).
            isOfficial: tracking.whatsappInstance?.provider === "META_CLOUD",
          })),
          tags: tagsByOrganization.get(organization.id) ?? [],
          members: membersByOrganization.get(organization.id) ?? [],
        }));
      }),
  );

  server.registerTool(
    "flowastro_list_templates",
    {
      description:
        "Templates aprovados pela Meta de um número oficial (trackingId de flowastro_list_numbers com isOfficial). Use no fallbackTemplate do bloco de mensagem, ou no tipo TEMPLATE. Só os que têm flowSendable true podem ser usados (os botões de resposta rápida saem sozinhos).",
      inputSchema: { trackingId: z.string() },
    },
    ({ trackingId }) =>
      runFlowTool(caller, async () => {
        const tracking = await prisma.tracking.findUnique({ where: { id: trackingId }, select: { organizationId: true } });
        if (!tracking) throw new Error("Número não encontrado.");
        await assertOrganization(caller, tracking.organizationId, "canView");
        try {
          const templates = await loadApprovedTemplates({ trackingId, organizationId: tracking.organizationId });
          return templates.map((template) => ({
            ...template,
            usage: "headerParameters com headerVariableCount itens e bodyParameters com bodyVariableCount itens, na ordem {{1}}, {{2}}...",
          }));
        } catch (error) {
          if (error instanceof TemplateListError) throw new Error(error.message);
          throw error;
        }
      }),
  );

  server.registerTool(
    "flowastro_create_template",
    {
      description:
        "Cria um modelo de mensagem do WhatsApp num número oficial e manda para a análise da Meta. Ele fica PENDING e só pode ser usado depois de aprovado (minutos a dias): acompanhe por flowastro_list_templates. Use UTILITY para lembretes, confirmações e avisos; MARKETING para oferta e propaganda (categoria errada é recusada e pode baixar a qualidade do número). Variáveis {{1}}, {{2}}... em sequência, cada uma com um exemplo em body.examples. Modelo com botões serve aos fluxos, mas não aos lembretes. Antes, mostre ao usuário o número, o nome, a categoria e o texto e espere ele confirmar nesta conversa.",
      inputSchema: {
        trackingId: z.string().describe("Número oficial (flowastro_list_numbers com isOfficial)"),
        name: templateNameSchema.describe("Só minúsculas, números e _ (ex.: lembrete_reuniao)"),
        language: z.string().min(2).max(10).default("pt_BR"),
        category: z.enum(["UTILITY", "MARKETING"]),
        body: templateBodySchema.describe("text com {{1}}, {{2}}...; examples com um exemplo por variável, na ordem"),
        headerText: z.string().max(60).optional().describe("Título opcional, sem variável"),
        footer: z.string().max(60).optional(),
        buttons: z.array(templateButtonSchema).max(10).optional(),
      },
    },
    ({ trackingId, name, language, category, body, headerText, footer, buttons }) =>
      runFlowTool(caller, async () => {
        const tracking = await prisma.tracking.findUnique({ where: { id: trackingId }, select: { organizationId: true } });
        if (!tracking) throw new Error("Número não encontrado.");
        await assertOrganization(caller, tracking.organizationId, "canCreate");
        const created = await createWhatsAppTemplate({
          organizationId: tracking.organizationId,
          trackingId,
          template: { name, language, category, body, header: headerText ? { type: "TEXT", text: headerText } : { type: "NONE" }, footer, buttons: buttons ?? [] },
        });
        const actor = await actorOf(caller);
        await logActivity({
          organizationId: tracking.organizationId,
          userId: actor.userId,
          userName: actor.userName,
          userEmail: actor.userEmail,
          appSlug: "flowastro",
          action: "whatsapp_template.created",
          actionLabel: `Criou o modelo do WhatsApp "${name}" pela IA (${caller.label})`,
          resource: name,
          resourceId: created.id,
          metadata: { via: caller.label, credential: caller.credential, language, category, status: created.status },
        }).catch((error: unknown) => console.warn("[mcp/flowastro] activity log failed", error));
        return { ...created, note: "Enviado para análise da Meta. Só pode ser usado depois de aprovado." };
      }),
  );

  server.registerTool(
    "flowastro_list_automations",
    {
      description:
        "Automações dos Gatilhos Automáticos do funil de um número (trackingId de flowastro_list_numbers), para o bloco runAutomation. Só as ligadas (isActive true) podem ser usadas.",
      inputSchema: { trackingId: z.string() },
    },
    ({ trackingId }) =>
      runFlowTool(caller, async () => {
        const tracking = await prisma.tracking.findUnique({ where: { id: trackingId }, select: { organizationId: true } });
        if (!tracking) throw new Error("Número não encontrado.");
        await assertOrganization(caller, tracking.organizationId, "canView");
        return prisma.workflow.findMany({
          where: { trackingId, kind: "AUTOMATION" },
          select: { id: true, name: true, isActive: true },
          orderBy: { name: "asc" },
          take: FLOWS_LISTED,
        });
      }),
  );

  server.registerTool(
    "flowastro_get_block_catalog",
    {
      description: "Como montar um fluxo: cada tipo de bloco, o formato do data com exemplo, as saídas de cada um, as variáveis e as regras de entrada. Leia antes de criar ou editar.",
      inputSchema: {},
    },
    () => runFlowTool(caller, async () => buildBlockCatalog()),
  );

  server.registerTool(
    "flowastro_list_flows",
    {
      description: "Fluxos da empresa: nome, entrada, números, se está ligado, quantos clientes estão dentro agora e a version.",
      inputSchema: { organizationId: z.string() },
    },
    ({ organizationId }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canView");
        const flows = await prisma.workflow.findMany({
          where: { organizationId, kind: "ATTENDANCE" },
          select: {
            id: true,
            name: true,
            isActive: true,
            updatedAt: true,
            trackingId: true,
            trackingLinks: { select: { trackingId: true, tracking: { select: { name: true } } } },
            nodes: { where: { type: "ATTENDANCE_START" }, select: { data: true }, take: 1 },
            _count: { select: { runs: { where: { attendanceLeadId: { not: null } } } } },
          },
          orderBy: { updatedAt: "desc" },
          take: FLOWS_LISTED,
        });
        return flows.map((flow) => ({
          flowId: flow.id,
          name: flow.name,
          isActive: flow.isActive,
          entry: parseAttendanceEntry(flow.nodes[0]?.data),
          numbers: flow.trackingLinks.map((link) => ({ trackingId: link.trackingId, name: link.tracking.name })),
          leadsInside: flow._count.runs,
          version: flow.updatedAt.toISOString(),
        }));
      }),
  );

  server.registerTool(
    "flowastro_get_flow",
    {
      description: "O fluxo no formato de blocos {id, type, data, next}, com a version (obrigatória em flowastro_update_flow) e os avisos do que falta.",
      inputSchema: { flowId: z.string() },
    },
    ({ flowId }) =>
      runFlowTool(caller, async () => {
        const flow = await loadFlow(caller, flowId, "canView");
        const graph = await loadGraph(flow.id);
        return {
          flowId: flow.id,
          name: flow.name,
          isActive: flow.isActive,
          numbers: trackingIdsOfFlow(flow),
          version: flow.updatedAt.toISOString(),
          blocks: toMcpBlocks(graph.nodes, graph.connections),
          warnings: warningsOfStoredFlow(graph.nodes, graph.connections),
        };
      }),
  );

  server.registerTool(
    "flowastro_create_flow",
    {
      description:
        "Cria um fluxo DESLIGADO e sem número: em branco, por modelo (template) ou já com os blocos. Devolve o flowId, a version e os avisos. O desenho fica organizado no editor.",
      inputSchema: {
        organizationId: z.string(),
        name: z.string().trim().min(1).max(120),
        template: z.enum(FLOW_TEMPLATE_KEYS).optional().describe(FLOW_TEMPLATES.map((template) => `${template.key}: ${template.description}`).join(" | ")),
        blocks: z.array(blockSchema).optional().describe("Desenho completo; ignora o template"),
      },
    },
    ({ organizationId, name, template, blocks }) =>
      runFlowTool(caller, async () => {
        await assertOrganization(caller, organizationId, "canCreate");
        // Desenho inválido não pode deixar um fluxo vazio para trás: converte antes de criar.
        if (blocks) {
          const preview = fromMcpBlocks(blocks, []);
          if (!preview.ok) throw new Error(preview.error);
        }
        const created = await createAttendanceFlow({ organizationId, userId: caller.userId, name, template: blocks ? "blank" : (template ?? "blank") });
        let result = { version: created.updatedAt.toISOString(), warnings: [] as string[] };
        if (blocks) {
          try {
            result = await saveBlocks(caller, created.id, blocks);
          } catch (error) {
            // O fluxo acabou de nascer, desligado e sem ninguém dentro: sem o desenho, ele não fica para trás.
            await prisma.workflow.delete({ where: { id: created.id } }).catch((cleanupError: unknown) => console.warn("[mcp/flowastro] limpeza do fluxo falhou", cleanupError));
            throw error;
          }
        }
        await logFlowActivity(caller, { organizationId, action: "attendance_flow.created", label: "Criou o fluxo de atendimento", flowId: created.id, flowName: created.name });
        return { flowId: created.id, name: created.name, isActive: false, ...result, editorPath: `/flowastro/${created.id}` };
      }),
  );

  server.registerTool(
    "flowastro_update_flow",
    {
      description:
        "Troca o desenho inteiro do fluxo pelos blocos enviados. Mande todos os blocos, não só os que mudaram (o que ficar de fora é apagado). Exige a version lida em flowastro_get_flow: se alguém salvou depois, recusa.",
      inputSchema: { flowId: z.string(), version: z.string(), blocks: z.array(blockSchema).min(1) },
    },
    ({ flowId, version, blocks }) =>
      runFlowTool(caller, async () => {
        const flow = await loadFlow(caller, flowId, "canEdit");
        const result = await saveBlocks(caller, flow.id, blocks, version);
        await logFlowActivity(caller, { organizationId: flow.organizationId, action: "attendance_flow.updated", label: "Editou o fluxo de atendimento", flowId: flow.id, flowName: flow.name });
        return { flowId: flow.id, isActive: flow.isActive, ...result };
      }),
  );

  server.registerTool(
    "flowastro_rename_flow",
    {
      description: "Muda o nome do fluxo.",
      inputSchema: { flowId: z.string(), name: z.string().trim().min(1).max(120) },
    },
    ({ flowId, name }) =>
      runFlowTool(caller, async () => {
        const flow = await loadFlow(caller, flowId, "canEdit");
        const renamed = await prisma.workflow.update({ where: { id: flow.id }, data: { name }, select: { id: true, name: true, updatedAt: true } });
        await logFlowActivity(caller, { organizationId: flow.organizationId, action: "attendance_flow.renamed", label: `Renomeou "${flow.name}" para`, flowId: flow.id, flowName: name });
        return { flowId: renamed.id, name: renamed.name, version: renamed.updatedAt.toISOString() };
      }),
  );

  server.registerTool(
    "flowastro_set_numbers",
    {
      description: "Escolhe os números (trackingId de flowastro_list_numbers) em que o fluxo responde. Lista vazia tira de todos.",
      inputSchema: { flowId: z.string(), trackingIds: z.array(z.string()).max(50) },
    },
    ({ flowId, trackingIds }) =>
      runFlowTool(caller, async () => {
        const flow = await loadFlow(caller, flowId, "canEdit");
        const result = await setAttendanceFlowNumbers({ workflowId: flow.id, organizationId: flow.organizationId, trackingIds });
        await logFlowActivity(caller, { organizationId: flow.organizationId, action: "attendance_flow.numbers_changed", label: "Trocou os números do fluxo", flowId: flow.id, flowName: flow.name });
        return { flowId: flow.id, ...result };
      }),
  );

  server.registerTool(
    "flowastro_set_active",
    {
      description:
        "Liga ou desliga o fluxo. Ligado, ele responde clientes reais no mesmo minuto: só ligue depois de mostrar o desenho e os números ao usuário e ele confirmar nesta conversa. Desligar tira do fluxo os clientes que estavam dentro.",
      inputSchema: { flowId: z.string(), isActive: z.boolean() },
    },
    ({ flowId, isActive }) =>
      runFlowTool(caller, async () => {
        const flow = await loadFlow(caller, flowId, "canEdit");
        const result = await setAttendanceFlowActive({ workflowId: flow.id, isActive });
        if (result.changed) {
          await logFlowActivity(caller, {
            organizationId: flow.organizationId,
            action: isActive ? "attendance_flow.activated" : "attendance_flow.deactivated",
            label: isActive ? "Ligou o fluxo de atendimento" : "Desligou o fluxo de atendimento",
            flowId: flow.id,
            flowName: flow.name,
          });
        }
        return { flowId: flow.id, isActive: result.isActive };
      }),
  );

  server.registerTool(
    "flowastro_delete_flow",
    {
      description:
        "Apaga o fluxo de vez, sem volta. Antes, mostre ao usuário o nome e a empresa do fluxo e espere ele confirmar nesta conversa. Só apaga fluxo desligado e sem clientes dentro: desligue antes com flowastro_set_active.",
      inputSchema: { flowId: z.string() },
    },
    ({ flowId }) =>
      runFlowTool(caller, async () => {
        const flow = await loadFlow(caller, flowId, "canDelete");
        if (flow.isActive) throw new Error("O fluxo está ligado. Desligue com flowastro_set_active antes de apagar.");
        const leadsInside = await prisma.workflowRun.count({ where: { workflowId: flow.id, attendanceLeadId: { not: null } } });
        if (leadsInside > 0) throw new Error(`Há ${leadsInside} cliente(s) dentro do fluxo. Espere terminarem ou tire-os pela tela do FlowAstro antes de apagar.`);
        await deleteWorkflowWithEffects({ id: flow.id, kind: "ATTENDANCE", trackingId: flow.trackingId });
        await logFlowActivity(caller, { organizationId: flow.organizationId, action: "attendance_flow.deleted", label: "Apagou o fluxo de atendimento", flowId: flow.id, flowName: flow.name });
        return { flowId: flow.id, name: flow.name, deleted: true };
      }),
  );
}
