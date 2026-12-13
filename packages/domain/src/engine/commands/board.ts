/**
 * Monthly board (B1–B6, H2–H4, D34, T5, T6).
 * One command per account, so a batch can stop and resume safely. Deterministic
 * charge ids make re-running harmless; assignments added after a run produce
 * supplemental charges; corrections never edit a finalized invoice.
 */
import { lastDayOfMonth, parseMonth } from '../../dates';
import { boardDueDate, type BoardingPolicy } from '../../boardingPolicy';
import { formatDay, formatMonth } from '../../format';
import { prorateMonthly } from '../../proration';
import { cents } from '../../money';
import { EngineError, PlanBuilder, PostingPlan } from '../plan';
import { rateAt } from '../rates';
import type { BoardAssignment, BoardCredit, CatalogRate, Charge, Invoice } from '../types';
import { builder, bumpAccount, Ctx, financeSettings, mustAccount, nextRevisionId, P, postCharge, requireCents } from './common';
import { correctChargeAmount } from './corrections';
import { attachCharges } from './invoices';

const conventionOf = (p: BoardingPolicy) => ({ timing: p.timing, dueDay: p.dueDay, prorationEnabled: p.prorationEnabled });

export interface BoardRunInput { month: string; accountId: string }

export async function runBoardForAccount(ctx: Ctx, input: BoardRunInput): Promise<PostingPlan> {
  parseMonth(input.month);
  const b = builder(ctx, 'runBoardForAccount');
  await mustAccount(b, input.accountId);
  const s = await financeSettings(b);
  const run = await b.get<{ status: string; convention?: Record<string, unknown> }>(`boardRuns/${input.month}`);
  const first = `${input.month}-01`;
  const last = lastDayOfMonth(input.month);
  // A month already started keeps the policy it began with (recorded on the run), so
  // every account in one month gets the same due date and proration even if the setting changes.
  // (Runs recorded before this setting existed used "last day of the service month".)
  const rc = run?.data.convention as { timing?: BoardingPolicy['timing']; dueDay?: number | 'last'; dueRule?: string; prorationEnabled?: boolean } | undefined;
  const policy = rc?.timing || rc?.dueRule
    ? { timing: rc.timing ?? 'during', dueDay: rc.dueDay ?? 'last', prorationEnabled: rc.prorationEnabled ?? s.boarding.prorationEnabled }
    : s.boarding;
  const dueDate = boardDueDate(input.month, policy);

  const assignments = (await b.query<BoardAssignment>('boardAssignments', [['accountId', '==', input.accountId]]))
    .filter((a) => a.data.start <= last && (!a.data.end || a.data.end >= first));
  if (!assignments.length) throw new EngineError('nothing-to-do', 'This account has no board for that month');

  const newCharges: string[] = [];
  let boardTotal = 0;
  for (const a of assignments) {
    const baseId = `board_${a.id}_${input.month}_r0`;
    if (await b.get(P.charge(baseId))) continue;                 // already billed (idempotent re-run)
    const rate = a.data.rateCentsOverride != null ? null : await b.get<CatalogRate>(P.rate(a.data.boardTypeId));
    const v = a.data.rateCentsOverride != null ? { id: 'override', cents: a.data.rateCentsOverride } : rateAt(rate?.data, first);
    const monthly = Math.max(0, v.cents - (a.data.discountCents ?? 0));
    const pr = policy.prorationEnabled ? prorateMonthly(cents(monthly), input.month, a.data.start, a.data.end ?? null) : { days: 0, daysInMonth: 0, amount: monthly };
    const from = a.data.start > first ? a.data.start : first;
    const to = a.data.end && a.data.end < last ? a.data.end : last;
    const partial = policy.prorationEnabled && pr.days !== pr.daysInMonth;
    const horseName = (await b.get<{ name: string }>(P.horse(a.data.horseId)))?.data.name ?? 'Horse';
    postCharge(b, baseId, {
      accountId: input.accountId, horseId: a.data.horseId, date: first, servicePeriod: { from, to }, category: 'board',
      description: `${rate?.data.label ?? 'Board'}: ${horseName}, ${formatMonth(input.month)}${partial ? ` (${pr.days} of ${pr.daysInMonth} days)` : ''}${a.data.discountCents ? ' (discount applied)' : ''}`,
      qty: 1, unitCents: pr.amount, amountCents: pr.amount, sourceType: 'board', sourceId: a.id, priceVersionId: v.id,
    });
    newCharges.push(baseId);
    boardTotal += pr.amount;
    (a.data.addOns ?? []).forEach((ad, i) => {
      requireCents(ad.rateCents, 'Add-on rate');
      const id = `board_${a.id}_${input.month}_addon${i}_r0`;
      postCharge(b, id, { accountId: input.accountId, horseId: a.data.horseId, date: first, servicePeriod: { from, to }, category: 'boardAddOns', description: `${ad.label}: ${horseName}, ${formatMonth(input.month)}`, qty: 1, unitCents: ad.rateCents, amountCents: ad.rateCents, sourceType: 'boardAddOn', sourceId: a.id });
      newCharges.push(id);
    });
  }
  if (!newCharges.length) throw new EngineError('nothing-to-do', 'Board for this account and month is already recorded');

  // Horse-use credits apply only to board, never below $0; the rest carries forward (H2, H3).
  const ledger = await b.query<BoardCredit>('boardCredits', [['accountId', '==', input.accountId]]);
  const balance = ledger.reduce((t, e) => t + e.data.amountCents, 0);
  const apply = Math.max(0, Math.min(balance, boardTotal));
  if (apply > 0) {
    const creditChargeId = await nextRevisionId(b, 'charges', `hucredit_${input.accountId}_${input.month}`);
    const applyId = `apply_${creditChargeId}`;
    postCharge(b, creditChargeId, { accountId: input.accountId, date: first, servicePeriod: { from: first, to: last }, category: 'horseUseCredit', description: `Horse-use credit applied to board (${input.month})`, qty: 1, unitCents: -apply, amountCents: -apply, sourceType: 'horseUseCredit', sourceId: applyId });
    b.create(P.boardCredit(applyId), { accountId: input.accountId, kind: 'applied', amountCents: -apply, boardChargeId: creditChargeId, date: first } satisfies BoardCredit);
    bumpAccount(b, input.accountId, { boardCredit: -apply });
    newCharges.push(creditChargeId);
  }
  if (balance - apply !== 0) b.line({ label: `Horse-use credit carried forward: ${((balance - apply) / 100).toFixed(2)}`, kind: 'info' });

  const invId = `inv_${ctx.commandId}`;
  b.create(P.invoice(invId), { accountId: input.accountId, status: 'draft', kind: 'board', chargeIds: newCharges, totalCents: 0, issueDate: ctx.today, dueDate, servicePeriod: { from: first, to: last }, paidCents: 0, creditedCents: 0 } satisfies Invoice);
  const invTotal = await attachCharges(b, input.accountId, newCharges, invId);
  b.update({ path: P.invoice(invId), id: invId, data: {}, rev: 0 }, { totalCents: invTotal });

  const supplemental = run?.data.status === 'finalized';
  // The month record shows the batch as in progress (Today, batch screen) from the first account on.
  if (!run) b.create(`boardRuns/${input.month}`, { status: 'open', convention: conventionOf(s.boarding) });
  const progressPath = `boardRuns/${input.month}/accounts/${input.accountId}`;
  const progress = await b.get<{ invoiceIds: string[]; chargeIds: string[] }>(progressPath);
  if (progress) b.update(progress, { invoiceIds: [...progress.data.invoiceIds, invId], chargeIds: [...progress.data.chargeIds, ...newCharges], supplemental: true });
  else b.create(progressPath, { status: 'drafted', invoiceIds: [invId], chargeIds: newCharges, supplemental });
  b.line({ label: `Draft board invoice, due ${formatDay(dueDate, 'long')}`, amountCents: invTotal, kind: 'info' });
  return b.finish(`Board ${input.month}${supplemental || progress ? ' (supplemental)' : ''}: ${newCharges.length} line(s)`);
}

/**
 * Correct a board charge to a new amount.
 *  - not yet on a finalized invoice: remove it and post revision r(n+1) with the new amount
 *  - on a finalized invoice: the invoice is untouched; the difference posts as a
 *    supplemental charge (increase) or a credit memo applied to that invoice (decrease)
 */
export async function correctBoardCharge(ctx: Ctx, input: { chargeId: string; newAmountCents: number; reason: string }): Promise<PostingPlan> {
  requireCents(input.newAmountCents, 'New amount');
  if (!input.reason?.trim()) throw new EngineError('reason-required', 'Please give a reason');
  const b = builder(ctx, 'correctBoardCharge');
  const ch = await b.must<Charge>(P.charge(input.chargeId), 'The board charge');
  const c = ch.data;
  if (c.sourceType !== 'board' && c.sourceType !== 'boardAddOn') throw new EngineError('not-board', 'This is not a board charge');
  if (c.status === 'void') throw new EngineError('void', 'This charge was already removed');
  const { base } = await correctChargeAmount(b, ctx, ch, input.newAmountCents, input.reason, 'Board adjustment');
  await flagAppliedHorseUse(b, c, base, input.newAmountCents);
  return b.finish(`Board correction ${input.chargeId}: ${input.reason}`);
}

/** Mark the month's batch finalized; later runs for that month are supplemental (D34). */
export async function setBoardRunStatus(ctx: Ctx, input: { month: string; status: 'open' | 'finalized' }): Promise<PostingPlan> {
  parseMonth(input.month);
  const b = builder(ctx, 'setBoardRunStatus');
  const s = await financeSettings(b);
  const run = await b.get<{ status: string }>(`boardRuns/${input.month}`);
  if (!run) b.create(`boardRuns/${input.month}`, { status: input.status, convention: conventionOf(s.boarding) });
  else if (run.data.status === 'finalized') throw new EngineError('finalized', 'This month is already finalized');
  else b.update(run, { status: input.status });
  return b.finish(`Board ${input.month}: ${input.status}`);
}

/**
 * Known limitation (docs/07): a correction does not recalculate horse-use credit
 * already applied to that month. The preview names the affected credit and, if
 * the board would fall below it, offers an auditable manual adjustment.
 */
export async function flagAppliedHorseUse(b: PlanBuilder, c: Charge, base: string, newAmount: number): Promise<void> {
  const month = c.date.slice(0, 7);
  const applied = (await b.query<BoardCredit>('boardCredits', [['accountId', '==', c.accountId], ['kind', '==', 'applied']]))
    .filter((e) => e.data.date.startsWith(month));
  const appliedCents = -applied.reduce((t, e) => t + e.data.amountCents, 0);
  if (appliedCents <= 0) return;
  const others = (await b.query<Charge>('charges', [['accountId', '==', c.accountId], ['date', '==', c.date], ['category', '==', 'board']]))
    .filter((x) => x.data.status !== 'void' && x.id.replace(/_r\d+$/, '') !== base)
    .reduce((t, x) => t + x.data.amountCents, 0);
  const newBoard = others + newAmount;
  const excess = appliedCents - newBoard;
  b.line({ label: `Horse-use credit of ${(appliedCents / 100).toFixed(2)} was applied to ${month} board (${applied.map((e) => e.id).join(', ')}). It is not recalculated by this correction.`, kind: 'warning' });
  if (excess > 0) {
    b.line({
      label: `Board for ${month} would be ${(newBoard / 100).toFixed(2)}, less than the credit applied. Suggested: return ${(excess / 100).toFixed(2)} to the owner's horse-use balance.`,
      kind: 'warning',
      action: { type: 'horseUseAdjustment', accountId: c.accountId, amountCents: excess, reason: `Board ${month} corrected below applied horse-use credit` },
    });
  }
}
