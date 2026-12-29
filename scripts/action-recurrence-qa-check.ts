// Conferência da spec 0203 (ação que se repete): cálculo das datas.
import { computeNextDueDate, resolveMonthlyAnchorDay, shiftByDelta } from "../src/features/actions/lib/action-recurrence";
import { dateBRT } from "../src/lib/reminder-recurrence";

let failures = 0;
function check(label: string, actual: string | null, expected: string | null) {
  const isOk = actual === expected;
  console.log(`${isOk ? "✔" : "✘"} ${label}${isOk ? "" : ` (veio ${actual}, esperado ${expected})`}`);
  if (!isOk) failures += 1;
}
const brt = (localDate: string, time = "12:00") => new Date(`${localDate}T${time}:00-03:00`);
const next = (params: Parameters<typeof computeNextDueDate>[0]) => {
  const result = computeNextDueDate(params);
  return result ? dateBRT(result) : null;
};

check("CA-1 toda semana: segunda 04/01 → 11/01", next({ recurrence: "WEEKLY", dueDate: brt("2027-01-04"), now: brt("2027-01-04", "15:00") }), "2027-01-11");
check("CA-2 três semanas de atraso → uma só, na primeira segunda futura", next({ recurrence: "WEEKLY", dueDate: brt("2027-01-04"), now: brt("2027-01-27") }), "2027-02-01");
check("CA-3 todo mês dia 31 → 28/02", next({ recurrence: "MONTHLY", dueDate: brt("2027-01-31"), anchorDay: 31, now: brt("2027-01-31") }), "2027-02-28");
check("CA-3 todo mês volta a 31 depois de fevereiro", next({ recurrence: "MONTHLY", dueDate: brt("2027-02-28"), anchorDay: 31, now: brt("2027-02-28") }), "2027-03-31");
check("CA-3 ano bissexto → 29/02", next({ recurrence: "MONTHLY", dueDate: brt("2028-01-31"), anchorDay: 31, now: brt("2028-01-31") }), "2028-02-29");
check("CA-3 dia 30 → 30/04", next({ recurrence: "MONTHLY", dueDate: brt("2027-03-30"), anchorDay: 30, now: brt("2027-03-30") }), "2027-04-30");
const anchor = (dueDate: string, ...previousDates: string[]) => String(resolveMonthlyAnchorDay(brt(dueDate), previousDates.map((date) => brt(date))));
check("CA-3 série do dia 31, concluindo 28/02 → segue o 31", anchor("2027-02-28", "2027-01-31"), "31");
check("CA-3 meses curtos com um pulo no meio → segue o 31", anchor("2027-04-30", "2027-02-28", "2027-01-31"), "31");
check("RF-4 entrega mudada de 10 para 20 → segue o 20", anchor("2027-03-20", "2027-02-10", "2027-01-10"), "20");
check("RF-4 entrega mudada para 30, depois de fevereiro → segue o 30", anchor("2027-02-28", "2027-01-30", "2026-12-31"), "30");
check("RF-4 entrega mudada de 15 para o último dia de fevereiro → segue o 28", anchor("2027-02-28", "2027-01-15"), "28");
check("CA-4 dias úteis: sexta → segunda", next({ recurrence: "WEEKDAYS", dueDate: brt("2027-01-08"), now: brt("2027-01-08") }), "2027-01-11");
check("CA-5 depois do Até → não cria", next({ recurrence: "WEEKLY", dueDate: brt("2027-01-26"), endsAt: brt("2027-01-31"), now: brt("2027-01-26") }), null);
check("CA-5 dentro do Até → cria", next({ recurrence: "WEEKLY", dueDate: brt("2027-01-19"), endsAt: brt("2027-01-31"), now: brt("2027-01-19") }), "2027-01-26");
check("todo dia", next({ recurrence: "DAILY", dueDate: brt("2027-01-31"), now: brt("2027-01-31") }), "2027-02-01");
check("a cada 15 dias", next({ recurrence: "BIWEEKLY", dueDate: brt("2027-01-01"), now: brt("2027-01-01") }), "2027-01-15");
check("fuso: 23h em Brasília não vira o dia seguinte", next({ recurrence: "DAILY", dueDate: brt("2027-01-10", "23:30"), now: brt("2027-01-10", "23:40") }), "2027-01-11");
const shiftedStart = shiftByDelta(brt("2027-01-03"), brt("2027-01-05"), brt("2027-01-12"));
check("RF-4 data de início anda junto", shiftedStart ? dateBRT(shiftedStart) : null, "2027-01-10");

console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falharam`);
process.exit(failures === 0 ? 0 : 1);
