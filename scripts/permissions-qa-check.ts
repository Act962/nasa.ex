// Conferência da spec 0201 (papéis e MCP). Rodar: pnpm tsx scripts/permissions-qa-check.ts
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { classifyMcpTool } from "../src/features/external-ai/lib/mcp-tool-kind";
import { ALL_RESOURCES, getDefaultAppPermissions, isFullAccessRole, resolveAppPermissions, resolvePermissionsWithResources, resourcesToKeepOnViewChange } from "../src/features/permissions/lib/app-permission-catalog";
import { ACTION_ROUTER_PERMISSIONS, CHAT_FORMS_MCP_TOOL_PERMISSIONS, FORM_ROUTER_PERMISSIONS, LEADS_ROUTER_PERMISSIONS, MESSAGE_ROUTER_PERMISSIONS, TRACKING_MCP_TOOL_PERMISSIONS, WORKSPACE_MCP_TOOL_PERMISSIONS, WORKSPACE_ROUTER_PERMISSIONS } from "../src/features/permissions/lib/tracking-resource-permissions";

let failures = 0;
function check(name: string, condition: boolean) {
  console.log(`${condition ? "✔" : "✘"} ${name}`);
  if (!condition) failures += 1;
}

const restricted = { canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canPay: false };

check("CA-1/RF-1 Moderador tem acesso total", isFullAccessRole("moderador") && isFullAccessRole("owner") && !isFullAccessRole("admin"));
check("CA-3 Moderador exclui por padrão", getDefaultAppPermissions("moderador", "tracking").canDelete);
check("CA-2 exceção antiga não tira nada do Moderador", resolveAppPermissions("moderador", "financeiro", restricted).canPay);
check("Etapa 2: Single faz tudo no Tracking por padrão (a tela não conferia)", getDefaultAppPermissions("member", "tracking").canDelete && getDefaultAppPermissions("member", "tracking").canEdit);
check("RF-3 Single segue o padrão de hoje fora do Tracking", !getDefaultAppPermissions("member", "financeiro").canEdit);
check("borda: Moderador vê app só do Master por padrão", getDefaultAppPermissions("moderador", "orbita-station").canView);

// RF-10: herança recurso → app.
const all = { canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: false, canPay: false };
const noTagCreate = { ...all, canCreate: false };
// Tags seguem a permissão "Etiquetas" (spec 0195), que chegou na main antes da 0201.
check("CA-10 Ana sem criar tag: Etiquetas recusa", !resolvePermissionsWithResources("member", "etiquetas", { member: { etiquetas: noTagCreate }, role: {} }).canCreate);
check("CA-10 ...mas segue criando lead", resolvePermissionsWithResources("member", "tracking:leads", { member: { etiquetas: noTagCreate }, role: {} }).canCreate);
check("RF-10 recurso sem exceção herda a do app", !resolvePermissionsWithResources("member", "tracking:colunas", { member: { tracking: restricted }, role: {} }).canEdit);
check("RF-10 pessoa no app vence papel no recurso", resolvePermissionsWithResources("member", "tracking:colunas", { member: { tracking: all }, role: { "tracking:colunas": restricted } }).canCreate);
check("RF-10 Moderador ignora restrição de recurso", resolvePermissionsWithResources("moderador", "tracking:colunas", { member: { "tracking:colunas": restricted }, role: {} }).canCreate);
check("CA-11 toda ferramenta de escrita do MCP do Tracking tem recurso", Object.values(TRACKING_MCP_TOOL_PERMISSIONS).every(([key]) => key === "etiquetas" || ALL_RESOURCES.some((resource) => resource.key === key)));

// Chat e Formulários: Single não perde nada no deploy (a tela não conferia).
const none = { member: {}, role: {} };
check("CA-12 Single responde no Chat sem configuração", resolvePermissionsWithResources("member", "chat:responder", none).canCreate);
check("CA-12 Single edita formulário sem configuração", resolvePermissionsWithResources("member", "formularios:formularios", none).canEdit);
check("CA-12 Single apaga mensagem sem configuração", resolvePermissionsWithResources("member", "chat:apagar-mensagem", none).canDelete);
check("CA-12 restrição no app Chat vale para os recursos", !resolvePermissionsWithResources("member", "chat:responder", { member: { chat: restricted }, role: {} }).canCreate);
check("CA-12 Master tira 'Publicar' do Single", !resolvePermissionsWithResources("member", "formularios:publicar", { member: {}, role: { "formularios:publicar": restricted } }).canEdit);
check("CA-12 sem 'Publicar', Single ainda edita formulário", resolvePermissionsWithResources("member", "formularios:formularios", { member: {}, role: { "formularios:publicar": restricted } }).canEdit);
const allRequirements = [...Object.values(CHAT_FORMS_MCP_TOOL_PERMISSIONS), ...Object.values(FORM_ROUTER_PERMISSIONS), ...Object.values(MESSAGE_ROUTER_PERMISSIONS)];
check("CA-11 todo recurso exigido existe no catálogo", allRequirements.every(([key]) => ALL_RESOURCES.some((resource) => resource.key === key) || key === "tracking:leads"));
check("CA-11 a ação exigida é uma das ações do recurso", allRequirements.every(([key, action]) => ALL_RESOURCES.find((resource) => resource.key === key)?.actions.includes(action) ?? true));

// RF-10: desligar e religar o "Ver" do app não tira direitos dos recursos.
const chatOff = { ...getDefaultAppPermissions("member", "chat"), canView: false };
const keptRows = Object.fromEntries(resourcesToKeepOnViewChange("member", "chat", chatOff, {}).map(({ key, permissions }) => [key, permissions]));
const rowsAfterReturn = { ...keptRows, chat: { ...chatOff, canView: true } };
check("RF-10 papel: 'Ver' do Chat desligado e religado mantém apagar mensagem", resolvePermissionsWithResources("member", "chat:apagar-mensagem", { member: {}, role: rowsAfterReturn }).canDelete);
check("RF-10 papel: recurso restrito continua restrito", !("chat:exportar" in Object.fromEntries(resourcesToKeepOnViewChange("member", "chat", chatOff, { "chat:exportar": restricted }).map(({ key }) => [key, true]))));
check("RF-10 pessoa sem 'Ver' não usa recurso guardado", !resolvePermissionsWithResources("member", "chat:responder", { member: { chat: chatOff, "chat:responder": all }, role: {} }).canCreate);
check("RF-10 pessoa com 'Ver' de volta usa o recurso guardado", resolvePermissionsWithResources("member", "chat:responder", { member: { chat: { ...chatOff, canView: true }, "chat:responder": all }, role: {} }).canCreate);
check("CA-11 ganho e perdido exigem editar lead", LEADS_ROUTER_PERMISSIONS.updateAction?.join() === "tracking:leads,canEdit");

// Workspace.
check("CA-13 Single faz tudo no Workspace por padrão (a tela não conferia)", getDefaultAppPermissions("member", "workspace").canDelete);
check("CA-13 Ana sem mover ação continua criando ação", resolvePermissionsWithResources("member", "workspace:acoes", { member: { "workspace:mover-acao": restricted }, role: {} }).canCreate);
const workspaceRequirements = [...Object.values(WORKSPACE_MCP_TOOL_PERMISSIONS), ...Object.values(WORKSPACE_ROUTER_PERMISSIONS), ...Object.values(ACTION_ROUTER_PERMISSIONS)];
check("CA-13 todo recurso do Workspace existe e aceita a ação", workspaceRequirements.every(([key, action]) => ALL_RESOURCES.find((resource) => resource.key === key)?.actions.includes(action)));
check("CA-13 todo workspace_* de escrita tem recurso", toolNamesForCheck().filter((name) => name.startsWith("workspace_") && classifyMcpTool(name) !== "view").every((name) => name in WORKSPACE_MCP_TOOL_PERMISSIONS));

check("CA-4 lixeira de lead é exclusão", classifyMcpTool("tracking_trash_lead") === "delete");
check("CA-5 listar workspaces é consulta", classifyMcpTool("workspace_list_workspaces") === "view");
check("CA-6 criar lead é criação", classifyMcpTool("tracking_create_lead") === "create");
check("mover lead é edição", classifyMcpTool("tracking_move_lead") === "edit");
check("cancelar compromisso é edição, não exclusão", classifyMcpTool("agenda_cancel_appointment") === "edit");
check("verbo desconhecido exige edição (lado seguro)", classifyMcpTool("tracking_frobnicate_lead") === "edit");

function toolNamesForCheck(): string[] {
  const directory = join(__dirname, "../src/features/external-ai/server/mcp");
  return readdirSync(directory)
    .filter((fileName) => fileName.endsWith("-mcp-tools.ts"))
    .flatMap((fileName) => [...readFileSync(join(directory, fileName), "utf8").matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map((match) => match[1]));
}

// CA-7: toda ferramenta registrada ganha um tipo; consultas de nome list/get nunca viram escrita.
const mcpDirectory = join(__dirname, "../src/features/external-ai/server/mcp");
const toolNames = readdirSync(mcpDirectory)
  .filter((fileName) => fileName.endsWith("-mcp-tools.ts"))
  .flatMap((fileName) => [...readFileSync(join(mcpDirectory, fileName), "utf8").matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map((match) => match[1]));
check(`CA-7 ${toolNames.length} ferramentas encontradas`, toolNames.length > 150);
const misreadQueries = toolNames.filter((toolName) => /(^|_)(list|get|search)_/.test(toolName) && classifyMcpTool(toolName) !== "view");
check("CA-7 nenhuma consulta classificada como escrita", misreadQueries.length === 0);
const writesAsViews = toolNames.filter((toolName) => /(^|_)(create|delete|trash|update|move)_/.test(toolName) && classifyMcpTool(toolName) === "view");
check("CA-7 nenhuma escrita classificada como consulta", writesAsViews.length === 0);

console.log(failures === 0 ? "\nTudo certo." : `\n${failures} conferência(s) falharam.`);
process.exit(failures === 0 ? 0 : 1);
