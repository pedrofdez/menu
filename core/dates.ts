// Dates in Europe/Madrid, weeks starting on Monday (PLAN.md section 2).
// Pure module: Intl only, no DOM and no node: imports.

export type IsoDate = string; // 'YYYY-MM-DD'
export type WeekKey = string; // '2026-W50'

const TZ = 'Europe/Madrid';
const DAY_MS = 86_400_000;
// 'en-CA' formats as YYYY-MM-DD, which is the shape we store.
const MADRID = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const DAY_NAMES: readonly string[] = [
  'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo',
];
/** Column headings of the Semana grid. */
export const DAY_INITIALS: readonly string[] = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const MONTH_NAMES: readonly string[] = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** Today in Madrid, whatever the device clock's time zone is. */
export function today(now: Date = new Date()): IsoDate {
  return MADRID.format(now);
}

function parse(date: IsoDate): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`bad date ${JSON.stringify(date)}, expected YYYY-MM-DD`);
  // Midday UTC: far enough from either end of the day that no shift can move it.
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function iso(d: Date): IsoDate {
  return d.toISOString().slice(0, 10);
}

/** 0 = Monday ... 6 = Sunday, matching Dish.defaultDay and WeekDoc.days. */
export function dayIndex(date: IsoDate): number {
  return (parse(date).getUTCDay() + 6) % 7;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return iso(new Date(parse(date).getTime() + days * DAY_MS));
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / DAY_MS);
}

export function monday(date: IsoDate): IsoDate {
  return addDays(date, -dayIndex(date));
}

/** ISO week of a date: the week belongs to the year of its Thursday. */
export function weekKey(date: IsoDate): WeekKey {
  const thursday = new Date(parse(monday(date)).getTime() + 3 * DAY_MS);
  const year = thursday.getUTCFullYear();
  const firstThursday = new Date(parse(`${year}-01-04`).getTime());
  const firstMonday = firstThursday.getTime() - ((firstThursday.getUTCDay() + 6) % 7) * DAY_MS;
  const week = Math.round((thursday.getTime() - 3 * DAY_MS - firstMonday) / (7 * DAY_MS)) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** The Monday of an ISO week. */
export function weekStart(week: WeekKey): IsoDate {
  const m = /^(\d{4})-W(\d{2})$/.exec(week);
  if (!m) throw new Error(`bad week ${JSON.stringify(week)}, expected YYYY-Www`);
  const firstMonday = monday(`${m[1]}-01-04`);
  return addDays(firstMonday, (Number(m[2]) - 1) * 7);
}

/** The seven dates of an ISO week, Monday first. */
export function weekDays(week: WeekKey): IsoDate[] {
  const start = weekStart(week);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function isInWeek(date: IsoDate, week: WeekKey): boolean {
  return weekKey(date) === week;
}

export function nextWeek(week: WeekKey): WeekKey {
  return weekKey(addDays(weekStart(week), 7));
}

export function dayName(date: IsoDate): string {
  return DAY_NAMES[dayIndex(date)] ?? '';
}

export function monthName(date: IsoDate): string {
  return MONTH_NAMES[parse(date).getUTCMonth()] ?? '';
}

export function dayOfMonth(date: IsoDate): number {
  return parse(date).getUTCDate();
}

export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** 'Viernes, 11 de diciembre' — the date line of Hoy. */
export function formatLong(date: IsoDate): string {
  return `${capitalise(dayName(date))}, ${dayOfMonth(date)} de ${monthName(date)}`;
}

/** 'Hoy, sábado 12' on the day itself, 'Lunes 14' on any other — the meal pill. */
export function formatShort(date: IsoDate, todayDate?: IsoDate): string {
  const day = `${dayName(date)} ${dayOfMonth(date)}`;
  return date === todayDate ? `Hoy, ${day}` : capitalise(day);
}

/** 'Semana del 7 al 13 de diciembre', with both months when the week straddles one. */
export function formatWeekRange(week: WeekKey): string {
  const days = weekDays(week);
  const from = days[0] as IsoDate;
  const to = days[6] as IsoDate;
  if (monthName(from) === monthName(to)) {
    return `Semana del ${dayOfMonth(from)} al ${dayOfMonth(to)} de ${monthName(to)}`;
  }
  return `Semana del ${dayOfMonth(from)} de ${monthName(from)} al ${dayOfMonth(to)} de ${monthName(to)}`;
}

/** 'hoy', 'mañana', or the day name — used by the Compra title and the day strip. */
export function relativeDayName(date: IsoDate, todayDate: IsoDate): string {
  const diff = daysBetween(todayDate, date);
  if (diff === 0) return 'hoy';
  if (diff === 1) return 'mañana';
  return dayName(date);
}

/** 'hoy, sábado y domingo' — Spanish list, comma separated with 'y' before the last. */
export function joinSpanish(parts: string[]): string {
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0] as string;
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}
