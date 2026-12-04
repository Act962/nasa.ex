// Aniversário do lead (spec 0163). Datas sempre como "YYYY-MM-DD", sem hora, para o fuso não mudar o dia.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_BIRTH_YEAR = 1900;

export const NO_OFFERS_TAG_NAME = "Não receber ofertas";

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function parseIsoDate(isoDate: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE.exec(isoDate);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** MMDD da data de nascimento (15/03 → 315). */
export function toBirthdayKey(isoBirthDate: string): number | null {
  const parsed = parseIsoDate(isoBirthDate);
  return parsed ? parsed.month * 100 + parsed.day : null;
}

/** Data válida para nascimento: existe, não é futura (em relação a `todayIso`) e não é antes de 1900 (CB-2). */
export function isValidBirthDate(isoBirthDate: string, todayIso: string): boolean {
  const parsed = parseIsoDate(isoBirthDate);
  return !!parsed && parsed.year >= MIN_BIRTH_YEAR && isoBirthDate <= todayIso;
}

/** Chaves de aniversário de um dia. Em ano não bissexto, quem nasceu em 29/02 entra em 28/02 (RNF-5). */
export function birthdayKeysForDay(isoDay: string): number[] {
  const parsed = parseIsoDate(isoDay);
  if (!parsed) return [];
  const key = parsed.month * 100 + parsed.day;
  return key === 228 && !isLeapYear(parsed.year) ? [228, 229] : [key];
}

/** Idade que a pessoa completa no ano de `isoDay`. */
export function ageOnBirthday(isoBirthDate: string, isoDay: string): number | null {
  const birth = parseIsoDate(isoBirthDate);
  const day = parseIsoDate(isoDay);
  return birth && day ? day.year - birth.year : null;
}

/** "YYYY-MM-DD" de hoje no fuso de Brasília. */
export function todayInSaoPaulo(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
}

/** Data do aniversário no ano de `isoDay`, como o dia em que ele é comemorado (29/02 → 28/02 em ano comum). */
export function birthdayInYearOf(isoBirthDate: string, isoDay: string): string | null {
  const birth = parseIsoDate(isoBirthDate);
  const day = parseIsoDate(isoDay);
  if (!birth || !day) return null;
  const celebratedDay = birth.month === 2 && birth.day === 29 && !isLeapYear(day.year) ? 28 : birth.day;
  return `${day.year}-${String(birth.month).padStart(2, "0")}-${String(celebratedDay).padStart(2, "0")}`;
}

/** Último dia do desconto: o aniversário mais `validDays - 1` dias ("30 dias" inclui o próprio dia). */
export function birthdayDiscountUntil(isoBirthday: string, validDays: number): string {
  const parsed = parseIsoDate(isoBirthday);
  if (!parsed) return isoBirthday;
  const until = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + Math.max(1, validDays) - 1));
  return until.toISOString().slice(0, 10);
}

export function formatIsoDateBr(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  return parsed ? `${String(parsed.day).padStart(2, "0")}/${String(parsed.month).padStart(2, "0")}/${parsed.year}` : isoDate;
}
