/** Invoices (I1, I2, P6): drafts are editable; finalized invoices are immutable snapshots. */
import type { Day } from '../../dates';
import { formatDay } from '../../format';
import { Doc, EngineError, PlanBuilder, PostingPlan } from '../plan';
import type { Charge, CreditLot, Invoice, InvoiceLine } from '../types';
import { builder, Ctx, financeSettings, mustAccount, outstanding, P, postCharge, requireCents } from './common';
import { correctChargeAmount } from './corrections';
import { flagAppliedHorseUse } from './board';

export type InvoiceStatus = 'draft' | 'void' | 'paid' | 'partial' | 'overdue' | 'unpaid';

/** Derived payment status (I2). T8: $300 against $750 → partial with $450 outstanding. */
export function invoiceStatus(inv: Invoice, today: Day): InvoiceStatus {
  if (inv.status === 'draft' || inv.status === 'void') return inv.status;
  const due = outstanding(inv);
  if (due <= 0) return 'paid';
  if (today > inv.dueDate) return 'overdue';
  return inv.paidCents + inv.creditedCents > 0 ? 'partial' : 'unpaid';
}

export async function attachCharges(b: PlanBuilder, accountId: string, chargeIds: string[], invoiceId: string): Promise<number> {
  let total = 0;
  for (const id of chargeIds) {
    const ch = await b.must<Charge>(P.charge(id), 'A charge');
    if (ch.data.accountId !== accountId) throw new EngineError('wrong-account', 'All charges on an invoice must belong to the same account');
    if (ch.data.status !== 'open') throw new EngineError('not-open', `“${ch.data.description}” is already invoiced or removed`);
    b.update(ch, { status: 'invoiced', invoiceId });
    total += ch.data.amountCents;
  }
  return total;
}

export interface DraftInvoiceInput { accountId: string; chargeIds: string[]; issueDate: Day; dueDate?: Day; kind?: Invoice['kind']; servicePeriod?: { from: Day; to: Day } | null }

export async function createDraftInvoice(ctx: Ctx, input: DraftInvoiceInput): Promise<PostingPlan> {
  if (!input.chargeIds.length) throw new EngineError('empty', 'Choose at least one charge');
  if (new Set(input.chargeIds).size !== input.chargeIds.length) throw new EngineError('duplicate', 'A charge was selected twice');
  const b = builder(ctx, 'createDraftInvoice');
  await mustAccount(b, input.accountId);
  const s = await financeSettings(b);
  const id = `inv_${ctx.commandId}`;
  b.create(P.invoice(id), { accountId: input.accountId, status: 'draft', kind: input.kind ?? 'standard', chargeIds: input.chargeIds, totalCents: 0, issueDate: input.issueDate, dueDate: input.dueDate ?? addDays(input.issueDate, s.invoiceDueDays), servicePeriod: input.servicePeriod ?? null, paidCents: 0, creditedCents: 0 } satisfies Invoice);
  const total = await attachCharges(b, input.accountId, input.chargeIds, id);
  b.update({ path: P.invoice(id), id, data: {}, rev: 0 }, { totalCents: total });
  b.line({ label: `Draft invoice total`, amountCents: total, kind: 'info' });
  b.line({ label: 'Drafts do not change what the client owes; the charges already do.', kind: 'info' });
  return b.finish(`Draft invoice for ${input.chargeIds.length} charge(s)`);
}

/** Add or remove charges on a draft. */
export async function editDraftInvoice(ctx: Ctx, input: { invoiceId: string; add?: string[]; remove?: string[] }): Promise<PostingPlan> {
  const b = builder(ctx, 'editDraftInvoice');
  const inv = await b.must<Invoice>(P.invoice(input.invoiceId), 'The invoice');
  if (inv.data.status !== 'draft') throw new EngineError('not-draft', 'Only draft invoices can be edited. Finalized invoices are corrected by void and reissue or a credit memo.');
  let ids = [...inv.data.chargeIds];
  let total = inv.data.totalCents;
  for (const id of input.remove ?? []) {
    if (!ids.includes(id)) continue;
    const ch = await b.must<Charge>(P.charge(id), 'A charge');
    b.update(ch, { status: 'open', invoiceId: null });
    ids = ids.filter((x) => x !== id);
    total -= ch.data.amountCents;
  }
  const add = (input.add ?? []).filter((x) => !ids.includes(x));
  total += await attachCharges(b, inv.data.accountId, add, inv.id);
  ids.push(...add);
  b.update(inv, { chargeIds: ids, totalCents: total });
  return b.finish(`Edited draft invoice`);
}

/** Discard a draft: its charges return to open, nothing is lost. */
export async function discardDraftInvoice(ctx: Ctx, input: { invoiceId: string }): Promise<PostingPlan> {
  const b = builder(ctx, 'discardDraftInvoice');
  const inv = await b.must<Invoice>(P.invoice(input.invoiceId), 'The invoice');
  if (inv.data.status !== 'draft') throw new EngineError('not-draft', 'Only a draft can be discarded');
  for (const id of inv.data.chargeIds) {
    const ch = await b.must<Charge>(P.charge(id), 'A charge');
    if (ch.data.status === 'invoiced') b.update(ch, { status: 'open', invoiceId: null });
  }
  b.update(inv, { status: 'void', voidReason: 'Draft discarded', chargeIds: [], totalCents: 0 });
  return b.finish('Discarded draft invoice');
}

/** Lines that come from a lesson or package are corrected there, not on the invoice. */
const FROM_ELSEWHERE = new Set(['lesson', 'package', 'horseUseCredit', 'opening', 'care']);
export const changeableOnDraft = (sourceType: string): boolean => !FROM_ELSEWHERE.has(sourceType);

/**
 * Add a new charge straight onto a draft (R2-10). It is an ordinary charge: taking it off the draft
 * later leaves it waiting to be invoiced, and discarding it needs removeCharge, like any other.
 */
export async function addChargeToDraft(ctx: Ctx, input: { invoiceId: string; description: string; category: string; qty: number; unitCents: number; day: Day }): Promise<PostingPlan> {
  if (!input.description?.trim()) throw new EngineError('description-required', 'Describe the charge');
  if (!Number.isInteger(input.qty) || input.qty < 1) throw new EngineError('bad-qty', 'Quantity must be a whole number');
  requireCents(input.unitCents, 'Price', { min: 1 });
  const b = builder(ctx, 'addChargeToDraft');
  const inv = await b.must<Invoice>(P.invoice(input.invoiceId), 'The invoice');
  if (inv.data.status !== 'draft') throw new EngineError('not-draft', 'Charges can only be added to a draft. Finalized invoices stay as they were sent.');
  const id = `custom_${ctx.commandId}_r0`;
  const amount = input.qty * input.unitCents;
  postCharge(b, id, { accountId: inv.data.accountId, riderId: null, horseId: null, date: input.day, servicePeriod: null, category: input.category || 'other', description: input.description.trim(), qty: input.qty, unitCents: input.unitCents, amountCents: amount, sourceType: 'custom', sourceId: inv.id });
  await attachCharges(b, inv.data.accountId, [id], inv.id);
  b.update(inv, { chargeIds: [...inv.data.chargeIds, id], totalCents: inv.data.totalCents + amount });
  b.line({ label: 'Added to the draft invoice', kind: 'info' });
  return b.finish(`Added “${input.description.trim()}” to a draft invoice`);
}

/** Change the amount of a line on a draft. The old charge is removed and a corrected one takes its place on the same draft. */
export async function changeDraftLine(ctx: Ctx, input: { invoiceId: string; chargeId: string; newAmountCents: number; reason: string }): Promise<PostingPlan> {
  if (!input.reason?.trim()) throw new EngineError('reason-required', 'Please give a reason');
  requireCents(input.newAmountCents, 'New amount', { min: 1 });
  const b = builder(ctx, 'changeDraftLine');
  const inv = await b.must<Invoice>(P.invoice(input.invoiceId), 'The invoice');
  if (inv.data.status !== 'draft') throw new EngineError('not-draft', 'Only lines on a draft can be changed. Finalized invoices are corrected with a credit or a new charge.');
  if (!inv.data.chargeIds.includes(input.chargeId)) throw new EngineError('not-on-invoice', 'That line is not on this draft');
  const ch = await b.must<Charge>(P.charge(input.chargeId), 'The line');
  if (ch.data.sourceType === 'care') throw new EngineError('use-specific', 'This line comes from a Barn Care visit. Enter the actual amount on the visit, or take it off this invoice.');
  if (FROM_ELSEWHERE.has(ch.data.sourceType)) throw new EngineError('use-specific', 'This line comes from a lesson or package. Change it there, or take it off this invoice.');
  const board = ch.data.sourceType === 'board' || ch.data.sourceType === 'boardAddOn';
  const { base } = await correctChargeAmount(b, ctx, ch, input.newAmountCents, input.reason.trim(), board ? 'Board adjustment' : 'Adjustment');
  if (board) await flagAppliedHorseUse(b, ch.data, base, input.newAmountCents);
  return b.finish(`Changed a draft line: ${input.reason.trim()}`);
}

/**
 * Record that a finalized invoice was sent to the client, and on which day (R2-10). Downloading or
 * sharing a PDF does not count: Esther says when it went out. `day: null` undoes a mistake.
 * Amounts are untouched.
 */
export async function markInvoiceSent(ctx: Ctx, input: { invoiceId: string; day: Day | null }): Promise<PostingPlan> {
  const b = builder(ctx, 'markInvoiceSent');
  const inv = await b.must<Invoice>(P.invoice(input.invoiceId), 'The invoice');
  if (inv.data.status !== 'finalized') throw new EngineError('not-finalized', 'Only a finalized invoice can be sent');
  if (input.day && !/^\d{4}-\d{2}-\d{2}$/.test(input.day)) throw new EngineError('bad-date', 'Choose a date');
  if (input.day && input.day < inv.data.issueDate) throw new EngineError('bad-date', 'An invoice cannot be sent before its date');
  if (input.day && input.day > ctx.today) throw new EngineError('bad-date', 'The sent date cannot be in the future');
  b.update(inv, { sentOn: input.day });
  b.line({ label: input.day ? `Marked as sent on ${formatDay(input.day, 'long')}` : 'Marked as not sent', kind: 'info' });
  return b.finish(input.day ? `Marked ${inv.data.number} as sent` : `Marked ${inv.data.number} as not sent`);
}

export interface FinalizeInput {
  invoiceId: string;
  /** Business identity, brand and confirmed payment instructions as they appear on the PDF. */
  snapshot: Record<string, unknown>;
}

/** Assign the next number and freeze the lines and snapshots (I1, P7). */
export async function finalizeInvoice(ctx: Ctx, input: FinalizeInput): Promise<PostingPlan> {
  const b = builder(ctx, 'finalizeInvoice');
  const inv = await b.must<Invoice>(P.invoice(input.invoiceId), 'The invoice');
  if (inv.data.status !== 'draft') throw new EngineError('not-draft', 'This invoice is already finalized or void');
  if (!inv.data.chargeIds.length) throw new EngineError('empty', 'An invoice needs at least one charge');
  const s = await financeSettings(b);
  const lines: InvoiceLine[] = [];
  let total = 0;
  for (const id of inv.data.chargeIds) {
    const ch = await b.must<Charge>(P.charge(id), 'A charge');
    if (ch.data.status !== 'invoiced' || ch.data.invoiceId !== inv.id) throw new EngineError('charge-moved', 'A charge on this draft changed; please review it again');
    const c = ch.data;
    lines.push({ chargeId: id, date: c.date, servicePeriod: c.servicePeriod ?? null, description: c.description, category: c.category, qty: c.qty, unitCents: c.unitCents, amountCents: c.amountCents });
    total += c.amountCents;
  }
  if (total !== inv.data.totalCents) throw new EngineError('total-mismatch', 'Internal: draft total does not match its charges');
  lines.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));

  const year = inv.data.issueDate.slice(0, 4);
  const counterPath = `counters/invoice_${year}`;
  const counter = await b.get<{ next: number }>(counterPath);
  const num = counter ? counter.data.next : 1;
  if (counter) b.update(counter, { next: num + 1 });
  else b.create(counterPath, { next: 2 });
  const number = `${s.invoicePrefix}-${year}-${String(num).padStart(4, '0')}`;

  // Remaining lesson credits as of the issue date (design approval, Dec 12).
  const lots = await b.query<CreditLot>('creditLots', [['accountId', '==', inv.data.accountId]]);
  const remainingLessonCredits = lots.reduce((n, l) => n + l.data.remainingUnits, 0);

  b.update(inv, {
    status: 'finalized', number, lines, totalCents: total, paidCents: 0, creditedCents: 0,
    snapshot: { ...input.snapshot, remainingLessonCredits, creditsAsOf: ctx.today },
    finalizedAt: '__SERVER_TIME__',
  });
  b.line({ label: `Invoice ${number}`, amountCents: total, kind: 'info' });
  return b.finish(`Finalized invoice ${number}`);
}

/** Void a finalized invoice that has no settlements; its charges return to open for reissue. The number is never reused. */
export async function voidInvoice(ctx: Ctx, input: { invoiceId: string; reason: string }): Promise<PostingPlan> {
  if (!input.reason?.trim()) throw new EngineError('reason-required', 'Please give a reason');
  const b = builder(ctx, 'voidInvoice');
  const inv = await b.must<Invoice>(P.invoice(input.invoiceId), 'The invoice');
  if (inv.data.status !== 'finalized') throw new EngineError('not-finalized', 'Only a finalized invoice can be voided');
  if (inv.data.paidCents !== 0 || inv.data.creditedCents !== 0) throw new EngineError('has-allocations', 'Remove the payments and credits applied to this invoice first (they will stay on the account)');
  for (const id of inv.data.chargeIds) {
    const ch = await b.must<Charge>(P.charge(id), 'A charge');
    if (ch.data.status === 'invoiced' && ch.data.invoiceId === inv.id) b.update(ch, { status: 'open', invoiceId: null });
  }
  b.update(inv, { status: 'void', voidReason: input.reason, voidedAt: '__SERVER_TIME__' });
  b.line({ label: `Void ${inv.data.number}; its charges can be reissued`, kind: 'warning' });
  return b.finish(`Voided ${inv.data.number}: ${input.reason}`);
}

export function addDays(day: Day, n: number): Day {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type { Doc };
