// Confere o lead que mudou de funil com a conversa no funil do número (spec 0139, CB-20, CB-21 e RF-19), no banco de
// desenvolvimento. Não envia WhatsApp nem chama o Inngest. Cria dados de teste e apaga no fim. Rodar:
//   pnpm tsx --conditions=react-server scripts/attendance-moved-lead-check.ts
import "./astro-qa/load-env";
process.env.ATTENDANCE_STATE_ORGS = "all";
process.env.INNGEST_DEV = "1";
process.env.INNGEST_BASE_URL = "http://127.0.0.1:9";

let failures = 0;
function check(label: string, isOk: boolean, detail = "") {
  if (!isOk) failures += 1;
  console.log(`${isOk ? "ok   " : "FALHA"} ${label}${detail ? ` · ${detail}` : ""}`);
}

async function main() {
  const { default: prisma } = await import("../src/lib/prisma");
  const { inngest } = await import("../src/inngest/client");
  const sentEvents: { name: string; data: Record<string, unknown> }[] = [];
  (inngest as unknown as { send: (payload: unknown) => Promise<unknown> }).send = async (payload) => {
    sentEvents.push(...((Array.isArray(payload) ? payload : [payload]) as typeof sentEvents));
    return { ids: [] };
  };
  const { runWorkflow } = await import("../src/features/workflows/lib/run-workflow");
  const { getAgentExecutorRegistry } = await import("../src/features/workflows/lib/agent-executor-registry");
  const { claimAttendanceRun } = await import("../src/features/attendance-flows/server/lock");
  const { routeInboundToAttendanceFlow } = await import("../src/features/attendance-flows/server/route-inbound");
  const { hasUnresolvedFlowFailure } = await import("../src/features/attendance-flows/server/failure-notice");
  const state = await import("../src/features/org-defaults/lib/attendance/state");

  const member = await prisma.member.findFirst({ where: { role: "owner" }, orderBy: { createdAt: "asc" }, select: { userId: true, organizationId: true } });
  if (!member) throw new Error("Nenhuma empresa no banco de desenvolvimento");
  const { organizationId, userId } = member;
  const suffix = Date.now().toString();
  const createTracking = (name: string) =>
    prisma.tracking.create({ data: { name: `[teste CB-20] ${name}`, organizationId, status: { create: { name: "Coluna" } } }, select: { id: true, status: { select: { id: true } } } });
  const channel = await createTracking("número");
  const other = await createTracking("médico");
  const flowIds: string[] = [];
  let leadId = "";

  try {
    const lead = await prisma.lead.create({
      data: { name: "Paciente Teste", phone: `5500${suffix.slice(-8)}`, trackingId: other.id, statusId: other.status[0].id },
      select: { id: true },
    });
    leadId = lead.id;
    const conversation = await prisma.conversation.create({ data: { leadId, trackingId: channel.id, remoteJid: `${suffix}@s.whatsapp.net` }, select: { id: true } });
    const message = await prisma.message.create({ data: { messageId: `teste-${suffix}`, conversationId: conversation.id, fromMe: false, body: "Quero agendar" }, select: { id: true } });
    await prisma.conversation.update({ where: { id: conversation.id }, data: { lastMessageId: message.id } });

    const createFlow = async (name: string, blocks: { type: string; data: object }[]) => {
      const flow = await prisma.workflow.create({
        data: { name: `[teste CB-20] ${name}`, organizationId, kind: "ATTENDANCE", agentMode: true, isActive: true, trackingLinks: { create: { trackingId: channel.id } } },
        select: { id: true },
      });
      flowIds.push(flow.id);
      const nodeIds: string[] = [];
      for (const block of [{ type: "ATTENDANCE_START", data: { mode: "DEFAULT" } }, ...blocks]) {
        const node = await prisma.node.create({ data: { workflowId: flow.id, name: block.type, type: block.type as never, position: { x: 0, y: 0 }, data: block.data }, select: { id: true } });
        nodeIds.push(node.id);
      }
      for (let index = 1; index < nodeIds.length; index += 1) {
        await prisma.connection.create({ data: { workflowId: flow.id, fromNodeId: nodeIds[index - 1], toNodeId: nodeIds[index], fromOutput: "main", toInput: "main" } });
      }
      return flow.id;
    };
    const run = async (workflowId: string) => {
      const attendanceRunId = await claimAttendanceRun({ workflowId, leadId, entryMode: "DEFAULT" });
      if (!attendanceRunId) throw new Error("lead já estava num fluxo");
      const result = await runWorkflow({ workflowId, triggerType: "ATTENDANCE_START", leadId, attendanceRunId } as never, getAgentExecutorRegistry());
      return { result, runId: attendanceRunId };
    };

    // CB-21: o bloco falha (número de teste sem WhatsApp) e o fluxo para.
    const failingFlowId = await createFlow("falha", [
      { type: "SEND_MESSAGE", data: { action: { payload: { type: "TEXT", message: "Oi" } } } },
      { type: "NOTIFY_TEAM", data: { recipients: { responsible: true, userIds: [userId], phones: [] }, message: "aviso", sendWhatsApp: false } },
    ]);
    const failed = await run(failingFlowId);
    const failedRun = await prisma.workflowRun.findUnique({ where: { id: failed.runId }, select: { status: true, errorMessage: true, initialContext: true } });
    const runContext = failedRun?.initialContext as { lead?: { trackingId?: string } } | null;
    check("CB-20 o fluxo usa o funil da conversa, não o do lead", runContext?.lead?.trackingId === channel.id);
    check("CB-20 o bloco acha a conversa do lead movido", !/conversation not found/i.test(failedRun?.errorMessage ?? ""), failedRun?.errorMessage ?? "");
    check("CB-21 execução que para em erro termina como FAILED", failedRun?.status === "FAILED" && failed.result.status === "FAILED");
    const actionUrl = `/tracking-chat/${conversation.id}`;
    const countNotices = (title: string) => prisma.adminNotification.count({ where: { actionUrl, title } });
    check("CB-21 a equipe recebe um aviso no sino", (await countNotices("Cliente sem resposta")) === 1);
    check("CB-21 o selo do chat sabe que a IA falhou", await hasUnresolvedFlowFailure({ id: leadId, lastHumanReplyAt: null }));
    check("CB-21 resposta da equipe depois da falha limpa o selo", !(await hasUnresolvedFlowFailure({ id: leadId, lastHumanReplyAt: new Date() })));
    await run(failingFlowId);
    check("CB-21 falhas seguidas não repetem o aviso na mesma hora", (await countNotices("Cliente sem resposta")) === 1);
    await prisma.workflow.update({ where: { id: failingFlowId }, data: { isActive: false } });

    // RF-19: passagem para a equipe.
    const handoffFlowId = await createFlow("passagem", [
      { type: "FINISH_ATTENDANCE", data: { columns: { [channel.id]: channel.status[0].id }, endFlow: false } },
      { type: "NOTIFY_TEAM", data: { recipients: { responsible: false, userIds: [userId], phones: [] }, message: "Atenda {{nome}}", sendWhatsApp: false, shouldHandOff: true } },
    ]);
    const handoff = await run(handoffFlowId);
    const leadAfter = await prisma.lead.findUniqueOrThrow({ where: { id: leadId }, select: { statusId: true, trackingId: true, statusFlow: true } });
    check("CB-20 mover de coluna não põe o lead numa coluna de outro funil", leadAfter.statusId === other.status[0].id && leadAfter.trackingId === other.id);
    check("RF-19 fluxo com a passagem termina bem", handoff.result.status === "SUCCESS", handoff.result.status);
    check("RF-19 o cliente fica Aguard. atendimento", leadAfter.statusFlow === "WAITING", leadAfter.statusFlow);
    check("RF-19 o lead espera a equipe", await state.isWaitingForTeam(leadId));
    const inbound = () => routeInboundToAttendanceFlow({ trackingId: channel.id, leadId, conversationId: conversation.id, messageText: "Oi?", messageInternalId: message.id });
    check("RF-19 a mensagem seguinte não abre fluxo", !(await inbound()).handled);

    const reminder = sentEvents.find((event) => event.name === state.ATTENDANCE_CHECK_EVENT && event.data.stage === "handoff_unanswered");
    check("RF-19 o lembrete da equipe foi agendado", Boolean(reminder));
    if (reminder) {
      const data = reminder.data as never;
      const claimed = await state.claimAttendanceCheck(data);
      if (claimed.effects) await state.applyCheckEffects(data, claimed.effects);
      check("RF-19 sem resposta no prazo, a equipe é lembrada no sino", (await countNotices("Cliente esperando a equipe")) === 1, claimed.action);
      await prisma.lead.update({ where: { id: leadId }, data: { lastHumanReplyAt: new Date(Date.now() - 60 * 60_000) } });
      await state.applyHumanReplyAttendance({ leadId, userId, at: new Date() });
      check("RF-19 depois da resposta da equipe o lembrete não sai", !(await state.claimAttendanceCheck(data)).effects);
    }
    check("RF-19 depois da resposta da equipe o lead não espera mais", !(await state.isWaitingForTeam(leadId)));
    check("RF-19 com a equipe quieta há mais que o prazo, a IA volta", (await inbound()).handled);
  } finally {
    const testTitles = ["Cliente sem resposta", "Cliente esperando a equipe", "Aviso do atendimento · Paciente Teste"];
    await prisma.adminNotification.deleteMany({ where: { title: { in: testTitles }, OR: [{ body: { contains: "Paciente Teste" } }, { title: { contains: "Paciente Teste" } }] } });
    if (leadId) await prisma.lead.delete({ where: { id: leadId } });
    await prisma.workflow.deleteMany({ where: { id: { in: flowIds } } });
    await prisma.tracking.deleteMany({ where: { id: { in: [channel.id, other.id] } } });
    await prisma.$disconnect();
  }
  console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falha(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
