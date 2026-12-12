/**
 * Read-side calculations from source records (P1–P3, P13). These are the
 * authority; the summary caches are checked against them by "Verify balances".
 */
import type { Day } from '../dates';
import type { Allocation, BoardCredit, Charge, CreditLot, CreditMemo, Invoice, Payment } from './types';

export interface AccountPosition {
  chargesCents: number;            // all non-void charges ever posted (net of credit lines)
  settledByCashCents: number;      // payments applied to invoices
  settledByCreditCents: number;    // credit memos applied to invoices (noncash)
  receivableCents: number;         // charges − settlements
  unallocatedPaymentCents: number; // money received but not yet applied
  unappliedCreditCents: number;    // credit memos not yet applied
  balanceDueCents: number;         // receivable − unallocated − unapplied (negative = client is in credit)
  lessonCredits: number;
  tradeCredits: number;
  horseUseCents: number;
}

export function accountPosition(accountId: string, r: { charges: Charge[]; allocations: Allocation[]; payments: Payment[]; memos: CreditMemo[]; lots: CreditLot[]; boardCredits: BoardCredit[] }): AccountPosition {
  const mine = <T extends { accountId: string }>(xs: T[]) => xs.filter((x) => x.accountId === accountId);
  const chargesCents = mine(r.charges).filter((c) => c.status !== 'void').reduce((s, c) => s + c.amountCents, 0);
  const allocs = mine(r.allocations);
  const settledByCashCents = allocs.filter((a) => a.fromType === 'payment').reduce((s, a) => s + a.amountCents, 0);
  const settledByCreditCents = allocs.filter((a) => a.fromType === 'creditMemo').reduce((s, a) => s + a.amountCents, 0);
  const receivableCents = chargesCents - settledByCashCents - settledByCreditCents;
  const unallocatedPaymentCents = mine(r.payments).filter((p) => p.type === 'receipt').reduce((s, p) => s + p.unallocatedCents, 0);
  const unappliedCreditCents = mine(r.memos).reduce((s, m) => s + m.unappliedCents, 0);
  const lots = mine(r.lots);
  return {
    chargesCents, settledByCashCents, settledByCreditCents, receivableCents, unallocatedPaymentCents, unappliedCreditCents,
    balanceDueCents: receivableCents - unallocatedPaymentCents - unappliedCreditCents,
    lessonCredits: lots.filter((l) => l.kind !== 'trade').reduce((s, l) => s + l.remainingUnits, 0),
    tradeCredits: lots.filter((l) => l.kind === 'trade').reduce((s, l) => s + l.remainingUnits, 0),
    horseUseCents: mine(r.boardCredits).reduce((s, e) => s + e.amountCents, 0),
  };
}

export interface CashSummary { receivedCents: number; refundedCents: number; netCashInCents: number; expensesCents: number; netCashCents: number }

/** Cash only (P3). Invoices, credits, redemptions and allocations never count. */
export function cashSummary(r: { payments: Payment[]; expenses: { datePaid: Day; amountCents: number }[] }, from: Day, to: Day): CashSummary {
  const inRange = (d: Day) => d >= from && d <= to;
  const receivedCents = r.payments.filter((p) => p.type === 'receipt' && inRange(p.date)).reduce((s, p) => s + p.amountCents, 0);
  const refundedCents = r.payments.filter((p) => p.type === 'refund' && inRange(p.date)).reduce((s, p) => s + p.amountCents, 0);
  const expensesCents = r.expenses.filter((e) => inRange(e.datePaid)).reduce((s, e) => s + e.amountCents, 0);
  return { receivedCents, refundedCents, netCashInCents: receivedCents - refundedCents, expensesCents, netCashCents: receivedCents - refundedCents - expensesCents };
}

/** Charges by category in a date range, excluding opening balances from revenue (P8). */
export function chargesByCategory(charges: Charge[], from: Day, to: Day): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of charges) {
    if (c.status === 'void' || c.category === 'opening' || c.date < from || c.date > to) continue;
    out[c.category] = (out[c.category] ?? 0) + c.amountCents;
  }
  return out;
}

export function invoiceTotals(inv: Invoice): { charges: number; credits: number; total: number; paid: number; credited: number; outstanding: number } {
  const lines = inv.lines ?? [];
  const charges = lines.filter((l) => l.amountCents > 0).reduce((s, l) => s + l.amountCents, 0);
  const credits = lines.filter((l) => l.amountCents < 0).reduce((s, l) => s + l.amountCents, 0);
  return { charges, credits, total: inv.totalCents, paid: inv.paidCents, credited: inv.creditedCents, outstanding: inv.totalCents - inv.paidCents - inv.creditedCents };
}

export interface StatementEntry { date: Day; kind: 'charge' | 'payment' | 'refund' | 'credit'; description: string; amountCents: number; balanceCents: number; ref: string }
export interface Statement { from: Day; to: Day; openingCents: number; chargesCents: number; paymentsCents: number; refundsCents: number; creditsCents: number; closingCents: number; entries: StatementEntry[] }

/**
 * Account statement for a date range (§19): opening balance, every charge, payment,
 * refund and credit in the range with a running balance, and the closing balance.
 * Uses the same identity as accountPosition: balance = charges − receipts + refunds − credit memos,
 * so a statement through today always ends at the account's balance due.
 * Charges that were removed (void) never were owed and do not appear.
 */
export function accountStatement(accountId: string, from: Day, to: Day, r: { charges: (Charge & { id?: string })[]; payments: (Payment & { id?: string })[]; memos: (CreditMemo & { id?: string })[] }): Statement {
  const all: Omit<StatementEntry, 'balanceCents'>[] = [];
  for (const c of r.charges) if (c.accountId === accountId && c.status !== 'void') all.push({ date: c.date, kind: 'charge', description: c.category === 'opening' ? `Opening balance${c.description ? `: ${c.description}` : ''}` : c.description, amountCents: c.amountCents, ref: c.id ?? '' });
  for (const p of r.payments) if (p.accountId === accountId) all.push(p.type === 'receipt'
    ? { date: p.date, kind: 'payment', description: `Payment received (${p.method}${p.reference ? `, ${p.reference}` : ''})`, amountCents: -p.amountCents, ref: p.id ?? '' }
    : { date: p.date, kind: 'refund', description: `Refund (${p.method}${p.reference ? `: ${p.reference}` : ''})`, amountCents: p.amountCents, ref: p.id ?? '' });
  for (const m of r.memos) if (m.accountId === accountId) all.push({ date: m.date, kind: 'credit', description: `Credit: ${m.note || m.reason}`, amountCents: -m.amountCents, ref: m.id ?? '' });
  const order = { charge: 0, credit: 1, payment: 2, refund: 3 } as const;
  all.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || a.ref.localeCompare(b.ref));
  const openingCents = all.filter((e) => e.date < from).reduce((s, e) => s + e.amountCents, 0);
  let bal = openingCents;
  const entries = all.filter((e) => e.date >= from && e.date <= to).map((e) => ({ ...e, balanceCents: (bal += e.amountCents) }));
  const sum = (k: StatementEntry['kind']) => entries.filter((e) => e.kind === k).reduce((s, e) => s + e.amountCents, 0);
  return { from, to, openingCents, chargesCents: sum('charge'), paymentsCents: 0 - sum('payment'), refundsCents: sum('refund'), creditsCents: 0 - sum('credit'), closingCents: bal, entries };
}
