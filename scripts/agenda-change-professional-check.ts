// Confere a troca de agenda no mesmo horário (spec 0184, CB-10), no banco de desenvolvimento: não é remarcação.
// Não envia WhatsApp nem chama o Inngest. Cria dados de teste e apaga no fim. Rodar:
//   pnpm tsx --conditions=react-server scripts/agenda-change-professional-check.ts
import "./astro-qa/load-env";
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
  (inngest as unknown as { send: (payload: unknown) => Promise<unknown> }).send = async () => ({ ids: [] });
  const { pusherServer } = await import("../src/lib/pusher");
  (pusherServer as unknown as { trigger: () => Promise<unknown> }).trigger = async () => ({});
  const { rescheduleAgendaAppointment } = await import("../src/features/agenda/server/appointment-commands");
  const { planAppointmentMessages, skipPendingConfirmation } = await import("../src/features/agenda/server/client-messages/plan");

  const member = await prisma.member.findFirst({ where: { role: "owner" }, select: { organizationId: true, user: { select: { id: true, name: true, email: true, image: true } } } });
  if (!member) throw new Error("Nenhuma empresa no banco de desenvolvimento");
  const { organizationId, user: actor } = member;
  const suffix = Date.now().toString();
  const tracking = await prisma.tracking.create({
    data: { name: "[teste agenda]", organizationId, status: { create: [{ name: "Coluna" }, { name: "Remarcado" }] } },
    select: { id: true, status: { select: { id: true, name: true } } },
  });
  const statusId = tracking.status.find((status) => status.name === "Coluna")!.id;
  const rescheduledStatusId = tracking.status.find((status) => status.name === "Remarcado")!.id;
  const createAgenda = (name: string) =>
    prisma.agenda.create({
      data: {
        name: `[teste] ${name}`,
        slug: `teste-${name}-${suffix}`,
        trackingId: tracking.id,
        organizationId,
        rescheduledStatusId,
        clientMessages: {
          create: [
            { organizationId, kind: "RESCHEDULED", text: "Remarcado", isEnabled: true },
            { organizationId, kind: "CONFIRMATION", text: "Confirma?", isEnabled: true, minutesBefore: 1440 },
            { organizationId, kind: "REMINDER", text: "Lembrete", isEnabled: true, minutesBefore: 120 },
          ],
        },
      } as never,
      select: { id: true },
    });
  const [first, second] = [await createAgenda("um"), await createAgenda("dois")];
  const startsAt = new Date();
  startsAt.setUTCDate(startsAt.getUTCDate() + 5);
  startsAt.setUTCHours(17, 0, 0, 0);
  const endsAt = new Date(startsAt.getTime() + 3_600_000);
  const lead = await prisma.lead.create({ data: { name: "Paciente Teste", phone: `5500${suffix.slice(-8)}`, trackingId: tracking.id, statusId }, select: { id: true } });

  try {
    const appointment = await prisma.appointment.create({ data: { agendaId: first.id, leadId: lead.id, trackingId: tracking.id, startsAt, endsAt, title: "Consulta", status: "CONFIRMED" } as never, select: { id: true } });
    await planAppointmentMessages({ appointmentId: appointment.id, change: "scheduled" });
    const scheduled = () => prisma.appointmentMessage.findMany({ where: { appointmentId: appointment.id, status: "SCHEDULED" }, select: { kind: true } });
    const kinds = async () => (await scheduled()).map((message) => message.kind).sort().join(",");
    const statusOfLead = async () => (await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).statusId;
    const move = (agendaId: string, newStart = startsAt, newEnd = endsAt) =>
      rescheduleAgendaAppointment({ organizationId, actor, appointmentId: appointment.id, startsAt: newStart, endsAt: newEnd, agendaId } as never);

    check("ao agendar, ficam programados confirmação e lembrete", (await kinds()) === "CONFIRMATION,REMINDER", await kinds());
    await move(second.id);
    check("CB-10 trocar de agenda não manda o aviso de remarcado", (await kinds()) === "CONFIRMATION,REMINDER", await kinds());
    check("CB-10 e não muda o lead de coluna", (await statusOfLead()) === statusId);

    await prisma.$transaction((tx) => skipPendingConfirmation(tx, appointment.id));
    await move(first.id);
    check("CB-10 quem já confirmou não recebe outro pedido", (await kinds()) === "REMINDER", await kinds());

    await move(second.id, new Date(startsAt.getTime() + 3_600_000), new Date(endsAt.getTime() + 3_600_000));
    check("trocar de agenda e de horário continua sendo remarcação", (await kinds()).includes("RESCHEDULED"), await kinds());
    check("e aí o lead muda de coluna", (await statusOfLead()) === rescheduledStatusId);
  } finally {
    await prisma.lead.deleteMany({ where: { id: lead.id } });
    await prisma.agenda.deleteMany({ where: { id: { in: [first.id, second.id] } } });
    await prisma.tracking.deleteMany({ where: { id: tracking.id } });
    await prisma.$disconnect();
  }
  console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falha(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
