/** Display formatting shared by the app, invoices and the website (en-US, America/New_York). */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** '14:30' → '2:30 PM'; '' → ''. */
export function formatTime(hhmm: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  if (!m) return hhmm ?? '';
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

function parts(day: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  return { y, mo, d, dow: new Date(Date.UTC(y, mo - 1, d)).getUTCDay() };
}

/**
 * '2027-01-08' →
 *  'long'   : 'January 8, 2027'
 *  'medium' : 'Jan 8, 2027'
 *  'short'  : 'Jan 8'
 *  'weekday': 'Fri, Jan 8'
 *  'full'   : 'Friday, January 8, 2027'
 */
export function formatDay(day: string | null | undefined, style: 'long' | 'medium' | 'short' | 'weekday' | 'full' = 'medium'): string {
  const p = day ? parts(day) : null;
  if (!p) return day ?? '';
  const mon = MONTHS[p.mo - 1]!, abbr = mon.slice(0, 3);
  switch (style) {
    case 'long': return `${mon} ${p.d}, ${p.y}`;
    case 'short': return `${abbr} ${p.d}`;
    case 'weekday': return `${DAYS[p.dow]!.slice(0, 3)}, ${abbr} ${p.d}`;
    case 'full': return `${DAYS[p.dow]}, ${mon} ${p.d}, ${p.y}`;
    default: return `${abbr} ${p.d}, ${p.y}`;
  }
}

/** '2027-01' → 'January 2027'. */
export function formatMonth(month: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month ?? '');
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : month ?? '';
}

/** 'Jan 8 – Jan 31, 2027' for a period inside one year, otherwise both dates in full. */
export function formatPeriod(from: string, to: string): string {
  if (from === to) return formatDay(from);
  if (from.slice(0, 4) === to.slice(0, 4)) return `${formatDay(from, 'short')} – ${formatDay(to)}`;
  return `${formatDay(from)} – ${formatDay(to)}`;
}

const METHOD_NAMES: Record<string, string> = { cash: 'Cash', check: 'Check', venmo: 'Venmo', bank: 'Bank transfer', zelle: 'Zelle', card: 'Card', other: 'Other' };
/** 'venmo' → 'Venmo'. Unknown ids are capitalized rather than shown raw. */
export function methodName(id: string | null | undefined): string {
  if (!id) return '';
  return METHOD_NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
}
