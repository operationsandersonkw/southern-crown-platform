import { methodName } from '../../format';
/** Cash receipts, allocations, credits applied and refunds (I3, P2, P3, P13). */
import type { Day } from '../../dates';
import { Doc, EngineError, PostingPlan } from '../plan';
import type { Allocation, CreditMemo, Invoice, Payment } from '../types';
import { builder, bumpAccount, bumpMonth, Ctx, mustAccount, outstanding, P, requireCents } from './common';

export interface AllocationInput { invoiceId: string; amountCents: number }

/** Suggest oldest-first allocation of an amount across open invoices (adjustable before saving). */
export function suggestAllocation(invoices: { id: string; data: Invoice }[], amountCents: number): AllocationInput[] {
  let left = amountCents;
  const out: AllocationInput[] = [];
  for (const inv of [...invoices].filter((i) => i.data.status === 'finalized' && outstanding(i.data) > 0)
    .sort((a, b) => (a.data.dueDate === b.data.dueDate ? (a.data.issueDate < b.data.issueDate ? -1 : 1) : a.data.dueDate < b.data.dueDate ? -1 : 1))) {
    if (left <= 0) break;
    const take = Math.min(left, outstanding(inv.data));
    out.push({ invoiceId: inv.id, amountCents: take });
    left -= take;
  }
  return out;
}

export interface PaymentInput { accountId: string; day: Day; amountCents: number; method: string; reference?: string; allocations: AllocationInput[] }

/** Record money actually received. Anything not allocated stays on the account as a credit (not income twice). */
export async function recordPayment(ctx: Ctx, input: PaymentInput): Promise<PostingPlan> {
  requireCents(input.amountCents, 'Payment amount', { min: 1 });
  if (!input.method) throw new EngineError('method-required', 'Choose a payment method');
  const b = builder(ctx, 'recordPayment');
  await mustAccount(b, input.accountId);
  const id = `pay_${ctx.commandId}`;
  const allocated = input.allocations.reduce((s, a) => s + a.amountCents, 0);
  if (allocated > input.amountCents) throw new EngineError('over-allocated', 'More was allocated than was received');
  b.create(P.payment(id), { accountId: input.accountId, date: input.day, type: 'receipt', amountCents: input.amountCents, method: input.method, reference: input.reference ?? '', unallocatedCents: input.amountCents - allocated } satisfies Payment);
  b.effects.cashInCents += input.amountCents;
  bumpMonth(b, input.day, { cashInCents: input.amountCents });
  bumpAccount(b, input.accountId, { unallocated: input.amountCents });
  b.line({ label: `Payment received · ${methodName(input.method)}`, amountCents: input.amountCents, kind: 'cash' });
  await allocate(b, { type: 'payment', id, accountId: input.accountId }, input.allocations, input.day);
  if (input.amountCents - allocated > 0) b.line({ label: 'Kept on the account as unallocated payment', amountCents: input.amountCents - allocated, kind: 'info' });
  return b.finish(`Payment ${(input.amountCents / 100).toFixed(2)} (${input.method})`);
}

async function allocate(b: ReturnType<typeof builder>, from: { type: 'payment' | 'creditMemo'; id: string; accountId: string }, allocations: AllocationInput[], day: Day, idPrefix: string = from.id): Promise<void> {
  const seen = new Set<string>();
  allocations.forEach((a, i) => requireCents(a.amountCents, `Allocation ${i + 1}`, { min: 1 }));
  let i = 0;
  for (const a of allocations) {
    if (seen.has(a.invoiceId)) throw new EngineError('duplicate', 'An invoice appears twice');
    seen.add(a.invoiceId);
    const inv = await b.must<Invoice>(P.invoice(a.invoiceId), 'The invoice');
    if (inv.data.accountId !== from.accountId) throw new EngineError('wrong-account', 'That invoice belongs to another account');
    if (inv.data.status !== 'finalized') throw new EngineError('not-finalized', 'Payments can only be applied to finalized invoices');
    if (a.amountCents > outstanding(inv.data)) throw new EngineError('over-invoice', `Only ${(outstanding(inv.data) / 100).toFixed(2)} is outstanding on ${inv.data.number}`);
    const allocId = `${idPrefix}_a${i++}`;
    b.create(P.alloc(allocId), { fromType: from.type, fromId: from.id, invoiceId: inv.id, accountId: from.accountId, amountCents: a.amountCents, date: day } satisfies Allocation);
    if (from.type === 'payment') {
      b.update(inv, { paidCents: inv.data.paidCents + a.amountCents });
      bumpAccount(b, from.accountId, { receivable: -a.amountCents, unallocated: -a.amountCents });
    } else {
      b.update(inv, { creditedCents: inv.data.creditedCents + a.amountCents });
      bumpAccount(b, from.accountId, { receivable: -a.amountCents, unapplied: -a.amountCents });
    }
    b.line({ label: `Apply to ${inv.data.number}`, amountCents: a.amountCents, kind: from.type === 'payment' ? 'cash' : 'noncash' });
  }
}

/** Apply an unallocated payment or an unapplied credit memo to invoices. Reallocation is never new income. */
export async function applyAccountCredit(ctx: Ctx, input: { fromType: 'payment' | 'creditMemo'; fromId: string; day: Day; allocations: AllocationInput[] }): Promise<PostingPlan> {
  const b = builder(ctx, 'applyAccountCredit');
  const total = input.allocations.reduce((s, a) => s + a.amountCents, 0);
  if (input.fromType === 'payment') {
    const pay = await b.must<Payment>(P.payment(input.fromId), 'The payment');
    if (pay.data.type !== 'receipt') throw new EngineError('not-receipt', 'Only a receipt can be applied');
    if (total > pay.data.unallocatedCents) throw new EngineError('insufficient', `Only ${(pay.data.unallocatedCents / 100).toFixed(2)} of this payment is unallocated`);
    b.update(pay, { unallocatedCents: pay.data.unallocatedCents - total });
    await allocate(b, { type: 'payment', id: pay.id, accountId: pay.data.accountId }, input.allocations, input.day, `${pay.id}_${ctx.commandId}`);
  } else {
    const memo = await b.must<CreditMemo>(P.memo(input.fromId), 'The credit');
    if (total > memo.data.unappliedCents) throw new EngineError('insufficient', `Only ${(memo.data.unappliedCents / 100).toFixed(2)} of this credit is unapplied`);
    b.update(memo, { unappliedCents: memo.data.unappliedCents - total });
    await allocate(b, { type: 'creditMemo', id: memo.id, accountId: memo.data.accountId }, input.allocations, input.day, `${memo.id}_${ctx.commandId}`);
  }
  return b.finish(`Applied account credit ${(total / 100).toFixed(2)}`);
}

/** Take an allocation back off an invoice; the money returns to the payment or credit (e.g. to reallocate or refund). */
export async function reverseAllocation(ctx: Ctx, input: { allocationId: string; reason: string }): Promise<PostingPlan> {
  if (!input.reason?.trim()) throw new EngineError('reason-required', 'Please give a reason');
  const b = builder(ctx, 'reverseAllocation');
  const al = await b.must<Allocation>(P.alloc(input.allocationId), 'The allocation');
  if (al.data.amountCents <= 0 || al.data.reversalOf) throw new EngineError('not-reversible', 'This entry is itself a reversal');
  const rev = await b.get(P.alloc(`${input.allocationId}_x`));
  if (rev) throw new EngineError('already-reversed', 'This allocation was already reversed');
  const inv = await b.must<Invoice>(P.invoice(al.data.invoiceId), 'The invoice');
  const amt = al.data.amountCents;
  b.create(P.alloc(`${input.allocationId}_x`), { ...al.data, amountCents: -amt, date: ctx.today, reversalOf: input.allocationId, reason: input.reason });
  if (al.data.fromType === 'payment') {
    const pay = await b.must<Payment>(P.payment(al.data.fromId), 'The payment');
    b.update(pay, { unallocatedCents: pay.data.unallocatedCents + amt });
    b.update(inv, { paidCents: inv.data.paidCents - amt });
    bumpAccount(b, al.data.accountId, { receivable: amt, unallocated: amt });
  } else {
    const memo = await b.must<CreditMemo>(P.memo(al.data.fromId), 'The credit');
    b.update(memo, { unappliedCents: memo.data.unappliedCents + amt });
    b.update(inv, { creditedCents: inv.data.creditedCents - amt });
    bumpAccount(b, al.data.accountId, { receivable: amt, unapplied: amt });
  }
  b.line({ label: `Remove ${(amt / 100).toFixed(2)} from ${inv.data.number}; it returns to the account`, amountCents: -amt, kind: 'info' });
  return b.finish(`Reversed allocation on ${inv.data.number}: ${input.reason}`);
}

/** Refund unallocated money from a receipt. Cash out; linked to the original payment (I3). */
export async function refundPayment(ctx: Ctx, input: { paymentId: string; amountCents: number; day: Day; method: string; reason: string }): Promise<PostingPlan> {
  requireCents(input.amountCents, 'Refund amount', { min: 1 });
  if (!input.reason?.trim()) throw new EngineError('reason-required', 'Please give a reason');
  const b = builder(ctx, 'refundPayment');
  const pay = await b.must<Payment>(P.payment(input.paymentId), 'The payment');
  if (pay.data.type !== 'receipt') throw new EngineError('not-receipt', 'Only a receipt can be refunded');
  if (input.amountCents > pay.data.unallocatedCents) throw new EngineError('allocated', 'Only unallocated money can be refunded. Take the payment off the invoice first.');
  b.update(pay, { unallocatedCents: pay.data.unallocatedCents - input.amountCents });
  b.create(P.payment(`ref_${ctx.commandId}`), { accountId: pay.data.accountId, date: input.day, type: 'refund', amountCents: input.amountCents, method: input.method, reference: input.reason, unallocatedCents: 0, refundOf: pay.id } satisfies Payment);
  b.effects.cashOutCents += input.amountCents;
  bumpMonth(b, input.day, { refundsCents: input.amountCents });
  bumpAccount(b, pay.data.accountId, { unallocated: -input.amountCents });
  b.line({ label: `Refund · ${methodName(input.method)}`, amountCents: -input.amountCents, kind: 'cash' });
  return b.finish(`Refund ${(input.amountCents / 100).toFixed(2)}: ${input.reason}`);
}

export type { Doc };
