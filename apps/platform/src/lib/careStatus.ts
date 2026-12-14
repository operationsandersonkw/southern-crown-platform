/** Barn Care status words, shared by Barn Care and Today (kept small so Today does not load Barn Care). */
import type { CareLine, CareVisit } from '@sce/domain';

const amountOf = (l: CareLine) => l.actualCents ?? l.estimateCents;

/** What the appointment needs next, in plain words. Shared with Today. */
export function careNextStep(v: CareVisit, today: string): { label: string; tone: 'neutral' | 'warn' | 'good' | 'accent' | 'bad' } {
  if (v.status === 'reconciled') return { label: 'Closed', tone: 'good' };
  if (!v.completedOn && v.status === 'planned') return v.date < today ? { label: 'Mark as done', tone: 'bad' } : v.date === today ? { label: 'Today', tone: 'accent' } : { label: 'Scheduled', tone: 'neutral' };
  if (v.lines.some((l) => l.actualCents == null && l.seen !== false)) return { label: 'Amounts to enter', tone: 'warn' };
  if (v.lines.some((l) => l.billTo === 'owner' && !l.chargeId && l.seen !== false && amountOf(l) > 0)) return { label: 'Owners to bill', tone: 'warn' };
  if (!(v.providerExpenseIds ?? []).length && v.lines.some((l) => amountOf(l) > 0)) return { label: 'Provider to pay', tone: 'warn' };
  return { label: 'Ready to close', tone: 'accent' };
}
