import { cents, Cents, divRoundHalfUp } from './money';
import { Day, parseDay, parseMonth, daysInMonth } from './dates';

/**
 * Board proration by actual calendar days (provisional default Q-B6, D38).
 * Billable days include the start and end dates, clipped to the month.
 * amount = round_half_up(monthlyRate × billableDays ÷ daysInMonth); a full month is the exact rate.
 */
export function prorateMonthly(
  monthlyRate: Cents,
  month: string,
  start: Day,
  end: Day | null,
): { days: number; daysInMonth: number; amount: Cents } {
  const { y, m } = parseMonth(month);
  const dim = daysInMonth(y, m);
  const first = `${month}-01`;
  const last = `${month}-${String(dim).padStart(2, '0')}`;
  const from = start > first ? start : first;
  const to = end && end < last ? end : last;
  if (from > to) return { days: 0, daysInMonth: dim, amount: cents(0) };
  const days = parseDay(to).day - parseDay(from).day + 1;
  if (days === dim) return { days, daysInMonth: dim, amount: monthlyRate };
  return { days, daysInMonth: dim, amount: cents(divRoundHalfUp(monthlyRate * days, dim)) };
}
