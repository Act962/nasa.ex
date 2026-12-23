/**
 * Conferência da spec 0193 (painel do cliente) contra o banco, inclusive com um usuário comum.
 * Monta duas empresas de teste e um usuário temporário, confere cada critério e apaga tudo no fim.
 *
 *   npx tsx --conditions=react-server scripts/painel-do-cliente-qa-check.ts
 *
 * Só rode no banco de desenvolvimento: cria e apaga registros.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/lib/prisma";
import {
  ensureStageChecklist,
  getClientPanel,
  getJourneyDashboard,
  listClientJourneys,
  attachClientJourneyFile,
  completeClientJourneyItemsByForm,
  getPublicClientJourney,
  startClientJourney,
  updateClientJourneyItem,
} from "../src/features/leads/server/client-journey";
import { postActionChatMessage } from "../src/features/actions/server/lib/action-chat-commands";

if (process.env.NODE_ENV === "production" || /prod/i.test(process.env.DATABASE_URL ?? "")) {
  console.error("Recusado: este script cria e apaga dados. Rode só no banco de desenvolvimento.");
  process.exit(1);
}

let failureCount = 0;
function check(name: string, isPassing: boolean, detail = "") {
  if (!isPassing) failureCount += 1;
  console.log(`[${isPassing ? "PASS" : "FAIL"}] ${name}${detail ? ` — ${detail}` : ""}`);
}
function skip(name: string, reason: string) {
  console.log(`[SKIP] ${name} — ${reason}`);
}
async function expectError(work: () => Promise<unknown>): Promise<string | null> {
  try {
    await work();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const runId = randomUUID().slice(0, 8);

async function main() {
  const owner = await prisma.user.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true } });
  if (!owner) throw new Error("Nenhum usuário no banco para usar como dono.");
  const ownerActor = { id: owner.id, name: owner.name ?? "QA", email: owner.email, image: null };
  const member = await prisma.user.create({ data: { name: "QA membro comum", email: `qa-0193-${runId}@example.test` } });

  const createdOrgIds: string[] = [];
  const createOrg = async (label: string, members: { userId: string; role: string }[]) => {
    const organization = await prisma.organization.create({
      data: { name: `QA 0193 ${label} ${runId}`, slug: `qa-0193-${label}-${runId}`, createdAt: new Date() },
    });
    createdOrgIds.push(organization.id);
    await prisma.member.createMany({ data: members.map((item) => ({ ...item, organizationId: organization.id, createdAt: new Date() })) });
    return { id: organization.id, members };
  };

  try {
    const orgA = await createOrg("a", [
      { userId: owner.id, role: "owner" },
      { userId: member.id, role: "member" },
    ]);
    const orgB = await createOrg("b", [{ userId: owner.id, role: "owner" }]);

    const workspace = await prisma.workspace.create({ data: { name: "QA jornada", organizationId: orgA.id, createdBy: owner.id } });
    await prisma.workspaceMember.create({ data: { workspaceId: workspace.id, userId: owner.id } });
    const [stage1, stage2, stage3] = await Promise.all([
      prisma.workspaceColumn.create({
        data: {
          name: "Etapa 1",
          workspaceId: workspace.id,
          order: 0,
          checklistTemplate: [{ title: "Item 1a", dueInDays: 1, responsibleId: owner.id }, { title: "Item 1b", dueInDays: 3 }],
        },
      }),
      prisma.workspaceColumn.create({ data: { name: "Etapa 2", workspaceId: workspace.id, order: 1, checklistTemplate: [{ title: "Item 2a" }] } }),
      prisma.workspaceColumn.create({ data: { name: "Etapa 3", workspaceId: workspace.id, order: 2 } }),
    ]);

    const tracking = await prisma.tracking.create({ data: { name: "QA funil com jornada", organizationId: orgA.id, journeyWorkspaceId: workspace.id } });
    const plainTracking = await prisma.tracking.create({ data: { name: "QA funil sem jornada", organizationId: orgA.id } });
    const [status, plainStatus] = await Promise.all([
      prisma.status.create({ data: { name: "Novo", trackingId: tracking.id } }),
      prisma.status.create({ data: { name: "Novo", trackingId: plainTracking.id } }),
    ]);
    const lead = await prisma.lead.create({ data: { name: "QA Cliente", phone: "5586900000001", statusId: status.id, trackingId: tracking.id } });
    const plainLead = await prisma.lead.create({ data: { name: "QA Sem jornada", statusId: plainStatus.id, trackingId: plainTracking.id } });
    await prisma.forgeContract.create({
      data: { organizationId: orgA.id, number: 1, startDate: new Date(), endDate: new Date(), value: "1234.56", createdById: owner.id, leadId: lead.id },
    });

    // CA-1 ─ funil sem quadro de jornada
    const plainPanel = await getClientPanel({ org: orgA, userId: owner.id, leadId: plainLead.id, canSeeValues: true });
    check("CA-1 funil sem quadro de jornada não tem painel", plainPanel.board === null && plainPanel.journey === null);

    // CA-2 ─ iniciar duas vezes ao mesmo tempo
    await Promise.all([1, 2].map(() => startClientJourney({ org: orgA, actor: ownerActor, leadId: lead.id }).catch(() => null)));
    const cards = await prisma.action.findMany({ where: { leadId: lead.id }, select: { id: true, columnId: true } });
    check("CA-2 dois cliques em Iniciar criam um card só", cards.length === 1, `cards: ${cards.length}`);
    const card = cards[0];
    check("CA-2 o card nasce na primeira etapa", card?.columnId === stage1.id);
    const firstItems = await prisma.subActions.findMany({ where: { actionId: card.id }, select: { title: true } });
    check("CA-2 o card nasce com os itens da primeira etapa", firstItems.length === 2, firstItems.map((item) => item.title).join(", "));

    // CA-3 ─ avançar, voltar e avançar de novo
    const moveTo = async (columnId: string) => {
      await prisma.action.update({ where: { id: card.id }, data: { columnId } });
      await ensureStageChecklist(card.id);
    };
    await moveTo(stage2.id);
    await moveTo(stage1.id);
    await moveTo(stage2.id);
    await moveTo(stage3.id);
    const groups = await prisma.subActionGroup.findMany({ where: { actionId: card.id }, select: { stageColumnId: true } });
    const itemCount = await prisma.subActions.count({ where: { actionId: card.id } });
    check("CA-3 cada etapa ganha seu bloco uma vez só", groups.length === 2 && itemCount === 3, `blocos: ${groups.length}, itens: ${itemCount}`);
    check("CA-3 etapa sem modelo não cria bloco vazio", !groups.some((group) => group.stageColumnId === stage3.id));

    // CA-4 ─ marcar no Workspace aparece no painel
    const firstItem = await prisma.subActions.findFirstOrThrow({ where: { actionId: card.id, title: "Item 1a" } });
    await prisma.subActions.update({ where: { id: firstItem.id }, data: { isDone: true } });
    const panel = await getClientPanel({ org: orgA, userId: owner.id, leadId: lead.id, canSeeValues: true });
    const panelItem = panel.journey?.groups.flatMap((group) => group.subActions).find((item) => item.id === firstItem.id);
    check("CA-4 item marcado no Workspace aparece marcado no painel", panelItem?.isDone === true);
    check("o responsável do modelo entra no item", !!panelItem?.responsibles.some((responsible) => responsible.user.id === owner.id));

    // CA-5 ─ conversa da equipe
    const message = await postActionChatMessage({
      organizationId: orgA.id,
      actor: ownerActor,
      action: { id: card.id, title: "QA Cliente", workspaceId: workspace.id, organizationId: orgA.id },
      participantUserIds: [owner.id],
      body: `Comentário QA ${runId}`,
    }).catch((error: unknown) => error);
    const panelWithMessage = await getClientPanel({ org: orgA, userId: owner.id, leadId: lead.id, canSeeValues: true });
    check(
      "CA-5 o comentário entra na conversa do card",
      !!panelWithMessage.journey?.messages.some((item) => item.body === `Comentário QA ${runId}`),
      message instanceof Error ? message.message : "",
    );
    skip("CA-5 aviso aos participantes", "a notificação sai pelo mesmo caminho do chat do card; não conferida aqui");

    // CA-8 ─ valores só com permissão
    check("CA-8 quem pode ver valores vê o valor do contrato", panel.contracts[0]?.value === 1234.56, String(panel.contracts[0]?.value));
    const hiddenValues = await getClientPanel({ org: orgA, userId: owner.id, leadId: lead.id, canSeeValues: false });
    check("CA-8 sem permissão o valor do contrato vem vazio", hiddenValues.contracts.length === 1 && hiddenValues.contracts[0].value === null);

    // CA-9 ─ outra empresa
    const crossPanel = await expectError(() => getClientPanel({ org: orgB, userId: owner.id, leadId: lead.id, canSeeValues: true }));
    check("CA-9 outra empresa não abre o painel pelo id do lead", !!crossPanel, crossPanel ?? "abriu");
    const crossEdit = await expectError(() => updateClientJourneyItem({ org: orgB, userId: owner.id, leadId: lead.id, subActionId: firstItem.id, title: "invadido" }));
    check("CA-9 outra empresa não edita o item pelo id", !!crossEdit, crossEdit ?? "editou");

    // CA-10 ─ nomes da empresa
    await prisma.organization.update({ where: { id: orgA.id }, data: { clientPanelLabel: "Prontuário", journeyStageLabel: "Fase" } });
    const renamed = await getClientPanel({ org: orgA, userId: owner.id, leadId: lead.id, canSeeValues: true });
    check("CA-10 a aba e a etapa usam os nomes da empresa", renamed.labels.panelLabel === "Prontuário" && renamed.labels.stageLabel === "Fase");

    // Usuário comum (RF-12, RF-14, RF-15)
    const outsider = await expectError(() => getClientPanel({ org: orgA, userId: member.id, leadId: lead.id, canSeeValues: false }));
    check("membro que não participa do funil não abre o cliente", !!outsider, outsider ?? "abriu");
    const outsiderList = await listClientJourneys({ org: orgA, userId: member.id, search: "" });
    check("membro que não participa do funil não vê o cliente na lista", !outsiderList.items.some((item) => item.leadId === lead.id));

    await prisma.trackingParticipant.create({ data: { trackingId: tracking.id, userId: member.id } });
    const memberPanel = await getClientPanel({ org: orgA, userId: member.id, leadId: lead.id, canSeeValues: false });
    check("RF-14 membro comum fora do card não vê o lápis", memberPanel.journey?.canEditItems === false);
    const memberEdit = await expectError(() => updateClientJourneyItem({ org: orgA, userId: member.id, leadId: lead.id, subActionId: firstItem.id, title: "mudado" }));
    check("RF-14 membro comum fora do card não edita o item, mesmo chamando a rota", !!memberEdit, memberEdit ?? "editou");
    const memberDashboard = await getJourneyDashboard({ org: orgA, userId: member.id, filters: {} });
    check("RF-15 membro fora do card não conta o cliente no painel geral", (memberDashboard.boards[0]?.clients ?? 0) === 0);

    await prisma.actionsUserParticipant.create({ data: { actionId: card.id, userId: member.id } });
    const participantPanel = await getClientPanel({ org: orgA, userId: member.id, leadId: lead.id, canSeeValues: false });
    check("RF-14 participante do card vê o lápis", participantPanel.journey?.canEditItems === true);
    const participantDashboard = await getJourneyDashboard({ org: orgA, userId: member.id, filters: {} });
    check("RF-15 participante do card conta o cliente no painel geral", participantDashboard.boards[0]?.clients === 1);

    await updateClientJourneyItem({ org: orgA, userId: owner.id, leadId: lead.id, subActionId: firstItem.id, title: "Item 1a editado" });
    const edited = await prisma.subActions.findUniqueOrThrow({ where: { id: firstItem.id } });
    check("RF-14 gestor edita o nome do item", edited.title === "Item 1a editado");
    const badResponsible = await expectError(() =>
      updateClientJourneyItem({ org: orgA, userId: owner.id, leadId: lead.id, subActionId: firstItem.id, responsibleId: member.id }),
    );
    check("RF-14 responsável precisa ser do quadro", !!badResponsible, badResponsible ?? "aceitou");

    const ownerDashboard = await getJourneyDashboard({ org: orgA, userId: owner.id, filters: {} });
    const stageTotals = ownerDashboard.boards[0]?.stages.map((stage) => `${stage.name}:${stage.done}/${stage.done + stage.open}`).join(" ");
    check("RF-15 painel geral soma os itens por etapa", stageTotals === "Etapa 1:1/2 Etapa 2:0/1 Etapa 3:0/0", stageTotals);
    const ownerList = await listClientJourneys({ org: orgA, userId: owner.id, search: "QA Cli" });
    check("busca da tela Acompanhamento acha o cliente pelo nome", ownerList.items.some((item) => item.leadId === lead.id && item.hasJourney));

    // Etapa 2 ─ link do cliente, formulário, anexo e filtro (RF-8 a RF-11)
    const form = await prisma.form.create({ data: { name: "QA exames", organizationId: orgA.id, userId: owner.id, content: "[]", shareUrl: `qa-exames-${runId}` } });
    const secondItem = await prisma.subActions.findFirstOrThrow({ where: { actionId: card.id, title: "Item 1b" } });
    await updateClientJourneyItem({ org: orgA, userId: owner.id, leadId: lead.id, subActionId: secondItem.id, isClientVisible: true, completedByFormId: form.id });
    const foreignForm = await prisma.form.create({ data: { name: "QA de outra empresa", organizationId: orgB.id, userId: owner.id, content: "[]", shareUrl: `qa-outra-${runId}` } });
    const foreignFormError = await expectError(() =>
      updateClientJourneyItem({ org: orgA, userId: owner.id, leadId: lead.id, subActionId: secondItem.id, completedByFormId: foreignForm.id }),
    );
    check("formulário de outra empresa não pode concluir item", !!foreignFormError, foreignFormError ?? "aceitou");

    await prisma.lead.update({ where: { id: lead.id }, data: { publicToken: `qa-token-${runId}` } });
    const publicJourney = await getPublicClientJourney(`qa-token-${runId}`);
    const publicItems = publicJourney?.groups.flatMap((group) => group.items) ?? [];
    check("CA-6 o link mostra só o item marcado como visível", publicItems.length === 1 && publicItems[0].id === secondItem.id, publicItems.map((item) => item.title).join(", "));
    const publicPayload = JSON.stringify(publicJourney);
    check(
      "CA-6 o link não leva conversa, responsável nem valor",
      !publicPayload.includes(`Comentário QA ${runId}`) && !publicPayload.includes(owner.id) && !publicPayload.includes("1234"),
    );
    check("CA-6 o item visível pendente mostra o formulário para preencher", publicItems[0]?.formId === form.id);
    check("CA-10 o link usa os nomes da empresa", publicJourney?.labels.panelLabel === "Prontuário");
    check("link de lead sem jornada não mostra nada", (await getPublicClientJourney("token-que-nao-existe-qa")) === null);

    const completed = await completeClientJourneyItemsByForm({ leadId: lead.id, formId: form.id });
    const afterForm = await prisma.subActions.findUniqueOrThrow({ where: { id: secondItem.id } });
    check("CA-7 resposta do formulário marca o item como feito", completed === 1 && afterForm.isDone);
    check("CA-7 depois de feito o link não oferece mais o formulário", (await getPublicClientJourney(`qa-token-${runId}`))?.groups[0]?.items[0]?.formId === null);
    check("CA-7 formulário de outro cliente não conclui o item", (await completeClientJourneyItemsByForm({ leadId: plainLead.id, formId: form.id })) === 0);

    await attachClientJourneyFile({ org: orgA, userId: owner.id, leadId: lead.id, subActionId: secondItem.id, file: { name: "exame.pdf", fileUrl: "qa/exame.pdf", mimeType: "pdf" } });
    const panelWithFile = await getClientPanel({ org: orgA, userId: owner.id, leadId: lead.id, canSeeValues: true });
    const fileItem = panelWithFile.journey?.groups.flatMap((group) => group.subActions).find((item) => item.id === secondItem.id);
    check("RF-8 arquivo anexado aparece no item", fileItem?.files.length === 1 && fileItem.files[0].name === "exame.pdf");
    check("RF-8 o arquivo entra nos arquivos do lead", (await prisma.leadFile.count({ where: { leadId: lead.id, subActionId: secondItem.id } })) === 1);
    const crossAttach = await expectError(() =>
      attachClientJourneyFile({ org: orgB, userId: owner.id, leadId: lead.id, subActionId: secondItem.id, file: { name: "x", fileUrl: "x", mimeType: "pdf" } }),
    );
    check("RF-8 outra empresa não anexa pelo id", !!crossAttach, crossAttach ?? "anexou");

    const stageFilter = await prisma.lead.count({
      where: { id: lead.id, actions: { some: { isArchived: false, workspace: { organizationId: orgA.id, journeyForTrackings: { some: {} } }, columnId: stage3.id } } },
    });
    check("RF-11 filtro por etapa acha o cliente na etapa atual", stageFilter === 1);
    skip("RF-11 tela de Contatos", "o filtro usa a mesma condição conferida acima; a tela não foi aberta");
  } finally {
    // Formulário não apaga junto com a empresa (chave sem cascata).
    await prisma.form.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
    for (const organizationId of createdOrgIds) {
      await prisma.organization.delete({ where: { id: organizationId } }).catch((error: unknown) => {
        console.warn("[limpeza] empresa de teste não apagada:", error instanceof Error ? error.message.split("\n").at(-1) : error);
      });
    }
    await prisma.user.delete({ where: { id: member.id } }).catch((error: unknown) => {
      console.warn("[limpeza] usuário de teste não apagado:", error instanceof Error ? error.message.split("\n").at(-1) : error);
    });
  }

  console.log(failureCount === 0 ? "\nTudo certo." : `\n${failureCount} falha(s).`);
  process.exit(failureCount === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
