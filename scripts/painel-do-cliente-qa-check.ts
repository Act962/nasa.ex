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
  enterJourneyStage,
  getClientPanel,
  attachClientJourneyFile,
  completeClientJourneyItemsByForm,
  getPublicClientJourney,
  startClientJourney,
  updateClientJourneyItem,
} from "../src/features/leads/server/client-journey";
import { resolveLeadAttachments } from "../src/features/leads/lib/attachments";
import { getJourneyBoard, getJourneyHome, searchJourneyLeads } from "../src/features/leads/server/client-journey-overview";
import {
  createJourneyBoard,
  deleteJourneyStage,
  getJourneyConfig,
  reorderJourneyStages,
  saveJourneyStage,
  setBoardAsJourney,
  updateJourneyBoard,
} from "../src/features/leads/server/client-journey-config";
import { notifyClientJourneyItemDone } from "../src/features/leads/server/client-journey-messages";
import { createSubActionStep, deleteSubActionStep, updateSubActionStep } from "../src/features/actions/server/lib/sub-action-steps";
import { createWorkspaceAction } from "../src/features/actions/server/lib/action-commands";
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

    const workspace = await prisma.workspace.create({ data: { name: "QA jornada", organizationId: orgA.id, createdBy: owner.id, isClientJourney: true } });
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
      prisma.workspaceColumn.create({ data: { name: "Etapa 2", workspaceId: workspace.id, order: 1, checklistTemplate: [{ title: "Item 2a", dueInDays: 2 }] } }),
      prisma.workspaceColumn.create({ data: { name: "Etapa 3", workspaceId: workspace.id, order: 2 } }),
    ]);

    const tracking = await prisma.tracking.create({ data: { name: "QA funil com jornada", organizationId: orgA.id } });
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
    await Promise.all([1, 2].map(() => startClientJourney({ org: orgA, actor: ownerActor, leadId: lead.id, workspaceId: workspace.id }).catch(() => null)));
    const cards = await prisma.action.findMany({ where: { leadId: lead.id }, select: { id: true, columnId: true } });
    check("CA-2 dois cliques em Iniciar criam um card só", cards.length === 1, `cards: ${cards.length}`);
    const card = cards[0];
    check("CA-2 o card nasce na primeira etapa", card?.columnId === stage1.id);
    const firstItems = await prisma.subActions.findMany({ where: { actionId: card.id }, select: { title: true } });
    check("CA-3 o card nasce com o checklist de todas as etapas", firstItems.length === 3, firstItems.map((item) => item.title).join(", "));
    const readSecondStageItem = () => prisma.subActions.findFirstOrThrow({ where: { actionId: card.id, title: "Item 2a" } });
    const isFirstStageDated = (await prisma.subActions.findFirstOrThrow({ where: { actionId: card.id, title: "Item 1a" } })).finishDate !== null;
    check("CA-3 só a etapa atual nasce com prazo", isFirstStageDated && (await readSecondStageItem()).finishDate === null);

    // CA-3 ─ avançar, voltar e avançar de novo
    const moveTo = async (columnId: string) => {
      await prisma.action.update({ where: { id: card.id }, data: { columnId } });
      await enterJourneyStage(card.id);
    };
    await moveTo(stage2.id);
    const secondStageDate = (await readSecondStageItem()).finishDate;
    check("CA-3 chegar na etapa preenche o prazo dos itens dela", secondStageDate !== null && Math.abs(secondStageDate.getTime() - Date.now() - 2 * 86_400_000) < 60_000);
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
    await prisma.subActions.update({ where: { id: firstItem.id }, data: { description: "Ligar antes das 10h" } });
    const notedPanel = await getClientPanel({ org: orgA, userId: owner.id, leadId: lead.id, canSeeValues: true });
    check("RF-27 a observação aparece na ficha", notedPanel.journey?.groups.flatMap((group) => group.subActions).find((item) => item.id === firstItem.id)?.description === "Ligar antes das 10h");

    // RF-27 ─ subitens
    const steps = [];
    for (const title of ["Passo 1", "Passo 2"]) steps.push(await createSubActionStep({ org: orgA, userId: owner.id, subActionId: firstItem.id, title }));
    await updateSubActionStep({ org: orgA, userId: owner.id, stepId: steps[0].id, isDone: true });
    const foreignSteps = await Promise.all([
      expectError(() => createSubActionStep({ org: orgB, userId: owner.id, subActionId: firstItem.id, title: "invadido" })),
      expectError(() => updateSubActionStep({ org: orgB, userId: owner.id, stepId: steps[0].id, title: "invadido" })),
      expectError(() => deleteSubActionStep({ org: orgB, userId: owner.id, stepId: steps[0].id })),
    ]);
    check("CA-9 outra empresa não mexe nos subitens", foreignSteps.every(Boolean));
    check("RF-27 quem não edita o card não apaga subitem", !!(await expectError(() => deleteSubActionStep({ org: orgA, userId: member.id, stepId: steps[0].id }))));
    const stepsPanel = await getClientPanel({ org: orgA, userId: owner.id, leadId: lead.id, canSeeValues: true });
    const stepsItem = stepsPanel.journey?.groups.flatMap((group) => group.subActions).find((item) => item.id === firstItem.id);
    check("RF-27 os subitens vêm na ordem, com o feito", stepsItem?.steps.map((step) => `${step.title}:${step.isDone}`).join() === "Passo 1:true,Passo 2:false");
    check("RF-27 subitem não entra no progresso", (await getJourneyBoard({ org: orgA, userId: owner.id, workspaceId: workspace.id, filters: {} })).rows[0]?.total === 3);
    await deleteSubActionStep({ org: orgA, userId: owner.id, stepId: steps[1].id });
    check("RF-27 apagar subitem", (await prisma.subActionStep.count({ where: { subActionId: firstItem.id } })) === 1);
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
    const outsiderList = await searchJourneyLeads({ org: orgA, userId: member.id, search: "QA Cli" });
    check("membro que não participa do funil não vê o cliente na lista", !outsiderList.leads.some((item) => item.id === lead.id));

    await prisma.trackingParticipant.create({ data: { trackingId: tracking.id, userId: member.id } });
    const memberPanel = await getClientPanel({ org: orgA, userId: member.id, leadId: lead.id, canSeeValues: false });
    check("RF-14 membro comum fora do card não vê o lápis", memberPanel.journey?.canEditItems === false);
    const memberEdit = await expectError(() => updateClientJourneyItem({ org: orgA, userId: member.id, leadId: lead.id, subActionId: firstItem.id, title: "mudado" }));
    check("RF-14 membro comum fora do card não edita o item, mesmo chamando a rota", !!memberEdit, memberEdit ?? "editou");
    const memberDashboard = await getJourneyHome({ org: orgA, userId: member.id });
    check("RF-15 membro fora do card não conta o cliente no painel geral", (memberDashboard.boards[0]?.clientCount ?? 0) === 0);

    await prisma.actionsUserParticipant.create({ data: { actionId: card.id, userId: member.id } });
    const participantPanel = await getClientPanel({ org: orgA, userId: member.id, leadId: lead.id, canSeeValues: false });
    check("RF-14 participante do card vê o lápis", participantPanel.journey?.canEditItems === true);
    const participantDashboard = await getJourneyHome({ org: orgA, userId: member.id });
    check("RF-15 participante do card conta o cliente no painel geral", participantDashboard.boards[0]?.clientCount === 1);

    await updateClientJourneyItem({ org: orgA, userId: owner.id, leadId: lead.id, subActionId: firstItem.id, title: "Item 1a editado" });
    const edited = await prisma.subActions.findUniqueOrThrow({ where: { id: firstItem.id } });
    check("RF-14 gestor edita o nome do item", edited.title === "Item 1a editado");
    const badResponsible = await expectError(() =>
      updateClientJourneyItem({ org: orgA, userId: owner.id, leadId: lead.id, subActionId: firstItem.id, responsibleId: member.id }),
    );
    check("RF-14 responsável precisa ser do quadro", !!badResponsible, badResponsible ?? "aceitou");

    const home = await getJourneyHome({ org: orgA, userId: owner.id });
    const stageTotals = home.boards[0]?.stages.map((stage) => `${stage.name}:${stage.clientCount}`).join(" ");
    check("RF-21 o Início conta os clientes por etapa", stageTotals === "Etapa 1:0 Etapa 2:0 Etapa 3:1", stageTotals);
    check("RF-21 sem item vencido, ninguém em atenção", home.attention.length === 0 && home.boards[0]?.overdueCount === 0);
    check("RF-21 o último colocado aparece no Início", home.recent[0]?.leadId === lead.id);
    const lateItem = await prisma.subActions.findFirstOrThrow({ where: { actionId: card.id, title: "Item 1b" } });
    await prisma.subActions.update({ where: { id: lateItem.id }, data: { finishDate: new Date(Date.now() - 2 * 86_400_000) } });
    const lateHome = await getJourneyHome({ org: orgA, userId: owner.id });
    check("RF-21 item vencido leva o cliente para atenção", lateHome.attention[0]?.leadId === lead.id && lateHome.attention[0].nextItem?.title === "Item 1b" && lateHome.boards[0]?.overdueCount === 1);
    const search = await searchJourneyLeads({ org: orgA, userId: owner.id, search: "QA Cli" });
    check("busca do Início acha o cliente e a jornada dele", search.leads[0]?.id === lead.id && search.leads[0].journeys.length === 1);

    // RF-21 ─ paginação: 24 clientes a mais, sem prazo, e um deles vencido há mais tempo
    const extraLeads = await Promise.all(
      Array.from({ length: 24 }, (_, index) =>
        prisma.lead.create({ data: { name: `QA Página ${index}`, statusId: status.id, trackingId: tracking.id }, select: { id: true } }),
      ),
    );
    await prisma.action.createMany({
      data: extraLeads.map((extra, index) => ({ title: `QA ${index}`, workspaceId: workspace.id, columnId: stage1.id, organizationId: orgA.id, trackingId: tracking.id, leadId: extra.id, createdBy: owner.id })),
    });
    const oldestLate = await prisma.action.findFirstOrThrow({ where: { leadId: extraLeads[20].id } });
    await prisma.subActions.create({ data: { actionId: oldestLate.id, title: "Muito atrasado", finishDate: new Date(Date.now() - 9 * 86_400_000) } });
    const readBoard = (filters: Parameters<typeof getJourneyBoard>[0]["filters"]) => getJourneyBoard({ org: orgA, userId: owner.id, workspaceId: workspace.id, filters });
    const [firstPage, secondPage] = [await readBoard({}), await readBoard({ page: 2 })];
    const pagedIds = new Set([...firstPage.rows, ...secondPage.rows].map((row) => row.actionId));
    check("RF-21 25 clientes em duas páginas, sem repetir", firstPage.rows.length === 20 && secondPage.rows.length === 5 && pagedIds.size === 25 && firstPage.pageCount === 2);
    check("RF-21 os mais atrasados abrem a primeira página", firstPage.rows[0].leadId === extraLeads[20].id && firstPage.rows[1].leadId === lead.id);
    check("RF-21 página além do fim mostra a última", (await readBoard({ page: 99 })).page === 2);
    const stageOnly = await readBoard({ stageId: stage3.id });
    check("RF-21 filtrar uma etapa não zera a contagem das outras", stageOnly.rowCount === 1 && stageOnly.stages[0].clientCount === 24 && stageOnly.clientCount === 25);
    check("CA-9 outra empresa não abre a jornada pelo id", !!(await expectError(() => getJourneyBoard({ org: orgB, userId: owner.id, workspaceId: workspace.id, filters: {} }))));
    await prisma.lead.deleteMany({ where: { id: { in: extraLeads.map((extra) => extra.id) } } });
    await prisma.action.deleteMany({ where: { title: { startsWith: "QA " }, workspaceId: workspace.id, leadId: null } });

    // Etapa 2 ─ link do cliente, formulário, anexo e filtro (RF-8 a RF-11)
    const form = await prisma.form.create({ data: { name: "QA exames", organizationId: orgA.id, userId: owner.id, content: "[]", published: true, shareUrl: `qa-exames-${runId}` } });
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
    const deletedItem = await prisma.subActions.create({ data: { title: "QA apagado", actionId: card.id } });
    await attachClientJourneyFile({ org: orgA, userId: owner.id, leadId: lead.id, subActionId: deletedItem.id, file: { name: "interno.pdf", fileUrl: "qa/interno.pdf", mimeType: "pdf" } });
    await prisma.subActions.delete({ where: { id: deletedItem.id } });
    const publicFiles = await resolveLeadAttachments(lead.id, 50, { isPublic: true });
    check("RF-9 anexo de item apagado não aparece no link do cliente", !publicFiles.some((file) => file.name === "interno.pdf"));
    const crossAttach = await expectError(() =>
      attachClientJourneyFile({ org: orgB, userId: owner.id, leadId: lead.id, subActionId: secondItem.id, file: { name: "x", fileUrl: "x", mimeType: "pdf" } }),
    );
    check("RF-8 outra empresa não anexa pelo id", !!crossAttach, crossAttach ?? "anexou");

    const stageFilter = await prisma.lead.count({
      where: { id: lead.id, actions: { some: { isArchived: false, workspace: { organizationId: orgA.id, isClientJourney: true }, columnId: stage3.id } } },
    });
    check("RF-11 filtro por etapa acha o cliente na etapa atual", stageFilter === 1);
    skip("RF-11 tela de Contatos", "o filtro usa a mesma condição conferida acima; a tela não foi aberta");

    // Etapa 3 ─ várias jornadas e mensagem ao concluir (RF-16 a RF-20). Nada é enviado: o funil não tem número.
    const { workspaceId: copyId } = await createJourneyBoard({ org: orgA, userId: owner.id, name: "QA cópia", copyFromId: workspace.id });
    const readCopy = async () => (await getJourneyConfig({ org: orgA, workspaceId: copyId })).board;
    check("CA-9 outra empresa não lê a configuração", !!(await expectError(() => getJourneyConfig({ org: orgB, workspaceId: copyId }))));
    const copy = await readCopy();
    check("RF-16 a cópia leva etapas e itens", copy.stages.map((stage) => stage.items.length).join(",") === "2,1,0");
    check("CA-9 outra empresa não copia a jornada", !!(await expectError(() => createJourneyBoard({ org: orgB, userId: owner.id, name: "x", copyFromId: workspace.id }))));
    check("CA-9 outra empresa não salva a etapa", !!(await expectError(() => saveJourneyStage({ org: orgB, stageId: stage1.id, name: "invadida" }))));

    const firstCopyStage = copy.stages[0];
    await saveJourneyStage({
      org: orgA,
      stageId: firstCopyStage.id,
      items: {
        previous: firstCopyStage.items,
        next: [{ ...firstCopyStage.items[0], message: { text: "Olá, {{nome}}! {{item}} concluído.", template: null } }, firstCopyStage.items[1]],
      },
    });
    const staleSave = await expectError(() => saveJourneyStage({ org: orgA, stageId: firstCopyStage.id, items: { previous: firstCopyStage.items, next: [] } }));
    check("RF-17 etapa que mudou desde a leitura não é sobrescrita", !!staleSave && (await readCopy()).stages[0].items.length === 2);
    await reorderJourneyStages({ org: orgA, workspaceId: copyId, stageIds: [copy.stages[0].id, copy.stages[2].id, copy.stages[1].id] });
    check("RF-17 reordenar etapas", (await readCopy()).stages.map((stage) => stage.name).join(",") === "Etapa 1,Etapa 3,Etapa 2");

    await Promise.all([1, 2].map(() => startClientJourney({ org: orgA, actor: ownerActor, leadId: plainLead.id, workspaceId: copyId }).catch(() => null)));
    const chosenCards = await prisma.action.findMany({ where: { leadId: plainLead.id, workspaceId: copyId }, select: { id: true, subActions: { orderBy: [{ group: { order: "asc" } }, { order: "asc" }] } } });
    check("RF-18 lead de funil sem sugestão entra na jornada escolhida, com o checklist", chosenCards.length === 1 && chosenCards[0].subActions.length === 3);
    await startClientJourney({ org: orgA, actor: ownerActor, leadId: lead.id, workspaceId: copyId });
    const twoJourneys = await getClientPanel({ org: orgA, userId: owner.id, leadId: lead.id, canSeeValues: true, workspaceId: workspace.id });
    check("RF-18 cliente em duas jornadas abre a pedida", twoJourneys.journeys.active.length === 2 && twoJourneys.board?.id === workspace.id);
    check("RF-17 etapa com cliente não é apagada", !!(await expectError(() => deleteJourneyStage({ org: orgA, stageId: firstCopyStage.id }))));

    const [messageItem, plainItem] = chosenCards[0].subActions;
    const panelMessage = await getClientPanel({ org: orgA, userId: owner.id, leadId: plainLead.id, canSeeValues: true });
    check("RF-19 o painel avisa que o item manda mensagem", panelMessage.journey?.groups[0]?.subActions.map((item) => item.hasClientMessage).join() === "true,false");
    await prisma.subActions.updateMany({ where: { id: { in: [messageItem.id, plainItem.id] } }, data: { isDone: true } });
    check("RF-19 item sem mensagem não tenta enviar", (await notifyClientJourneyItemDone(plainItem.id)) === null);
    const withoutPhone = await notifyClientJourneyItemDone(messageItem.id);
    check("RF-20 sem telefone, devolve o motivo", withoutPhone?.status === "skipped", withoutPhone?.status === "skipped" ? withoutPhone.reason : "");
    const afterSkip = await prisma.subActions.findUniqueOrThrow({ where: { id: messageItem.id } });
    check("RF-20 o item continua feito e pode tentar de novo", afterSkip.isDone && afterSkip.clientNotifiedAt === null);
    check("RF-20 o motivo entra na linha do tempo", (await prisma.leadJourneyEvent.count({ where: { leadId: plainLead.id, kind: "journey_message_skipped" } })) === 1);
    await prisma.subActions.update({ where: { id: messageItem.id }, data: { clientNotifiedAt: new Date() } });
    check("RF-19 mensagem que já saiu não sai de novo", (await notifyClientJourneyItemDone(messageItem.id)) === null);
    skip("RF-19 envio pelo WhatsApp", "precisa de um número conectado; testar no aparelho");

    // RF-24 ─ cliente escolhido em "Nova ação"
    const newLead = await prisma.lead.create({ data: { name: "QA Nova ação", statusId: status.id, trackingId: tracking.id } });
    const createWithLead = (leadId: string, workspaceId: string, columnId: string, org = orgA) =>
      createWorkspaceAction({ organizationId: org.id, actor: ownerActor, input: { title: "QA card", priority: "MEDIUM", workspaceId, columnId, leadId } });
    const attempts = await Promise.allSettled([1, 2].map(() => createWithLead(newLead.id, workspace.id, stage2.id)));
    const newCards = await prisma.action.findMany({ where: { leadId: newLead.id }, select: { columnId: true, trackingId: true, subActions: { select: { title: true, finishDate: true } } } });
    check("RF-24 dois cliques criam um card só, na coluna escolhida", newCards.length === 1 && newCards[0].columnId === stage2.id && attempts.filter((attempt) => attempt.status === "rejected").length === 1);
    check(
      "RF-24 o card nasce com o checklist completo e prazo só na etapa atual",
      newCards[0]?.subActions.length === 3 && newCards[0].subActions.every((item) => (item.finishDate !== null) === (item.title === "Item 2a")),
    );
    const commonBoard = await prisma.workspace.create({ data: { name: "QA comum", organizationId: orgA.id, createdBy: owner.id, columns: { create: [{ name: "Fazer" }] } }, select: { id: true, columns: { select: { id: true } } } });
    check("RF-24 quadro comum não aceita cliente", !!(await expectError(() => createWithLead(newLead.id, commonBoard.id, commonBoard.columns[0].id))));
    const foreignStatusTracking = await prisma.tracking.create({ data: { name: "QA B", organizationId: orgB.id, status: { create: [{ name: "Novo" }] } }, select: { id: true, status: { select: { id: true } } } });
    const foreignLead = await prisma.lead.create({ data: { name: "QA B", trackingId: foreignStatusTracking.id, statusId: foreignStatusTracking.status[0].id } });
    check("CA-9 cliente de outra empresa não entra no quadro", !!(await expectError(() => createWithLead(foreignLead.id, workspace.id, stage1.id))));
    await createWorkspaceAction({ organizationId: orgA.id, actor: ownerActor, input: { title: "QA tarefa", priority: "MEDIUM", workspaceId: workspace.id, columnId: stage1.id } });
    const commonTask = await prisma.action.findFirstOrThrow({ where: { title: "QA tarefa", workspaceId: workspace.id }, select: { leadId: true, subActions: true } });
    check("RF-24 sem cliente continua sendo tarefa comum", commonTask.leadId === null && commonTask.subActions.length === 0);

    // RF-22 ─ tracking que envia
    const withoutNumber = await expectError(() => updateJourneyBoard({ org: orgA, workspaceId: copyId, senderTrackingId: tracking.id }));
    check("RF-22 tracking sem número não pode enviar", !!withoutNumber, withoutNumber ?? "aceitou");
    const foreignTracking = await prisma.tracking.create({ data: { name: "QA outra empresa", organizationId: orgB.id } });
    await prisma.whatsAppInstance.create({ data: { instanceName: "QA B", organizationId: orgB.id, trackingId: foreignTracking.id } });
    check("RF-22 tracking de outra empresa é recusado", !!(await expectError(() => updateJourneyBoard({ org: orgA, workspaceId: copyId, senderTrackingId: foreignTracking.id }))));
    await prisma.whatsAppInstance.create({ data: { instanceName: "QA A", organizationId: orgA.id, trackingId: tracking.id } });
    await updateJourneyBoard({ org: orgA, workspaceId: copyId, senderTrackingId: tracking.id });
    check("RF-22 tracking com número fica gravado", (await readCopy()).senderTrackingId === tracking.id);

    await setBoardAsJourney({ org: orgA, workspaceId: copyId, isClientJourney: false });
    check("RF-17 desligar tira do acompanhamento e mantém os cards", (await getJourneyHome({ org: orgA, userId: owner.id })).boards.length === 1 && (await prisma.action.count({ where: { workspaceId: copyId } })) === 2);
  } finally {
    await prisma.whatsAppInstance.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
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
