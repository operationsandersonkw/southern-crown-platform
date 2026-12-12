/** Care and custom charges, expenses, horse-use adjustments and opening balances (C2–C4, H1, H4, P8). */
import type { Day } from '../../dates';
import { EngineError, PostingPlan } from '../plan';
import type { BoardCredit, Charge, CreditLot, CreditMemo, SourceType } from '../types';
import { builder, bumpAccount, bumpMonth, Ctx, mustAccount, neutralizeCharge, P, postCharge, requireCents } from './common';

export interface ChargeLine { key: string; description: string; category: string; qty: number; unitCents: number; horseId?: string | null; riderId?: string | null; servicePeriod?: { from: Day; to: Day } | null }

/**
 * Post one or more charges from a source record (care visit line, show, event, custom).
 * Ids are `${sourceType}_${sourceId}_${key}_r0`, so the same line can never be billed twice.
 */
export async function recordCharges(ctx: Ctx, input: { accountId: string; day: Day; sourceType: Exclude<SourceType, 'lesson' | 'package' | 'board' | 'boardAddOn' | 'horseUseCredit' | 'opening'>; sourceId: string; lines: ChargeLine[] }): Promise<PostingPlan> {
  if (!input.lines.length) throw new EngineError('empty', 'Add at least one line');
  if (!/^[A-Za-z0-9-]{1,40}$/.test(input.sourceId)) throw new EngineError('bad-source', 'Invalid source id');
  const b = builder(ctx, 'recordCharges');
  await mustAccount(b, input.accountId);
  for (const l of input.lines) {
    if (!/^[A-Za-z0-9-]{1,20}$/.test(l.key)) throw new EngineError('bad-key', 'Invalid line key');
    if (!Number.isInteger(l.qty) || l.qty < 1) throw new EngineError('bad-qty', 'Quantity must be a whole number');
    requireCents(l.unitCents, 'Price');
    if (!l.description?.trim()) throw new EngineError('description-required', 'Each line needs a description');
    const id = `${input.sourceType}_${input.sourceId}_${l.key}_r0`;
    if (await b.get(P.charge(id))) throw new EngineError('already-billed', `“${l.description}” is already billed`);
    postCharge(b, id, { accountId: input.accountId, riderId: l.riderId ?? null, horseId: l.horseId ?? null, date: input.day, servicePeriod: l.servicePeriod ?? null, category: l.category, description: l.description, qty: l.qty, unitCents: l.unitCents, amountCents: l.qty * l.unitCents, sourceType: input.sourceType, sourceId: input.sourceId });
  }
  return b.finish(`${input.lines.length} ${input.sourceType} charge(s)`);
}

/** Remove a non-lesson charge (care estimate replaced, mistake). Finalized invoices get a credit memo instead. */
export async function removeCharge(ctx: Ctx, input: { chargeId: string; reason: string }): Promise<PostingPlan> {
  if (!input.reason?.trim()) throw new EngineError('reason-required', 'Please give a reason');
  const b = builder(ctx, 'removeCharge');
  const ch = await b.must<Charge>(P.charge(input.chargeId), 'The charge');
  if (['lesson', 'package', 'horseUseCredit'].includes(ch.data.sourceType)) throw new EngineError('use-specific', 'Correct this from the lesson or package instead');
  await neutralizeCharge(b, ch, 'correction', input.reason, `memo_${ctx.commandId}`);
  return b.finish(`Removed charge: ${input.reason}`);
}

export interface ExpenseInput { datePaid: Day; vendor: string; categoryId: string; amountCents: number; method: string; description?: string; links?: Record<string, string>; reimbursable?: boolean }

/** Cash actually paid out (C4, P3). Recorded only when paid. */
export async function recordExpense(ctx: Ctx, input: ExpenseInput): Promise<PostingPlan> {
  requireCents(input.amountCents, 'Expense amount', { min: 1 });
  if (!input.vendor?.trim() || !input.categoryId) throw new EngineError('missing', 'Vendor and category are required');
  const b = builder(ctx, 'recordExpense');
  b.create(`expenses/exp_${ctx.commandId}`, { datePaid: input.datePaid, vendor: input.vendor.trim(), expenseCategoryId: input.categoryId, amountCents: input.amountCents, method: input.method, description: input.description ?? '', links: input.links ?? {}, reimbursable: !!input.reimbursable });
  b.effects.cashOutCents += input.amountCents;
  bumpMonth(b, input.datePaid, { cashOutCents: input.amountCents, [`expenses_${input.categoryId}`]: input.amountCents });
  b.line({ label: `Paid ${input.vendor}`, amountCents: -input.amountCents, kind: 'cash' });
  return b.finish(`Expense ${(input.amountCents / 100).toFixed(2)} to ${input.vendor}`);
}

/** Reverse an expense entered in error (append-only: a negative entry). */
export async function reverseExpense(ctx: Ctx, input: { expenseId: string; reason: string }): Promise<PostingPlan> {
  if (!input.reason?.trim()) throw new EngineError('reason-required', 'Please give a reason');
  const b = builder(ctx, 'reverseExpense');
  const e = await b.must<{ datePaid: Day; vendor: string; expenseCategoryId: string; amountCents: number; method: string; reversalOf?: string }>(`expenses/${input.expenseId}`, 'The expense');
  if (e.data.reversalOf || e.data.amountCents <= 0) throw new EngineError('not-reversible', 'This entry is itself a reversal');
  if (await b.get(`expenses/${input.expenseId}_x`)) throw new EngineError('already-reversed', 'Already reversed');
  b.create(`expenses/${input.expenseId}_x`, { datePaid: e.data.datePaid, vendor: e.data.vendor, expenseCategoryId: e.data.expenseCategoryId, amountCents: -e.data.amountCents, method: e.data.method, description: input.reason, reversalOf: input.expenseId });
  b.effects.cashOutCents -= e.data.amountCents;
  bumpMonth(b, e.data.datePaid, { cashOutCents: -e.data.amountCents, [`expenses_${e.data.expenseCategoryId}`]: -e.data.amountCents });
  return b.finish(`Reversed expense: ${input.reason}`);
}

/** Owner-only manual horse-use adjustment with a reason (H1 standalone entry, H4 write-off/re-grant). */
export async function adjustHorseUseCredit(ctx: Ctx, input: { accountId: string; horseId?: string | null; amountCents: number; day: Day; reason: string }): Promise<PostingPlan> {
  requireCents(input.amountCents, 'Adjustment', { allowNegative: true });
  if (input.amountCents === 0) throw new EngineError('zero', 'Enter an amount');
  if (!input.reason?.trim()) throw new EngineError('reason-required', 'Please give a reason');
  const b = builder(ctx, 'adjustHorseUseCredit');
  await mustAccount(b, input.accountId);
  b.create(P.boardCredit(`adj_${ctx.commandId}`), { accountId: input.accountId, horseId: input.horseId ?? null, kind: 'adjusted', amountCents: input.amountCents, date: input.day, reason: input.reason } satisfies BoardCredit);
  bumpAccount(b, input.accountId, { boardCredit: input.amountCents });
  b.line({ label: `Horse-use credit adjustment (noncash): ${input.reason}`, amountCents: input.amountCents, kind: 'noncash' });
  return b.finish(`Horse-use adjustment: ${input.reason}`);
}

export interface OpeningInput {
  accountId: string;
  day: Day;                         // financial start date (provisional Jan 1, 2027)
  owedCents?: number;               // amount the client owed at the start date
  prepaidCents?: number;            // money the client had paid ahead
  lessonCredits?: number;
  tradeCredits?: number;
  riderId?: string | null;
  horseUseCents?: number;
  note?: string;
}

/** Opening balances (P8, K3). Category 'opening' is never revenue; nothing here is cash. One per account. */
export async function recordOpeningBalance(ctx: Ctx, input: OpeningInput): Promise<PostingPlan> {
  const b = builder(ctx, 'recordOpeningBalance');
  await mustAccount(b, input.accountId);
  const marker = `openings/${input.accountId}`;
  if (await b.get(marker)) throw new EngineError('already-recorded', 'Opening balances for this account are already recorded. Use an adjustment instead.');
  const note = input.note?.trim() || 'Opening balance';
  if (input.owedCents) {
    requireCents(input.owedCents, 'Amount owed', { min: 1 });
    postCharge(b, `opening_${input.accountId}_r0`, { accountId: input.accountId, date: input.day, category: 'opening', description: `Balance brought forward (${input.day})`, qty: 1, unitCents: input.owedCents, amountCents: input.owedCents, sourceType: 'opening', sourceId: input.accountId });
  }
  if (input.prepaidCents) {
    requireCents(input.prepaidCents, 'Prepaid amount', { min: 1 });
    b.create(P.memo(`opening_${input.accountId}`), { accountId: input.accountId, date: input.day, amountCents: input.prepaidCents, unappliedCents: input.prepaidCents, reason: 'opening', note } satisfies CreditMemo);
    bumpAccount(b, input.accountId, { unapplied: input.prepaidCents });
    b.line({ label: 'Prepaid credit brought forward (noncash)', amountCents: input.prepaidCents, kind: 'noncash' });
  }
  for (const [kind, units] of [['opening', input.lessonCredits], ['trade', input.tradeCredits]] as const) {
    if (!units) continue;
    if (!Number.isInteger(units) || units < 1) throw new EngineError('bad-units', 'Lesson credits must be a whole number');
    b.create(P.lot(`opening_${kind}_${input.accountId}`), { accountId: input.accountId, riderId: input.riderId ?? null, kind: kind === 'trade' ? 'trade' : 'opening', units, remainingUnits: units, date: input.day, description: note } satisfies CreditLot);
    bumpAccount(b, input.accountId, { lessonCredits: units });
    b.line({ label: `${units} ${kind === 'trade' ? 'trade ' : ''}lesson credits brought forward`, units, kind: 'credit' });
  }
  if (input.horseUseCents) {
    requireCents(input.horseUseCents, 'Horse-use credit', { allowNegative: true });
    b.create(P.boardCredit(`opening_${input.accountId}`), { accountId: input.accountId, kind: 'opening', amountCents: input.horseUseCents, date: input.day, reason: note } satisfies BoardCredit);
    bumpAccount(b, input.accountId, { boardCredit: input.horseUseCents });
  }
  if (!b.hasWrites()) throw new EngineError('empty', 'Enter at least one opening amount');
  b.create(marker, { accountId: input.accountId, day: input.day });
  return b.finish(`Opening balances for account ${input.accountId}`);
}
