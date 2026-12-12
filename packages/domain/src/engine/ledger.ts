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
