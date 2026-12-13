/**
 * The authoritative money figures (R2-3). Every screen, report and export that shows one of these
 * figures calls this one function, so the same figure is the same amount everywhere.
 *
 *   Not invoiced yet   charges not on any invoice (status open)
 *   Draft invoices     invoices being prepared; NOT owed yet and never counted as unpaid
 *   Unpaid invoices    finalized invoices: total − payments − credits applied (what the client owes now)
 *   Overdue            the part of Unpaid invoices past its due date
 *   Client credit      money received or credit given that is not yet applied to an invoice
 *
 * Identity (checked by tests): ledger balance = not invoiced + drafts + unpaid − client credit.
 */
import type { Day } from '../dates';
import type { Charge, Invoice } from './types';

export interface MoneyPosition {
  unbilledCents: number; unbilledCount: number;
  draftCents: number; draftCount: number;
  unpaidCents: number; unpaidCount: number;
  overdueCents: number; overdueCount: number;
  creditCents: number;
}
export interface MoneyInputs {
  charges: Pick<Charge, 'accountId' | 'status' | 'amountCents'>[];
  invoices: Pick<Invoice, 'accountId' | 'status' | 'totalCents' | 'paidCents' | 'creditedCents' | 'dueDate'>[];
  /** Account summaries (unallocated payments and unapplied credit memos), keyed by account id. */
  credits?: { id: string; unallocatedCents?: number; unappliedCreditCents?: number }[];
}

const empty = (): MoneyPosition => ({ unbilledCents: 0, unbilledCount: 0, draftCents: 0, draftCount: 0, unpaidCents: 0, unpaidCount: 0, overdueCents: 0, overdueCount: 0, creditCents: 0 });

export function invoiceBalance(i: Pick<Invoice, 'status' | 'totalCents' | 'paidCents' | 'creditedCents'>): number {
  return i.status === 'finalized' ? i.totalCents - i.paidCents - i.creditedCents : 0;
}

export function moneyPositions(r: MoneyInputs, today: Day): { total: MoneyPosition; byAccount: Record<string, MoneyPosition> } {
  const byAccount: Record<string, MoneyPosition> = {};
  const total = empty();
  const of = (id: string) => (byAccount[id] ??= empty());
  const add = (id: string, k: keyof MoneyPosition, v: number) => { of(id)[k] += v; total[k] += v; };
  for (const c of r.charges) if (c.status === 'open') { add(c.accountId, 'unbilledCents', c.amountCents); add(c.accountId, 'unbilledCount', 1); }
  for (const i of r.invoices) {
    if (i.status === 'draft') { add(i.accountId, 'draftCents', i.totalCents); add(i.accountId, 'draftCount', 1); continue; }
    const bal = invoiceBalance(i);
    if (bal <= 0) continue;
    add(i.accountId, 'unpaidCents', bal); add(i.accountId, 'unpaidCount', 1);
    if (i.dueDate < today) { add(i.accountId, 'overdueCents', bal); add(i.accountId, 'overdueCount', 1); }
  }
  for (const s of r.credits ?? []) {
    const c = (s.unallocatedCents ?? 0) + (s.unappliedCreditCents ?? 0);
    if (c) add(s.id, 'creditCents', c);
  }
  return { total, byAccount };
}

export function moneyPosition(r: MoneyInputs, today: Day, accountId?: string): MoneyPosition {
  const { total, byAccount } = moneyPositions(r, today);
  return accountId ? byAccount[accountId] ?? empty() : total;
}
