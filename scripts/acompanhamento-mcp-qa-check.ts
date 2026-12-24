/**
 * Conferência do acompanhamento pelo MCP (spec 0193, RF-25) contra o banco: chama as ferramentas como uma IA faria.
 * Monta duas empresas de teste e apaga tudo no fim. Não manda WhatsApp: os clientes de teste não têm telefone.
 *
 *   npx tsx --conditions=react-server scripts/acompanhamento-mcp-qa-check.ts
 *
 * Com WHATSAPP_OFICIAL_GRAPH_BASE_URL apontando para uma Meta simulada em localhost, confere também os templates.
 */
import { config } from "dotenv";
config({ path: [".env.local", ".env"] });
import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

if (process.env.NODE_ENV === "production" || /prod/i.test(process.env.DATABASE_URL ?? "")) {
  console.error("Recusado: este script cria e apaga dados. Rode só no banco de desenvolvimento.");
  process.exit(1);
}

let failureCount = 0;
function check(name: string, isPassing: boolean, detail = "") {
  if (!isPassing) failureCount += 1;
  console.log(`[${isPassing ? "PASS" : "FAIL"}] ${name}${detail ? ` — ${detail}` : ""}`);
}

const runId = randomUUID().slice(0, 8);
type ToolData = any;

async function main() {
  const { default: prisma } = await import("../src/lib/prisma");
  const { registerClientJourneyMcpTools } = await import("../src/features/external-ai/server/mcp/client-journey-mcp-tools");
  const { WORKSPACE_SCOPE } = await import("../src/features/external-ai/server/access-tokens");
  type Caller = Parameters<typeof registerClientJourneyMcpTools>[1];

  const connect = async (caller: Caller) => {
    const server = new McpServer({ name: "qa", version: "1" });
    registerClientJourneyMcpTools(server, caller);
    const client = new Client({ name: "qa", version: "1" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    return async (name: string, args: Record<string, unknown>): Promise<{ error: string | null; data: ToolData }> => {
      const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
      const text = result.content[0]?.text ?? "";
      return result.isError ? { error: text, data: null } : { error: null, data: JSON.parse(text) };
    };
  };

  const [owner, member] = await Promise.all(
    ["dono", "membro"].map((label) => prisma.user.create({ data: { name: `QA ${label}`, email: `qa-mcp-${label}-${runId}@example.test` } })),
  );
  const organizationIds: string[] = [];
  const createOrg = async (label: string, members: { userId: string; role: string }[]) => {
    const organization = await prisma.organization.create({ data: { name: `QA MCP ${label} ${runId}`, slug: `qa-mcp-${label}-${runId}`, createdAt: new Date() } });
    organizationIds.push(organization.id);
    await prisma.member.createMany({ data: members.map((item) => ({ ...item, organizationId: organization.id, createdAt: new Date() })) });
    return organization.id;
  };

  try {
    const orgA = await createOrg("a", [{ userId: owner.id, role: "owner" }, { userId: member.id, role: "member" }]);
    const orgB = await createOrg("b", [{ userId: member.id, role: "owner" }]);
    const callerFor = (userId: string, organizations: string[]): Caller =>
      ({ userId, tokenId: `qa-${runId}`, label: "QA", scopes: [WORKSPACE_SCOPE], credential: "key", organizationIds: organizations }) as Caller;
    const asOwner = await connect(callerFor(owner.id, [orgA]));
    const asMember = await connect(callerFor(member.id, [orgA]));
    const asOutsider = await connect(callerFor(member.id, [orgB]));

    const tracking = await prisma.tracking.create({
      data: { name: "QA MCP funil", organizationId: orgA, participants: { create: [{ userId: owner.id }] }, status: { create: [{ name: "Novo" }] } },
      select: { id: true, status: { select: { id: true } } },
    });
    const leads = await Promise.all(["Um", "Dois"].map((name) => prisma.lead.create({ data: { name: `QA ${name}`, trackingId: tracking.id, statusId: tracking.status[0].id } })));

    const created = await asOwner("journey_create", {
      organizationId: orgA,
      name: "QA pós-venda",
      stages: [
        { name: "Chegada", items: [{ title: "Boas-vindas", dueInDays: 1, responsibleId: owner.id, message: { text: "Olá, {{nome}}!" } }, { title: "Conferir dados", isClientVisible: true }] },
        { name: "Entrega", items: [{ title: "Agendar entrega", dueInDays: 3 }] },
      ],
    });
    const journeyId: string = created.data?.journeyId;
    check("RF-25 cria a jornada inteira numa chamada", created.data?.stages.map((stage: ToolData) => stage.items.length).join() === "2,1" && created.data.stages[0].items[0].message.text === "Olá, {{nome}}!", created.error ?? "");
    const [arrival, delivery] = created.data.stages;

    const listed = await asOwner("journey_list", {});
    check("RF-25 journey_list traz a jornada", listed.data?.[0]?.canConfigure === true && listed.data[0].journeys[0].journeyId === journeyId);
    const memberCreate = await asMember("journey_create", { organizationId: orgA, name: "x" });
    check("RF-25 membro comum não configura", !!memberCreate.error && !!(await asMember("journey_get_config", { journeyId })).error, memberCreate.error ?? "criou");
    const foreignCalls = await Promise.all([
      asOutsider("journey_get_config", { journeyId }),
      asOutsider("journey_save_item", { stageId: arrival.stageId, title: "invadido" }),
      asOutsider("journey_list_clients", { journeyId }),
      asOutsider("journey_get_client", { leadId: leads[0].id }),
      asOutsider("journey_add_clients", { journeyId, leadIds: [leads[0].id] }),
    ]);
    check("CA-9 chave de outra empresa não lê nem muda nada", foreignCalls.every((call) => call.error !== null));

    // etapas e itens
    const newStage = await asOwner("journey_create_stage", { journeyId, name: "Pesquisa", items: [{ title: "Enviar pesquisa" }] });
    await asOwner("journey_update_stage", { stageId: newStage.data.stageId, name: "Satisfação" });
    const partial = await asOwner("journey_save_item", { stageId: arrival.stageId, itemId: arrival.items[0].itemId, dueInDays: 5 });
    check("RF-25 mudar um campo preserva os outros", partial.data?.dueInDays === 5 && partial.data.title === "Boas-vindas" && partial.data.responsibleId === owner.id && partial.data.message?.text === "Olá, {{nome}}!", partial.error ?? "");
    const added = await asOwner("journey_save_item", { stageId: delivery.stageId, title: "Confirmar recebimento" });
    await asOwner("journey_reorder", { stageId: delivery.stageId, itemIds: [added.data.itemId, delivery.items[0].itemId] });
    await asOwner("journey_reorder", { journeyId, stageIds: [arrival.stageId, newStage.data.stageId, delivery.stageId] });
    const config = await asOwner("journey_get_config", { journeyId });
    check("RF-25 criar, renomear e reordenar", config.data?.stages.map((stage: ToolData) => stage.name).join() === "Chegada,Satisfação,Entrega" && config.data.stages[2].items[0].title === "Confirmar recebimento");
    check("RF-25 responsável de fora é recusado", !!(await asOwner("journey_save_item", { stageId: arrival.stageId, title: "x", responsibleId: "nao-existe" })).error);
    check("RF-25 tracking sem número não envia", !!(await asOwner("journey_update", { journeyId, senderTrackingId: tracking.id })).error);
    const askDelete = await asOwner("journey_delete_item", { stageId: delivery.stageId, itemId: added.data.itemId });
    const askStage = await asOwner("journey_delete_stage", { stageId: newStage.data.stageId });
    const askDisable = await asOwner("journey_set_active", { workspaceId: journeyId, isActive: false });
    check("RF-25 apagar e desligar pedem confirmação", [askDelete, askStage, askDisable].every((call) => call.data?.needsConfirmation === true));
    await asOwner("journey_delete_item", { stageId: delivery.stageId, itemId: added.data.itemId, confirm: true });
    await asOwner("journey_delete_stage", { stageId: newStage.data.stageId, confirm: true });
    const afterDelete = await asOwner("journey_get_config", { journeyId });
    check("RF-25 confirmado, apaga", afterDelete.data?.stages.length === 2 && afterDelete.data.stages[1].items.length === 1);

    // clientes
    const placed = await asOwner("journey_add_clients", { journeyId, leadIds: [leads[0].id, leads[0].id, "nao-existe"] });
    check("RF-25 coloca clientes e diz quem falhou", placed.data?.results.map((result: ToolData) => result.status).join() === "added,failed");
    const direct = await asOwner("journey_add_clients", { journeyId, leadIds: [leads[1].id], stageId: delivery.stageId });
    check("RF-25 coloca direto numa etapa", direct.data?.results[0].status === "added");
    const again = await asOwner("journey_add_clients", { journeyId, leadIds: [leads[0].id] });
    check("RF-25 colocar de novo não repete o card", again.data?.results[0].status === "already_there");
    const person = await asOwner("journey_get_client", { leadId: leads[0].id });
    const checklist = person.data?.current.checklist;
    check("RF-25 o cliente tem o checklist completo", checklist?.length === 2 && checklist[0].items[0].hasClientMessage === true && checklist[1].items[0].finishDate === null);
    check("RF-25 membro fora do funil não vê o cliente", !!(await asMember("journey_get_client", { leadId: leads[0].id })).error);
    const done = await asOwner("journey_update_client_item", { itemId: checklist[0].items[0].itemId, isDone: true });
    check("RF-25 concluir item tenta avisar o cliente e devolve o resultado", done.data?.clientMessage?.status === "skipped", done.data?.clientMessage?.reason ?? done.error ?? "");
    await asOwner("journey_move_client", { journeyId, leadId: leads[0].id, stageId: delivery.stageId });
    const moved = await asOwner("journey_list_clients", { journeyId, stageId: delivery.stageId });
    check("RF-25 mover e listar por etapa", moved.data?.total === 2);
    check("RF-25 onlyOverdue sem atrasados vem vazio", (await asOwner("journey_list_clients", { journeyId, onlyOverdue: true })).data?.total === 0);
    check("RF-25 etapa com cliente não é apagada", !!(await asOwner("journey_delete_stage", { stageId: delivery.stageId, confirm: true })).error);

    // templates
    if (/^http:\/\/localhost/.test(process.env.WHATSAPP_OFICIAL_GRAPH_BASE_URL ?? "")) {
      const { encryptMetaCredentialsInput } = await import("../src/features/tracking-chat/lib/providers/meta-credentials");
      await prisma.whatsAppInstance.create({
        data: { instanceName: "QA oficial", provider: "META_CLOUD", organizationId: orgA, trackingId: tracking.id, ...encryptMetaCredentialsInput({ accessToken: "qa", phoneNumberId: `qa-${runId}`, businessAccountId: "qa" }) },
      });
      const saveTemplate = (bodyParameters: string[], templateName = "dados_recebidos") =>
        asOwner("journey_save_item", { stageId: arrival.stageId, itemId: arrival.items[1].itemId, message: { text: "Oi, {{nome}}", template: { templateName, languageCode: "pt_BR", bodyParameters } } });
      const saved = await saveTemplate(["{{nome}}"]);
      check("RF-25 grava o template com o texto lido na Meta", saved.data?.message?.template?.bodyText?.includes("{{1}}") === true, saved.error ?? "");
      check("RF-25 template sem a variável é recusado", !!(await saveTemplate([])).error);
      check("RF-25 template não aprovado é recusado", !!(await saveTemplate([], "aguardando_aprovacao")).error);
    } else console.log("[SKIP] RF-25 templates — precisa da Meta simulada em localhost");

    await asOwner("journey_set_active", { workspaceId: journeyId, isActive: false, confirm: true });
    check("RF-25 desligada, some da lista", (await asOwner("journey_list", {})).data?.[0]?.journeys.length === 0);
    const on = await asOwner("journey_set_active", { workspaceId: journeyId, isActive: true });
    check("RF-25 religada, volta com as etapas", on.data?.stages.length === 2);
  } finally {
    await prisma.whatsAppInstance.deleteMany({ where: { organizationId: { in: organizationIds } } });
    for (const id of organizationIds) await prisma.organization.delete({ where: { id } }).catch((error: unknown) => console.warn("[limpeza] empresa de teste não apagada:", id, error instanceof Error ? error.message.split("\n").at(-1) : error));
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, member.id] } } }).catch((error: unknown) => console.warn("[limpeza] usuários de teste não apagados", error));
  }
  console.log(failureCount === 0 ? "\nTudo certo." : `\n${failureCount} falha(s).`);
  process.exit(failureCount === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
