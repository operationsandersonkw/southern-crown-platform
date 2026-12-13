import type { Day } from '../../dates';
import { monthKey } from '../../dates';
import { normalizeBoarding, type BoardingPolicy } from '../../boardingPolicy';
import { Doc, EngineError, PlanBuilder, Reader } from '../plan';
import { DEFAULT_FINANCE, type Charge, type CreditMemo, type FinanceSettings, type Invoice, type Payment } from '../types';

/** Who is acting, on which business day, under which command id (a UUID from the device). */
export interface Ctx { reader: Reader; commandId: string; actorUid: string; today: Day }

export function builder(ctx: Ctx, type: string): PlanBuilder {
  return new PlanBuilder(ctx.reader, ctx.commandId, type, ctx.actorUid, ctx.today);
}

/**
 * One place for each setting (Assignment B): invoice numbering and due days live in
 * settings/invoicing, board billing policy and proration in settings/boarding, and
 * horse-use credit in settings/finance. Older barns stored copies in settings/finance;
 * those are read only when the new home has no value.
 */
export async function financeSettings(b: PlanBuilder): Promise<FinanceSettings & { boarding: BoardingPolicy }> {
  const fin = (await b.get<Record<string, unknown>>('settings/finance'))?.data ?? {};
  const inv = (await b.get<Record<string, unknown>>('settings/invoicing'))?.data ?? {};
  const brd = (await b.get<Record<string, unknown>>('settings/boarding'))?.data;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 365 ? v : undefined);
  const boarding = normalizeBoarding(brd, typeof fin.prorationEnabled === 'boolean' ? fin.prorationEnabled : undefined);
  return {
    horseUseEnabled: typeof fin.horseUseEnabled === 'boolean' ? fin.horseUseEnabled : DEFAULT_FINANCE.horseUseEnabled,
    horseUseCentsPerLesson: typeof fin.horseUseCentsPerLesson === 'number' ? fin.horseUseCentsPerLesson : DEFAULT_FINANCE.horseUseCentsPerLesson,
    invoicePrefix: str(inv.prefix) ?? str(fin.invoicePrefix) ?? DEFAULT_FINANCE.invoicePrefix,
    invoiceDueDays: int(inv.dueDays) ?? int(fin.invoiceDueDays) ?? DEFAULT_FINANCE.invoiceDueDays,
    prorationEnabled: boarding.prorationEnabled,
    boarding,
  };
}

export const P = {
  account: (id: string) => `accounts/${id}`,
  lesson: (id: string) => `lessons/${id}`,
  horse: (id: string) => `horses/${id}`,
  charge: (id: string) => `charges/${id}`,
  invoice: (id: string) => `invoices/${id}`,
  payment: (id: string) => `payments/${id}`,
  memo: (id: string) => `creditMemos/${id}`,
  alloc: (id: string) => `allocations/${id}`,
  lot: (id: string) => `creditLots/${id}`,
  use: (id: string) => `creditUses/${id}`,
  boardCredit: (id: string) => `boardCredits/${id}`,
  rate: (id: string) => `catalogRates/${id}`,
  summary: (accountId: string) => `accountSummaries/${accountId}`,
  month: (day: Day) => `monthSummaries/${monthKey(day)}`,
};

export function requireCents(v: number, what: string, opts: { min?: number; allowNegative?: boolean } = {}): void {
  if (!Number.isInteger(v)) throw new EngineError('bad-amount', `${what} must be a whole number of cents`);
  if (!opts.allowNegative && v < (opts.min ?? 0)) throw new EngineError('bad-amount', `${what} cannot be less than ${(opts.min ?? 0) / 100}`);
  if (Math.abs(v) >= 100_000_000) throw new EngineError('bad-amount', `${what} is too large`);
}

export async function mustAccount(b: PlanBuilder, accountId: string): Promise<Doc<{ name: string; status: string }>> {
  return b.must(P.account(accountId), 'The client account');
}

/** Outstanding on an invoice after cash and noncash settlements. */
export function outstanding(inv: Invoice): number {
  return inv.totalCents - inv.paidCents - inv.creditedCents;
}

/** Ledger cache updates (recomputable via "Verify balances"). */
export function bumpAccount(b: PlanBuilder, accountId: string, d: { receivable?: number; unallocated?: number; unapplied?: number; lessonCredits?: number; boardCredit?: number }): void {
  b.bump(P.summary(accountId), {
    receivableCents: d.receivable ?? 0,
    unallocatedCents: d.unallocated ?? 0,
    unappliedCreditCents: d.unapplied ?? 0,
    lessonCredits: d.lessonCredits ?? 0,
    boardCreditCents: d.boardCredit ?? 0,
  });
  b.effects.receivableCents += d.receivable ?? 0;
  b.effects.lessonCredits += d.lessonCredits ?? 0;
  b.effects.horseUseCents += d.boardCredit ?? 0;
}

export function bumpMonth(b: PlanBuilder, day: Day, d: Record<string, number>): void {
  b.bump(P.month(day), d);
}

/** Create a charge (status open) and account for it. */
export function postCharge(b: PlanBuilder, id: string, c: Omit<Charge, 'status' | 'invoiceId'>): void {
  requireCents(c.amountCents, 'Charge amount', { allowNegative: true });
  b.create(P.charge(id), { ...c, status: 'open', invoiceId: null });
  bumpAccount(b, c.accountId, { receivable: c.amountCents });
  bumpMonth(b, c.date, { [`charges_${c.category}`]: c.amountCents });
  b.line({ label: c.description, amountCents: c.amountCents, kind: 'charge' });
}

/**
 * Remove a charge's financial effect, whatever stage it is at:
 *  - open: void it
 *  - on a draft invoice: void it and take it off the draft
 *  - on a finalized invoice: the invoice is never edited; a credit memo for the
 *    amount is applied to that invoice up to its outstanding, any remainder
 *    stays on the account as unapplied credit (D34, L5, P6).
 */
export async function neutralizeCharge(b: PlanBuilder, chargeDoc: Doc<Charge>, reason: CreditMemo['reason'], note: string, memoKey: string): Promise<'voided' | 'credited'> {
  const c = chargeDoc.data;
  if (c.status === 'void') throw new EngineError('already-void', 'That charge was already removed');
  if (c.status === 'open') {
    b.update(chargeDoc, { status: 'void', voidedByCommand: b.commandId });
    bumpAccount(b, c.accountId, { receivable: -c.amountCents });
    bumpMonth(b, c.date, { [`charges_${c.category}`]: -c.amountCents });
    b.line({ label: `Remove: ${c.description}`, amountCents: -c.amountCents, kind: 'charge' });
    return 'voided';
  }
  const inv = await b.must<Invoice>(P.invoice(c.invoiceId!), 'The invoice');
  if (inv.data.status === 'draft') {
    b.update(chargeDoc, { status: 'void', voidedByCommand: b.commandId });
    b.update(inv, { chargeIds: inv.data.chargeIds.filter((x) => x !== chargeDoc.id), totalCents: inv.data.totalCents - c.amountCents });
    bumpAccount(b, c.accountId, { receivable: -c.amountCents });
    bumpMonth(b, c.date, { [`charges_${c.category}`]: -c.amountCents });
    b.line({ label: `Remove from draft invoice: ${c.description}`, amountCents: -c.amountCents, kind: 'charge' });
    return 'voided';
  }
  if (inv.data.status === 'void') throw new EngineError('invoice-void', 'That charge is on a voided invoice; reissue it first');
  if (c.amountCents <= 0) throw new EngineError('credit-line', 'Credit lines on a finalized invoice are corrected with a new charge');
  issueMemoToInvoice(b, memoKey, c.accountId, c.amountCents, reason, note, inv, [chargeDoc.id]);
  return 'credited';
}

/** Create a credit memo and apply as much as fits to one finalized invoice. */
export function issueMemoToInvoice(b: PlanBuilder, memoId: string, accountId: string, amount: number, reason: CreditMemo['reason'], note: string, inv: Doc<Invoice>, refs: string[], chargeBase?: string): void {
  const apply = Math.max(0, Math.min(amount, outstanding(inv.data)));
  b.create(P.memo(memoId), { accountId, date: b.day, amountCents: amount, unappliedCents: amount - apply, reason, note, refs, chargeBase: chargeBase ?? null } satisfies CreditMemo & { chargeBase: string | null });
  bumpAccount(b, accountId, { unapplied: amount - apply });
  b.effects.noncashCents += amount;
  b.line({ label: `Credit memo (${note})`, amountCents: -amount, kind: 'noncash' });
  if (apply > 0) {
    b.create(P.alloc(`${memoId}_a0`), { fromType: 'creditMemo', fromId: memoId, invoiceId: inv.id, accountId, amountCents: apply, date: b.day });
    b.update(inv, { creditedCents: inv.data.creditedCents + apply });
    bumpAccount(b, accountId, { receivable: -apply });
    b.line({ label: `Applied to invoice ${inv.data.number}`, amountCents: -apply, kind: 'noncash' });
  }
  if (amount - apply > 0) b.line({ label: 'Left on the account as credit', amountCents: amount - apply, kind: 'info' });
}

/** Find the next free deterministic id: base_r0, base_r1, ... (D33). */
export async function nextRevisionId(b: PlanBuilder, collection: string, base: string, startAt = 0): Promise<string> {
  for (let n = startAt; n < 100; n++) {
    const id = `${base}_r${n}`;
    if (!(await b.get(`${collection}/${id}`))) return id;
  }
  throw new EngineError('too-many-revisions', 'Too many corrections on one record');
}

export type { Payment };
