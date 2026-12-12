/**
 * Lessons, lesson credits and horse-use earnings (L2–L7, H1, H4, T1–T4).
 */
import type { Day } from '../../dates';
import { Doc, EngineError, PlanBuilder, PostingPlan } from '../plan';
import { rateAt } from '../rates';
import type { BoardCredit, CatalogRate, Charge, CreditLot, Horse, Invoice, Lesson } from '../types';
import { builder, bumpAccount, Ctx, financeSettings, mustAccount, neutralizeCharge, outstanding, P, postCharge, requireCents } from './common';

/** Oldest first, rider-restricted lots before shared family lots (L3, K2). */
export function pickLot(lots: Doc<CreditLot>[], riderId: string): Doc<CreditLot> | undefined {
  return lots
    .filter((l) => l.data.remainingUnits > 0 && (!l.data.riderId || l.data.riderId === riderId))
    .sort((a, b) => {
      const ra = a.data.riderId ? 0 : 1, rb = b.data.riderId ? 0 : 1;
      if (ra !== rb) return ra - rb;
      if (a.data.date !== b.data.date) return a.data.date < b.data.date ? -1 : 1;
      return a.id < b.id ? -1 : 1;
    })[0];
}

async function horseUseEarning(b: PlanBuilder, lesson: Lesson): Promise<{ ownerAccountId: string; cents: number; horseName: string } | null> {
  const s = await financeSettings(b);
  if (!s.horseUseEnabled || !lesson.horseId) return null;
  const horse = await b.get<Horse>(P.horse(lesson.horseId));
  if (!horse) return null;
  const h = horse.data;
  if (!h.classifications?.includes('private') || !h.lessonUse?.creditEligible || !h.ownerAccountId) return null;
  const cents = h.lessonUse.compensationCentsOverride ?? s.horseUseCentsPerLesson;
  return cents > 0 ? { ownerAccountId: h.ownerAccountId, cents, horseName: h.name } : null;
}

export interface CompleteLessonInput { lessonId: string; useCredit?: boolean; lotId?: string }

/** Settle a completed lesson: one credit if available, else a real lesson charge; plus horse-use earning. */
export async function completeLesson(ctx: Ctx, input: CompleteLessonInput): Promise<PostingPlan> {
  const b = builder(ctx, 'completeLesson');
  const lessonDoc = await b.must<Lesson>(P.lesson(input.lessonId), 'The lesson');
  const lesson = lessonDoc.data;
  if (!['scheduled', 'pending_settlement'].includes(lesson.status)) throw new EngineError('bad-status', `This lesson is ${lesson.status} and cannot be completed`);
  if (lesson.date > ctx.today) throw new EngineError('future-lesson', 'A lesson cannot be completed before its date');
  await mustAccount(b, lesson.accountId);
  const n = lesson.settlementRev ?? 0;

  let settlement: Lesson['settlement'];
  const lots = input.useCredit === false ? [] : await b.query<CreditLot>('creditLots', [['accountId', '==', lesson.accountId]]);
  const lot = input.lotId ? lots.find((l) => l.id === input.lotId) : pickLot(lots, lesson.riderId);
  if (input.lotId && (!lot || lot.data.remainingUnits < 1 || (lot.data.riderId && lot.data.riderId !== lesson.riderId))) {
    throw new EngineError('lot-unavailable', 'That credit package has no credits available for this rider');
  }
  if (lot) {
    const useId = `use_${lessonDoc.id}_r${n}`;
    b.update(lot, { remainingUnits: lot.data.remainingUnits - 1 });
    b.create(P.use(useId), { lotId: lot.id, lessonId: lessonDoc.id, accountId: lesson.accountId, units: 1, date: lesson.date });
    bumpAccount(b, lesson.accountId, { lessonCredits: -1 });
    b.line({ label: `Use 1 lesson credit (${lot.data.remainingUnits - 1} left in this package)`, units: -1, kind: 'credit' });
    settlement = { type: 'credit', ref: useId, lotId: lot.id };
  } else {
    const rate = await b.get<CatalogRate>(P.rate(lesson.lessonTypeId));
    const v = rateAt(rate?.data, lesson.date);
    const chargeId = `lesson_${lessonDoc.id}_r${n}`;
    postCharge(b, chargeId, {
      accountId: lesson.accountId, riderId: lesson.riderId, horseId: lesson.horseId ?? null, date: lesson.date,
      category: 'lessons', description: `${rate?.data.label ?? 'Lesson'} on ${lesson.date}`, qty: 1, unitCents: v.cents,
      amountCents: v.cents, sourceType: 'lesson', sourceId: lessonDoc.id, priceVersionId: v.id,
    });
    settlement = { type: 'charge', ref: chargeId };
  }

  const earn = await horseUseEarning(b, lesson);
  if (earn) {
    const earnId = `earn_${lessonDoc.id}_r${n}`;
    b.create(P.boardCredit(earnId), { accountId: earn.ownerAccountId, horseId: lesson.horseId, lessonId: lessonDoc.id, kind: 'earned', amountCents: earn.cents, date: lesson.date } satisfies BoardCredit);
    bumpAccount(b, earn.ownerAccountId, { boardCredit: earn.cents });
    b.line({ label: `Horse-use credit for ${earn.horseName}'s owner (noncash, board only)`, amountCents: earn.cents, kind: 'noncash' });
    settlement.earnId = earnId;
  }

  b.update(lessonDoc, { status: 'completed', settlement, settlementRev: n });
  return b.finish(`Completed lesson ${lesson.date} (${settlement.type === 'credit' ? 'credit used' : 'charged'})`);
}

export interface ReverseLessonInput { lessonId: string; reason: string; newStatus: 'scheduled' | 'canceled' }

/** Undo every financial effect of a lesson's settlement (L7, H4). History is kept; nothing is edited. */
export async function reverseLessonSettlement(ctx: Ctx, input: ReverseLessonInput): Promise<PostingPlan> {
  if (!input.reason?.trim()) throw new EngineError('reason-required', 'Please give a reason for the correction');
  const b = builder(ctx, 'reverseLessonSettlement');
  const lessonDoc = await b.must<Lesson>(P.lesson(input.lessonId), 'The lesson');
  const lesson = lessonDoc.data;
  if (lesson.status !== 'completed' || !lesson.settlement) throw new EngineError('not-completed', 'Only a completed lesson can be reversed');
  const n = lesson.settlementRev ?? 0;
  const s = lesson.settlement;

  if (s.type === 'credit') {
    const use = await b.must<{ lotId: string; accountId: string }>(P.use(s.ref!), 'The credit use');
    const lot = await b.must<CreditLot>(P.lot(use.data.lotId), 'The credit package');
    b.update(lot, { remainingUnits: lot.data.remainingUnits + 1 });
    b.create(P.use(`${s.ref}_x`), { lotId: lot.id, lessonId: lessonDoc.id, accountId: use.data.accountId, units: -1, date: ctx.today, reversalOf: s.ref });
    bumpAccount(b, use.data.accountId, { lessonCredits: 1 });
    b.line({ label: 'Return 1 lesson credit', units: 1, kind: 'credit' });
  } else if (s.type === 'charge') {
    const charge = await b.must<Charge>(P.charge(s.ref!), 'The lesson charge');
    await neutralizeCharge(b, charge, 'correction', `Lesson ${lesson.date} corrected: ${input.reason}`, `memo_${ctx.commandId}`);
  }
  if (s.earnId) {
    const earn = await b.must<BoardCredit>(P.boardCredit(s.earnId), 'The horse-use credit');
    b.create(P.boardCredit(`${s.earnId}_x`), { accountId: earn.data.accountId, horseId: earn.data.horseId, lessonId: lessonDoc.id, kind: 'reversed', amountCents: -earn.data.amountCents, date: ctx.today, reason: input.reason, reversalOf: s.earnId } satisfies BoardCredit);
    bumpAccount(b, earn.data.accountId, { boardCredit: -earn.data.amountCents });
    b.line({ label: 'Reverse horse-use credit (if already applied to board, it is recovered from future credits)', amountCents: -earn.data.amountCents, kind: 'noncash' });
  }
  b.update(lessonDoc, { status: input.newStatus, settlement: { type: 'none' }, settlementRev: n + 1, correctionReason: input.reason });
  return b.finish(`Reversed lesson ${lesson.date}: ${input.reason}`);
}

export type CoverMode = { mode: 'future' } | { mode: 'retro' } | { mode: 'custom'; lessonIds: string[] };

/** Is this lesson's charge still unpaid, so a credit may cover it (L5: paid lessons are not eligible)? */
async function coverableCharge(b: PlanBuilder, lesson: Doc<Lesson>): Promise<Doc<Charge> | null> {
  const s = lesson.data.settlement;
  if (lesson.data.status !== 'completed' || s?.type !== 'charge' || !s.ref) return null;
  const ch = await b.get<Charge>(P.charge(s.ref));
  if (!ch || ch.data.status === 'void' || ch.data.amountCents <= 0) return null;
  if (ch.data.status === 'open') return ch;
  const inv = await b.get<Invoice>(P.invoice(ch.data.invoiceId!));
  if (!inv || inv.data.status === 'void') return null;
  if (inv.data.status === 'draft') return ch;
  return outstanding(inv.data) >= ch.data.amountCents ? ch : null;
}

/** Use a lot (being created in this plan, or existing) to settle earlier charged lessons (L5, L6, T3). */
async function coverLessons(b: PlanBuilder, lotId: string, lot: CreditLot, accountId: string, cover: CoverMode): Promise<number> {
  if (cover.mode === 'future') return 0;
  let candidates: Doc<Lesson>[];
  if (cover.mode === 'custom') {
    candidates = [];
    for (const id of cover.lessonIds) candidates.push(await b.must<Lesson>(P.lesson(id), 'A selected lesson'));
  } else {
    candidates = (await b.query<Lesson>('lessons', [['accountId', '==', accountId], ['status', '==', 'completed']]))
      .sort((x, y) => (x.data.date === y.data.date ? (x.id < y.id ? -1 : 1) : x.data.date < y.data.date ? -1 : 1));
  }
  let used = 0;
  for (const lesson of candidates) {
    if (used >= lot.units) {
      if (cover.mode === 'custom') throw new EngineError('too-many', `This package has only ${lot.units} credits`);
      break;
    }
    const wrongRider = lot.riderId && lesson.data.riderId !== lot.riderId;
    const ch = lesson.data.accountId === accountId && !wrongRider ? await coverableCharge(b, lesson) : null;
    if (!ch) {
      if (cover.mode === 'custom') throw new EngineError('not-eligible', `The lesson on ${lesson.data.date} is not an unpaid charged lesson for this account${wrongRider ? ' and rider' : ''}`);
      continue;
    }
    const n = lesson.data.settlementRev ?? 0;
    const useId = `use_${lesson.id}_r${n}`;
    await neutralizeCharge(b, ch, 'retroReversal', `Lesson ${lesson.data.date} covered by credits`, `memo_${b.commandId}_${used}`);
    b.create(P.use(useId), { lotId, lessonId: lesson.id, accountId, units: 1, date: lesson.data.date });
    b.update(lesson, { settlement: { ...lesson.data.settlement, type: 'credit', ref: useId, lotId, coveredCharge: ch.id } });
    used++;
  }
  if (used) b.line({ label: `${used} earlier lesson${used > 1 ? 's' : ''} covered by these credits`, units: -used, kind: 'credit' });
  return used;
}

export interface PackagePurchaseInput { accountId: string; riderId?: string | null; packageId: string; day: Day; cover: CoverMode }

/** Record a lesson package: a real package charge and a lot of credits, available immediately (L2, Q-B1). */
export async function recordPackagePurchase(ctx: Ctx, input: PackagePurchaseInput): Promise<PostingPlan> {
  const b = builder(ctx, 'recordPackagePurchase');
  await mustAccount(b, input.accountId);
  const rate = await b.must<CatalogRate>(P.rate(input.packageId), 'The package');
  const units = rate.data.units ?? 0;
  if (!Number.isInteger(units) || units < 1) throw new EngineError('bad-package', 'This package has no lesson count set');
  const v = rateAt(rate.data, input.day);
  const chargeId = `pkg_${ctx.commandId}`;
  const lotId = `lot_${ctx.commandId}`;
  postCharge(b, chargeId, {
    accountId: input.accountId, riderId: input.riderId ?? null, date: input.day, category: 'lessonPackages',
    description: `${rate.data.label ?? 'Lesson package'} (${units} lessons)`, qty: 1, unitCents: v.cents, amountCents: v.cents,
    sourceType: 'package', sourceId: lotId, priceVersionId: v.id,
  });
  const lot: CreditLot = { accountId: input.accountId, riderId: input.riderId ?? null, kind: 'package', units, remainingUnits: units, unitValueCents: Math.round(v.cents / units), sourceChargeId: chargeId, date: input.day };
  b.create(P.lot(lotId), { ...lot });
  bumpAccount(b, input.accountId, { lessonCredits: units });
  b.line({ label: `${units} lesson credits added`, units, kind: 'credit' });
  const used = await coverLessons(b, lotId, lot, input.accountId, input.cover);
  if (used) { b.update({ path: P.lot(lotId), id: lotId, data: lot, rev: 0 }, { remainingUnits: units - used }); bumpAccount(b, input.accountId, { lessonCredits: -used }); }
  b.line({ label: `Lesson credits remaining in this package: ${units - used}`, kind: 'info' });
  return b.finish(`Package ${rate.data.label ?? input.packageId}: ${units} credits${used ? `, ${used} applied to earlier lessons` : ''}`);
}

export interface TradeCreditInput { accountId: string; riderId?: string | null; units: number; day: Day; description: string; valueMemoCents?: number | null; cover: CoverMode }

/** Trade (barter) lesson credits: noncash, no revenue, no cash (L6). */
export async function addTradeCredit(ctx: Ctx, input: TradeCreditInput): Promise<PostingPlan> {
  if (!Number.isInteger(input.units) || input.units < 1 || input.units > 200) throw new EngineError('bad-units', 'Enter a whole number of lessons');
  if (!input.description?.trim()) throw new EngineError('description-required', 'Describe what the trade is for');
  if (input.valueMemoCents != null) requireCents(input.valueMemoCents, 'Trade value');
  const b = builder(ctx, 'addTradeCredit');
  await mustAccount(b, input.accountId);
  const lotId = `lot_${ctx.commandId}`;
  const lot: CreditLot = { accountId: input.accountId, riderId: input.riderId ?? null, kind: 'trade', units: input.units, remainingUnits: input.units, description: input.description, tradeValueCents: input.valueMemoCents ?? null, date: input.day };
  b.create(P.lot(lotId), { ...lot });
  bumpAccount(b, input.accountId, { lessonCredits: input.units });
  b.line({ label: `${input.units} trade lesson credits (noncash)`, units: input.units, kind: 'credit' });
  const used = await coverLessons(b, lotId, lot, input.accountId, input.cover);
  if (used) { b.update({ path: P.lot(lotId), id: lotId, data: lot, rev: 0 }, { remainingUnits: input.units - used }); bumpAccount(b, input.accountId, { lessonCredits: -used }); }
  return b.finish(`Trade credits: ${input.units} (${input.description})`);
}
