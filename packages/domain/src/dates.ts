/** Business dates are 'YYYY-MM-DD' strings in America/New_York. */
export type Day = string;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function parseDay(d: Day): { y: number; m: number; day: number } {
  const r = DAY_RE.exec(d);
  if (!r) throw new Error(`Invalid date: ${d}`);
  const y = Number(r[1]), m = Number(r[2]), day = Number(r[3]);
  if (m < 1 || m > 12 || day < 1 || day > daysInMonth(y, m)) throw new Error(`Invalid date: ${d}`);
  return { y, m, day };
}

export function monthKey(d: Day): string {
  parseDay(d);
  return d.slice(0, 7);
}

const MONTH_RE = /^(\d{4})-(\d{2})$/;
/** Parses 'YYYY-MM'. */
export function parseMonth(month: string): { y: number; m: number } {
  const r = MONTH_RE.exec(month);
  const y = Number(r?.[1]), m = Number(r?.[2]);
  if (!r || m < 1 || m > 12) throw new Error(`Invalid month: ${month}`);
  return { y, m };
}

export function lastDayOfMonth(month: string): Day {
  const { y, m } = parseMonth(month);
  return `${month}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
}

/** Today's business date in America/New_York. */
export function todayInBusinessTz(now = new Date()): Day {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}
