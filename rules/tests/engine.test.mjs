// End-to-end: real engine commands, committed through the real Firestore
// transaction adapter, against the real business rules in the emulator.
// Proves the rules accept every write shape the engine produces, as the owner,
// and refuse the same commands from staff without finance.
import { describe, it, beforeAll, beforeEach, afterAll, expect } from 'vitest';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { env } from './helpers.mjs';
import {
  completeLesson, reverseLessonSettlement, recordPackagePurchase, createDraftInvoice, finalizeInvoice, voidInvoice,
  discardDraftInvoice, recordPayment, applyAccountCredit, refundPayment, reverseAllocation, runBoardForAccount,
  correctBoardCharge, setBoardRunStatus, recordCharges, recordExpense, recordOpeningBalance, adjustHorseUseCredit,
  addTradeCredit, StalePreviewError, editDraftInvoice, addChargeToDraft, changeDraftLine, markInvoiceSent, saveCareVisit, billCareVisit, recordCareActuals, payCareProvider, reconcileCareVisit, completeCareVisit,
} from '../../packages/domain/src/index.ts';
import { FirestoreReader, commitPlan } from '../../packages/data/src/firestore.ts';

let t;
let n = 0;
const OWNER = 'owner1', STAFF = 'staff1';
const dbAs = (uid) => t.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const TODAY = '2027-01-31';

async function exec(uid, fn, input) {
  const db = dbAs(uid);
  const plan = await fn({ reader: new FirestoreReader(db), commandId: `cmd${String(++n).padStart(6, '0')}`, actorUid: uid, today: TODAY }, input);
  try { await commitPlan(db, plan); } catch (e) {
    if (process.env.ENGINE_DEBUG) console.error(`\n[${fn.name}] refused. Writes:\n` + plan.writes.map((w) => `  ${w.op} ${w.path} ${JSON.stringify(w.data).slice(0, 160)}`).join('\n'));
    throw e;
  }
  return plan;
}
const idIn = (plan, col) => plan.writes.find((w) => w.path.startsWith(`${col}/`)).path.split('/')[1];
async function read(path) {
  let out = null;
  await t.withSecurityRulesDisabled(async (c) => { out = (await getDoc(doc(c.firestore(), path))).data() ?? null; });
  return out;
}

beforeAll(async () => { t = await env('demo-sce-engine', 'business.rules'); });
beforeEach(async () => {
  await t.clearFirestore();
  await t.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const put = (p, d) => setDoc(doc(db, p), d);
    await put(`users/${OWNER}`, { email: 'owner1@example.com', role: 'owner', permissions: [], active: true });
    await put(`users/${STAFF}`, { email: 'staff1@example.com', role: 'staff', permissions: ['lessons'], active: true });
    await put('settings/security', { staffEnabled: true });
    await put('accounts/acc1', { name: 'Rider family', status: 'active' });
    await put('accounts/acc2', { name: 'Horse owner', status: 'active' });
    await put('catalogRates/lesson_private', { label: 'Private lesson', priceVersions: [{ id: 'v1', effective: '2026-01-01', cents: 7500 }] });
    await put('catalogRates/pkg4', { label: 'Four-lesson package', units: 4, priceVersions: [{ id: 'p4', effective: '2026-01-01', cents: 24000 }] });
    await put('catalogRates/board_full', { label: 'Full board', priceVersions: [{ id: 'b1', effective: '2026-01-01', cents: 75000 }] });
    await put('horses/h1', { name: 'Biscuit', classifications: ['private'], ownerAccountId: 'acc2', lessonUse: { eligible: true, creditEligible: true } });
    await put('horses/h2', { name: 'Maple', classifications: ['farm'], lessonUse: { eligible: true } });
    await put('boardAssignments/a1', { horseId: 'h1', accountId: 'acc2', boardTypeId: 'board_full', start: '2026-06-01' });
    for (const [id, date, horseId] of [['L1', '2027-01-03', 'h2'], ['L2', '2027-01-04', 'h1'], ['L3', '2027-01-06', 'h2'], ['L4', '2027-01-07', 'h2']]) {
      await put(`lessons/${id}`, { date, lessonTypeId: 'lesson_private', accountId: 'acc1', riderId: 'r1', horseId, status: 'scheduled' });
    }
  });
});
afterAll(async () => { await t.cleanup(); });

describe('engine writes are accepted by the security rules (owner)', () => {
  it('lessons, retro package, invoices, payments, refunds and corrections', async () => {
    await assertSucceeds(exec(OWNER, completeLesson, { lessonId: 'L1' }));                     // charge
    await assertSucceeds(exec(OWNER, completeLesson, { lessonId: 'L2' }));                     // charge + horse-use earning
    const d = await exec(OWNER, createDraftInvoice, { accountId: 'acc1', chargeIds: ['lesson_L1_r0', 'lesson_L2_r0'], issueDate: TODAY });
    const inv = idIn(d, 'invoices');
    await assertSucceeds(exec(OWNER, finalizeInvoice, { invoiceId: inv, snapshot: { businessName: 'Southern Crown Equestrian' } })); // counter create
    expect((await read(`invoices/${inv}`)).number).toBe('SCE-2027-0001');
    await assertSucceeds(exec(OWNER, completeLesson, { lessonId: 'L3' }));
    await assertSucceeds(exec(OWNER, recordPackagePurchase, { accountId: 'acc1', packageId: 'pkg4', day: '2027-01-10', cover: { mode: 'retro' } })); // void + memo + partly used lot
    expect((await read(`invoices/${inv}`)).creditedCents).toBe(15000);
    await assertSucceeds(exec(OWNER, completeLesson, { lessonId: 'L4' }));                     // uses a credit
    const pay = await exec(OWNER, recordPayment, { accountId: 'acc1', day: TODAY, amountCents: 30000, method: 'check', allocations: [] });
    const pkgDraft = await exec(OWNER, createDraftInvoice, { accountId: 'acc1', chargeIds: [`pkg_cmd000006`], issueDate: TODAY });
    const inv2 = idIn(pkgDraft, 'invoices');
    await assertSucceeds(exec(OWNER, finalizeInvoice, { invoiceId: inv2, snapshot: {} }));      // counter update
    await assertSucceeds(exec(OWNER, applyAccountCredit, { fromType: 'payment', fromId: idIn(pay, 'payments'), day: TODAY, allocations: [{ invoiceId: inv2, amountCents: 24000 }] }));
    await assertSucceeds(exec(OWNER, refundPayment, { paymentId: idIn(pay, 'payments'), amountCents: 6000, day: TODAY, method: 'check', reason: 'Overpaid' }));
    await assertSucceeds(exec(OWNER, reverseLessonSettlement, { lessonId: 'L4', reason: 'Rained out', newStatus: 'canceled' }));
    await assertSucceeds(exec(OWNER, reverseLessonSettlement, { lessonId: 'L2', reason: 'Wrong date', newStatus: 'scheduled' }));
    const memo = await exec(OWNER, recordOpeningBalance, { accountId: 'acc1', day: '2027-01-01', prepaidCents: 1000, lessonCredits: 2 });
    expect(memo).toBeTruthy();
  });

  it('R2-10: draft editing, mark as sent and pay in full are accepted; sent date cannot touch amounts', async () => {
    await assertSucceeds(exec(OWNER, completeLesson, { lessonId: 'L1' }));
    await assertSucceeds(exec(OWNER, recordCharges, { accountId: 'acc1', day: '2027-01-10', sourceType: 'care', sourceId: 'v1', lines: [{ key: 'farrier', description: 'Trim', category: 'farrier', qty: 1, unitCents: 6000 }] }));
    const d = await exec(OWNER, createDraftInvoice, { accountId: 'acc1', chargeIds: ['lesson_L1_r0', 'care_v1_farrier_r0'], issueDate: TODAY });
    const inv = idIn(d, 'invoices');
    await assertSucceeds(exec(OWNER, addChargeToDraft, { invoiceId: inv, description: 'Fly spray', category: 'other', qty: 1, unitCents: 1500, day: TODAY }));
    const spray = (await read(`invoices/${inv}`)).chargeIds.find((c) => c.startsWith('custom_'));
    await assertSucceeds(exec(OWNER, changeDraftLine, { invoiceId: inv, chargeId: spray, newAmountCents: 2000, reason: 'Two bottles' }));
    await assertSucceeds(exec(OWNER, editDraftInvoice, { invoiceId: inv, remove: ['lesson_L1_r0'] }));
    expect((await read('charges/lesson_L1_r0')).status).toBe('open');
    await assertSucceeds(exec(OWNER, finalizeInvoice, { invoiceId: inv, snapshot: {} }));
    expect((await read(`invoices/${inv}`)).totalCents).toBe(8000);
    await assertSucceeds(exec(OWNER, markInvoiceSent, { invoiceId: inv, day: TODAY }));
    expect((await read(`invoices/${inv}`)).sentOn).toBe(TODAY);
    await assertFails(exec(STAFF, markInvoiceSent, { invoiceId: inv, day: null }));
    await assertSucceeds(exec(OWNER, recordPayment, { accountId: 'acc1', day: TODAY, amountCents: 8000, method: 'check', allocations: [{ invoiceId: inv, amountCents: 8000 }] }));
    expect((await read(`invoices/${inv}`)).paidCents).toBe(8000);
    // Writing a malformed sent date directly is refused by the rules.
    const db = dbAs(OWNER);
    const { writeBatch, serverTimestamp } = await import('firebase/firestore');
    const b = writeBatch(db);
    const cur = await read(`invoices/${inv}`);
    b.update(doc(db, 'invoices', inv), { sentOn: 'yesterday', rev: cur.rev + 1, updatedAt: serverTimestamp(), updatedBy: OWNER, commandId: 'cmdbad0001' });
    b.set(doc(db, 'commands', 'cmdbad0001'), { type: 'x', actorUid: OWNER, at: serverTimestamp(), reads: 0, summary: 'x' });
    await assertFails(b.commit());
  });

  it('board run, supplemental, corrections, care, expenses, adjustments, drafts and voids', async () => {
    await assertSucceeds(exec(OWNER, adjustHorseUseCredit, { accountId: 'acc2', amountCents: 3000, day: '2027-01-01', reason: 'Opening grant' }));
    const run = await exec(OWNER, runBoardForAccount, { month: '2027-01', accountId: 'acc2' });
    const binv = idIn(run, 'invoices');
    await assertSucceeds(exec(OWNER, correctBoardCharge, { chargeId: 'board_a1_2027-01_r0', newAmountCents: 70000, reason: 'Discount' })); // on draft
    await assertSucceeds(exec(OWNER, finalizeInvoice, { invoiceId: binv, snapshot: {} }));
    await assertSucceeds(exec(OWNER, setBoardRunStatus, { month: '2027-01', status: 'finalized' }));
    await assertSucceeds(exec(OWNER, correctBoardCharge, { chargeId: 'board_a1_2027-01_r1', newAmountCents: 72000, reason: 'Extra feed' })); // supplemental charge
    await assertSucceeds(exec(OWNER, correctBoardCharge, { chargeId: 'board_a1_2027-01_r1', newAmountCents: 71000, reason: 'Fix' }));        // credit memo
    const care = await exec(OWNER, recordCharges, { accountId: 'acc2', day: TODAY, sourceType: 'care', sourceId: 'visit1', lines: [{ key: 'l0', description: 'Farrier', category: 'care', qty: 1, unitCents: 20000 }] });
    expect(care).toBeTruthy();
    const cd = await exec(OWNER, createDraftInvoice, { accountId: 'acc2', chargeIds: ['care_visit1_l0_r0'], issueDate: TODAY, kind: 'care' });
    await assertSucceeds(exec(OWNER, discardDraftInvoice, { invoiceId: idIn(cd, 'invoices') }));
    const cd2 = await exec(OWNER, createDraftInvoice, { accountId: 'acc2', chargeIds: ['care_visit1_l0_r0'], issueDate: TODAY, kind: 'care' });
    await exec(OWNER, finalizeInvoice, { invoiceId: idIn(cd2, 'invoices'), snapshot: {} });
    await assertSucceeds(exec(OWNER, voidInvoice, { invoiceId: idIn(cd2, 'invoices'), reason: 'Wrong account' }));
    const p = await exec(OWNER, recordPayment, { accountId: 'acc2', day: TODAY, amountCents: 1000, method: 'cash', allocations: [{ invoiceId: binv, amountCents: 1000 }] });
    await assertSucceeds(exec(OWNER, reverseAllocation, { allocationId: idIn(p, 'allocations'), reason: 'Wrong invoice' }));
    await assertSucceeds(exec(OWNER, recordExpense, { datePaid: TODAY, vendor: 'Farrier', categoryId: 'farrier', amountCents: 20000, method: 'check' }));
    await assertSucceeds(exec(OWNER, addTradeCredit, { accountId: 'acc1', units: 2, day: TODAY, description: 'Chores', cover: { mode: 'future' } }));
    const s = await read('accountSummaries/acc2');
    expect(s.boardCreditCents).toBe(0);
  });

  it('care visit: plan, bill on estimate, finalize, actuals, pay provider, reconcile', async () => {
    await t.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'catalog/care_farrier'), { name: 'Farrier', incomeCategoryId: 'careReimbursements' }); });
    await assertSucceeds(exec(OWNER, saveCareVisit, { visitId: 'v1', date: '2027-01-20', providerName: 'Smith Farrier', categoryId: 'care_farrier', lines: [
      { key: 'l0', horseId: 'h1', service: 'Shoes', billTo: 'owner', accountId: 'acc2', estimateCents: 20000 },
      { key: 'l1', horseId: 'h2', service: 'Trim', billTo: 'farm', estimateCents: 5000 },
      { key: 'l2', horseId: 'h2', service: 'Trim (rider share)', billTo: 'owner', accountId: 'acc1', estimateCents: 2500 },
    ] }));
    const billed = await exec(OWNER, billCareVisit, { visitId: 'v1' });                       // charges born on two drafts
    const invs = billed.writes.filter((w) => w.op === 'create' && w.path.startsWith('invoices/')).map((w) => w.path.split('/')[1]);
    expect(invs.length).toBe(2);
    const acc2Inv = invs.find((_, i) => billed.writes.filter((w) => w.op === 'create' && w.path.startsWith('invoices/'))[i].data.accountId === 'acc2');
    await assertSucceeds(exec(OWNER, finalizeInvoice, { invoiceId: acc2Inv, snapshot: {} }));
    await assertSucceeds(exec(OWNER, recordCareActuals, { visitId: 'v1', actuals: { l0: 18000, l1: 5000, l2: 3000 } })); // memo + draft revision
    await assertSucceeds(exec(OWNER, payCareProvider, { visitId: 'v1', datePaid: TODAY, amountCents: 26000, method: 'check' }));
    await assertSucceeds(exec(OWNER, reconcileCareVisit, { visitId: 'v1' }));
    expect((await read('careVisits/v1')).status).toBe('reconciled');
    await expect(exec(OWNER, saveCareVisit, { visitId: 'v1', date: '2027-01-20', providerName: 'x', categoryId: 'care_farrier', lines: [{ key: 'l9', horseId: 'h2', service: 'x', billTo: 'farm', estimateCents: 1 }] })).rejects.toThrow(/reconciled/);
    await assertFails(setDoc(doc(dbAs(OWNER), 'careVisits/v1'), { status: 'planned' }, { merge: true }));   // the rules close it too
    await assertFails(exec(STAFF, payCareProvider, { visitId: 'v1', datePaid: TODAY, amountCents: 100, method: 'cash' }));
  });

  it('R2-4: group appointment completed with a horse not seen, next appointment planned, horse history written', async () => {
    await t.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'catalog/care_farrier'), { name: 'Farrier', incomeCategoryId: 'careReimbursements' }); });
    await assertSucceeds(exec(OWNER, saveCareVisit, { visitId: 'v2', date: '2027-01-20', providerName: 'Smith Farrier', categoryId: 'care_farrier', kind: 'farrier', repeatWeeks: 6, lines: [
      { key: 'l0', horseId: 'h1', service: 'Trim', billTo: 'owner', accountId: 'acc2', estimateCents: 5000 },
      { key: 'l1', horseId: 'h2', service: 'Trim', billTo: 'farm', estimateCents: 5000 },
    ] }));
    await assertSucceeds(exec(OWNER, billCareVisit, { visitId: 'v2' }));
    await assertSucceeds(exec(OWNER, completeCareVisit, { visitId: 'v2', seen: { l0: false }, actuals: { l1: 5000 }, nextDate: '2027-03-03' }));
    const v = await read('careVisits/v2');
    expect(v.lines[0].seen).toBe(false);
    expect((await read('charges/care_v2_l0_r0')).status).toBe('void');
    expect((await read(`careVisits/${v.nextVisitId}`)).date).toBe('2027-03-03');
    // The app then writes the history entry for each horse seen (allowed for care staff too).
    await assertSucceeds(setDoc(doc(dbAs(OWNER), 'horseRecords/care-v2-l1'), { horseId: 'h2', kind: 'farrier', date: '2027-01-20', title: 'Trim', provider: 'Smith Farrier', notes: '', nextDue: '2027-03-03', sharing: 'barn', careVisitId: 'v2', updatedBy: OWNER }));
  });

  it('a stale preview is refused inside the real transaction', async () => {
    await exec(OWNER, addTradeCredit, { accountId: 'acc1', units: 1, day: TODAY, description: 'Chores', cover: { mode: 'future' } });
    const db = dbAs(OWNER);
    const preview = await completeLesson({ reader: new FirestoreReader(db), commandId: 'cmdstale01', actorUid: OWNER, today: TODAY }, { lessonId: 'L1' });
    await exec(OWNER, completeLesson, { lessonId: 'L3' });                                    // uses the only credit
    await expect(commitPlan(db, preview)).rejects.toBeInstanceOf(StalePreviewError);
  });
});

describe('the same commands are refused for staff without finance (D35)', () => {
  it('staff cannot settle a lesson or record a payment', async () => {
    await assertFails(exec(STAFF, completeLesson, { lessonId: 'L1' }));
    await assertFails(exec(STAFF, recordPayment, { accountId: 'acc1', day: TODAY, amountCents: 100, method: 'cash', allocations: [] }));
  });
});
