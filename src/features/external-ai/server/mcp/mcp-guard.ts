import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import prisma from "@/lib/prisma";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { MCP_READ_ONLY_KEY, type PermissionAction } from "@/features/permissions/lib/app-permission-catalog";
import { hasAppPermission } from "@/features/permissions/server/app-permission";
import { CHAT_FORMS_MCP_TOOL_PERMISSIONS, TRACKING_MCP_TOOL_PERMISSIONS, WORKSPACE_MCP_TOOL_PERMISSIONS } from "@/features/permissions/lib/tracking-resource-permissions";
import type { ExternalAiCaller } from "../access-tokens";
import { PERMISSION_DENIED_MESSAGE } from "@/features/permissions/lib/permission-denied";
import { asError, type ToolResult } from "./tool-runner";
import { classifyMcpTool, type McpToolKind } from "../../lib/mcp-tool-kind";

// Porteiro único das ferramentas do MCP (spec 0201): permissão da matriz, "só consultar" e registro nas Atividades.

const ACTION_BY_KIND: Record<McpToolKind, PermissionAction> = {
  view: "canView",
  create: "canCreate",
  edit: "canEdit",
  delete: "canDelete",
};

/**
 * Apps do MCP que não conferiam a matriz (o furo da spec 0201): o porteiro confere aqui, além dos helpers deles.
 * Os demais já conferem com o mapeamento de ação próprio de cada um (Financeiro, Forge, Formulários, Chat, Agenda,
 * N-Box, Webhooks, Planner e FlowAstro); trafeGO é só da equipe da ÓRBITA.
 */
const GUARDED_MATRIX_APP_BY_MCP_APP: Record<string, string> = { tracking: "tracking", workspace: "workspace" };

/** App da matriz de cada app do MCP, para o registro de atividade. */
const MATRIX_APP_BY_MCP_APP: Record<string, string> = {
  tracking: "tracking",
  workspace: "workspace",
  financeiro: "financeiro",
  formularios: "formularios",
  forge: "forge",
  agenda: "spacetime",
  nbox: "nbox",
  webhooks: "webhooks",
  chat: "chat",
};

interface McpToolContext {
  caller: ExternalAiCaller;
  toolName: string;
  kind: McpToolKind;
  organizationIds: Set<string>;
}

const toolContext = new AsyncLocalStorage<McpToolContext>();

/** Guarda a empresa que a ferramenta tocou, para o registro de atividade. */
export function noteMcpOrganization(organizationId: string) {
  toolContext.getStore()?.organizationIds.add(organizationId);
}

/**
 * Confere a matriz para a ferramenta em andamento, na empresa do registro. Usado pelos apps que não tinham conferência
 * (Tracking, Workspace, Jornada do cliente). Fora de uma ferramenta do MCP não faz nada.
 */
export async function assertMcpAppPermission(caller: ExternalAiCaller, organizationId: string, appKey: string) {
  const store = toolContext.getStore();
  if (!store) return;
  store.organizationIds.add(organizationId);
  if (await isRestricted(organizationId, caller.userId, appKey, store)) throw new Error(permissionDeniedMessage(store.kind));
}

/** Listas de várias empresas: deixa de fora as que a pessoa não pode ver, em vez de recusar a lista toda. */
export async function filterMcpAllowedOrganizationIds(caller: ExternalAiCaller, organizationIds: string[], appKey: string): Promise<string[]> {
  const store = toolContext.getStore();
  if (!store) return organizationIds;
  const restricted = await Promise.all(organizationIds.map((organizationId) => isRestricted(organizationId, caller.userId, appKey, store)));
  return organizationIds.filter((_organizationId, index) => !restricted[index]);
}

/** Tracking e Workspace: confere o recurso da ferramenta pela matriz inteira, igual à tela (Etapa 2). */
async function isRestricted(organizationId: string, userId: string, appKey: string, tool: { kind: McpToolKind; toolName: string }): Promise<boolean> {
  const toolRequirement = { ...TRACKING_MCP_TOOL_PERMISSIONS, ...WORKSPACE_MCP_TOOL_PERMISSIONS }[tool.toolName];
  const [resourceKey, action] = toolRequirement ?? [appKey, ACTION_BY_KIND[tool.kind]];
  return !(await hasAppPermission(organizationId, userId, resourceKey, action));
}

function permissionDeniedMessage(_kind: McpToolKind): string {
  return PERMISSION_DENIED_MESSAGE;
}

async function callerOrganizationIds(caller: ExternalAiCaller): Promise<string[]> {
  if (caller.credential === "key" && caller.organizationIds.length > 0) return caller.organizationIds;
  const memberships = await prisma.member.findMany({ where: { userId: caller.userId }, select: { organizationId: true } });
  return memberships.map((membership) => membership.organizationId);
}

/** "Pelo MCP: só consultar" (RF-6). Sem empresa no pedido, vale se estiver ligado em qualquer empresa da pessoa. */
async function isMcpReadOnly(caller: ExternalAiCaller, organizationId: string | null): Promise<boolean> {
  const organizationIds = organizationId ? [organizationId] : await callerOrganizationIds(caller);
  const row = await prisma.memberAppPermission.findFirst({
    where: { userId: caller.userId, appKey: MCP_READ_ONLY_KEY, organizationId: { in: organizationIds }, canEdit: false },
    select: { id: true },
  });
  return !!row;
}

/** Sem empresa no pedido (listas de todas as empresas), basta poder ver o app em alguma. */
async function canViewInAnyOrganization(caller: ExternalAiCaller, appKey: string): Promise<boolean> {
  for (const organizationId of await callerOrganizationIds(caller)) {
    if (!(await isRestricted(organizationId, caller.userId, appKey, { kind: "view", toolName: "" }))) return true;
  }
  return false;
}

function readOrganizationArg(args: unknown): string | null {
  if (!args || typeof args !== "object") return null;
  const value = (args as Record<string, unknown>).organizationId;
  return typeof value === "string" && value.length > 0 ? value : null;
}

const ACTIVITY_VERB: Record<Exclude<McpToolKind, "view">, string> = { create: "Criou", edit: "Alterou", delete: "Excluiu" };

async function logMcpActivity(store: McpToolContext, mcpAppKey: string, args: unknown, startedAt: Date) {
  const organizationId = readOrganizationArg(args) ?? [...store.organizationIds][0];
  if (!organizationId || store.kind === "view") return;
  // Parte das ferramentas já grava a própria linha com "(via …)": não duplica.
  const alreadyLogged = await prisma.systemActivityLog.count({
    where: { organizationId, userId: store.caller.userId, createdAt: { gte: startedAt }, actionLabel: { contains: `(via ${store.caller.label})` } },
  });
  if (alreadyLogged > 0) return;
  const user = await prisma.user.findUnique({ where: { id: store.caller.userId }, select: { name: true, email: true, image: true } });
  if (!user) return;
  const resourceName = readResourceName(args);
  await logActivity({
    organizationId,
    userId: store.caller.userId,
    userName: user.name,
    userEmail: user.email,
    userImage: user.image,
    appSlug: MATRIX_APP_BY_MCP_APP[mcpAppKey] ?? mcpAppKey,
    subAppSlug: "mcp",
    featureKey: `mcp.${store.toolName}`,
    action: `mcp.${store.toolName}`,
    actionLabel: `${ACTIVITY_VERB[store.kind]} pelo MCP: ${describeTool(store.toolName)}${resourceName ? ` "${resourceName}"` : ""} (via ${store.caller.label})`,
    resource: resourceName ?? undefined,
    metadata: { source: "mcp", via: store.caller.label, tool: store.toolName },
  });
}

/** Só nomes, nunca conteúdo (mensagens, valores de campos): RNF de segurança da spec. */
function readResourceName(args: unknown): string | null {
  if (!args || typeof args !== "object") return null;
  const record = args as Record<string, unknown>;
  for (const key of ["name", "title"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 80);
  }
  return null;
}

const APP_PREFIXES = new Set(["tracking", "workspace", "journey", "finance", "forms", "forge", "agenda", "nbox", "webhooks", "chat", "flowastro", "trafego"]);

/** `tracking_create_tag` → "create tag"; ferramentas sem prefixo de app (Planner) ficam inteiras. */
function describeTool(toolName: string): string {
  const words = toolName.split("_");
  return (APP_PREFIXES.has(words[0]) ? words.slice(1) : words).join(" ");
}

type ToolHandler = (...handlerArgs: unknown[]) => ToolResult | Promise<ToolResult>;

/**
 * Embrulha o servidor de um app do MCP: toda ferramenta registrada passa pelo porteiro. A conferência fina por registro
 * continua nas ferramentas; aqui fica o que vale para todas (empresa no pedido, "só consultar" e o registro).
 */
export function guardMcpServer(server: McpServer, caller: ExternalAiCaller, mcpAppKey: string): McpServer {
  const matrixAppKey = GUARDED_MATRIX_APP_BY_MCP_APP[mcpAppKey];
  const originalRegisterTool = server.registerTool.bind(server) as (...registerArgs: unknown[]) => unknown;

  const guardedRegisterTool = (...registerArgs: unknown[]) => {
    const toolName = String(registerArgs[0]);
    const handler = registerArgs[registerArgs.length - 1] as ToolHandler;
    const kind = classifyMcpTool(toolName);

    const guardedHandler: ToolHandler = (...handlerArgs) => {
      const store: McpToolContext = { caller, toolName, kind, organizationIds: new Set() };
      return toolContext.run(store, async () => {
        try {
          // Só a ferramenta que recebe argumentos tem o objeto deles primeiro; sem argumentos, o primeiro é o `extra`.
          const args = registerArgs.length >= 3 && (registerArgs[1] as { inputSchema?: unknown })?.inputSchema ? handlerArgs[0] : undefined;
          const organizationId = readOrganizationArg(args);

          if (kind !== "view" && (await isMcpReadOnly(caller, organizationId))) {
            return asError(`${PERMISSION_DENIED_MESSAGE} (Pelo MCP você só pode consultar nesta empresa.)`);
          }
          if (matrixAppKey) {
            const isAllowed = organizationId
              ? !(await isRestricted(organizationId, caller.userId, matrixAppKey, { kind, toolName }))
              : kind !== "view" || (await canViewInAnyOrganization(caller, matrixAppKey));
            if (!isAllowed) return asError(permissionDeniedMessage(kind));
          }

          const startedAt = new Date();
          const result = await handler(...handlerArgs);
          if (kind !== "view" && !result.isError) {
            await logMcpActivity(store, mcpAppKey, args, startedAt).catch((error) => console.error("[mcp-guard] activity log failed:", error));
          }
          return result;
        } catch (error) {
          return asError(error instanceof Error ? error.message : "Erro inesperado.");
        }
      });
    };

    return originalRegisterTool(...registerArgs.slice(0, -1), guardedHandler);
  };

  return new Proxy(server, {
    get(target, property, receiver) {
      if (property === "registerTool") return guardedRegisterTool;
      return Reflect.get(target, property, receiver);
    },
  });
}

/**
 * Recurso de Chat e Formulários (spec 0201, Etapa 2): a ferramenta chama quando descobre a empresa (às vezes só pelo
 * id da conversa ou do formulário). Devolve true quando conferiu: aí o app só precisa do "Ver", porque as ações dele
 * ficam nos recursos. Fora do porteiro ou sem recurso para a ferramenta, devolve false.
 */
export async function assertMcpToolResource(organizationId: string): Promise<boolean> {
  const store = toolContext.getStore();
  const requirement = store ? CHAT_FORMS_MCP_TOOL_PERMISSIONS[store.toolName] : undefined;
  if (!store || !requirement) return false;
  if (!(await hasAppPermission(organizationId, store.caller.userId, ...requirement))) throw new Error(permissionDeniedMessage(store.kind));
  return true;
}
