// Confere a conversa que acompanha o número do WhatsApp (spec 0214), no banco de desenvolvimento, pela entrada real das
// mensagens. Não envia WhatsApp nem chama o Inngest. Cria dados de teste e apaga no fim. Rodar:
//   pnpm tsx --conditions=react-server scripts/conversation-number-check.ts
import "./astro-qa/load-env";
process.env.INNGEST_DEV = "1";
process.env.INNGEST_BASE_URL = "http://127.0.0.1:9";
process.env.NEXT_PUBLIC_APP_URL = "http://127.0.0.1:9";
process.env.PUSHER_HOST = "127.0.0.1";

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
  const { persistCanonicalInbound } = await import("../src/features/tracking-chat/lib/inbound/persist-canonical-inbound");
  const { moveLeadToStage } = await import("../src/features/leads/lib/move-lead");

  const organization = await prisma.organization.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!organization) throw new Error("Nenhuma empresa no banco de desenvolvimento");
  const suffix = Date.now().toString();
  const phone = `5586${suffix.slice(-9)}`;
  const createTracking = async (name: string) => {
    const tracking = await prisma.tracking.create({
      data: { name: `[teste 0214] ${name}`, organizationId: organization.id, status: { create: { name: "Coluna" } } },
      select: { id: true, status: { select: { id: true } } },
    });
    return { id: tracking.id, statusId: tracking.status[0].id };
  };
  const connect = (trackingId: string) =>
    prisma.whatsAppInstance.create({ data: { instanceName: `teste-${trackingId}`, organizationId: organization.id, trackingId, status: "CONNECTED", isActive: true } });
  const [general, doctor, noNumber, third] = await Promise.all(["geral", "médico", "sem número", "terceiro"].map(createTracking));
  await Promise.all([connect(general.id), connect(doctor.id), connect(third.id)]);

  let sequence = 0;
  const write = async (trackingId: string, externalMessageId = `teste-${suffix}-${(sequence += 1)}`) => {
    await persistCanonicalInbound(
      { type: "text", externalMessageId, sentAt: new Date(), body: "Oi", sender: { phone, fromMe: false, displayName: "Maria Teste" } } as never,
      { trackingId, providerId: "UAZAPI" as never },
    );
    return externalMessageId;
  };
  const leadsOfPhone = () => prisma.lead.findMany({ where: { phone }, select: { id: true, trackingId: true, conversation: { select: { id: true, trackingId: true, _count: { select: { messages: true } } } } } });

  try {
    const firstMessageId = await write(general.id);
    const [lead] = await leadsOfPhone();
    const conversationId = lead?.conversation?.id;
    check("cliente novo cria lead e conversa no número em que escreveu", lead?.trackingId === general.id && lead.conversation?.trackingId === general.id);
    if (!lead || !conversationId) return;
    const currentNumber = async () => (await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } })).trackingId;

    // Arraste no board: muda só o lead.
    await prisma.lead.update({ where: { id: lead.id }, data: { trackingId: doctor.id, statusId: doctor.statusId } });
    await write(general.id);
    let leads = await leadsOfPhone();
    check("CA-1 lead movido escreve ao número antigo: mesma conversa, sem lead novo", leads.length === 1 && leads[0].conversation?._count.messages === 2, `${leads.length} lead(s)`);
    check("CA-1 o lead continua no funil para onde foi", leads[0].trackingId === doctor.id);

    await write(doctor.id);
    leads = await leadsOfPhone();
    check("CA-2 escreve ao número do funil novo: a conversa passa para ele", (await currentNumber()) === doctor.id && leads.length === 1);
    await write(general.id, firstMessageId);
    check("CA-6 aviso repetido de mensagem antiga não muda o número", (await currentNumber()) === doctor.id);
    await write(general.id);
    leads = await leadsOfPhone();
    check("CA-3 volta a escrever ao número antigo: a conversa volta com ele", (await currentNumber()) === general.id && leads.length === 1);
    check("CA-3 o histórico fica inteiro numa conversa só", leads[0].conversation?._count.messages === 4, String(leads[0].conversation?._count.messages));

    // Movido pelo sistema (agenda, proposta, catálogo).
    await moveLeadToStage({ leadId: lead.id, toTrackingId: noNumber.id });
    check("CA-4 sistema move para funil sem WhatsApp: a conversa fica no número dela", (await currentNumber()) === general.id);
    await moveLeadToStage({ leadId: lead.id, toTrackingId: doctor.id });
    check("CA-4 sistema move para funil com WhatsApp: a conversa vai junto", (await currentNumber()) === doctor.id);
    await write(general.id);
    leads = await leadsOfPhone();
    check("CA-4 e o cliente que escreve ao número antigo não vira lead novo", leads.length === 1 && (await currentNumber()) === general.id, `${leads.length} lead(s)`);

    await write(third.id);
    leads = await leadsOfPhone();
    check("CA-5 número de um funil onde ele nunca esteve: lead e conversa novos", leads.length === 2 && (await currentNumber()) === general.id, `${leads.length} lead(s)`);
  } finally {
    await prisma.lead.deleteMany({ where: { phone } });
    await prisma.whatsAppInstance.deleteMany({ where: { trackingId: { in: [general.id, doctor.id, third.id] } } });
    await prisma.tracking.deleteMany({ where: { id: { in: [general.id, doctor.id, noNumber.id, third.id] } } });
    await prisma.$disconnect();
  }
  console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falha(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
