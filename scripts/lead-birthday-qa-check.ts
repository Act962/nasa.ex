// Conferência das regras de data do aniversário do lead contra a spec 0163. Sem runner de testes (CLAUDE.md, regra 20).
//
//   pnpm tsx scripts/lead-birthday-qa-check.ts

import {
  ageOnBirthday,
  birthdayDiscountUntil,
  birthdayInYearOf,
  birthdayKeysForDay,
  isValidBirthDate,
  toBirthdayKey,
  todayInSaoPaulo,
} from "../src/features/leads/lib/birthday";
import { findEntryConflict, parseAttendanceEntry } from "../src/features/attendance-flows/lib/entry-rules";

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const isEqual = JSON.stringify(actual) === JSON.stringify(expected);
  if (!isEqual) failures++;
  console.log(`${isEqual ? "✔" : "✘"} ${label}${isEqual ? "" : ` — esperado ${JSON.stringify(expected)}, veio ${JSON.stringify(actual)}`}`);
}

// CA-1 — nascido em 15/03/1990: a busca de 15/03 encontra a chave dele, e ele faz 36 em 2026.
check("CA-1 chave MMDD", toBirthdayKey("1990-03-15"), 315);
check("CA-1 chaves do dia", birthdayKeysForDay("2026-03-15"), [315]);
check("CA-1 comemora no dia", birthdayInYearOf("1990-03-15", "2026-03-15"), "2026-03-15");
check("CA-1 idade", ageOnBirthday("1990-03-15", "2026-03-15"), 36);

// CA-6 / RNF-5 — 29/02 entra em 28/02 no ano comum e em 29/02 no bissexto.
check("CA-6 28/02 de ano comum busca 228 e 229", birthdayKeysForDay("2027-02-28"), [228, 229]);
check("CA-6 28/02 de ano bissexto busca só 228", birthdayKeysForDay("2028-02-28"), [228]);
check("CA-6 comemora 28/02 no ano comum", birthdayInYearOf("2000-02-29", "2027-02-28"), "2027-02-28");
check("CA-6 comemora 29/02 no bissexto", birthdayInYearOf("2000-02-29", "2028-02-28"), "2028-02-29");

// CB-2 — data futura, antes de 1900 ou inexistente é recusada.
check("CB-2 futura", isValidBirthDate("2030-01-01", "2026-12-04"), false);
check("CB-2 antes de 1900", isValidBirthDate("1899-12-31", "2026-12-04"), false);
check("CB-2 inexistente", isValidBirthDate("2026-02-30", "2026-12-04"), false);
check("CB-2 válida", isValidBirthDate("1985-07-10", "2026-12-04"), true);

// Desconto de 30 dias conta o próprio aniversário; vira o ano sem erro.
check("Validade de 30 dias", birthdayDiscountUntil("2026-03-15", 30), "2026-04-13");
check("Validade que vira o ano", birthdayDiscountUntil("2026-12-20", 30), "2027-01-18");

// Fuso: 02h UTC de 05/12 ainda é 04/12 em Brasília.
check("Hoje em Brasília", todayInSaoPaulo(new Date("2026-12-05T02:00:00Z")), "2026-12-04");

// CB-5 — segundo fluxo de aniversário no mesmo número é barrado ao ligar.
const birthdayEntry = parseAttendanceEntry({ mode: "BIRTHDAY" });
check("CB-5 modo lido", birthdayEntry.mode, "BIRTHDAY");
check(
  "CB-5 conflito",
  findEntryConflict(
    { workflowId: "novo", workflowName: "Novo", entry: birthdayEntry },
    [{ workflowId: "antigo", workflowName: "Feliz aniversário", entry: birthdayEntry }],
  ),
  'O fluxo "Feliz aniversário" já é o de aniversário deste número. Desative-o antes.',
);

if (failures > 0) {
  console.error(`\n${failures} conferência(s) falharam.`);
  process.exit(1);
}
console.log("\nTudo certo.");
