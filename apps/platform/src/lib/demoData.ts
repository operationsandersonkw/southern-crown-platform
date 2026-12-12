/**
 * Fictional sample data for the DEMO and the local emulator only (never production).
 * Everything goes through the same engine commands Esther uses, so balances,
 * invoices, credits and audit history are internally consistent.
 * Speed (phones on a barn's mobile signal): every command is planned and verified against an
 * in-memory copy of the sandbox, then all writes are sent as pipelined batches in order, so the
 * whole load costs a few network round trips instead of ~300. Rules check every write.
 * All names are invented. Imported dynamically and only when __SCE_ENV__ is not 'business'.
 */
import { doc, getDoc, getDocs, getDocsFromServer, limit, query, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  addTradeCredit, billCareVisit, completeLesson, createDraftInvoice, finalizeInvoice, payCareProvider, recordCareActuals, recordExpense,
  MemoryStore, recordPackagePurchase, recordPayment, runBoardForAccount, saveCareVisit, todayInBusinessTz, type Ctx, type PostingPlan,
} from '@sce/domain';
import { addPlanToBatch } from '@sce/data';
import { auth, db } from './firebase';
import { cref, dref, getDataRoot, newId } from './data';

export const SAMPLE_DATA_MARKER = 'sce-sample-data-v1';

const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const monthStart = (day: string, back: number) => { const d = new Date(`${day.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 10); };

/** Refuses unless this is a demo or emulator build AND the database is marked as the demo (or is the emulator). */
export async function canLoadSampleData(): Promise<{ ok: boolean; reason?: string }> {
  if (__SCE_ENV__ === 'business') return { ok: false, reason: 'Sample data is never available in the business app.' };
  // A visitor sandbox exists only in the demo project (demo-only rules) and is private to the
  // visitor, so it needs no marker. The shared top-level demo data still requires it.
  if (__SCE_ENV__ === 'demo' && !getDataRoot().startsWith('visitors/')) {
    const marker = await getDoc(doc(db, 'settings/environment')).catch(() => null);
    if (marker?.data()?.kind !== 'demo') return { ok: false, reason: 'This database is not marked as the demo.' };
  }
  const existing = await getDocs(query(cref('accounts'), limit(1)));
  if (!existing.empty) return { ok: false, reason: 'Sample data can only be added to an empty demo.' };
  return { ok: true };
}

export async function loadSampleData(progress: (msg: string) => void): Promise<void> {
  const check = await canLoadSampleData();
  if (!check.ok) throw new Error(check.reason);
  const uid = auth.currentUser!.uid;
  const T = todayInBusinessTz();
  const stamp = { createdAt: serverTimestamp(), createdBy: uid, sample: SAMPLE_DATA_MARKER };
  const root = getDataRoot();
  // In-memory copy of what the engine may read, loaded in ONE round trip.
  progress('Reading your settings');
  const mem = new MemoryStore();
  const cols = ['modules', 'catalog', 'catalogRates', 'categories', 'settings', 'counters', 'boardRuns', 'boardAssignments', 'horses', 'accounts', 'riders'];
  const snaps = await Promise.all(cols.map((c) => getDocsFromServer(cref(c))));
  snaps.forEach((snap, i) => snap.docs.forEach((d) => mem.seed(`${cols[i]}/${d.id}`, d.data())));
  // Writes go out as ordered batches without waiting for each one (Firestore keeps their order).
  const pending: Promise<void>[] = [];
  let batch = writeBatch(db), size = 0;
  const flush = () => { if (size) { pending.push(batch.commit()); batch = writeBatch(db); size = 0; } };
  const plainDoc = (col: string, data: Record<string, unknown>, id = doc(cref(col)).id) => {
    if (size > 400) flush();
    batch.set(dref(col, id), { ...data, ...stamp });
    mem.seed(`${col}/${id}`, { ...data, createdBy: uid, sample: SAMPLE_DATA_MARKER });
    size++;
    return id;
  };
  const run = async <I,>(fn: (c: Ctx, i: I) => Promise<PostingPlan>, input: I): Promise<PostingPlan> => {
    const plan = await fn({ reader: mem, commandId: newId(), actorUid: uid, today: T }, input);
    await mem.commit(plan);           // same checks as the server transaction
    flush();                          // plain docs this command depends on go first
    addPlanToBatch(db, batch, plan, root);
    size += plan.writes.length;
    flush();                          // one batch per command: rules see each command on its own
    return plan;
  };
  const idIn = (plan: PostingPlan, col: string) => plan.writes.find((w) => w.op === 'create' && w.path.startsWith(`${col}/`))!.path.split('/')[1]!;

  progress('Clients and riders');
  const account = async (name: string, type: 'individual' | 'family', contact: string, riders: string[]) => {
    const id = plainDoc('accounts', { name, type, status: 'active', billingContact: { name: contact, phone: '', email: '' }, contacts: [], notes: 'Sample client (fictional).', tags: ['sample'] });
    return { id, riders: riders.map((r) => plainDoc('riders', { accountId: id, name: r, active: true })) };
  };
  const whitfield = await account('The Whitfield Family', 'family', 'Dana Whitfield', ['Lily Whitfield', 'Mason Whitfield']);
  const bennett = await account('Grace Bennett', 'individual', 'Grace Bennett', ['Grace Bennett']);
  const okafor = await account('The Okafor Family', 'family', 'Chidi Okafor', ['Ada Okafor']);
  const delgado = await account('Sophie Delgado', 'individual', 'Sophie Delgado', []);
  const hayes = await account('Caroline Hayes', 'individual', 'Caroline Hayes', []);

  progress('Horses');
  const horse = async (name: string, classifications: string[], ownerAccountId: string | null, creditEligible = false) =>
    plainDoc('horses', { name, classifications, ownerAccountId, lessonUse: { eligible: true, creditEligible, compensationCentsOverride: null }, careNotes: '', status: 'active' });
  const pepper = await horse('Pepper', ['farm', 'lesson', 'pony'], null);
  const maple = await horse('Maple', ['farm', 'lesson'], null);
  const juniper = await horse('Juniper', ['private'], delgado.id, true);
  const admiral = await horse('Admiral', ['private'], hayes.id);

  progress('Board terms');
  for (const [horseId, accountId] of [[juniper, delgado.id], [admiral, hayes.id]] as const) {
    const cid = newId();
    flush();
    batch.set(dref('commands', cid), { type: 'addBoardAssignment', actorUid: uid, at: serverTimestamp(), reads: 0, summary: 'Sample board terms' });
    batch.set(dref('auditLog', cid), { actorUid: uid, at: serverTimestamp(), action: 'addBoardAssignment', summary: 'Sample data' });
    size += 2;
    plainDoc('boardAssignments', { horseId, accountId, boardTypeId: 'board_full', rateCentsOverride: null, discountCents: null, start: monthStart(T, 2), end: null, addOns: [], notes: '', commandId: cid });
    flush();
  }

  progress('Lessons, packages and trade credit');
  const lesson = async (accountId: string, riderId: string, horseId: string, date: string, time = '') =>
    plainDoc('lessons', { accountId, riderId, horseId, lessonTypeId: 'lesson_private', date, time, notes: '', status: 'scheduled' });
  // Whitfield: an 8-lesson package bought three weeks ago, paid by check, two lessons used.
  const pkg = await run(recordPackagePurchase, { accountId: whitfield.id, packageId: 'pkg8', day: addDays(T, -21), cover: { mode: 'future' } });
  for (const d of [-14, -7]) await run(completeLesson, { lessonId: await lesson(whitfield.id, whitfield.riders[0]!, pepper, addDays(T, d), '15:30') });
  const pkgInv = await run(createDraftInvoice, { accountId: whitfield.id, chargeIds: [idIn(pkg, 'charges')], issueDate: addDays(T, -21) });
  const snapshot = { businessName: 'Southern Crown Equestrian', city: 'Senoia, GA', acceptedMethods: ['Cash', 'Check', 'Venmo'] };
  await run(finalizeInvoice, { invoiceId: idIn(pkgInv, 'invoices'), snapshot });
  await run(recordPayment, { accountId: whitfield.id, day: addDays(T, -20), amountCents: 44000, method: 'check', reference: '1042', allocations: [{ invoiceId: idIn(pkgInv, 'invoices'), amountCents: 44000 }] });
  // Grace rides Juniper (Sophie earns horse-use credit); invoiced, half paid.
  for (const d of [-10, -3]) await run(completeLesson, { lessonId: await lesson(bennett.id, bennett.riders[0]!, juniper, addDays(T, d), '17:00') });
  const graceCharges = (await mem.query('charges', [['accountId', '==', bennett.id]])).map((d) => d.id);
  const gInv = await run(createDraftInvoice, { accountId: bennett.id, chargeIds: graceCharges, issueDate: addDays(T, -2) });
  await run(finalizeInvoice, { invoiceId: idIn(gInv, 'invoices'), snapshot });
  await run(recordPayment, { accountId: bennett.id, day: addDays(T, -1), amountCents: 7500, method: 'venmo', allocations: [{ invoiceId: idIn(gInv, 'invoices'), amountCents: 7500 }] });
  // Okafor: lessons traded for barn help.
  await run(addTradeCredit, { accountId: okafor.id, units: 3, description: 'Barn help on Saturdays', day: addDays(T, -9), cover: { mode: 'future' } });
  await run(completeLesson, { lessonId: await lesson(okafor.id, okafor.riders[0]!, maple, addDays(T, -5), '10:00') });
  // Upcoming and one that still needs attention.
  await lesson(whitfield.id, whitfield.riders[0]!, pepper, T, '15:30');
  await lesson(bennett.id, bennett.riders[0]!, juniper, T, '17:00');
  await lesson(whitfield.id, whitfield.riders[1]!, maple, addDays(T, 1), '16:00');
  await lesson(okafor.id, okafor.riders[0]!, maple, addDays(T, -1), '10:00');

  progress('Monthly board');
  for (const acc of [delgado.id, hayes.id]) await run(runBoardForAccount, { month: T.slice(0, 7), accountId: acc });

  progress('Farrier visit');
  const visitId = newId();
  await run(saveCareVisit, { visitId, date: addDays(T, -6), providerName: 'Sample Farrier Co.', categoryId: 'care_farrier', notes: 'Sample visit.', lines: [
    { key: 'l0', horseId: juniper, service: 'Front shoes', billTo: 'owner', accountId: delgado.id, estimateCents: 15000 },
    { key: 'l1', horseId: admiral, service: 'Trim', billTo: 'owner', accountId: hayes.id, estimateCents: 5000 },
    { key: 'l2', horseId: pepper, service: 'Trim', billTo: 'farm', estimateCents: 4500 },
  ] });
  await run(recordCareActuals, { visitId, actuals: { l0: 16000, l1: 5000, l2: 4500 } });
  await run(billCareVisit, { visitId });
  await run(payCareProvider, { visitId, datePaid: addDays(T, -5), amountCents: 25500, method: 'check' });

  progress('Expenses');
  await run(recordExpense, { datePaid: addDays(T, -12), vendor: 'Sample Feed & Hay', categoryId: 'hay', amountCents: 48000, method: 'check', description: 'Hay delivery (sample)' });
  await run(recordExpense, { datePaid: addDays(T, -4), vendor: 'Sample Farm Supply', categoryId: 'bedding', amountCents: 16000, method: 'cash', description: 'Shavings (sample)' });
  flush();
  progress('Saving');
  await Promise.all(pending);
  progress('Done');
}
