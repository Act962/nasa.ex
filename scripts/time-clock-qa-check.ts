// Conferência do cálculo do app Ponto contra os critérios da spec 0164. Não há runner
// de testes no projeto (CLAUDE.md, regra 20): cada CA-n/CB-n vira uma asserção aqui.
//
//   pnpm tsx scripts/time-clock-qa-check.ts

import {
  computePeriod,
  type ComputePunch,
  type ComputeRule,
} from "../src/features/time-clock/lib/compute-period";
import { localToUtc, parseClockToMinutes } from "../src/features/time-clock/lib/zoned-time";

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

if (failures > 0) {
  console.error(`\n${failures} conferência(s) falharam.`);
  process.exit(1);
}
console.log("\nTudo certo.");
