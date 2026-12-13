import { beforeEach, describe, expect, it } from 'vitest';
import {
  MemoryStore, PostingPlan, PlanBuilder, financeSettings, Ctx, StalePreviewError, EngineError,
  completeLesson, reverseLessonSettlement, recordPackagePurchase, addTradeCredit,
  createDraftInvoice, finalizeInvoice, voidInvoice, discardDraftInvoice, invoiceStatus, editDraftInvoice, addChargeToDraft, changeDraftLine, markInvoiceSent,
  recordPayment, applyAccountCredit, reverseAllocation, refundPayment, suggestAllocation,
  runBoardForAccount, correctBoardCharge, setBoardRunStatus,
  recordCharges, recordExpense, reverseExpense, adjustHorseUseCredit, recordOpeningBalance,
  saveCareVisit, billCareVisit, recordCareActuals, payCareProvider, reconcileCareVisit, completeCareVisit, type CareVisit,
  accountPosition, accountStatement, moneyPosition, cashSummary, chargesByCategory,
  type Charge, type Invoice, type Payment, type CreditMemo, type CreditLot, type BoardCredit, type Allocation,
} from '../src';

let store: MemoryStore;
let seq = 0;
const TODAY = '2027-01-31';
const ctx = (today = TODAY): Ctx => ({ reader: store, commandId: `cmd${String(++seq).padStart(6, '0')}`, actorUid: 'owner1', today });
async function run<I>(fn: (c: Ctx, i: I) => Promise<PostingPlan>, input: I, today = TODAY): Promise<PostingPlan> {
  const plan = await fn(ctx(today), input);
  await store.commit(plan);
  return plan;
}
const doc = async <T,>(path: string) => (await store.get<T>(path))!.data;
const lesson = (id: string, date: string, extra: Record<string, unknown> = {}) =>
  store.seed(`lessons/${id}`, { date, lessonTypeId: 'lesson_private', accountId: 'acc1', riderId: 'r1', horseId: 'h2', status: 'scheduled', ...extra });

function position(accountId: string) {
  return accountPosition(accountId, {
    charges: store.all<Charge>('charges'), allocations: store.all<Allocation>('allocations'), payments: store.all<Payment>('payments'),
    memos: store.all<CreditMemo>('creditMemos'), lots: store.all<CreditLot>('creditLots'), boardCredits: store.all<BoardCredit>('boardCredits'),
  });
}

/** Caches must always equal a full recomputation from source records. */
function checkInvariants() {
  for (const acc of ['acc1', 'acc2']) {
    const p = position(acc);
    type Summary = { id: string; receivableCents?: number; unallocatedCents?: number; unappliedCreditCents?: number; lessonCredits?: number; boardCreditCents?: number };
    const s: Partial<Summary> = store.all<Summary>('accountSummaries').find((x) => x.id === acc) ?? {};
    expect(s.receivableCents ?? 0, `${acc} receivable cache`).toBe(p.receivableCents);
    expect(s.unallocatedCents ?? 0, `${acc} unallocated cache`).toBe(p.unallocatedPaymentCents);
    expect(s.unappliedCreditCents ?? 0, `${acc} unapplied cache`).toBe(p.unappliedCreditCents);
    expect(s.lessonCredits ?? 0, `${acc} credits cache`).toBe(p.lessonCredits + p.tradeCredits);
    expect(s.boardCreditCents ?? 0, `${acc} horse-use cache`).toBe(p.horseUseCents);
  }
  // R2-3: the shared money figures always add back up to the ledger balance.
  for (const acc of ['acc1', 'acc2']) {
    type Summary = { id: string; unallocatedCents?: number; unappliedCreditCents?: number };
    const m = moneyPosition({ charges: store.all<Charge>('charges'), invoices: store.all<Invoice>('invoices').filter((i) => i.status !== 'void'), credits: store.all<Summary>('accountSummaries') }, TODAY, acc);
    expect(m.unbilledCents + m.draftCents + m.unpaidCents - m.creditCents, `${acc} money figures add up`).toBe(position(acc).balanceDueCents);
  }
  const allocs = store.all<Allocation & { id: string }>('allocations');
  for (const inv of store.all<Invoice & { id: string }>('invoices')) {
    const paid = allocs.filter((a) => a.invoiceId === inv.id && a.fromType === 'payment').reduce((s, a) => s + a.amountCents, 0);
    const credited = allocs.filter((a) => a.invoiceId === inv.id && a.fromType === 'creditMemo').reduce((s, a) => s + a.amountCents, 0);
    expect(inv.paidCents).toBe(paid);
    expect(inv.creditedCents).toBe(credited);
    expect(inv.totalCents - paid - credited).toBeGreaterThanOrEqual(0);
  }
  for (const lot of store.all<CreditLot>('creditLots')) expect(lot.remainingUnits).toBeGreaterThanOrEqual(0);
  for (const p of store.all<Payment>('payments')) expect(p.unallocatedCents).toBeGreaterThanOrEqual(0);
}

async function invoiceAll(accountId: string, issueDate = TODAY): Promise<string> {
  const open = store.all<Charge & { id: string }>('charges').filter((c) => c.accountId === accountId && c.status === 'open').map((c) => c.id);
  const plan = await run(createDraftInvoice, { accountId, chargeIds: open, issueDate });
  const id = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
  await run(finalizeInvoice, { invoiceId: id, snapshot: { businessName: 'Southern Crown Equestrian' } });
  return id;
}

beforeEach(() => {
  store = new MemoryStore();
  seq = 0;
  store.seed('accounts/acc1', { name: 'Rider family', status: 'active' });
  store.seed('accounts/acc2', { name: 'Horse owner', status: 'active' });
  store.seed('catalogRates/lesson_private', { label: 'Private lesson', priceVersions: [{ id: 'v1', effective: '2026-01-01', cents: 7500 }] });
  store.seed('catalogRates/pkg8', { label: 'Eight-lesson package', units: 8, priceVersions: [{ id: 'p8', effective: '2026-01-01', cents: 44000 }] });
  store.seed('catalogRates/pkg4', { label: 'Four-lesson package', units: 4, priceVersions: [{ id: 'p4', effective: '2026-01-01', cents: 24000 }] });
  store.seed('catalogRates/board_full', { label: 'Full board', priceVersions: [{ id: 'b1', effective: '2026-01-01', cents: 75000 }] });
  store.seed('horses/h1', { name: 'Biscuit', classifications: ['private'], ownerAccountId: 'acc2', lessonUse: { eligible: true, creditEligible: true } });
  store.seed('horses/h2', { name: 'Maple', classifications: ['farm', 'lesson'], lessonUse: { eligible: true } });
});

describe('lessons and credits', () => {
  it('T1: $440 package paid gives 8 credits; one lesson leaves 7; cash stays $440', async () => {
    await run(recordPackagePurchase, { accountId: 'acc1', packageId: 'pkg8', day: '2027-01-02', cover: { mode: 'future' } });
    const inv = await invoiceAll('acc1', '2027-01-02');
    await run(recordPayment, { accountId: 'acc1', day: '2027-01-02', amountCents: 44000, method: 'check', allocations: [{ invoiceId: inv, amountCents: 44000 }] });
    expect(position('acc1').lessonCredits).toBe(8);
    lesson('L1', '2027-01-05');
    const plan = await run(completeLesson, { lessonId: 'L1' });
    expect(plan.effects.receivableCents).toBe(0);
    expect(plan.effects.cashInCents).toBe(0);
    expect(position('acc1').lessonCredits).toBe(7);
    expect(position('acc1').balanceDueCents).toBe(0);
    expect(cashSummary({ payments: store.all('payments'), expenses: [] }, '2027-01-01', '2027-01-31').netCashInCents).toBe(44000);
    checkInvariants();
  });

  it('T2: a lesson without credit creates a $75 charge; cash unchanged', async () => {
    lesson('L1', '2027-01-05');
    const plan = await run(completeLesson, { lessonId: 'L1' });
    expect(plan.effects.receivableCents).toBe(7500);
    expect(plan.effects.cashInCents).toBe(0);
    expect((await doc<Charge>('charges/lesson_L1_r0')).amountCents).toBe(7500);
    expect(position('acc1').receivableCents).toBe(7500);
    checkInvariants();
  });

  it('uses rider-restricted lots before shared family lots, oldest first', async () => {
    await run(recordPackagePurchase, { accountId: 'acc1', packageId: 'pkg4', day: '2027-01-01', cover: { mode: 'future' } });            // shared
    await run(recordPackagePurchase, { accountId: 'acc1', riderId: 'r2', packageId: 'pkg4', day: '2027-01-02', cover: { mode: 'future' } }); // r2 only
    lesson('L1', '2027-01-05', { riderId: 'r2' });
    lesson('L2', '2027-01-05', { riderId: 'r1' });
    await run(completeLesson, { lessonId: 'L1' });
    await run(completeLesson, { lessonId: 'L2' });
    expect((await doc<CreditLot>('creditLots/lot_cmd000002')).remainingUnits).toBe(3); // r2 lot used for r2
    expect((await doc<CreditLot>('creditLots/lot_cmd000001')).remainingUnits).toBe(3); // shared lot used for r1
    checkInvariants();
  });

  it('T3: retroactive package covers unpaid lessons oldest first with no duplicate revenue', async () => {
    lesson('L1', '2027-01-03'); lesson('L2', '2027-01-04'); lesson('L3', '2027-01-06');
    await run(completeLesson, { lessonId: 'L1' });
    await run(completeLesson, { lessonId: 'L2' });
    const inv = await invoiceAll('acc1', '2027-01-05');                       // L1 + L2 on a finalized invoice
    await run(recordPayment, { accountId: 'acc1', day: '2027-01-05', amountCents: 7500, method: 'cash', allocations: [{ invoiceId: inv, amountCents: 7500 }] }); // half paid
    await run(completeLesson, { lessonId: 'L3' });                            // open charge
    expect(position('acc1').receivableCents).toBe(15000);

    const plan = await run(recordPackagePurchase, { accountId: 'acc1', packageId: 'pkg4', day: '2027-01-10', cover: { mode: 'retro' } });
    // Invoice outstanding is $75, so only one of its two lessons is still unpaid and coverable; L3 (open) is covered too.
    expect((await doc<Charge>('charges/lesson_L3_r0')).status).toBe('void');
    const invNow = await doc<Invoice>(`invoices/${inv}`);
    expect(invNow.creditedCents).toBe(7500);
    expect(invoiceStatus(invNow, '2027-01-10')).toBe('paid');
    expect(invNow.lines!.length).toBe(2);                                     // finalized invoice untouched
    expect(position('acc1').lessonCredits).toBe(2);
    expect(position('acc1').receivableCents).toBe(24000);                     // just the package
    expect(plan.preview.some((l) => l.label.includes('covered by these credits'))).toBe(true);
    // Revenue view: lesson charges net of retro memos, plus package; no double count.
    const lessonsNet = (chargesByCategory(store.all('charges'), '2027-01-01', '2027-01-31').lessons ?? 0) - store.all<CreditMemo>('creditMemos').filter((m) => m.reason === 'retroReversal').reduce((s, m) => s + m.amountCents, 0);
    expect(lessonsNet).toBe(7500);                                            // only the paid lesson remains as lesson revenue
    checkInvariants();
  });

  it('custom retro selection refuses paid or ineligible lessons', async () => {
    lesson('L1', '2027-01-03');
    await run(completeLesson, { lessonId: 'L1' });
    const inv = await invoiceAll('acc1', '2027-01-05');
    await run(recordPayment, { accountId: 'acc1', day: '2027-01-05', amountCents: 7500, method: 'cash', allocations: [{ invoiceId: inv, amountCents: 7500 }] });
    await expect(recordPackagePurchase(ctx(), { accountId: 'acc1', packageId: 'pkg4', day: '2027-01-10', cover: { mode: 'custom', lessonIds: ['L1'] } })).rejects.toThrow(/not an unpaid/);
  });

  it('trade credits are noncash and can cover an open lesson charge', async () => {
    lesson('L1', '2027-01-03');
    await run(completeLesson, { lessonId: 'L1' });
    const plan = await run(addTradeCredit, { accountId: 'acc1', units: 2, day: '2027-01-08', description: 'Barn chores', valueMemoCents: 15000, cover: { mode: 'retro' } });
    expect(plan.effects.cashInCents).toBe(0);
    expect(position('acc1').receivableCents).toBe(0);
    expect(position('acc1').tradeCredits).toBe(1);
    checkInvariants();
  });

  it('T4: three uses of a private horse give a traceable $30 noncash credit to its owner', async () => {
    for (const id of ['L1', 'L2', 'L3']) { lesson(id, '2027-01-05', { horseId: 'h1' }); await run(completeLesson, { lessonId: id }); }
    expect(position('acc2').horseUseCents).toBe(3000);
    expect(store.all<BoardCredit & { id: string }>('boardCredits').map((e) => e.id).sort()).toEqual(['earn_L1_r0', 'earn_L2_r0', 'earn_L3_r0']);
    expect(cashSummary({ payments: store.all('payments'), expenses: [] }, '2027-01-01', '2027-12-31').netCashInCents).toBe(0);
    checkInvariants();
  });

  it('a lesson cannot be completed twice, and future lessons cannot be completed', async () => {
    lesson('L1', '2027-01-05');
    await run(completeLesson, { lessonId: 'L1' });
    await expect(completeLesson(ctx(), { lessonId: 'L1' })).rejects.toThrow(/completed/);
    lesson('L9', '2027-02-05');
    await expect(completeLesson(ctx(), { lessonId: 'L9' })).rejects.toThrow(/before its date/);
  });
});

describe('corrections', () => {
  it('reversing a credit lesson returns the credit and the horse-use earning; re-completion uses revision r1', async () => {
    await run(recordPackagePurchase, { accountId: 'acc1', packageId: 'pkg4', day: '2027-01-01', cover: { mode: 'future' } });
    lesson('L1', '2027-01-05', { horseId: 'h1' });
    await run(completeLesson, { lessonId: 'L1' });
    await run(reverseLessonSettlement, { lessonId: 'L1', reason: 'Wrong horse', newStatus: 'scheduled' });
    expect(position('acc1').lessonCredits).toBe(4);
    expect(position('acc2').horseUseCents).toBe(0);
    store.seed('lessons/L1', { ...(await doc<Record<string, unknown>>('lessons/L1')), horseId: 'h2', rev: (await store.get('lessons/L1'))!.rev });
    await run(completeLesson, { lessonId: 'L1' });
    expect(await store.get('creditUses/use_L1_r1')).not.toBeNull();
    expect(position('acc1').lessonCredits).toBe(3);
    checkInvariants();
  });

  it('reversing a charged lesson on a paid, finalized invoice leaves the invoice unchanged and credits the account', async () => {
    lesson('L1', '2027-01-05');
    await run(completeLesson, { lessonId: 'L1' });
    const inv = await invoiceAll('acc1');
    await run(recordPayment, { accountId: 'acc1', day: TODAY, amountCents: 7500, method: 'venmo', allocations: [{ invoiceId: inv, amountCents: 7500 }] });
    const before = await doc<Invoice>(`invoices/${inv}`);
    await run(reverseLessonSettlement, { lessonId: 'L1', reason: 'Lesson did not happen', newStatus: 'canceled' });
    const after = await doc<Invoice>(`invoices/${inv}`);
    expect(after.lines).toEqual(before.lines);
    expect(after.totalCents).toBe(7500);
    expect(after.paidCents).toBe(7500);
    const p = position('acc1');
    expect(p.unappliedCreditCents).toBe(7500);                                // credit on account, not cash
    expect(p.balanceDueCents).toBe(-7500);
    expect(cashSummary({ payments: store.all('payments'), expenses: [] }, '2027-01-01', '2027-12-31').netCashInCents).toBe(7500);
    checkInvariants();
  });

  it('H4: reversing a horse-use credit already applied to finalized board leaves a negative carry-forward', async () => {
    store.seed('boardAssignments/a1', { horseId: 'h1', accountId: 'acc2', boardTypeId: 'board_full', start: '2026-06-01' });
    lesson('L1', '2027-01-05', { horseId: 'h1' });
    await run(completeLesson, { lessonId: 'L1' });
    const plan = await run(runBoardForAccount, { month: '2027-01', accountId: 'acc2' });
    const inv = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
    await run(finalizeInvoice, { invoiceId: inv, snapshot: {} });
    expect((await doc<Invoice>(`invoices/${inv}`)).totalCents).toBe(74000);
    await run(reverseLessonSettlement, { lessonId: 'L1', reason: 'Entered in error', newStatus: 'canceled' });
    expect(position('acc2').horseUseCents).toBe(-1000);
    expect((await doc<Invoice>(`invoices/${inv}`)).totalCents).toBe(74000);
    // A later earning first repays the negative balance.
    lesson('L2', '2027-01-20', { horseId: 'h1' });
    await run(completeLesson, { lessonId: 'L2' });
    expect(position('acc2').horseUseCents).toBe(0);
    // Owner can write off a balance with a reason.
    await run(adjustHorseUseCredit, { accountId: 'acc2', amountCents: 500, day: TODAY, reason: 'Goodwill' });
    expect(position('acc2').horseUseCents).toBe(500);
    checkInvariants();
  });
});

describe('invoices and payments', () => {
  it('T8: $300 against a $750 invoice is partial with $450 outstanding; overdue after the due date', async () => {
    await run(recordCharges, { accountId: 'acc1', day: TODAY, sourceType: 'custom', sourceId: 'x1', lines: [{ key: 'a', description: 'Training', category: 'training', qty: 1, unitCents: 75000 }] });
    const inv = await invoiceAll('acc1');
    await run(recordPayment, { accountId: 'acc1', day: TODAY, amountCents: 30000, method: 'cash', allocations: [{ invoiceId: inv, amountCents: 30000 }] });
    const i = await doc<Invoice>(`invoices/${inv}`);
    expect(invoiceStatus(i, TODAY)).toBe('partial');
    expect(i.totalCents - i.paidCents - i.creditedCents).toBe(45000);
    expect(invoiceStatus(i, '2027-03-01')).toBe('overdue');
    checkInvariants();
  });

  it('invoice numbers are sequential per year and never reused after void', async () => {
    await run(recordCharges, { accountId: 'acc1', day: TODAY, sourceType: 'custom', sourceId: 'x1', lines: [{ key: 'a', description: 'A', category: 'misc', qty: 1, unitCents: 1000 }] });
    const a = await invoiceAll('acc1');
    expect((await doc<Invoice>(`invoices/${a}`)).number).toBe('SCE-2027-0001');
    await run(voidInvoice, { invoiceId: a, reason: 'Wrong client' });
    const b = await invoiceAll('acc1');                                       // reissue the same charge
    expect((await doc<Invoice>(`invoices/${b}`)).number).toBe('SCE-2027-0002');
    checkInvariants();
  });

  it('finalized invoices snapshot remaining lesson credits with an as-of date', async () => {
    await run(recordPackagePurchase, { accountId: 'acc1', packageId: 'pkg8', day: '2027-01-02', cover: { mode: 'future' } });
    const inv = await invoiceAll('acc1');
    const snap = (await doc<Invoice>(`invoices/${inv}`)).snapshot!;
    expect(snap.remainingLessonCredits).toBe(8);
    expect(snap.creditsAsOf).toBe(TODAY);
  });

  it('a draft can be discarded and its charges return to open', async () => {
    lesson('L1', '2027-01-05');
    await run(completeLesson, { lessonId: 'L1' });
    const plan = await run(createDraftInvoice, { accountId: 'acc1', chargeIds: ['lesson_L1_r0'], issueDate: TODAY });
    const id = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
    await run(discardDraftInvoice, { invoiceId: id });
    expect((await doc<Charge>('charges/lesson_L1_r0')).status).toBe('open');
    checkInvariants();
  });

  it('R2-10: a draft can gain a charge, change a line and drop a line without losing the receivable', async () => {
    lesson('L1', '2027-01-05');
    await run(completeLesson, { lessonId: 'L1' });
    await run(recordCharges, { accountId: 'acc1', day: '2027-01-10', sourceType: 'care', sourceId: 'v1', lines: [{ key: 'farrier', description: 'Trim', category: 'farrier', qty: 1, unitCents: 6000 }] });
    const plan = await run(createDraftInvoice, { accountId: 'acc1', chargeIds: ['lesson_L1_r0', 'care_v1_farrier_r0'], issueDate: TODAY });
    const id = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
    const owedBefore = position('acc1').balanceDueCents;
    // Add a charge straight onto the draft: the client now owes more, and the draft total follows.
    await run(addChargeToDraft, { invoiceId: id, description: 'Fly spray', category: 'other', qty: 2, unitCents: 1250, day: TODAY });
    let inv = await doc<Invoice>(`invoices/${id}`);
    expect(inv.totalCents).toBe(7500 + 6000 + 2500);
    expect(position('acc1').balanceDueCents).toBe(owedBefore + 2500);
    checkInvariants();
    // Care lines are corrected on the visit; other lines can change here.
    await expect(changeDraftLine(ctx(), { invoiceId: id, chargeId: 'care_v1_farrier_r0', newAmountCents: 6500, reason: 'x' })).rejects.toThrow(/Barn Care/);
    const spray = inv.chargeIds.find((c) => c.startsWith('custom_'))!;
    await run(changeDraftLine, { invoiceId: id, chargeId: spray, newAmountCents: 3000, reason: 'Three bottles' });
    inv = await doc<Invoice>(`invoices/${id}`);
    expect(inv.totalCents).toBe(7500 + 6000 + 3000);
    expect(inv.chargeIds).not.toContain(spray);
    checkInvariants();
    // Lesson lines are changed from the lesson, not here.
    await expect(changeDraftLine(ctx(), { invoiceId: id, chargeId: 'lesson_L1_r0', newAmountCents: 5000, reason: 'x' })).rejects.toThrow(/lesson or package/);
    // Take the lesson off the draft: it is still owed and waits to be invoiced.
    const owed = position('acc1').balanceDueCents;
    await run(editDraftInvoice, { invoiceId: id, remove: ['lesson_L1_r0'] });
    expect((await doc<Charge>('charges/lesson_L1_r0')).status).toBe('open');
    expect(position('acc1').balanceDueCents).toBe(owed);
    checkInvariants();
    // Finalize: the snapshot has exactly the lines left, and it can no longer be edited.
    await run(finalizeInvoice, { invoiceId: id, snapshot: {} });
    inv = await doc<Invoice>(`invoices/${id}`);
    expect(inv.lines!.map((l) => l.amountCents).sort()).toEqual([3000, 6000]);
    await expect(addChargeToDraft(ctx(), { invoiceId: id, description: 'x', category: 'other', qty: 1, unitCents: 100, day: TODAY })).rejects.toThrow(/draft/);
    await expect(changeDraftLine(ctx(), { invoiceId: id, chargeId: inv.chargeIds[0]!, newAmountCents: 100, reason: 'x' })).rejects.toThrow(/draft/);
    checkInvariants();
  });

  it('R2-10: marking sent records the day only, never before the invoice date or in the future, and can be undone', async () => {
    lesson('L1', '2027-01-05');
    await run(completeLesson, { lessonId: 'L1' });
    const id = await invoiceAll('acc1', '2027-01-20');
    const before = await doc<Invoice>(`invoices/${id}`);
    await expect(markInvoiceSent(ctx(), { invoiceId: id, day: '2027-01-19' })).rejects.toThrow(/before its date/);
    await expect(markInvoiceSent(ctx(), { invoiceId: id, day: '2027-02-02' })).rejects.toThrow(/future/);
    const plan = await run(markInvoiceSent, { invoiceId: id, day: '2027-01-22' });
    const w = plan.writes.find((x) => x.path === `invoices/${id}`)!;
    expect(Object.keys(w.data).filter((k) => !['rev', 'updatedAt', 'updatedBy', 'commandId'].includes(k))).toEqual(['sentOn']);
    const after = await doc<Invoice>(`invoices/${id}`);
    expect(after.sentOn).toBe('2027-01-22');
    expect(after.totalCents).toBe(before.totalCents);
    await run(markInvoiceSent, { invoiceId: id, day: null });
    expect((await doc<Invoice>(`invoices/${id}`)).sentOn).toBeNull();
    checkInvariants();
  });

  it('R2-10: paying in full twice is refused, so a double tap cannot record two payments', async () => {
    lesson('L1', '2027-01-05');
    await run(completeLesson, { lessonId: 'L1' });
    const id = await invoiceAll('acc1');
    const pay = { accountId: 'acc1', day: TODAY, amountCents: 7500, method: 'check', allocations: [{ invoiceId: id, amountCents: 7500 }] };
    const a = await recordPayment(ctx(), pay);
    const b = await recordPayment(ctx(), pay);                       // prepared from the same screen before the first saved
    await store.commit(a);
    await expect(store.commit(b)).rejects.toThrow();                // the invoice changed underneath it
    expect(invoiceStatus(await doc<Invoice>(`invoices/${id}`), TODAY)).toBe('paid');
    await expect(recordPayment(ctx(), pay)).rejects.toThrow(/outstanding/);
    checkInvariants();
  });

  it('unallocated payment stays as account credit, can be applied later, and only unallocated money is refundable', async () => {
    const pay = await run(recordPayment, { accountId: 'acc1', day: TODAY, amountCents: 10000, method: 'cash', allocations: [] });
    const payId = pay.writes.find((w) => w.path.startsWith('payments/'))!.path.split('/')[1]!;
    expect(position('acc1').balanceDueCents).toBe(-10000);
    lesson('L1', '2027-01-05');
    await run(completeLesson, { lessonId: 'L1' });
    const inv = await invoiceAll('acc1');
    const sugg = suggestAllocation(store.all<Invoice & { id: string }>('invoices').map((i) => ({ id: i.id, data: i })), 10000);
    expect(sugg).toEqual([{ invoiceId: inv, amountCents: 7500 }]);
    await run(applyAccountCredit, { fromType: 'payment', fromId: payId, day: TODAY, allocations: sugg });
    expect(invoiceStatus(await doc<Invoice>(`invoices/${inv}`), TODAY)).toBe('paid');
    await expect(refundPayment(ctx(), { paymentId: payId, amountCents: 5000, day: TODAY, method: 'cash', reason: 'Overpaid' })).rejects.toThrow(/Only unallocated/);
    await run(refundPayment, { paymentId: payId, amountCents: 2500, day: TODAY, method: 'cash', reason: 'Overpaid' });
    const cash = cashSummary({ payments: store.all('payments'), expenses: [] }, '2027-01-01', '2027-12-31');
    expect(cash).toMatchObject({ receivedCents: 10000, refundedCents: 2500, netCashInCents: 7500 });
    expect(position('acc1').balanceDueCents).toBe(0);
    checkInvariants();
  });

  it('reversing an allocation returns money to the payment without changing cash', async () => {
    lesson('L1', '2027-01-05');
    await run(completeLesson, { lessonId: 'L1' });
    const inv = await invoiceAll('acc1');
    const pay = await run(recordPayment, { accountId: 'acc1', day: TODAY, amountCents: 7500, method: 'check', allocations: [{ invoiceId: inv, amountCents: 7500 }] });
    const allocId = pay.writes.find((w) => w.path.startsWith('allocations/'))!.path.split('/')[1]!;
    await run(reverseAllocation, { allocationId: allocId, reason: 'Applied to wrong invoice' });
    expect(invoiceStatus(await doc<Invoice>(`invoices/${inv}`), TODAY)).toBe('unpaid');
    expect(position('acc1').unallocatedPaymentCents).toBe(7500);
    await expect(reverseAllocation(ctx(), { allocationId: allocId, reason: 'again' })).rejects.toThrow(/already reversed/);
    checkInvariants();
  });

  it('refuses over-allocation and allocation to another account', async () => {
    lesson('L1', '2027-01-05');
    await run(completeLesson, { lessonId: 'L1' });
    const inv = await invoiceAll('acc1');
    await expect(recordPayment(ctx(), { accountId: 'acc1', day: TODAY, amountCents: 9000, method: 'cash', allocations: [{ invoiceId: inv, amountCents: 9000 }] })).rejects.toThrow(/outstanding/);
    await expect(recordPayment(ctx(), { accountId: 'acc2', day: TODAY, amountCents: 7500, method: 'cash', allocations: [{ invoiceId: inv, amountCents: 7500 }] })).rejects.toThrow(/another account/);
  });
});

describe('board', () => {
  beforeEach(() => store.seed('boardAssignments/a1', { horseId: 'h1', accountId: 'acc2', boardTypeId: 'board_full', start: '2026-06-01' }));

  it('T5: $750 board minus $30 horse-use credit is $720; re-running creates no duplicates', async () => {
    for (const id of ['L1', 'L2', 'L3']) { lesson(id, '2027-01-05', { horseId: 'h1' }); await run(completeLesson, { lessonId: id }); }
    const plan = await run(runBoardForAccount, { month: '2027-01', accountId: 'acc2' });
    const inv = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
    expect((await doc<Invoice>(`invoices/${inv}`)).totalCents).toBe(72000);
    expect((await doc<Invoice>(`invoices/${inv}`)).dueDate).toBe('2027-01-31');
    await expect(runBoardForAccount(ctx(), { month: '2027-01', accountId: 'acc2' })).rejects.toThrow(/already recorded/);
    expect(position('acc2').horseUseCents).toBe(0);
    checkInvariants();
  });

  it('T6: credit never takes board below $0 and the excess carries forward', async () => {
    await run(adjustHorseUseCredit, { accountId: 'acc2', amountCents: 80000, day: '2027-01-01', reason: 'Test grant' });
    const plan = await run(runBoardForAccount, { month: '2027-01', accountId: 'acc2' });
    const inv = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
    expect((await doc<Invoice>(`invoices/${inv}`)).totalCents).toBe(0);
    expect(position('acc2').horseUseCents).toBe(5000);
    checkInvariants();
  });

  it('prorates a mid-month start by actual days', async () => {
    store.seed('boardAssignments/a2', { horseId: 'h2', accountId: 'acc1', boardTypeId: 'board_full', start: '2027-02-15' });
    await run(runBoardForAccount, { month: '2027-02', accountId: 'acc1' }, '2027-02-15');
    expect((await doc<Charge>('charges/board_a2_2027-02_r0')).amountCents).toBe(37500); // 14/28 × 750
  });

  it('a batch can resume: accounts already done are skipped, others proceed; later assignments are supplemental', async () => {
    store.seed('boardAssignments/a2', { horseId: 'h2', accountId: 'acc1', boardTypeId: 'board_full', start: '2026-06-01' });
    await run(runBoardForAccount, { month: '2027-01', accountId: 'acc2' });
    // (device interrupted here) resume:
    await expect(runBoardForAccount(ctx(), { month: '2027-01', accountId: 'acc2' })).rejects.toThrow(/already recorded/);
    await run(runBoardForAccount, { month: '2027-01', accountId: 'acc1' });
    await run(setBoardRunStatus, { month: '2027-01', status: 'finalized' });
    store.seed('boardAssignments/a3', { horseId: 'h3', accountId: 'acc2', boardTypeId: 'board_full', start: '2027-01-20', rateCentsOverride: 60000 });
    const supp = await run(runBoardForAccount, { month: '2027-01', accountId: 'acc2' });
    expect(supp.summary).toMatch(/supplemental/);
    expect((await doc<Charge>('charges/board_a3_2027-01_r0')).amountCents).toBe(23226); // 12/31 × 600 = 232.258 → 232.26
    const prog = await doc<{ invoiceIds: string[] }>('boardRuns/2027-01/accounts/acc2');
    expect(prog.invoiceIds.length).toBe(2);
    checkInvariants();
  });

  it('corrections on a finalized board invoice never edit it: increase posts a supplemental charge, decrease a credit memo', async () => {
    const plan = await run(runBoardForAccount, { month: '2027-01', accountId: 'acc2' });
    const inv = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
    await run(finalizeInvoice, { invoiceId: inv, snapshot: {} });
    await run(recordPayment, { accountId: 'acc2', day: TODAY, amountCents: 75000, method: 'check', allocations: [{ invoiceId: inv, amountCents: 75000 }] });
    const before = await doc<Invoice>(`invoices/${inv}`);
    await run(correctBoardCharge, { chargeId: 'board_a1_2027-01_r0', newAmountCents: 70000, reason: 'Agreed discount' });
    const after = await doc<Invoice>(`invoices/${inv}`);
    expect(after.lines).toEqual(before.lines);
    expect(position('acc2').unappliedCreditCents).toBe(5000);                 // paid invoice: credit stays on account
    await run(correctBoardCharge, { chargeId: 'board_a1_2027-01_r0', newAmountCents: 80000, reason: 'Extra feed' });
    expect((await doc<Charge>('charges/board_a1_2027-01_r1')).amountCents).toBe(10000);
    checkInvariants();
  });

  it('a correction below applied horse-use credit names the credit and offers an auditable adjustment', async () => {
    await run(adjustHorseUseCredit, { accountId: 'acc2', amountCents: 50000, day: '2027-01-01', reason: 'Grant' });
    const plan = await run(runBoardForAccount, { month: '2027-01', accountId: 'acc2' });
    const inv = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
    await run(finalizeInvoice, { invoiceId: inv, snapshot: {} });
    const corr = await run(correctBoardCharge, { chargeId: 'board_a1_2027-01_r0', newAmountCents: 40000, reason: 'Horse left early' });
    const warn = corr.preview.filter((l) => l.kind === 'warning');
    expect(warn[0]!.label).toMatch(/500\.00 was applied/);
    expect(warn[1]!.action).toEqual({ type: 'horseUseAdjustment', accountId: 'acc2', amountCents: 10000, reason: 'Board 2027-01 corrected below applied horse-use credit' });
    await run(adjustHorseUseCredit, { accountId: 'acc2', amountCents: warn[1]!.action!.amountCents, day: TODAY, reason: warn[1]!.action!.reason });
    expect(position('acc2').horseUseCents).toBe(10000);
    expect(store.all<{ action: string }>('auditLog').some((a) => a.action === 'adjustHorseUseCredit')).toBe(true);
    checkInvariants();
  });

  it('a correction before finalizing replaces the charge on the draft with revision r1', async () => {
    const plan = await run(runBoardForAccount, { month: '2027-01', accountId: 'acc2' });
    const inv = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
    await run(correctBoardCharge, { chargeId: 'board_a1_2027-01_r0', newAmountCents: 70000, reason: 'Agreed discount' });
    const i = await doc<Invoice>(`invoices/${inv}`);
    expect(i.chargeIds).toEqual(['board_a1_2027-01_r1']);
    expect(i.totalCents).toBe(70000);
    checkInvariants();
  });
});

describe('care, expenses, prices, openings', () => {
  it('T7: a $200 care charge is a receivable; the receipt is cash in; the expense appears only when the provider is paid', async () => {
    await run(recordCharges, { accountId: 'acc2', day: TODAY, sourceType: 'care', sourceId: 'visit1', lines: [{ key: 'l0', description: 'Farrier: Biscuit', category: 'care', qty: 1, unitCents: 20000, horseId: 'h1' }] });
    expect(position('acc2').receivableCents).toBe(20000);
    let cash = cashSummary({ payments: store.all('payments'), expenses: store.all('expenses') }, '2027-01-01', '2027-12-31');
    expect(cash.netCashCents).toBe(0);
    const inv = await invoiceAll('acc2');
    await run(recordPayment, { accountId: 'acc2', day: TODAY, amountCents: 20000, method: 'venmo', allocations: [{ invoiceId: inv, amountCents: 20000 }] });
    cash = cashSummary({ payments: store.all('payments'), expenses: store.all('expenses') }, '2027-01-01', '2027-12-31');
    expect(cash).toMatchObject({ receivedCents: 20000, expensesCents: 0 });
    await run(recordExpense, { datePaid: '2027-02-03', vendor: 'Farrier', categoryId: 'farrier', amountCents: 20000, method: 'check', links: { careVisitId: 'visit1' }, reimbursable: true });
    cash = cashSummary({ payments: store.all('payments'), expenses: store.all('expenses') }, '2027-01-01', '2027-12-31');
    expect(cash).toMatchObject({ receivedCents: 20000, expensesCents: 20000, netCashCents: 0 });
    await expect(recordCharges(ctx(), { accountId: 'acc2', day: TODAY, sourceType: 'care', sourceId: 'visit1', lines: [{ key: 'l0', description: 'Farrier: Biscuit', category: 'care', qty: 1, unitCents: 20000 }] })).rejects.toThrow(/already billed/);
    checkInvariants();
  });

  it('expense reversal is a negative entry, not an edit', async () => {
    const p = await run(recordExpense, { datePaid: TODAY, vendor: 'Feed store', categoryId: 'feed', amountCents: 5000, method: 'cash' });
    const id = p.writes.find((w) => w.path.startsWith('expenses/'))!.path.split('/')[1]!;
    await run(reverseExpense, { expenseId: id, reason: 'Duplicate' });
    expect(cashSummary({ payments: [], expenses: store.all('expenses') }, '2027-01-01', '2027-12-31').expensesCents).toBe(0);
    expect(store.all('expenses').length).toBe(2);
  });

  it('T9: a price change affects only new charges', async () => {
    lesson('L1', '2027-01-05');
    await run(completeLesson, { lessonId: 'L1' });
    store.seed('catalogRates/lesson_private', { label: 'Private lesson', priceVersions: [{ id: 'v1', effective: '2026-01-01', cents: 7500 }, { id: 'v2', effective: '2027-02-01', cents: 8000 }] });
    lesson('L2', '2027-01-28'); lesson('L3', '2027-02-02');
    await run(completeLesson, { lessonId: 'L2' }, '2027-02-05');
    await run(completeLesson, { lessonId: 'L3' }, '2027-02-05');
    expect((await doc<Charge>('charges/lesson_L1_r0')).amountCents).toBe(7500);
    expect((await doc<Charge>('charges/lesson_L2_r0')).amountCents).toBe(7500);   // rate on the lesson date
    expect((await doc<Charge>('charges/lesson_L3_r0')).amountCents).toBe(8000);
    expect((await doc<Charge>('charges/lesson_L3_r0')).priceVersionId).toBe('v2');
  });

  it('opening balances are not revenue or cash, and can only be recorded once per account', async () => {
    await run(recordOpeningBalance, { accountId: 'acc1', day: '2027-01-01', owedCents: 15000, lessonCredits: 3, horseUseCents: 0 });
    await run(recordOpeningBalance, { accountId: 'acc2', day: '2027-01-01', prepaidCents: 5000, horseUseCents: 2000 });
    expect(chargesByCategory(store.all('charges'), '2027-01-01', '2027-12-31')).toEqual({});
    expect(position('acc1')).toMatchObject({ receivableCents: 15000, lessonCredits: 3 });
    expect(position('acc2')).toMatchObject({ balanceDueCents: -5000, horseUseCents: 2000 });
    await expect(recordOpeningBalance(ctx(), { accountId: 'acc1', day: '2027-01-01', owedCents: 100 })).rejects.toThrow(/already recorded/);
    checkInvariants();
  });
});

describe('care visits (C1–C6)', () => {
  const visit = (lines: Parameters<typeof saveCareVisit>[1]['lines']) =>
    run(saveCareVisit, { visitId: 'v1', date: '2027-01-20', providerName: 'Smith Farrier', categoryId: 'care_farrier', lines });
  beforeEach(() => {
    store.seed('catalog/care_farrier', { name: 'Farrier', incomeCategoryId: 'careReimbursements' });
    store.seed('horses/h3', { name: 'Clover', classifications: ['private'], ownerAccountId: 'acc1' });
  });
  const invoicesOf = (acc: string) => store.all<Invoice & { id: string }>('invoices').filter((i) => i.accountId === acc);

  it('plans without charging, bills owners on separate care invoices, never touches farm lines', async () => {
    await visit([
      { key: 'l0', horseId: 'h1', service: 'Front shoes', billTo: 'owner', accountId: 'acc2', estimateCents: 15000 },
      { key: 'l1', horseId: 'h3', service: 'Trim', billTo: 'owner', accountId: 'acc1', estimateCents: 5000 },
      { key: 'l2', horseId: 'h2', service: 'Trim', billTo: 'farm', estimateCents: 5000 },
    ]);
    expect(store.all('charges').length).toBe(0);
    expect(position('acc2').receivableCents).toBe(0);
    await run(billCareVisit, { visitId: 'v1' });
    expect(position('acc2').receivableCents).toBe(15000);
    expect(position('acc1').receivableCents).toBe(5000);
    expect(invoicesOf('acc2')).toMatchObject([{ kind: 'care', status: 'draft', totalCents: 15000 }]);
    expect(invoicesOf('acc1')).toMatchObject([{ kind: 'care', status: 'draft', totalCents: 5000 }]);
    expect((await doc<Charge>('charges/care_v1_l0_r0')).category).toBe('careReimbursements');
    expect(store.all<Charge>('charges').some((c) => c.horseId === 'h2')).toBe(false);
    await expect(billCareVisit(ctx(), { visitId: 'v1' })).rejects.toThrow(/already billed/);
    checkInvariants();
  });

  it('T7 end to end: advance payment on the estimate, actual differs, provider paid once, reconciled', async () => {
    await visit([{ key: 'l0', horseId: 'h1', service: 'Shoes and trim', billTo: 'owner', accountId: 'acc2', estimateCents: 20000 }]);
    await run(billCareVisit, { visitId: 'v1' });
    const invId = invoicesOf('acc2')[0]!.id;
    await run(finalizeInvoice, { invoiceId: invId, snapshot: { businessName: 'Southern Crown Equestrian' } });
    await run(recordPayment, { accountId: 'acc2', day: TODAY, amountCents: 20000, method: 'venmo', allocations: [{ invoiceId: invId, amountCents: 20000 }] });
    let cash = cashSummary({ payments: store.all('payments'), expenses: store.all('expenses') }, '2027-01-01', '2027-12-31');
    expect(cash).toMatchObject({ receivedCents: 20000, expensesCents: 0 });   // no expense until the provider is paid

    // Actual came in $20 higher: finalized invoice untouched, extra charge posted.
    await run(recordCareActuals, { visitId: 'v1', actuals: { l0: 22000 } });
    expect((await doc<Invoice>(`invoices/${invId}`)).totalCents).toBe(20000);
    expect(position('acc2').receivableCents).toBe(2000);
    expect((await doc<CareVisit>('careVisits/v1')).status).toBe('completed');

    await expect(reconcileCareVisit(ctx(), { visitId: 'v1' })).rejects.toThrow(/payment to the provider/);
    await run(payCareProvider, { visitId: 'v1', datePaid: '2027-02-03', amountCents: 22000, method: 'check' });
    cash = cashSummary({ payments: store.all('payments'), expenses: store.all('expenses') }, '2027-01-01', '2027-12-31');
    expect(cash).toMatchObject({ receivedCents: 20000, expensesCents: 22000 });
    const exp = store.all<{ expenseCategoryId: string; links: { careVisitId: string }; reimbursable: boolean }>('expenses')[0]!;
    expect(exp).toMatchObject({ expenseCategoryId: 'farrier', links: { careVisitId: 'v1' }, reimbursable: true });

    await run(reconcileCareVisit, { visitId: 'v1' });
    expect((await doc<CareVisit>('careVisits/v1')).reconciliation).toMatchObject({ billedCents: 22000, paidToProviderCents: 22000, differenceCents: 0 });
    await expect(recordCareActuals(ctx(), { visitId: 'v1', actuals: { l0: 1 } })).rejects.toThrow(/reconciled/);
    checkInvariants();
  });

  it('actual lower than a finalized estimate issues a credit memo; on a draft it revises the line', async () => {
    await visit([
      { key: 'l0', horseId: 'h1', service: 'Vaccines', billTo: 'owner', accountId: 'acc2', estimateCents: 20000 },
      { key: 'l1', horseId: 'h3', service: 'Vaccines', billTo: 'owner', accountId: 'acc1', estimateCents: 20000 },
    ]);
    await run(billCareVisit, { visitId: 'v1' });
    const fin = invoicesOf('acc2')[0]!.id;
    await run(finalizeInvoice, { invoiceId: fin, snapshot: { businessName: 'SCE' } });
    await run(recordCareActuals, { visitId: 'v1', actuals: { l0: 18000, l1: 17500 } });
    expect(position('acc2').receivableCents).toBe(18000);
    expect(store.all<CreditMemo>('creditMemos')).toMatchObject([{ accountId: 'acc2', amountCents: 2000 }]);
    const draft = invoicesOf('acc1')[0]!;
    expect(draft.totalCents).toBe(17500);
    expect(draft.chargeIds).toContain('care_v1_l1_r1');
    const v = await doc<CareVisit>('careVisits/v1');
    expect(v.lines.map((l) => l.chargeId)).toEqual(['care_v1_l0_r0', 'care_v1_l1_r1']);
    // A second correction works from the current amount.
    await run(recordCareActuals, { visitId: 'v1', actuals: { l1: 18500 } });
    expect(position('acc1').receivableCents).toBe(18500);
    checkInvariants();
  });

  it('shared cost is one line per payer; reconciliation flags differences and requires confirmation', async () => {
    await visit([
      { key: 'l0', horseId: 'h1', service: 'Dental (owner half)', billTo: 'owner', accountId: 'acc2', estimateCents: 6000 },
      { key: 'l1', horseId: 'h1', service: 'Dental (farm half)', billTo: 'farm', estimateCents: 6000 },
    ]);
    await run(recordCareActuals, { visitId: 'v1', actuals: { l0: 6000, l1: 6000 } });
    await run(billCareVisit, { visitId: 'v1' });
    expect((await doc<Charge>('charges/care_v1_l0_r0')).description).not.toMatch(/estimate/);
    await run(payCareProvider, { visitId: 'v1', datePaid: TODAY, amountCents: 12500, method: 'cash' });
    await expect(reconcileCareVisit(ctx(), { visitId: 'v1' })).rejects.toThrow(/differ by 5.00/);
    await run(reconcileCareVisit, { visitId: 'v1', acceptDifference: true });
    expect((await doc<CareVisit>('careVisits/v1')).reconciliation).toMatchObject({ billedCents: 6000, farmCents: 6000, paidToProviderCents: 12500, differenceCents: 500 });
  });

  it('R2-4: a group appointment is completed once; a horse not seen is never charged, even if billed in advance', async () => {
    store.seed('horses/h4', { name: 'Juniper', classifications: ['private'], ownerAccountId: 'acc1' });
    await run(saveCareVisit, { visitId: 'v1', date: '2027-01-20', providerName: 'Smith Farrier', categoryId: 'care_farrier', kind: 'farrier', repeatWeeks: 6, lines: [
      { key: 'l0', horseId: 'h1', service: 'Trim', billTo: 'owner', accountId: 'acc2', estimateCents: 5000 },
      { key: 'l1', horseId: 'h3', service: 'Trim', billTo: 'owner', accountId: 'acc1', estimateCents: 5000 },
      { key: 'l2', horseId: 'h4', service: 'Trim', billTo: 'owner', accountId: 'acc1', estimateCents: 5000 },
      { key: 'l3', horseId: 'h2', service: 'Trim', billTo: 'farm', estimateCents: 5000 },
    ] });
    await run(billCareVisit, { visitId: 'v1' });                                   // farrier advance billing
    const acc2Inv = invoicesOf('acc2')[0]!.id;
    await run(finalizeInvoice, { invoiceId: acc2Inv, snapshot: {} });               // Biscuit's owner already has a final invoice
    expect(position('acc1').receivableCents).toBe(10000);
    // Biscuit (finalized) and Juniper (draft) were not seen; Clover got front shoes.
    await run(completeCareVisit, { visitId: 'v1', seen: { l0: false, l2: false }, notes: { l1: 'Lost a shoe, reset fronts' }, actuals: { l1: 12000, l3: 5000 }, nextDate: '2027-03-03' });
    const v = await doc<CareVisit>('careVisits/v1');
    expect(v.completedOn).toBe(TODAY);
    expect(v.lines.map((l) => l.seen)).toEqual([false, true, false, true]);
    expect(v.lines.find((l) => l.key === 'l1')!.note).toBe('Lost a shoe, reset fronts');
    expect(v.status).toBe('completed');                                              // every line now has an amount
    expect(position('acc1').receivableCents).toBe(12000);                           // Juniper's estimate removed; Clover at actual
    expect(position('acc2').balanceDueCents).toBe(0);                               // Biscuit credited against the final invoice
    expect(invoiceStatus(await doc<Invoice>(`invoices/${acc2Inv}`), TODAY)).toBe('paid');
    // The next appointment is planned for the same horses with no charges.
    const next = await doc<CareVisit>(`careVisits/${v.nextVisitId}`);
    expect(next).toMatchObject({ date: '2027-03-03', status: 'planned', kind: 'farrier', repeatWeeks: 6, completedOn: null });
    expect(next.lines.every((l) => l.chargeId === null && l.actualCents === null)).toBe(true);
    // Billing again never doubles anything, and a completed appointment cannot be completed twice.
    await expect(billCareVisit(ctx(), { visitId: 'v1' })).rejects.toThrow(/already billed/);
    await expect(completeCareVisit(ctx(), { visitId: 'v1', seen: {} })).rejects.toThrow(/already completed/);
    checkInvariants();
  });

  it('R2-4: completing before billing leaves unseen horses out of the bill entirely', async () => {
    await run(saveCareVisit, { visitId: 'v1', date: '2027-01-20', providerName: 'Dr. Vet', categoryId: 'care_vet', kind: 'vaccinations', lines: [
      { key: 'l0', horseId: 'h1', service: 'Spring vaccines', billTo: 'owner', accountId: 'acc2', estimateCents: 9000 },
      { key: 'l1', horseId: 'h3', service: 'Spring vaccines', billTo: 'owner', accountId: 'acc1', estimateCents: 9000 },
    ] });
    await expect(completeCareVisit(ctx(), { visitId: 'v1', seen: { l0: false, l1: false } })).rejects.toThrow(/At least one/);
    await run(completeCareVisit, { visitId: 'v1', seen: { l0: false } });
    await run(billCareVisit, { visitId: 'v1' });
    // Billed in advance, then not seen: the care draft that held only that horse is discarded.
    await run(saveCareVisit, { visitId: 'v2', date: '2027-01-21', providerName: 'Dr. Vet', categoryId: 'care_vet', lines: [{ key: 'l0', horseId: 'h1', service: 'Coggins', billTo: 'owner', accountId: 'acc2', estimateCents: 4000 }, { key: 'l1', horseId: 'h2', service: 'Coggins', billTo: 'farm', estimateCents: 4000 }] });
    await run(billCareVisit, { visitId: 'v2' });
    await run(completeCareVisit, { visitId: 'v2', seen: { l0: false } });
    expect(invoicesOf('acc2').map((i) => i.status)).toEqual(['void']);
    expect(position('acc2').balanceDueCents).toBe(0);
    expect(invoicesOf('acc2').filter((i) => i.status !== 'void')).toHaveLength(0);
    expect(invoicesOf('acc1')).toMatchObject([{ totalCents: 9000 }]);
    await expect(run(saveCareVisit, { visitId: 'v1', date: '2027-01-20', providerName: 'Dr. Vet', categoryId: 'care_vet', lines: [{ key: 'l1', horseId: 'h3', service: 'x', billTo: 'farm', estimateCents: 1 }] })).rejects.toThrow(/completed/);
    checkInvariants();
  });

  it('validates input and protects billed lines', async () => {
    await expect(visit([{ key: 'l0', horseId: 'h1', service: 'Trim', billTo: 'owner', estimateCents: 5000 }])).rejects.toThrow(/Who pays/);
    await expect(visit([{ key: 'l0', horseId: 'nope', service: 'Trim', billTo: 'farm', estimateCents: 5000 }])).rejects.toThrow();
    await expect(visit([{ key: 'l0', horseId: 'h1', service: 'Trim', billTo: 'farm', estimateCents: 50.5 }])).rejects.toThrow();
    await visit([{ key: 'l0', horseId: 'h1', service: 'Trim', billTo: 'owner', accountId: 'acc2', estimateCents: 5000 }]);
    await run(billCareVisit, { visitId: 'v1' });
    await expect(visit([{ key: 'l0', horseId: 'h1', service: 'Trim', billTo: 'farm', estimateCents: 5000 }])).rejects.toThrow(/already billed/);
    await expect(run(saveCareVisit, { visitId: 'v1', date: '2027-01-21', providerName: 'Smith Farrier', categoryId: 'care_farrier', lines: [{ key: 'l0', horseId: 'h1', service: 'Trim', billTo: 'owner', accountId: 'acc2', estimateCents: 5000 }] })).rejects.toThrow(/date cannot change/);
  });
});

describe('statements (§19)', () => {
  it('opening + period activity = closing, and a statement through today ends at the balance due', async () => {
    await run(recordOpeningBalance, { accountId: 'acc1', day: '2027-01-01', owedCents: 5000, lessonCredits: 0 });
    lesson('L1', '2027-01-05'); lesson('L2', '2027-01-12'); lesson('L3', '2027-02-02');
    await run(completeLesson, { lessonId: 'L1' }); await run(completeLesson, { lessonId: 'L2' });
    const inv = await invoiceAll('acc1');
    await run(recordPackagePurchase, { accountId: 'acc1', packageId: 'pkg4', day: '2027-01-20', cover: { mode: 'retro' } });   // memo for two lessons
    await run(recordPayment, { accountId: 'acc1', day: '2027-01-25', amountCents: 5000, method: 'check', allocations: [{ invoiceId: inv, amountCents: 5000 }] });
    await run(completeLesson, { lessonId: 'L3' }, '2027-02-05');
    await run(recordCharges, { accountId: 'acc1', day: '2027-02-08', sourceType: 'custom', sourceId: 'show1', lines: [{ key: 'l0', description: 'Show fees', category: 'shows', qty: 1, unitCents: 3000 }] }, '2027-02-08');
    const p = await run(recordPayment, { accountId: 'acc1', day: '2027-02-10', amountCents: 4000, method: 'cash', allocations: [] }, '2027-02-10');
    await run(refundPayment, { paymentId: p.writes.find((w) => w.path.startsWith('payments/'))!.path.split('/')[1]!, amountCents: 500, day: '2027-02-11', method: 'cash', reason: 'Overpaid' }, '2027-02-11');
    const data = { charges: store.all<Charge & { id: string }>('charges'), payments: store.all<Payment & { id: string }>('payments'), memos: store.all<CreditMemo & { id: string }>('creditMemos') };
    const jan = accountStatement('acc1', '2027-01-01', '2027-01-31', data);
    const feb = accountStatement('acc1', '2027-02-01', '2027-02-28', data);
    expect(jan.openingCents).toBe(0);
    expect(jan.entries[0]!.description).toMatch(/^Opening balance/);
    expect(jan.openingCents + jan.chargesCents - jan.paymentsCents + jan.refundsCents - jan.creditsCents).toBe(jan.closingCents);
    expect(feb.openingCents).toBe(jan.closingCents);
    expect(feb.closingCents).toBe(position('acc1').balanceDueCents);
    expect(jan.creditsCents).toBe(15000);
    expect(feb.entries.map((e) => e.kind)).toEqual(['charge', 'payment', 'refund']);
    expect(feb.entries.at(-1)!.balanceCents).toBe(feb.closingCents);
    expect(accountStatement('acc1', '2027-01-01', '2027-12-31', data).closingCents).toBe(position('acc1').balanceDueCents);
  });
});

describe('integrity safeguards (D31–D33)', () => {
  it('refuses a stale preview when a record it read has changed', async () => {
    await run(recordPackagePurchase, { accountId: 'acc1', packageId: 'pkg4', day: '2027-01-01', cover: { mode: 'future' } });
    lesson('L1', '2027-01-05'); lesson('L2', '2027-01-05');
    const preview = await completeLesson(ctx(), { lessonId: 'L1' });        // owner is looking at this preview…
    await run(completeLesson, { lessonId: 'L2' });                          // …meanwhile the same lot is used
    await expect(store.commit(preview)).rejects.toBeInstanceOf(StalePreviewError);
    checkInvariants();
  });

  it('concurrent use of the last credit: exactly one succeeds', async () => {
    await run(addTradeCredit, { accountId: 'acc1', units: 1, day: '2027-01-01', description: 'Chores', cover: { mode: 'future' } });
    lesson('L1', '2027-01-05'); lesson('L2', '2027-01-05');
    const a = await completeLesson(ctx(), { lessonId: 'L1' });
    const b = await completeLesson(ctx(), { lessonId: 'L2' });
    const results = await Promise.allSettled([store.commit(a), store.commit(b)]);
    expect(results.filter((r) => r.status === 'fulfilled').length).toBe(1);
    expect(position('acc1').tradeCredits).toBe(0);
    checkInvariants();
  });

  it('a retried command (same id) cannot post twice', async () => {
    lesson('L1', '2027-01-05');
    const plan = await completeLesson(ctx(), { lessonId: 'L1' });
    await store.commit(plan);
    await expect(store.commit(plan)).rejects.toBeInstanceOf(Error);
    expect(store.all('charges').length).toBe(1);
    checkInvariants();
  });

  it('two devices settling the same lesson cannot create two charges', async () => {
    lesson('L1', '2027-01-05');
    const a = await completeLesson(ctx(), { lessonId: 'L1' });
    const b = await completeLesson(ctx(), { lessonId: 'L1' });
    await store.commit(a);
    await expect(store.commit(b)).rejects.toBeInstanceOf(Error);
    expect(store.all('charges').length).toBe(1);
  });

  it('every command writes its command record and audit entry', async () => {
    lesson('L1', '2027-01-05');
    const plan = await run(completeLesson, { lessonId: 'L1' });
    expect(await store.get(`commands/${plan.commandId}`)).not.toBeNull();
    expect(await store.get(`auditLog/${plan.commandId}`)).not.toBeNull();
  });

  it('rejects malformed input', async () => {
    await expect(recordPayment(ctx(), { accountId: 'acc1', day: TODAY, amountCents: 10.5, method: 'cash', allocations: [] })).rejects.toBeInstanceOf(EngineError);
    await expect(recordPayment(ctx(), { accountId: 'acc1', day: TODAY, amountCents: -100, method: 'cash', allocations: [] })).rejects.toBeInstanceOf(EngineError);
    await expect(recordPayment(ctx(), { accountId: 'nope', day: TODAY, amountCents: 100, method: 'cash', allocations: [] })).rejects.toThrow(/not found/);
  });
});

describe('board billing policy (settings/boarding)', () => {
  beforeEach(() => store.seed('boardAssignments/a1', { horseId: 'h1', accountId: 'acc2', boardTypeId: 'board_full', start: '2026-06-01' }));

  it('due date follows the configured policy: in advance on the 1st', async () => {
    store.seed('settings/boarding', { timing: 'advance', dueDay: 1, prorationEnabled: true });
    const plan = await run(runBoardForAccount, { month: '2027-02', accountId: 'acc2' }, '2027-01-20');
    const inv = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
    expect((await doc<Invoice>(`invoices/${inv}`)).dueDate).toBe('2027-01-01');
    expect((await doc<{ convention: Record<string, unknown> }>('boardRuns/2027-02')).convention).toEqual({ timing: 'advance', dueDay: 1, prorationEnabled: true });
  });

  it('a month already started keeps its policy for every account, even after the setting changes', async () => {
    store.seed('boardAssignments/a2', { horseId: 'h2', accountId: 'acc1', boardTypeId: 'board_full', start: '2026-06-01' });
    store.seed('settings/boarding', { timing: 'during', dueDay: 15, prorationEnabled: true });
    await run(runBoardForAccount, { month: '2027-04', accountId: 'acc2' }, '2027-04-01');
    store.seed('settings/boarding', { timing: 'during', dueDay: 'last', prorationEnabled: true });
    const plan = await run(runBoardForAccount, { month: '2027-04', accountId: 'acc1' }, '2027-04-02');
    const inv = plan.writes.find((w) => w.path.startsWith('invoices/'))!.path.split('/')[1]!;
    expect((await doc<Invoice>(`invoices/${inv}`)).dueDate).toBe('2027-04-15');
  });

  it('proration off: a mid-month start is billed the full monthly rate', async () => {
    store.seed('settings/boarding', { timing: 'during', dueDay: 'last', prorationEnabled: false });
    store.seed('boardAssignments/a2', { horseId: 'h2', accountId: 'acc1', boardTypeId: 'board_full', start: '2027-02-15' });
    await run(runBoardForAccount, { month: '2027-02', accountId: 'acc1' }, '2027-02-15');
    expect((await doc<Charge>('charges/board_a2_2027-02_r0')).amountCents).toBe(75000);
  });

  it('invoice prefix and due days come from Invoices & payments, not a second copy', async () => {
    store.seed('settings/finance', { invoicePrefix: 'OLD', invoiceDueDays: 99 });
    store.seed('settings/invoicing', { prefix: 'SCE', dueDays: 10 });
    const s = await financeSettings(new PlanBuilder(store, 'cmdsettings1', 't', 'u', TODAY));
    expect(s.invoicePrefix).toBe('SCE');
    expect(s.invoiceDueDays).toBe(10);
  });

  it('board line names the month in words', async () => {
    await run(runBoardForAccount, { month: '2027-01', accountId: 'acc2' });
    expect((await doc<Charge>('charges/board_a1_2027-01_r0')).description).toBe('Full board: Biscuit, January 2027');
  });
});
