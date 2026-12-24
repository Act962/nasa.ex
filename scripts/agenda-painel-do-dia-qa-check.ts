/**
 * Conferência da spec 0192 (salas, painel do dia, desfecho e lista "A reagendar") contra o banco.
 * Monta uma empresa de teste própria, confere cada critério e apaga tudo no fim.
 *
 *   npx tsx --conditions=react-server scripts/agenda-painel-do-dia-qa-check.ts
 *
 * Só rode no banco de desenvolvimento: cria e apaga registros.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/lib/prisma";
import { insertAgendaAppointment, type AgendaActor } from "../src/features/agenda/server/appointment-commands";
import { describeRoomConflict } from "../src/features/agenda/server/agenda-rooms";
import {
  markAppointmentPresence,
  saveAppointmentOutcome,
  undoAppointmentPresence,
} from "../src/features/agenda/server/appointment-presence-commands";
import { dismissRescheduleItem, listRescheduleItems } from "../src/features/agenda/server/reschedule-list";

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

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const runId = randomUUID().slice(0, 8);

async function createOrg(label: string, userId: string) {
  const organization = await prisma.organization.create({
    data: { name: `QA 0192 ${label} ${runId}`, slug: `qa-0192-${label}-${runId}`, createdAt: new Date() },
  });
  await prisma.member.create({ data: { organizationId: organization.id, userId, role: "owner", createdAt: new Date() } });
  const tracking = await prisma.tracking.create({ data: { name: "QA funil", organizationId: organization.id } });
  const status = await prisma.status.create({ data: { name: "Novo", trackingId: tracking.id } });
  return { organization, tracking, status };
}

async function main() {
  const user = await prisma.user.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true } });
  if (!user) throw new Error("Nenhum usuário no banco para usar como autor.");
  const actor: AgendaActor = { id: user.id, name: user.name ?? "QA", email: user.email };

  const orgA = await createOrg("a", user.id);
  const orgB = await createOrg("b", user.id);
  try {
    const organizationId = orgA.organization.id;
    const makeAgenda = (name: string) =>
      prisma.agenda.create({
        data: { name, slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${runId}`, trackingId: orgA.tracking.id, organizationId },
      });
    const agendaA = await makeAgenda("QA Profissional A");
    const agendaB = await makeAgenda("QA Profissional B");
    const [roomC1, roomC2] = await Promise.all(
      ["C1", "C2"].map((name, index) => prisma.agendaRoom.create({ data: { organizationId, name, sortOrder: index } })),
    );
    const makeLead = (name: string) => prisma.lead.create({ data: { name, statusId: orgA.status.id, trackingId: orgA.tracking.id } });
    const insert = (params: { agendaId: string; startsAt: Date; minutes?: number; leadId?: string; roomId?: string; status?: "CONFIRMED" | "DONE" | "NO_SHOW" | "CANCELLED" }) =>
      insertAgendaAppointment({
        agendaId: params.agendaId,
        startsAt: params.startsAt,
        endsAt: new Date(params.startsAt.getTime() + (params.minutes ?? 30) * MINUTE_MS),
        title: "QA",
        status: params.status ?? "CONFIRMED",
        leadId: params.leadId,
        roomId: params.roomId,
      });

    // ── Salas (CA-11 a CA-13) ────────────────────────────────────────────────────────────
    const tomorrow = new Date(Date.now() + 2 * DAY_MS);
    tomorrow.setUTCHours(17, 0, 0, 0); // 14:00 em Brasília
    const first = await insert({ agendaId: agendaA.id, startsAt: tomorrow, roomId: roomC1.id });
    check("CA-11 sala livre aceita o agendamento", first.ok);
    const clash = await insert({ agendaId: agendaB.id, startsAt: new Date(tomorrow.getTime() + 15 * MINUTE_MS), roomId: roomC1.id });
    const clashMessage = !clash.ok && clash.roomConflict ? describeRoomConflict(clash.roomConflict) : "";
    check("CA-11 outro profissional na mesma sala e horário é recusado", !clash.ok && !!clash.roomConflict, clashMessage);
    check("CA-11 a recusa diz quem ocupa a sala", clashMessage.includes("C1") && clashMessage.includes("QA Profissional A"), clashMessage);
    const otherRoom = await insert({ agendaId: agendaB.id, startsAt: new Date(tomorrow.getTime() + 15 * MINUTE_MS), roomId: roomC2.id });
    check("CA-11 mesmo horário em outra sala é aceito", otherRoom.ok);

    const raceStart = new Date(tomorrow.getTime() + 60 * MINUTE_MS);
    const race = await Promise.all([
      insert({ agendaId: agendaA.id, startsAt: raceStart, roomId: roomC1.id }),
      insert({ agendaId: agendaB.id, startsAt: raceStart, roomId: roomC1.id }),
    ]);
    const raceSaved = await prisma.appointment.count({ where: { roomId: roomC1.id, startsAt: raceStart, status: { not: "CANCELLED" } } });
    check("CA-12 dois pedidos ao mesmo tempo na mesma sala gravam um só", raceSaved === 1, `gravados: ${raceSaved}, aceitos: ${race.filter((result) => result.ok).length}`);

    const cancelStart = new Date(tomorrow.getTime() + 120 * MINUTE_MS);
    const toCancel = await insert({ agendaId: agendaA.id, startsAt: cancelStart, roomId: roomC1.id });
    if (toCancel.ok) await prisma.appointment.update({ where: { id: toCancel.appointment.id }, data: { status: "CANCELLED" } });
    const afterCancel = await insert({ agendaId: agendaB.id, startsAt: cancelStart, roomId: roomC1.id });
    check("CA-13 agendamento cancelado libera a sala", afterCancel.ok);

    // ── Painel do dia (CA-1 a CA-4, CA-9) ─────────────────────────────────────────────────
    const soon = new Date(Date.now() + 5 * MINUTE_MS);
    const presenceLead = await makeLead("QA Presença");
    const today1 = await insert({ agendaId: agendaA.id, startsAt: soon, leadId: presenceLead.id });
    const today2 = await insert({ agendaId: agendaB.id, startsAt: soon });
    if (!today1.ok || !today2.ok) throw new Error("Não foi possível criar os agendamentos de hoje.");

    await markAppointmentPresence({ organizationId, actor, appointmentId: today1.appointment.id, step: "ARRIVED" });
    const arrived = await prisma.appointment.findUniqueOrThrow({ where: { id: today1.appointment.id } });
    check("CA-1 Chegou grava a hora de chegada", !!arrived.arrivedAt);

    await markAppointmentPresence({ organizationId, actor, appointmentId: today1.appointment.id, step: "IN_ROOM", roomId: roomC2.id });
    const inRoom = await prisma.appointment.findUniqueOrThrow({ where: { id: today1.appointment.id } });
    check("CA-2 Sala grava a hora e a sala", !!inRoom.inRoomAt && inRoom.roomId === roomC2.id);
    const historyCount = await prisma.leadJourneyEvent.count({ where: { leadId: presenceLead.id, kind: "appointment_presence" } });
    check("CA-2 o histórico do lead registra cada passo", historyCount >= 2, `eventos: ${historyCount}`);
    skip("CA-2 aviso no sino e push", "precisa de outro usuário como responsável da agenda; o autor da ação não recebe aviso");

    const skipArrivalError = await expectError(() =>
      markAppointmentPresence({ organizationId, actor, appointmentId: today2.appointment.id, step: "IN_ROOM" }),
    );
    const skipArrival = await prisma.appointment.findUniqueOrThrow({ where: { id: today2.appointment.id } });
    check(
      "CA-3 nunca fica na sala sem chegada",
      !skipArrival.inRoomAt || !!skipArrival.arrivedAt,
      skipArrivalError ? `recusado: ${skipArrivalError}` : "marcou a chegada junto",
    );

    await undoAppointmentPresence({ organizationId, actor, appointmentId: today1.appointment.id });
    await undoAppointmentPresence({ organizationId, actor, appointmentId: today1.appointment.id });
    const undone = await prisma.appointment.findUniqueOrThrow({ where: { id: today1.appointment.id } });
    check("CA-4 desfazer volta passo a passo até apagar a chegada", !undone.arrivedAt && !undone.inRoomAt);
    skip("CA-1 tempo real com duas telas abertas", "depende do navegador");

    // ── Lista "A reagendar" (CA-5 a CA-9) ─────────────────────────────────────────────────
    let pastSlot = 0;
    // Cada agendamento passado num horário próprio, para não esbarrar na trava do mesmo profissional.
    const daysAgo = (days: number) => {
      const date = new Date(Date.now() - days * DAY_MS);
      date.setUTCHours(11, 0, 0, 0);
      pastSlot += 1;
      return new Date(date.getTime() + pastSlot * 30 * MINUTE_MS);
    };
    const inDays = (days: number) => new Date(Date.now() + days * DAY_MS);
    const pastAppointment = async (lead: { id: string }, agendaId: string, days: number, status: "DONE" | "NO_SHOW" | "CANCELLED") => {
      const result = await insert({ agendaId, startsAt: daysAgo(days), leadId: lead.id, status });
      if (!result.ok) throw new Error("Não foi possível criar o agendamento passado.");
      return result.appointment;
    };
    const itemsFor = async (leadId: string, targetOrg = organizationId) =>
      (await listRescheduleItems(targetOrg, 30)).filter((item) => item.lead.id === leadId);

    const noShowLead = await makeLead("QA Faltou");
    await pastAppointment(noShowLead, agendaA.id, 3, "NO_SHOW");
    const noShowItems = await itemsFor(noShowLead.id);
    check("CA-5 quem faltou aparece em Faltou, na agenda da falta", noShowItems.length === 1 && noShowItems[0].reason === "NO_SHOW" && noShowItems[0].agenda.id === agendaA.id);
    await insert({ agendaId: agendaA.id, startsAt: inDays(7), leadId: noShowLead.id });
    check("CA-5 agendar de novo tira da lista", (await itemsFor(noShowLead.id)).length === 0);

    const returnLead = await makeLead("QA Retorno");
    const returnVisit = await pastAppointment(returnLead, agendaA.id, 2, "DONE");
    const suggested = inDays(20);
    await saveAppointmentOutcome({
      organizationId,
      actor,
      appointmentId: returnVisit.id,
      outcome: { nextReturnAt: suggested, nextReturnMode: null, nextReturnAgendaId: null, isDischarge: false, outcomeNote: "rever resultado" },
    });
    const returnItems = await itemsFor(returnLead.id);
    check(
      "CA-5a retorno indicado aparece com a data sugerida e a observação",
      returnItems[0]?.reason === "RETURN_DUE" && returnItems[0]?.suggestedDate?.getTime() === suggested.getTime() && returnItems[0]?.note === "rever resultado",
    );
    await insert({ agendaId: agendaA.id, startsAt: inDays(9), leadId: returnLead.id });
    check("CA-5a marcar o retorno tira da lista", (await itemsFor(returnLead.id)).length === 0);

    const dischargeLead = await makeLead("QA Alta");
    const dischargeVisit = await pastAppointment(dischargeLead, agendaA.id, 2, "DONE");
    await saveAppointmentOutcome({
      organizationId,
      actor,
      appointmentId: dischargeVisit.id,
      outcome: { nextReturnAt: null, nextReturnMode: null, nextReturnAgendaId: null, isDischarge: true, outcomeNote: null },
    });
    check("CA-5b quem recebeu alta não aparece", (await itemsFor(dischargeLead.id)).length === 0);

    const referralLead = await makeLead("QA Indicação");
    const referralVisit = await pastAppointment(referralLead, agendaA.id, 2, "DONE");
    await saveAppointmentOutcome({
      organizationId,
      actor,
      appointmentId: referralVisit.id,
      outcome: { nextReturnAt: inDays(10), nextReturnMode: null, nextReturnAgendaId: agendaB.id, isDischarge: false, outcomeNote: null },
    });
    const referralItems = await itemsFor(referralLead.id);
    check(
      "CA-5c indicação aparece na agenda indicada, com a de origem",
      referralItems.length === 1 && referralItems[0].agenda.id === agendaB.id && referralItems[0].fromAgendaName === agendaA.name,
    );
    await insert({ agendaId: agendaA.id, startsAt: inDays(11), leadId: referralLead.id });
    check("CA-5c agendar na agenda errada não resolve a indicação", (await itemsFor(referralLead.id)).length === 1);
    await insert({ agendaId: agendaB.id, startsAt: inDays(12), leadId: referralLead.id });
    check("CA-5c agendar na agenda indicada resolve", (await itemsFor(referralLead.id)).length === 0);

    const noNextLead = await makeLead("QA Sem próximo");
    await pastAppointment(noNextLead, agendaA.id, 4, "DONE");
    await insert({ agendaId: agendaB.id, startsAt: inDays(5), leadId: noNextLead.id });
    const noNextItems = await itemsFor(noNextLead.id);
    check(
      "CA-6 e CA-9 consulta concluída sem desfecho e sem próxima vira Sem próximo, mesmo com horário em outra agenda",
      noNextItems.length === 1 && noNextItems[0].reason === "NO_NEXT" && noNextItems[0].agenda.id === agendaA.id,
    );

    const dismissLead = await makeLead("QA Dispensado");
    const cancelled = await pastAppointment(dismissLead, agendaA.id, 5, "CANCELLED");
    check("desmarcou aparece em Desmarcou", (await itemsFor(dismissLead.id))[0]?.reason === "CANCELLED");
    await dismissRescheduleItem(organizationId, cancelled.id, "TREATMENT_FINISHED");
    check("CA-7 item dispensado não volta", (await itemsFor(dismissLead.id)).length === 0);
    await pastAppointment(dismissLead, agendaA.id, 1, "NO_SHOW");
    check("CA-7 uma falta nova depois da dispensa volta a aparecer", (await itemsFor(dismissLead.id))[0]?.reason === "NO_SHOW");

    check("CA-8 outra empresa não vê os itens da lista", (await itemsFor(noNextLead.id, orgB.organization.id)).length === 0);
    const crossOrgError = await expectError(() =>
      markAppointmentPresence({ organizationId: orgB.organization.id, actor, appointmentId: today2.appointment.id, step: "ARRIVED" }),
    );
    check("CA-8 outra empresa não marca presença pelo id", !!crossOrgError, crossOrgError ?? "aceitou");
    const dismissCrossError = await expectError(() => dismissRescheduleItem(orgB.organization.id, cancelled.id, "OTHER"));
    check("CA-8 outra empresa não dispensa item pelo id", !!dismissCrossError, dismissCrossError ?? "aceitou");
    skip("CA-8 agenda que a pessoa não vê", "hoje todos os membros veem todas as agendas da empresa; não há visibilidade por agenda");

    skip("CA-10 PDF em A4", "gerado no navegador");
    skip("CA-14 filtros por especialidade e procedimento", "filtro feito na tela");
    skip("CA-15 horário inteiro no card", "conferido na tela");
  } finally {
    for (const { organization } of [orgA, orgB]) {
      await prisma.organization.delete({ where: { id: organization.id } }).catch(async (error: unknown) => {
        console.warn(`[limpeza] não apagou ${organization.name} de uma vez:`, error instanceof Error ? error.message.split("\n").at(-1) : error);
      });
    }
  }

  console.log(failureCount === 0 ? "\nTudo certo." : `\n${failureCount} falha(s).`);
  process.exit(failureCount === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
