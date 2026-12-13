import { daysInMonth, parseMonth, type Day } from './dates';

/**
 * How Esther bills monthly board (Assignment B). Stored in settings/boarding.
 *  - timing: when board for a month is paid
 *      'during'  : during the month of service (due in that month)
 *      'advance' : in advance (due in the month before service)
 *      'after'   : after the month ends (due in the following month)
 *  - dueDay: 1–31, or 'last'. In shorter months a day that does not exist
 *    (for example the 31st in April) falls on that month's last day.
 * Each board run records the policy it used, so a later change never alters an
 * invoice that already exists.
 */
export type BoardTiming = 'during' | 'advance' | 'after';
export interface BoardingPolicy {
  timing: BoardTiming;
  dueDay: number | 'last';
  prorationEnabled: boolean;
  lateFeeEnabled: boolean;
  lateFeeCents: number;
  lateFeeGraceDays: number;
}

export const DEFAULT_BOARDING: BoardingPolicy = {
  timing: 'during', dueDay: 'last', prorationEnabled: true, lateFeeEnabled: false, lateFeeCents: 0, lateFeeGraceDays: 5,
};

function shiftMonth(month: string, by: number): string {
  const { y, m } = parseMonth(month);
  const i = y * 12 + (m - 1) + by;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}

/** The due date of board for service month `month` ('YYYY-MM') under `policy`. */
export function boardDueDate(month: string, policy: Pick<BoardingPolicy, 'timing' | 'dueDay'>): Day {
  const dueMonth = policy.timing === 'advance' ? shiftMonth(month, -1) : policy.timing === 'after' ? shiftMonth(month, 1) : month;
  const { y, m } = parseMonth(dueMonth);
  const dim = daysInMonth(y, m);
  const want = policy.dueDay === 'last' ? dim : Math.round(policy.dueDay);
  if (!(want >= 1 && want <= 31)) throw new Error('The due day must be between 1 and 31');
  return `${dueMonth}-${String(Math.min(want, dim)).padStart(2, '0')}`;
}

/**
 * Reads settings/boarding, accepting the earlier stored shape
 * ({ serviceMonth: 'current'|'upcoming', dueRule: 'lastDayOfMonth' }) so existing
 * barns keep working without a migration.
 */
export function normalizeBoarding(raw: Record<string, unknown> | undefined | null, legacyProration?: boolean): BoardingPolicy {
  const r = raw ?? {};
  const timing: BoardTiming = r.timing === 'advance' || r.timing === 'after' || r.timing === 'during' ? r.timing
    : r.serviceMonth === 'upcoming' ? 'advance' : 'during';
  const d = r.dueDay;
  const dueDay: number | 'last' = typeof d === 'number' && d >= 1 && d <= 31 ? Math.round(d) : 'last';
  const num = (v: unknown, dflt: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : dflt);
  return {
    timing, dueDay,
    prorationEnabled: typeof r.prorationEnabled === 'boolean' ? r.prorationEnabled : legacyProration ?? DEFAULT_BOARDING.prorationEnabled,
    lateFeeEnabled: r.lateFeeEnabled === true,
    lateFeeCents: num(r.lateFeeCents, 0),
    lateFeeGraceDays: num(r.lateFeeGraceDays, DEFAULT_BOARDING.lateFeeGraceDays),
  };
}

const ORD = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!); };

/** Plain-English summary, e.g. "Due on the 1st of the month before service". */
export function describeBoardingPolicy(p: Pick<BoardingPolicy, 'timing' | 'dueDay'>): string {
  const day = p.dueDay === 'last' ? 'the last day' : `the ${ORD(p.dueDay)}${p.dueDay > 28 ? ' (or the last day in shorter months)' : ''}`;
  const when = p.timing === 'advance' ? 'of the month before service' : p.timing === 'after' ? 'of the month after service' : 'of the month of service';
  return `Due on ${day} ${when}`;
}
export { ORD as ordinal };
