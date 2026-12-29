// Conferência do cálculo do app Ponto contra os critérios das specs 0164, 0196 e 0197. Não há runner
// de testes no projeto (CLAUDE.md, regra 20): cada CA-n/CB-n vira uma asserção aqui.
//
//   pnpm tsx scripts/time-clock-qa-check.ts

import {
  computePeriod,
  type ComputePunch,
  type ComputeRule,
} from "../src/features/time-clock/lib/compute-period";
import {
  buildPatternShifts,
  checkScheduleAgainstLaw,
  shiftWorkMinutes,
  type ScheduleShift,
} from "../src/features/time-clock/lib/schedule";
import { findLaborRisks, summarizeVacations } from "../src/features/time-clock/lib/labor-risks";
import { addDaysToDateKey, localToUtc, parseClockToMinutes } from "../src/features/time-clock/lib/zoned-time";

const TIME_ZONE = "America/Sao_Paulo";
const WEEKDAY_8H_SATURDAY_OFF = [0, 480, 480, 480, 480, 480, 0];

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const isEqual = JSON.stringify(actual) === JSON.stringify(expected);
  if (!isEqual) failures++;
  console.log(`${isEqual ? "✔" : "✘"} ${label}${isEqual ? "" : ` — esperado ${JSON.stringify(expected)}, veio ${JSON.stringify(actual)}`}`);
}

let punchSequence = 0;
function punchesAt(dateKey: string, clocks: string[], dailyRateCents = 24000): ComputePunch[] {
  return clocks.map((clock) => ({
    id: `p${++punchSequence}`,
    punchedAt: localToUtc(dateKey, parseClockToMinutes(clock) ?? 0, TIME_ZONE),
    dailyRateCentsSnapshot: dailyRateCents,
  }));
}

function rule(partial: Partial<ComputeRule> & Pick<ComputeRule, "id" | "dayKind" | "unit" | "valueKind">): ComputeRule {
  return { name: partial.id, startMinute: null, endMinute: null, percentBps: null, fixedCents: null, ...partial };
}

function run(punches: ComputePunch[], rules: ComputeRule[], fromDateKey: string, toDateKey = fromDateKey) {
  return computePeriod({
    punches,
    rules,
    fromDateKey,
    toDateKey,
    profile: { timeZone: TIME_ZONE, weeklyMinutes: WEEKDAY_8H_SATURDAY_OFF },
  });
}

// CA-4 — técnico: sábado, por hora, 50% da diária de R$ 240, 08:00–12:00 → 4 h, R$ 60.
{
  const saturdayHalf = rule({ id: "sab-50", dayKind: "SATURDAY", unit: "PER_HOUR", valueKind: "PERCENT_OF_DAILY", percentBps: 5000 });
  const { summary } = run(punchesAt("2026-12-05", ["08:00", "12:00"]), [saturdayHalf], "2026-12-05");
  check("CA-4 horas extras", summary.extraMinutes, 240);
  check("CA-4 valor", summary.extraValueCents, 6000);
}

// CA-5 — coordenador: sábado, por dia, R$ 200 fixos, independente das horas.
{
  const saturdayFixed = rule({ id: "sab-200", dayKind: "SATURDAY", unit: "PER_DAY", valueKind: "FIXED", fixedCents: 20000 });
  const { summary } = run(punchesAt("2026-12-05", ["08:00", "12:00"]), [saturdayFixed], "2026-12-05");
  check("CA-5 valor", summary.extraValueCents, 20000);
}

// CA-6 — dia útil 8 h, regra 18:00–23:59 R$ 30/h; 08–12 + 13–20 = 11 h → 3 h extras,
// 2 h valoradas (R$ 60) e 1 h sem regra.
{
  const nightRate = rule({
    id: "noite-30",
    dayKind: "MONDAY",
    unit: "PER_HOUR",
    valueKind: "FIXED",
    fixedCents: 3000,
    startMinute: parseClockToMinutes("18:00"),
    endMinute: parseClockToMinutes("23:59", true),
  });
  const { days, summary } = run(punchesAt("2026-12-07", ["08:00", "12:00", "13:00", "20:00"]), [nightRate], "2026-12-07");
  check("CA-6 horas extras", summary.extraMinutes, 180);
  check("CA-6 valor", summary.extraValueCents, 6000);
  check("CA-6 extra sem valor", summary.unvaluedExtraMinutes, 60);
  check("CA-6 aviso", days[0].warnings, ["EXTRA_WITHOUT_RULE"]);
}

// CA-7 — feriado nacional (Natal, sexta) vence a regra do dia da semana.
{
  const friday = rule({ id: "sexta", dayKind: "FRIDAY", unit: "PER_DAY", valueKind: "FIXED", fixedCents: 1000 });
  const holiday = rule({ id: "feriado", dayKind: "HOLIDAY", unit: "PER_DAY", valueKind: "FIXED", fixedCents: 50000 });
  const profileAllOff = { timeZone: TIME_ZONE, weeklyMinutes: [0, 0, 0, 0, 0, 0, 0] };
  const { days, summary } = computePeriod({
    punches: punchesAt("2026-12-25", ["08:00", "12:00"]),
    rules: [friday, holiday],
    fromDateKey: "2026-12-25",
    toDateKey: "2026-12-25",
    profile: profileAllOff,
  });
  check("CA-7 é feriado", days[0].isHoliday, true);
  check("CA-7 regra aplicada", summary.ruleLines.map((line) => line.ruleId), ["feriado"]);
}

// CA-8 — 3 marcações: dia incompleto, a entrada sem saída não soma.
{
  const { days } = run(punchesAt("2026-12-07", ["08:00", "12:00", "13:00"]), [], "2026-12-07");
  check("CA-8 incompleto", days[0].warnings.includes("INCOMPLETE"), true);
  check("CA-8 horas", days[0].workedMinutes, 240);
}

// CB-5 — turno 22:00 → 02:00 do dia seguinte conta no dia da entrada.
{
  const punches = [...punchesAt("2026-12-08", ["22:00"]), ...punchesAt("2026-12-09", ["02:00"])];
  const { days } = run(punches, [], "2026-12-08", "2026-12-09");
  check("CB-5 um dia só", days.map((day) => day.dateKey), ["2026-12-08"]);
  check("CB-5 horas", days[0].workedMinutes, 240);
}

// CB-6 — semana toda com jornada 0 e regra % por hora: não calcula e avisa.
{
  const percentHour = rule({ id: "pct", dayKind: "SATURDAY", unit: "PER_HOUR", valueKind: "PERCENT_OF_DAILY", percentBps: 5000 });
  const { days } = computePeriod({
    punches: punchesAt("2026-12-05", ["08:00", "10:00"]),
    rules: [percentHour],
    fromDateKey: "2026-12-05",
    toDateKey: "2026-12-05",
    profile: { timeZone: TIME_ZONE, weeklyMinutes: [0, 0, 0, 0, 0, 0, 0] },
  });
  check("CB-6 aviso sem base", days[0].warnings.includes("NO_BASE_HOURS"), true);
  check("CB-6 valor zero", days[0].extraValueCents, 0);
}

// CB-7 — duas regras no mesmo nível: vale a de maior valor.
{
  const lower = rule({ id: "menor", dayKind: "SATURDAY", unit: "PER_HOUR", valueKind: "FIXED", fixedCents: 1000 });
  const higher = rule({ id: "maior", dayKind: "SATURDAY", unit: "PER_HOUR", valueKind: "FIXED", fixedCents: 2000 });
  const { summary } = run(punchesAt("2026-12-05", ["08:00", "09:00"]), [lower, higher], "2026-12-05");
  check("CB-7 regra escolhida", summary.ruleLines.map((line) => line.ruleId), ["maior"]);
}

// CB-8 — diária do dia vem da marcação (mudança no meio do mês não afeta dia anterior).
{
  const percentDay = rule({ id: "pct-dia", dayKind: "SATURDAY", unit: "PER_DAY", valueKind: "PERCENT_OF_DAILY", percentBps: 10000 });
  const punches = [...punchesAt("2026-12-05", ["08:00", "09:00"], 20000), ...punchesAt("2026-12-12", ["08:00", "09:00"], 30000)];
  const { days } = run(punches, [percentDay], "2026-12-01", "2026-12-31");
  check("CB-8 valores por dia", days.map((day) => day.extraValueCents), [20000, 30000]);
}

// CB-12 — período sem marcação.
{
  const { days, summary } = run([], [], "2026-12-01", "2026-12-31");
  check("CB-12 vazio", [days.length, summary.extraValueCents], [0, 0]);
}

// ---- Spec 0196: escala de trabalho ----

function work(dateKey: string, start: string, end: string, breakMinutes = 60): ScheduleShift {
  return { dateKey, kind: "WORK", startMinute: parseClockToMinutes(start), endMinute: parseClockToMinutes(end), breakMinutes };
}
function off(dateKey: string): ScheduleShift {
  return { dateKey, kind: "OFF", startMinute: null, endMinute: null, breakMinutes: 0 };
}
const codesOn = (shifts: ScheduleShift[], dateKey: string) =>
  checkScheduleAgainstLaw(shifts).filter((warning) => warning.dateKey === dateKey).map((warning) => warning.code).sort();
const generateJanuary = (holidayAsOff = true) =>
  buildPatternShifts({
    fromDateKey: "2027-01-01",
    toDateKey: "2027-01-31",
    startMinute: 8 * 60,
    endMinute: 17 * 60 + 48,
    breakMinutes: 60,
    offWeekdays: [6, 0],
    holidayAsOff,
  });

// CA-2 — 5x2 de 8h48 com folga no fim de semana: 44 h e nenhum aviso.
{
  const shifts = generateJanuary();
  const firstWeek = shifts.filter((shift) => shift.dateKey >= "2027-01-04" && shift.dateKey <= "2027-01-10");
  check("CA-2 horas da semana", firstWeek.reduce((sum, shift) => sum + shiftWorkMinutes(shift), 0), 44 * 60);
  check("CA-2 fim de semana é folga", [firstWeek[5].kind, firstWeek[6].kind], ["OFF", "OFF"]);
  check("CA-2 sem avisos", checkScheduleAgainstLaw(shifts).length, 0);
}

// CA-3 — feriado nacional (01/01/2027, sexta) vira folga por padrão.
{
  check("CA-3 feriado folga", generateJanuary()[0].kind, "OFF");
  check("CA-3 feriado como dia normal", generateJanuary(false)[0].kind, "WORK");
}

// CA-5 — 08:00–19:00 com 30 min (10h30): passa das 10 h e o intervalo é curto.
check("CA-5 avisos", codesOn([work("2027-01-04", "08:00", "19:00", 30)], "2027-01-04"), ["DAILY_LIMIT", "SHORT_BREAK"]);
// CA-5 — 9 h num dia de semana que fecha em 44 h é compensação: só o intervalo curto avisa.
check("CA-5 compensação", codesOn([work("2027-01-04", "08:00", "17:30", 30)], "2027-01-04"), ["SHORT_BREAK"]);
// CA-5 — semana acima de 44 h: 9 h no dia volta a avisar.
{
  const longWeek = Array.from({ length: 5 }, (_, offset) => work(addDaysToDateKey("2027-01-04", offset), "07:00", "17:00", 60));
  check("CA-5 sem compensação", codesOn(longWeek, "2027-01-05"), ["DAILY_LIMIT"]);
}

// CA-6 — saída 22:00 na segunda, entrada 07:00 na terça: menos de 11 h.
check(
  "CA-6 descanso",
  codesOn([work("2027-01-04", "13:00", "22:00"), work("2027-01-05", "07:00", "15:00")], "2027-01-05"),
  ["SHORT_REST"],
);

// CA-7 — 7 dias de trabalho na semana: sem folga semanal.
{
  const fullWeek = Array.from({ length: 7 }, (_, offset) => work(addDaysToDateKey("2027-01-04", offset), "08:00", "12:00", 0));
  check("CA-7 sem folga", codesOn(fullWeek, "2027-01-04"), ["NO_WEEKLY_REST"]);
}

// CA-8 — 3 domingos seguidos de trabalho: aviso no 3º (folga num domingo a cada 3 semanas).
{
  const sundays = ["2027-01-03", "2027-01-10", "2027-01-17"].map((dateKey) => work(dateKey, "08:00", "12:00", 0));
  check("CA-8 2º domingo sem aviso", codesOn(sundays, "2027-01-10"), []);
  check("CA-8 3º domingo", codesOn(sundays, "2027-01-17"), ["SUNDAY_ROTATION"]);
}

// CB-11 — 4 h sem intervalo não pede intervalo.
check("CB-11 sem aviso", codesOn([work("2027-01-04", "08:00", "12:00", 0)], "2027-01-04"), []);

// CB-2 — turno que atravessa a meia-noite: 22:00–06:00 com 1 h = 7 h.
check("CB-2 noturno", shiftWorkMinutes(work("2027-01-04", "22:00", "06:00")), 7 * 60);

// CA-9 — terça de folga na escala: 4 h trabalhadas viram extra.
{
  const result = computePeriod({
    punches: punchesAt("2026-12-08", ["08:00", "12:00"]),
    rules: [],
    fromDateKey: "2026-12-08",
    toDateKey: "2026-12-08",
    profile: { timeZone: TIME_ZONE, weeklyMinutes: WEEKDAY_8H_SATURDAY_OFF },
    scheduledMinutesByDate: new Map([["2026-12-08", 0]]),
  });
  check("CA-9 extra na folga", [result.summary.extraMinutes, result.days[0].journeySource], [240, "SCHEDULE"]);
}

// CA-10 — sem escala, o relatório é o mesmo de antes.
{
  const result = run(punchesAt("2026-12-08", ["08:00", "12:00"]), [], "2026-12-08");
  check("CA-10 jornada fixa", [result.summary.extraMinutes, result.days[0].journeySource], [0, "PROFILE"]);
}

// D-3 — a escala não muda o valor da hora do adicional em %.
{
  const saturdayHalf = rule({ id: "sab-50-escala", dayKind: "SATURDAY", unit: "PER_HOUR", valueKind: "PERCENT_OF_DAILY", percentBps: 5000 });
  const result = computePeriod({
    punches: punchesAt("2026-12-05", ["08:00", "12:00"]),
    rules: [saturdayHalf],
    fromDateKey: "2026-12-05",
    toDateKey: "2026-12-05",
    profile: { timeZone: TIME_ZONE, weeklyMinutes: WEEKDAY_8H_SATURDAY_OFF },
    scheduledMinutesByDate: new Map([["2026-12-05", 0]]),
  });
  check("D-3 valor igual ao CA-4", result.summary.extraValueCents, 6000);
}

// ---- Spec 0197: riscos trabalhistas ----

const vacationDays = (fromDateKey: string, count: number) =>
  Array.from({ length: count }, (_, offset) => addDaysToDateKey(fromDateKey, offset));
const vacationStatus = (admissionDateKey: string | null, todayKey: string, vacationDateKeys: string[] = [], settledThroughKey: string | null = null) =>
  summarizeVacations({ admissionDateKey, settledThroughKey, vacationDateKeys, todayKey });

// CA-1 — o 1º período só vence 12 meses depois de completar.
{
  const today = vacationStatus("2025-03-10", "2026-12-26");
  check("CA-1 em dia", [today.status, today.remainingDays, today.nextDeadlineKey], ["OK", 30, "2027-03-09"]);
  check("CA-1 vence em até 60 dias", vacationStatus("2025-03-10", "2027-01-08").status, "DUE_SOON");
}

// CA-2 — admitido em 01/02/2024 sem férias: 1º período vencido, 2º a vencer.
{
  const summary = vacationStatus("2024-02-01", "2026-12-26");
  check(
    "CA-2 vencidas",
    [summary.status, summary.openPeriods.map((period) => [period.concessionEndKey, period.status])],
    ["OVERDUE", [["2026-01-31", "OVERDUE"], ["2027-01-31", "DUE_SOON"]]],
  );
}

// CA-3 — 30 dias de férias em julho de 2025 quitam o 1º período.
{
  const summary = vacationStatus("2024-02-01", "2026-12-26", vacationDays("2025-07-01", 30));
  check("CA-3 quitado", [summary.status, summary.openPeriods.length], ["DUE_SOON", 1]);
}

// CA-4 — "Férias em dia até" quita os períodos anteriores.
check("CA-4 férias em dia até", vacationStatus("2024-02-01", "2026-12-26", [], "2026-01-31").status, "OK");

// CA-5 — sem data de admissão.
check("CA-5 sem admissão", vacationStatus(null, "2026-12-26").status, "NO_ADMISSION");

// CB-1 — admissão no futuro.
check("CB-1 futuro", vacationStatus("2027-05-01", "2026-12-26").openPeriods.length, 0);

// CB-2 — admissão em 29/02.
check("CB-2 bissexto", vacationStatus("2024-02-29", "2026-12-26").openPeriods[0].acquisitionEndKey, "2025-02-27");

// CB-3 — excedente abate do período seguinte.
check("CB-3 antecipadas", vacationStatus("2024-02-01", "2026-12-26", vacationDays("2025-07-01", 40)).remainingDays, 20);

function risksFor(punches: ComputePunch[], fromDateKey: string, toDateKey: string, shifts: ScheduleShift[] = []) {
  const { days } = computePeriod({
    punches,
    rules: [],
    fromDateKey: addDaysToDateKey(fromDateKey, -21),
    toDateKey,
    profile: { timeZone: TIME_ZONE, weeklyMinutes: WEEKDAY_8H_SATURDAY_OFF },
    scheduledMinutesByDate: new Map(shifts.map((shift) => [shift.dateKey, shiftWorkMinutes(shift)])),
  });
  return findLaborRisks({ days, shiftByDate: new Map(shifts.map((shift) => [shift.dateKey, shift])), fromDateKey, toDateKey });
}
const riskCodesOn = (risks: ReturnType<typeof findLaborRisks>, dateKey: string) =>
  risks.filter((risk) => risk.dateKey === dateKey).map((risk) => risk.code).sort();

// CA-6 — 10h30 num dia de 8 h: mais de 2 h extras e mais de 10 h.
check(
  "CA-6 extrapolado",
  riskCodesOn(risksFor(punchesAt("2026-12-08", ["07:00", "12:00", "13:00", "18:30"]), "2026-12-01", "2026-12-31"), "2026-12-08"),
  ["OVERTIME_OVER_2H", "WORKED_OVER_10H"],
);

// CA-7 — 9 h com 30 min de intervalo.
check(
  "CA-7 intervalo curto",
  riskCodesOn(risksFor(punchesAt("2026-12-08", ["08:00", "12:30", "13:00", "17:30"]), "2026-12-01", "2026-12-31"), "2026-12-08"),
  ["SHORT_BREAK"],
);

// CA-8 — saída às 23:00 e entrada às 08:00.
check(
  "CA-8 descanso curto",
  riskCodesOn(
    risksFor([...punchesAt("2026-12-08", ["14:00", "18:00", "19:00", "23:00"]), ...punchesAt("2026-12-09", ["08:00", "12:00"])], "2026-12-01", "2026-12-31"),
    "2026-12-09",
  ),
  ["SHORT_REST"],
);

// CA-9 — 7 dias seguidos: um aviso, no 7º dia.
{
  const punches = vacationDays("2026-12-07", 8).flatMap((dateKey) => punchesAt(dateKey, ["08:00", "12:00"]));
  const sevenDays = risksFor(punches, "2026-12-01", "2026-12-31").filter((risk) => risk.code === "SEVEN_DAYS_IN_A_ROW");
  check("CA-9 semana sem folga", sevenDays.map((risk) => risk.dateKey), ["2026-12-13"]);
}

// CA-10 — 3 domingos seguidos.
{
  const sundays = ["2026-11-22", "2026-11-29", "2026-12-06"];
  const risks = risksFor(sundays.flatMap((dateKey) => punchesAt(dateKey, ["08:00", "10:00"])), "2026-12-01", "2026-12-31");
  check("CA-10 domingo sem folga", riskCodesOn(risks, "2026-12-06"), ["SUNDAY_ROTATION"]);
}

// CA-11 — feriado trabalhado.
check(
  "CA-11 feriado",
  riskCodesOn(risksFor(punchesAt("2026-12-25", ["08:00", "12:00"]), "2026-12-01", "2026-12-31"), "2026-12-25"),
  ["HOLIDAY_WORKED"],
);

// CA-12 — batida em dia de folga e em dia de férias da escala.
{
  const vacationDay: ScheduleShift = { dateKey: "2026-12-10", kind: "VACATION", startMinute: null, endMinute: null, breakMinutes: 0 };
  const risks = risksFor(
    [...punchesAt("2026-12-09", ["08:00", "10:00"]), ...punchesAt("2026-12-10", ["08:00", "10:00"])],
    "2026-12-01",
    "2026-12-31",
    [off("2026-12-09"), vacationDay],
  );
  check("CA-12 folga e férias", [riskCodesOn(risks, "2026-12-09"), riskCodesOn(risks, "2026-12-10")], [["WORKED_ON_DAY_OFF"], ["WORKED_ON_VACATION"]]);
}

// CB-5 — dia incompleto não entra em extrapolado nem intervalo.
check("CB-5 incompleto", risksFor(punchesAt("2026-12-08", ["07:00"]), "2026-12-01", "2026-12-31").length, 0);

// CB-8 — mais de 2 h no dia de folga da jornada fixa (sábado).
check(
  "CB-8 folga da jornada fixa",
  riskCodesOn(risksFor(punchesAt("2026-12-05", ["08:00", "11:00"]), "2026-12-01", "2026-12-31"), "2026-12-05"),
  ["OVERTIME_OVER_2H"],
);

if (failures > 0) {
  console.error(`\n${failures} conferência(s) falharam.`);
  process.exit(1);
}
console.log("\nTudo certo.");
