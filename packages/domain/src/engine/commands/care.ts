/**
 * Farrier, vet and care visits (C1–C6, T7).
 *  - A visit lists horses, services and estimates; each line is billed to the owner or the farm.
 *  - Owner lines become `care` charges on a separate care invoice per account (never forced into board).
 *    Billing before the visit (on estimates) is how advance payments are taken.
 *  - Actual amounts adjust billed lines by revision (unfinalized) or extra charge / credit memo (finalized).
 *  - Paying the provider is an expense, recorded only when actually paid.
 *  - Reconciliation compares billed, paid to the provider and the farm's own share.
 */
import type { Day } from '../../dates';
import { parseDay } from '../../dates';
import { Doc, EngineError, PlanBuilder, PostingPlan } from '../plan';
import type { Charge, Invoice } from '../types';
import { builder, bumpMonth, Ctx, financeSettings, mustAccount, neutralizeCharge, P, postCharge, requireCents } from './common';
import { correctChargeAmount } from './corrections';
import { addDays, attachCharges } from './invoices';

export interface CareLine {
  key: string;                      // stable per visit: l0, l1, ...
  horseId: string;
  service: string;                  // "Trim", "Front shoes", "Spring vaccines"
  billTo: 'owner' | 'farm';         // shared costs are entered as one line per payer
  accountId?: string | null;        // required for owner lines
  estimateCents: number;
  actualCents?: number | null;
  chargeId?: string | null;         // the current charge revision for billed owner lines
  /** Set when the appointment is completed: false = the horse was not seen (R2-4). */
  seen?: boolean | null;
  note?: string;
}

/** Barn Care appointment types (R2-4). The catalog category decides the income and expense lines. */
export const CARE_KINDS = ['farrier', 'vet', 'vaccinations', 'dental', 'coggins', 'other'] as const;
export type CareKind = typeof CARE_KINDS[number];
export const CARE_KIND_LABEL: Record<CareKind, string> = { farrier: 'Farrier', vet: 'Routine vet', vaccinations: 'Vaccinations', dental: 'Dental', coggins: 'Coggins', other: 'Other' };
export const CARE_KIND_CATEGORY: Record<CareKind, string> = { farrier: 'care_farrier', vet: 'care_vet', vaccinations: 'care_vet', dental: 'care_dental', coggins: 'care_vet', other: 'care_vet' };
export const CARE_KIND_SERVICE: Record<CareKind, string> = { farrier: 'Trim', vet: 'Routine exam', vaccinations: 'Vaccinations', dental: 'Dental float', coggins: 'Coggins test', other: '' };
/** Usual repeat, in weeks, offered for the next appointment. */
export const CARE_KIND_WEEKS: Record<CareKind, number | null> = { farrier: 6, vet: 52, vaccinations: 26, dental: 52, coggins: 52, other: null };
export const careKindOf = (v: Pick<CareVisit, 'kind' | 'categoryId'>): CareKind =>
  v.kind ?? (v.categoryId === 'care_farrier' ? 'farrier' : v.categoryId === 'care_dental' ? 'dental' : 'vet');
/** The horse history entry a completed appointment writes. */
export const CARE_KIND_RECORD: Record<CareKind, 'farrier' | 'vet' | 'vaccination' | 'dental' | 'coggins' | 'other'> = { farrier: 'farrier', vet: 'vet', vaccinations: 'vaccination', dental: 'dental', coggins: 'coggins', other: 'other' };

export interface CareVisit {
  date: Day;
  providerName: string;
  categoryId: string;               // catalog careCategory id (care_farrier, care_vet, ...)
  status: 'planned' | 'completed' | 'reconciled';
  lines: CareLine[];
  notes?: string;
  providerExpenseIds?: string[];
  reconciliation?: CareReconciliation | null;
  kind?: CareKind;
  time?: string;
  /** Repeat every N weeks: completing offers the next appointment on that schedule. */
  repeatWeeks?: number | null;
  /** The day the appointment was completed (horses seen recorded). Money status stays in `status`. */
  completedOn?: Day | null;
  nextVisitId?: string | null;
}
export interface CareReconciliation { billedCents: number; farmCents: number; actualCents: number; paidToProviderCents: number; differenceCents: number }

const KEY = /^[A-Za-z0-9-]{1,20}$/;
const ID = /^[A-Za-z0-9-]{1,40}$/;
const CATEGORY_EXPENSE: Record<string, string> = { care_farrier: 'farrier', care_vet: 'vet', care_dental: 'dental' };
export const careExpenseCategory = (categoryId: string): string => CATEGORY_EXPENSE[categoryId] ?? 'other';

async function mustVisit(b: PlanBuilder, visitId: string): Promise<Doc<CareVisit>> {
  if (!ID.test(visitId)) throw new EngineError('bad-id', 'Invalid visit id');
  const v = await b.must<CareVisit>(`careVisits/${visitId}`, 'The care visit');
  if (v.data.status === 'reconciled') throw new EngineError('reconciled', 'This visit is reconciled and closed');
  return v;
}
const amountOf = (l: CareLine): number => l.actualCents ?? l.estimateCents;

/** Create or edit a visit. Billed lines cannot be removed or re-pointed here; use actual amounts instead. */
export async function saveCareVisit(ctx: Ctx, input: { visitId: string; date: Day; providerName: string; categoryId: string; lines: Omit<CareLine, 'chargeId' | 'actualCents' | 'seen'>[]; notes?: string; kind?: CareKind; time?: string; repeatWeeks?: number | null }): Promise<PostingPlan> {
  if (!ID.test(input.visitId)) throw new EngineError('bad-id', 'Invalid visit id');
  parseDay(input.date);
  if (!input.providerName?.trim()) throw new EngineError('provider-required', 'Who is the provider?');
  if (!input.categoryId) throw new EngineError('category-required', 'Choose a category');
  if (!input.lines.length) throw new EngineError('empty', 'Add at least one horse');
  if (input.kind && !CARE_KINDS.includes(input.kind)) throw new EngineError('bad-kind', 'Choose the type of appointment');
  if (input.repeatWeeks != null && (!Number.isInteger(input.repeatWeeks) || input.repeatWeeks < 1 || input.repeatWeeks > 104)) throw new EngineError('bad-repeat', 'Repeat every 1 to 104 weeks');
  if (input.time && !/^\d{2}:\d{2}$/.test(input.time)) throw new EngineError('bad-time', 'Invalid time');
  const extra = { ...(input.kind ? { kind: input.kind } : {}), time: input.time ?? '', repeatWeeks: input.repeatWeeks ?? null };
  const b = builder(ctx, 'saveCareVisit');
  const keys = new Set<string>();
  for (const l of input.lines) {
    if (!KEY.test(l.key) || keys.has(l.key)) throw new EngineError('bad-key', 'Invalid or repeated line key');
    keys.add(l.key);
    if (!l.service?.trim()) throw new EngineError('service-required', 'Each horse needs a service');
    requireCents(l.estimateCents, 'Estimate');
    await b.must(P.horse(l.horseId), 'The horse');
    if (l.billTo === 'owner') { if (!l.accountId) throw new EngineError('payer-required', `Who pays for ${l.service}?`); await mustAccount(b, l.accountId); }
    else if (l.billTo !== 'farm') throw new EngineError('bad-payer', 'Bill to the owner or the farm');
  }
  const existing = await b.get<CareVisit>(`careVisits/${input.visitId}`);
  const lines: CareLine[] = input.lines.map((l) => ({ key: l.key, horseId: l.horseId, service: l.service.trim(), billTo: l.billTo, accountId: l.billTo === 'owner' ? l.accountId! : null, estimateCents: l.estimateCents, actualCents: null, chargeId: null }));
  if (!existing) {
    b.create(`careVisits/${input.visitId}`, { date: input.date, providerName: input.providerName.trim(), categoryId: input.categoryId, status: 'planned', lines, notes: input.notes ?? '', providerExpenseIds: [], reconciliation: null, completedOn: null, ...extra } satisfies CareVisit);
    b.line({ label: `Care visit planned: ${lines.length} horse(s), estimated ${(lines.reduce((t, l) => t + l.estimateCents, 0) / 100).toFixed(2)}`, kind: 'info' });
    b.line({ label: 'Nothing is charged until you bill the owners.', kind: 'info' });
    return b.finish(`Planned care visit ${input.visitId}`);
  }
  if (existing.data.status === 'reconciled') throw new EngineError('reconciled', 'This visit is reconciled and closed');
  if (existing.data.completedOn) throw new EngineError('completed', 'This appointment is completed. Correct amounts with the actual amounts instead.');
  if (existing.data.lines.some((l) => l.chargeId) && existing.data.date !== input.date) throw new EngineError('billed', 'The date cannot change after billing');
  for (const old of existing.data.lines) {
    if (!old.chargeId) continue;
    const now = lines.find((l) => l.key === old.key);
    if (!now || now.billTo !== 'owner' || now.accountId !== old.accountId || now.horseId !== old.horseId) throw new EngineError('billed', `“${old.service}” is already billed; correct it with the actual amount instead`);
    Object.assign(now, { chargeId: old.chargeId, estimateCents: old.estimateCents, actualCents: old.actualCents ?? null });
  }
  for (const now of lines) { const old = existing.data.lines.find((l) => l.key === now.key); if (old && !old.chargeId) now.actualCents = old.actualCents ?? null; }
  b.update(existing, { date: input.date, providerName: input.providerName.trim(), categoryId: input.categoryId, lines, notes: input.notes ?? '', ...extra });
  b.line({ label: 'Visit details updated', kind: 'info' });
  return b.finish(`Edited care visit ${input.visitId}`);
}

/**
 * Bill unbilled owner lines: one draft care invoice per account, at the actual amount
 * if known, otherwise the estimate (advance billing). Charge ids are deterministic.
 */
export async function billCareVisit(ctx: Ctx, input: { visitId: string; accountId?: string }): Promise<PostingPlan> {
  const b = builder(ctx, 'billCareVisit');
  const v = await mustVisit(b, input.visitId);
  const s = await financeSettings(b);
  const cat = await b.get<{ name: string; incomeCategoryId?: string }>(`catalog/${v.data.categoryId}`);
  const income = cat?.data.incomeCategoryId ?? 'careReimbursements';
  const lines = v.data.lines.map((l) => ({ ...l }));
  const byAccount = new Map<string, CareLine[]>();
  for (const l of lines) {
    if (l.billTo !== 'owner' || l.chargeId || !l.accountId || l.seen === false) continue;
    if (input.accountId && l.accountId !== input.accountId) continue;
    if (amountOf(l) === 0) continue;
    byAccount.set(l.accountId, [...(byAccount.get(l.accountId) ?? []), l]);
  }
  if (!byAccount.size) throw new EngineError('nothing-to-do', 'Every owner line on this visit is already billed');
  let n = 0;
  for (const [accountId, ls] of byAccount) {
    await mustAccount(b, accountId);
    const chargeIds: string[] = [];
    for (const l of ls) {
      const id = `care_${input.visitId}_${l.key}_r0`;
      if (await b.get(P.charge(id))) throw new EngineError('already-billed', `“${l.service}” is already billed`);
      const horse = (await b.get<{ name: string }>(P.horse(l.horseId)))?.data.name ?? 'Horse';
      const estimate = l.actualCents == null;
      postCharge(b, id, { accountId, horseId: l.horseId, date: v.data.date, category: income, description: `${cat?.data.name ?? 'Care'} (${v.data.providerName}): ${l.service}, ${horse}${estimate ? ' (estimate)' : ''}`, qty: 1, unitCents: amountOf(l), amountCents: amountOf(l), sourceType: 'care', sourceId: input.visitId });
      l.chargeId = id;
      chargeIds.push(id);
    }
    const invId = `inv_${ctx.commandId}_${n++}`;
    b.create(P.invoice(invId), { accountId, status: 'draft', kind: 'care', chargeIds, totalCents: 0, issueDate: ctx.today, dueDate: addDays(ctx.today, s.invoiceDueDays), servicePeriod: null, paidCents: 0, creditedCents: 0 } satisfies Invoice);
    const total = await attachCharges(b, accountId, chargeIds, invId);
    b.update({ path: P.invoice(invId), id: invId, data: {}, rev: 0 }, { totalCents: total });
    b.line({ label: `Draft care invoice for ${(await b.get<{ name: string }>(P.account(accountId)))?.data.name ?? 'client'}`, amountCents: total, kind: 'info' });
  }
  if (lines.some((l) => l.chargeId && l.actualCents == null)) b.line({ label: 'Billed on estimates. Enter actual amounts after the visit; differences are adjusted automatically.', kind: 'info' });
  b.update(v, { lines });
  return b.finish(`Billed care visit ${input.visitId}`);
}

/** Enter actual amounts. Billed lines are corrected (revision, extra charge or credit memo). */
export async function recordCareActuals(ctx: Ctx, input: { visitId: string; actuals: Record<string, number>; reason?: string }): Promise<PostingPlan> {
  const b = builder(ctx, 'recordCareActuals');
  const v = await mustVisit(b, input.visitId);
  const lines = v.data.lines.map((l) => ({ ...l }));
  const keys = Object.keys(input.actuals);
  if (!keys.length) throw new EngineError('empty', 'Enter at least one actual amount');
  for (const key of keys) {
    const l = lines.find((x) => x.key === key);
    if (!l) throw new EngineError('bad-key', 'Unknown line');
    const cents = input.actuals[key]!;
    requireCents(cents, 'Actual amount');
    const before = amountOf(l);
    l.actualCents = cents;
    if (l.chargeId && cents !== before) {
      const ch = await b.must<Charge>(P.charge(l.chargeId), 'The care charge');
      l.chargeId = (await correctChargeAmount(b, ctx, ch, cents, input.reason?.trim() || `Actual amount for ${l.service}`, 'Care adjustment')).currentId;
    } else if (!l.chargeId) {
      b.line({ label: `${l.service}: ${(cents / 100).toFixed(2)}${l.billTo === 'farm' ? ' (farm cost)' : ' (not billed yet)'}`, kind: 'info' });
    }
  }
  const complete = lines.every((l) => l.actualCents != null);
  b.update(v, { lines, status: complete ? 'completed' : v.data.status });
  if (complete) b.line({ label: 'All actual amounts entered.', kind: 'info' });
  return b.finish(`Care actuals for ${input.visitId}`);
}

/**
 * Complete an appointment once for the whole group (R2-4): which horses were seen, a note and the
 * actual amount for each, and the next appointment.
 *  - A horse that was not seen costs nothing. If it was billed in advance, that charge is taken back
 *    (removed from a draft, or credited against a finalized invoice). Nothing is billed for it later.
 *  - Seen horses with an actual amount are corrected exactly as recordCareActuals does.
 *  - Nothing new is billed here: billing stays a separate, reviewed step, so no charge is ever doubled.
 *  - `nextDate` plans the next appointment for the same horses, with no charges.
 * Horse history entries are written by the app after this succeeds (deterministic ids, so a retry
 * never duplicates them).
 */
export async function completeCareVisit(ctx: Ctx, input: { visitId: string; seen: Record<string, boolean>; notes?: Record<string, string>; actuals?: Record<string, number>; nextDate?: Day | null }): Promise<PostingPlan> {
  const b = builder(ctx, 'completeCareVisit');
  const v = await mustVisit(b, input.visitId);
  if (v.data.completedOn) throw new EngineError('completed', 'This appointment is already completed');
  const lines = v.data.lines.map((l) => ({ ...l }));
  for (const k of Object.keys(input.seen)) if (!lines.some((l) => l.key === k)) throw new EngineError('bad-key', 'Unknown horse on this appointment');
  if (!lines.some((l) => input.seen[l.key] !== false)) throw new EngineError('none-seen', 'At least one horse must have been seen. Otherwise, change the date.');
  if (input.nextDate) { parseDay(input.nextDate); if (input.nextDate <= v.data.date) throw new EngineError('bad-next', 'The next appointment must be after this one'); }
  let seenCount = 0;
  for (const l of lines) {
    const seen = input.seen[l.key] !== false;
    l.seen = seen;
    l.note = (input.notes?.[l.key] ?? l.note ?? '').trim().slice(0, 500);
    const horse = (await b.get<{ name: string }>(P.horse(l.horseId)))?.data.name ?? 'Horse';
    if (!seen) {
      if (l.chargeId) {
        const ch = await b.must<Charge>(P.charge(l.chargeId), 'The care charge');
        const inv = ch.data.invoiceId ? await b.get<Invoice>(P.invoice(ch.data.invoiceId)) : null;
        if (inv?.data.status === 'finalized') l.chargeId = (await correctChargeAmount(b, ctx, ch, 0, `${horse} was not seen`, 'Care adjustment')).currentId;
        else {
          await neutralizeCharge(b, ch, 'correction', `${horse} was not seen`, `memo_${ctx.commandId}_${l.key}`);
          l.chargeId = null;
          // A care draft left with nothing on it is discarded, so no empty invoice lingers.
          const draft = inv ? await b.get<Invoice>(P.invoice(inv.id)) : null;
          if (draft && draft.data.status === 'draft' && draft.data.chargeIds.length === 0) b.update(draft, { status: 'void', voidReason: 'No charges left: horse not seen', totalCents: 0 });
        }
      }
      l.actualCents = 0;
      b.line({ label: `${horse}: not seen, nothing charged`, kind: 'info' });
      continue;
    }
    seenCount++;
    const a = input.actuals?.[l.key];
    if (a != null) {
      requireCents(a, 'Actual amount');
      const before = amountOf(l);
      l.actualCents = a;
      if (l.chargeId && a !== before) {
        const ch = await b.must<Charge>(P.charge(l.chargeId), 'The care charge');
        l.chargeId = (await correctChargeAmount(b, ctx, ch, a, `Actual amount for ${l.service}`, 'Care adjustment')).currentId;
      }
    }
  }
  const complete = lines.every((l) => l.actualCents != null);
  let nextVisitId: string | null = null;
  if (input.nextDate) {
    nextVisitId = `n${ctx.commandId}`.slice(0, 40);
    const next: CareVisit = {
      date: input.nextDate, providerName: v.data.providerName, categoryId: v.data.categoryId, status: 'planned', notes: '', providerExpenseIds: [], reconciliation: null, completedOn: null,
      ...(v.data.kind ? { kind: v.data.kind } : {}), time: v.data.time ?? '', repeatWeeks: v.data.repeatWeeks ?? null,
      lines: v.data.lines.map((l) => ({ key: l.key, horseId: l.horseId, service: l.service, billTo: l.billTo, accountId: l.accountId ?? null, estimateCents: l.actualCents ?? l.estimateCents, actualCents: null, chargeId: null })),
    };
    b.create(`careVisits/${nextVisitId}`, next as unknown as Record<string, unknown>);
    b.line({ label: `Next appointment planned for ${input.nextDate}`, kind: 'info' });
  }
  b.update(v, { lines, completedOn: ctx.today < v.data.date ? v.data.date : ctx.today, status: complete ? 'completed' : v.data.status, nextVisitId });
  b.line({ label: `${seenCount} horse${seenCount === 1 ? '' : 's'} seen. Their history is updated.`, kind: 'info' });
  return b.finish(`Completed care appointment ${input.visitId}`);
}

/** The provider was paid (C4): the only point at which a cash expense exists. */
export async function payCareProvider(ctx: Ctx, input: { visitId: string; datePaid: Day; amountCents: number; method: string; note?: string }): Promise<PostingPlan> {
  requireCents(input.amountCents, 'Amount paid', { min: 1 });
  parseDay(input.datePaid);
  if (!input.method) throw new EngineError('method-required', 'How was the provider paid?');
  const b = builder(ctx, 'payCareProvider');
  const v = await mustVisit(b, input.visitId);
  const expenseId = `exp_${ctx.commandId}`;
  const categoryId = careExpenseCategory(v.data.categoryId);
  b.create(`expenses/${expenseId}`, { datePaid: input.datePaid, vendor: v.data.providerName, expenseCategoryId: categoryId, amountCents: input.amountCents, method: input.method, description: input.note?.trim() || `Care visit ${v.data.date}`, links: { careVisitId: input.visitId }, reimbursable: v.data.lines.some((l) => l.billTo === 'owner') });
  b.effects.cashOutCents += input.amountCents;
  bumpMonth(b, input.datePaid, { cashOutCents: input.amountCents, [`expenses_${categoryId}`]: input.amountCents });
  b.update(v, { providerExpenseIds: [...(v.data.providerExpenseIds ?? []), expenseId] });
  b.line({ label: `Paid ${v.data.providerName}`, amountCents: -input.amountCents, kind: 'cash' });
  b.line({ label: 'Owner reimbursements are tracked on their care invoices, separately from this expense.', kind: 'info' });
  return b.finish(`Paid ${v.data.providerName} for care visit ${input.visitId}`);
}

/** Pure reconciliation (C5). `charges` = every charge of this visit; `expenses` = provider payments. */
export function careReconciliation(v: CareVisit, charges: Charge[], memosCents: number, expenses: { amountCents: number }[]): CareReconciliation {
  const billedCents = charges.filter((c) => c.status !== 'void').reduce((t, c) => t + c.amountCents, 0) - memosCents;
  const farmCents = v.lines.filter((l) => l.billTo === 'farm').reduce((t, l) => t + amountOf(l), 0);
  const actualCents = v.lines.reduce((t, l) => t + amountOf(l), 0);
  const paidToProviderCents = expenses.reduce((t, e) => t + e.amountCents, 0);
  return { billedCents, farmCents, actualCents, paidToProviderCents, differenceCents: paidToProviderCents - billedCents - farmCents };
}

/** Close the visit once actuals are in, owners are billed and the provider is paid. */
export async function reconcileCareVisit(ctx: Ctx, input: { visitId: string; acceptDifference?: boolean }): Promise<PostingPlan> {
  const b = builder(ctx, 'reconcileCareVisit');
  const v = await mustVisit(b, input.visitId);
  if (v.data.lines.some((l) => l.actualCents == null)) throw new EngineError('actuals-missing', 'Enter the actual amounts first');
  if (v.data.lines.some((l) => l.billTo === 'owner' && !l.chargeId && amountOf(l) > 0)) throw new EngineError('unbilled', 'Bill the owners first');
  if (!(v.data.providerExpenseIds ?? []).length) throw new EngineError('unpaid', 'Record the payment to the provider first');
  const charges = await b.query<Charge>('charges', [['sourceId', '==', input.visitId], ['date', '==', v.data.date]]);
  const care = charges.filter((c) => c.data.sourceType === 'care');
  let memos = 0;
  for (const base of new Set(care.map((c) => c.id.replace(/_r\d+$/, '')))) memos += (await b.query<{ amountCents: number }>('creditMemos', [['chargeBase', '==', base]])).reduce((t, m) => t + m.data.amountCents, 0);
  const expenses: { amountCents: number }[] = [];
  for (const id of v.data.providerExpenseIds ?? []) { const e = await b.get<{ amountCents: number }>(`expenses/${id}`); if (e) expenses.push(e.data); const x = await b.get<{ amountCents: number }>(`expenses/${id}_x`); if (x) expenses.push(x.data); }
  const r = careReconciliation(v.data, care.map((c) => c.data), memos, expenses);
  b.line({ label: `Billed to owners ${(r.billedCents / 100).toFixed(2)} + farm share ${(r.farmCents / 100).toFixed(2)}; paid to provider ${(r.paidToProviderCents / 100).toFixed(2)}`, kind: 'info' });
  if (r.differenceCents !== 0) {
    b.line({ label: `Difference of ${(Math.abs(r.differenceCents) / 100).toFixed(2)} (${r.differenceCents > 0 ? 'paid more than billed' : 'billed more than paid'})`, kind: 'warning' });
    if (!input.acceptDifference) throw new EngineError('difference', `Billed and paid differ by ${(Math.abs(r.differenceCents) / 100).toFixed(2)}. Check the amounts, or confirm to accept the difference.`);
  }
  b.update(v, { status: 'reconciled', reconciliation: r });
  return b.finish(`Reconciled care visit ${input.visitId}`);
}
