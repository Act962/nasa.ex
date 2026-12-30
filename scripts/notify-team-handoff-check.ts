// Confere que "Avisar a equipe" só passa a conversa quando há quem avisar (specs 0139 RF-19 e 0156), no banco de
// desenvolvimento. Não envia WhatsApp nem chama o Inngest. Cria dados de teste e apaga no fim. Rodar:
//   pnpm tsx --conditions=react-server scripts/notify-team-handoff-check.ts
import "./astro-qa/load-env";
process.env.INNGEST_DEV = "1";
process.env.INNGEST_BASE_URL = "http://127.0.0.1:9";
process.env.ATTENDANCE_STATE_ORGS = "all";

let failures = 0;
function check(label: string, isOk: boolean, detail = "") {
  if (!isOk) failures += 1;
  console.log(`${isOk ? "ok   " : "FALHA"} ${label}${detail ? ` · ${detail}` : ""}`);
}

async function main() {
  const { default: prisma } = await import("../src/lib/prisma");
  const { inngest } = await import("../src/inngest/client");
  (inngest as unknown as { send: (payload: unknown) => Promise<unknown> }).send = async () => ({ ids: [] });
  const { pusherServer } = await import("../src/lib/pusher");
  (pusherServer as unknown as { trigger: () => Promise<unknown> }).trigger = async () => ({});
  const { notifyTeamExecutor } = await import("../src/features/workflows/lib/agent-executors/notify-team");

  const suffix = Date.now().toString();
  const user = await prisma.user.create({ data: { id: `teste-${suffix}`, name: "Atendente", email: `teste-${suffix}@example.com`, emailVerified: true } });
  const organization = await prisma.organization.create({ data: { id: `teste-org-${suffix}`, name: "[teste]", slug: `teste-${suffix}`, createdAt: new Date() } });
  try {
    await prisma.member.create({ data: { id: `teste-m-${suffix}`, organizationId: organization.id, userId: user.id, role: "owner", createdAt: new Date() } });
    const tracking = await prisma.tracking.create({
      data: { name: "[teste aviso]", organizationId: organization.id, status: { create: { name: "Coluna" } } },
      select: { id: true, status: { select: { id: true } } },
    });
    const phone = `55119${suffix.slice(-8)}`;
    const lead = await prisma.lead.create({ data: { name: "Paciente Teste", phone, trackingId: tracking.id, statusId: tracking.status[0].id }, select: { id: true } });
    await prisma.conversation.create({ data: { leadId: lead.id, trackingId: tracking.id, remoteJid: `${phone}@s.whatsapp.net` } });

    const run = (recipients: Record<string, unknown>) =>
      notifyTeamExecutor({
        nodeId: "aviso",
        data: { message: "Cliente esperando", sendWhatsApp: false, shouldHandOff: true, recipients },
        context: { lead: { id: lead.id }, trigger: {}, vars: {}, nodeOutputs: {}, flowKind: "ATTENDANCE" },
        dryRun: false,
      } as never);
    const statusFlow = async () => (await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).statusFlow;
    const initialStatus = await statusFlow();
    await prisma.lead.update({ where: { id: lead.id }, data: { statusFlow: "ACTIVE" } });

    for (const [label, recipients] of [
      ["membro que saiu da empresa", { userIds: ["nao-existe"] }],
      ["lead sem responsável", { responsible: true }],
      ["número inválido", { phones: ["123"] }],
      ["número do próprio lead", { phones: [phone] }],
    ] as const) {
      const result = await run(recipients);
      check(`${label}: pula o aviso e não passa a conversa`, (result.output as { skipped?: string }).skipped === "recipient_missing" && (await statusFlow()) === "ACTIVE", await statusFlow());
      await prisma.lead.update({ where: { id: lead.id }, data: { statusFlow: "ACTIVE" } });
    }
    const handedOff = await run({ userIds: [user.id] });
    check("com alguém para avisar, a conversa passa para a equipe", (handedOff.output as { isHandedOff?: boolean }).isHandedOff === true && (await statusFlow()) === "WAITING", `antes ${initialStatus}`);
  } finally {
    await prisma.organization.delete({ where: { id: organization.id } });
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.$disconnect();
  }
  console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falha(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
