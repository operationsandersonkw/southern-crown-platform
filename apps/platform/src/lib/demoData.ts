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
  type Pic = { coat: string; scene: number; blaze?: boolean };
  const galleryOf = (name: string, p: Pic) => [
    { sample: { ...p, scene: 0 }, caption: `${name} in the field` }, { sample: { ...p, scene: 1 }, caption: 'Morning turnout' },
    { sample: { ...p, scene: 2 }, caption: 'After the lesson' }, { sample: { ...p, scene: 3 }, caption: 'In the arena' },
  ];
  const horse = async (name: string, classifications: string[], ownerAccountId: string | null, creditEligible: boolean, profile: Record<string, unknown> & { pic: Pic }) => {
    const { pic, ...rest } = profile;
    return plainDoc('horses', {
      name, classifications, ownerAccountId, lessonUse: { eligible: classifications.includes('lesson') || creditEligible, creditEligible, compensationCentsOverride: null }, careNotes: '', status: 'active', sharing: 'barn',
      photo: { sample: pic }, gallery: galleryOf(name, pic), ...rest,
    });
  };
  const pepper = await horse('Pepper', ['farm', 'lesson', 'pony'], null, false, {
    pic: { coat: 'grey', scene: 1 }, barnName: 'Pep', breed: 'Welsh Pony cross', coat: 'grey', color: 'Dapple grey', sex: 'gelding', birthYear: Number(T.slice(0, 4)) - 16, heightHands: 13, heightInches: 2, markings: 'None',
    stall: '2', turnout: 'Pony paddock, mornings', turnoutNotes: 'Grazing muzzle on in spring and fall. Goes out with Maple.',
    feeding: { am: '1 qt ration balancer', pm: '1 qt ration balancer', hay: '2 flakes, morning and night', supplements: 'Joint supplement (AM)', notes: 'Easy keeper. No sweet feed.' },
    vet: { name: 'Sample Equine Vet', phone: '(555) 010-2000' }, farrier: { name: 'Sample Farrier Co.', phone: '(555) 010-3000' },
    emergencyNotes: 'Farm horse: Esther approves all treatment.', documents: [{ name: 'Coggins certificate', kind: 'Coggins', date: addDays(T, -353), sample: true }],
  });
  const maple = await horse('Maple', ['farm', 'lesson'], null, false, {
    pic: { coat: 'chestnut', scene: 0, blaze: true }, breed: 'Quarter Horse', coat: 'chestnut', color: 'Chestnut', sex: 'mare', birthYear: Number(T.slice(0, 4)) - 14, heightHands: 15, heightInches: 1, markings: 'Blaze, two hind socks',
    stall: '3', turnout: 'Front pasture, days', feeding: { am: '2 qt senior feed, wetted', pm: '2 qt senior feed, wetted', hay: 'Free-choice round bale in pasture; 2 flakes in stall if stalled', supplements: 'Vitamin E (PM)', notes: 'Slow eater with older teeth. Wet her feed and give her time.' },
    vet: { name: 'Sample Equine Vet', phone: '(555) 010-2000' }, farrier: { name: 'Sample Farrier Co.', phone: '(555) 010-3000' },
    documents: [{ name: 'Coggins certificate', kind: 'Coggins', date: addDays(T, -120), sample: true }],
  });
  const juniper = await horse('Juniper', ['private'], delgado.id, true, {
    pic: { coat: 'bay', scene: 2, blaze: true }, barnName: 'June', breed: 'Thoroughbred', coat: 'bay', color: 'Bay', sex: 'mare', birthYear: Number(T.slice(0, 4)) - 11, heightHands: 16, heightInches: 0, markings: 'Star and snip',
    stall: '5', turnout: 'Back field, overnight in summer', turnoutNotes: 'Wears bell boots for turnout.',
    feeding: { am: '3 qt performance feed', midday: 'Small hay net', pm: '3 qt performance feed', hay: '3 flakes orchard grass', supplements: 'Electrolytes in summer, hoof supplement', notes: 'Soak hay if coughing.' },
    medications: [{ name: 'Omeprazole', dose: '1 tube', when: 'Morning, before feed', until: addDays(T, 18), notes: 'Course for stomach ulcers' }],
    vet: { name: 'Sample Equine Vet', phone: '(555) 010-2000' }, farrier: { name: 'Sample Farrier Co.', phone: '(555) 010-3000' },
    emergencyNotes: 'Call Sophie first. She approves treatment up to $1,500; insured (sample).',
    documents: [{ name: 'Coggins certificate', kind: 'Coggins', date: addDays(T, -200), sample: true }, { name: 'Registration papers', kind: 'Registration', sample: true }],
  });
  const admiral = await horse('Admiral', ['private'], hayes.id, false, {
    pic: { coat: 'black', scene: 3 }, breed: 'Warmblood', coat: 'black', color: 'Black', sex: 'gelding', birthYear: Number(T.slice(0, 4)) - 9, heightHands: 16, heightInches: 3, markings: 'Small star',
    stall: '6', turnout: 'Individual turnout, afternoons', turnoutNotes: 'Turn out alone; kicks at new horses.', allergies: 'Sensitive to permethrin fly spray. Use the citronella spray in the tack room.', restrictions: 'No jumping until the vet rechecks his left front.',
    feeding: { am: '2 qt low-starch feed', midday: '1 flake timothy in a slow feeder', pm: '2 qt low-starch feed', hay: '3 flakes timothy, morning and night', supplements: 'Magnesium (AM), joint supplement (PM)', notes: 'Feed first; he paws if he waits. No alfalfa.' },
    vet: { name: 'Sample Equine Vet', phone: '(555) 010-2000' }, farrier: { name: 'Sample Farrier Co.', phone: '(555) 010-3000' },
    documents: [{ name: 'Pre-purchase exam', kind: 'Vet report', date: addDays(T, -400), sample: true }],
  });

  progress('Horse records');
  const rec = (horseId: string, kind: string, date: string, title: string, nextDue: string | null, provider = 'Sample Equine Vet', notes = '') =>
    plainDoc('horseRecords', { horseId, kind, date, title, provider, notes, nextDue, sharing: 'barn', updatedBy: uid });
  // Pepper: Coggins about to expire (shows on Today).
  rec(pepper, 'coggins', addDays(T, -353), 'Coggins test', addDays(T, 12), 'Sample Equine Vet', 'Negative.');
  rec(pepper, 'vaccination', addDays(T, -200), 'Rabies', addDays(T, 165));
  rec(pepper, 'vaccination', addDays(T, -200), 'Eastern/Western encephalitis + tetanus (EWT)', addDays(T, 165));
  rec(pepper, 'dental', addDays(T, -150), 'Teeth floated', addDays(T, 215), 'Sample Equine Dentist');
  rec(pepper, 'farrier', addDays(T, -6), 'Trim', addDays(T, 36), 'Sample Farrier Co.');
  // Maple: all current.
  rec(maple, 'coggins', addDays(T, -120), 'Coggins test', addDays(T, 245));
  rec(maple, 'vaccination', addDays(T, -90), 'Rabies', addDays(T, 275));
  rec(maple, 'vaccination', addDays(T, -90), 'West Nile', addDays(T, 275));
  rec(maple, 'deworming', addDays(T, -40), 'Fecal egg count: low shedder', addDays(T, 140), 'Sample Equine Vet');
  // Juniper: farrier due soon, vet history.
  rec(juniper, 'coggins', addDays(T, -200), 'Coggins test', addDays(T, 165));
  rec(juniper, 'vaccination', addDays(T, -60), 'Flu/Rhino', addDays(T, 120));
  rec(juniper, 'vaccination', addDays(T, -300), 'Rabies', addDays(T, 65));
  rec(juniper, 'vet', addDays(T, -25), 'Gastroscopy: mild ulcers', null, 'Sample Equine Vet', 'Started omeprazole for 28 days.');
  rec(juniper, 'farrier', addDays(T, -34), 'Front shoes', addDays(T, 8), 'Sample Farrier Co.');
  // Admiral: rabies overdue (shows on Today).
  rec(admiral, 'coggins', addDays(T, -80), 'Coggins test', addDays(T, 285));
  rec(admiral, 'vaccination', addDays(T, -370), 'Rabies', addDays(T, -5));
  rec(admiral, 'dental', addDays(T, -380), 'Teeth floated', addDays(T, -15), 'Sample Equine Dentist');
  rec(admiral, 'vet', addDays(T, -45), 'Lameness check, left fore', null, 'Sample Equine Vet', 'Sound on recheck. Back to full work.');

  progress('Ride log');
  const ride = (horseId: string, d: number, kind: string, rider: string, minutes: number, notes: string, rating: number | null = null) =>
    plainDoc('rideLogs', { horseId, date: addDays(T, d), kind, rider, minutes, notes, rating, sharing: 'barn', updatedBy: uid });
  ride(juniper, -1, 'training', 'Esther', 45, 'Flatwork: transitions within the trot, long and low to finish. Soft in the bridle.', 5);
  ride(juniper, -4, 'training', 'Esther', 40, 'Small grid, two strides. Rushed the first time, settled after.', 4);
  ride(juniper, -8, 'hack', 'Sophie (owner)', 30, 'Easy walk around the property.', 4);
  ride(admiral, -2, 'groundwork', 'Esther', 25, 'Lunged in side reins. Even on both leads.', 4);
  ride(admiral, -6, 'training', 'Esther', 45, 'First ride back after the lameness check. Walk and trot only.', 3);
  ride(maple, -3, 'ride', 'Esther', 30, 'Schooling ride before lessons. Quiet.', 5);

  progress('Owners and contacts');
  const access = (horseId: string, accountId: string, role: string, emergencyContact: Record<string, string> | null) => {
    if (size > 400) flush();
    batch.set(dref('horseAccess', `${horseId}_${accountId}`), { horseId, accountId, role, start: monthStart(T, 2), end: null, emergencyContact, updatedAt: serverTimestamp(), updatedBy: uid });
    size++;
  };
  access(juniper, delgado.id, 'owner', { name: 'Marco Delgado', phone: '(555) 010-4100', relation: 'Spouse' });
  access(admiral, hayes.id, 'owner', { name: 'Caroline Hayes', phone: '(555) 010-4200', relation: 'Owner' });
  access(maple, okafor.id, 'lessee', { name: 'Chidi Okafor', phone: '(555) 010-4300', relation: 'Parent' });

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

  progress('Lesson types and trainers');
  for (const [id, name, cents] of [['lesson_semi', 'Semi-private lesson', 6500], ['lesson_group', 'Group lesson', 5000], ['lesson_short', '30-minute lesson', 4500]] as const) {
    plainDoc('catalog', { kind: 'lessonType', module: 'lessons', name, description: 'Sample lesson type (fictional price).', state: 'internal', priceVisibility: 'hidden', publicPriceText: '', incomeCategoryId: 'lessons', units: null, unconfirmed: false, details: {} }, id);
    plainDoc('catalogRates', { label: name, units: null, priceVersions: [{ id: 'v1', effective: '2026-01-01', cents }] }, id);
  }
  if (size > 400) flush();
  batch.set(dref('settings', 'lessons'), { trainers: [{ id: 'esther', name: 'Esther' }, { id: 'assistant', name: 'Sample assistant trainer' }] }, { merge: true });
  size++;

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

  progress('Repeating lessons');
  {
    // Lily rides Pepper every week on the weekday of tomorrow, 3:30 PM, for the next eight weeks.
    const start = addDays(T, 1);
    const seriesId = newId().slice(0, 20);
    const s0 = { accountId: whitfield.id, riderId: whitfield.riders[0]!, horseId: pepper, lessonTypeId: 'lesson_private', trainerId: 'esther', weekday: new Date(`${start}T12:00:00Z`).getUTCDay(), time: '15:30', intervalWeeks: 1, start, end: null, notes: '', status: 'active', updatedBy: uid };
    plainDoc('lessonSeries', s0, seriesId);
    for (let i = 0; i < 8; i++) {
      const date = addDays(start, i * 7);
      plainDoc('lessons', { accountId: s0.accountId, riderId: s0.riderId, horseId: pepper, lessonTypeId: 'lesson_private', trainerId: 'esther', date, time: '15:30', notes: '', status: 'scheduled', seriesId }, `${seriesId}_${date}`);
    }
    // Ada's group lesson every other Saturday-ish, with the assistant trainer.
    const start2 = addDays(T, 3);
    const series2 = newId().slice(0, 20);
    plainDoc('lessonSeries', { ...s0, accountId: okafor.id, riderId: okafor.riders[0]!, horseId: maple, lessonTypeId: 'lesson_group', trainerId: 'assistant', weekday: new Date(`${start2}T12:00:00Z`).getUTCDay(), time: '10:00', intervalWeeks: 2, start: start2 }, series2);
    for (let i = 0; i < 4; i++) {
      const date = addDays(start2, i * 14);
      plainDoc('lessons', { accountId: okafor.id, riderId: okafor.riders[0]!, horseId: maple, lessonTypeId: 'lesson_group', trainerId: 'assistant', date, time: '10:00', notes: '', status: 'scheduled', seriesId: series2 }, `${series2}_${date}`);
    }
  }

  progress('Monthly board');
  // Board is invoiced (finalized) so the sample shows real unpaid invoices; the farrier visit below stays
  // on draft care invoices, so "Not invoiced yet" has something in it too.
  for (const acc of [delgado.id, hayes.id]) {
    const bp = await run(runBoardForAccount, { month: T.slice(0, 7), accountId: acc });
    await run(finalizeInvoice, { invoiceId: idIn(bp, 'invoices'), snapshot });
  }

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
  // The next farrier round for the whole barn, scheduled with no charges (R2-4): shows on Today and in Barn Care.
  await run(saveCareVisit, { visitId: newId(), date: addDays(T, 8), time: '09:00', providerName: 'Sample Farrier Co.', categoryId: 'care_farrier', kind: 'farrier', repeatWeeks: 6, notes: 'Bring Pepper and Maple in from the paddock first.', lines: [
    { key: 'l0', horseId: juniper, service: 'Front shoes', billTo: 'owner', accountId: delgado.id, estimateCents: 16000 },
    { key: 'l1', horseId: admiral, service: 'Trim', billTo: 'owner', accountId: hayes.id, estimateCents: 5000 },
    { key: 'l2', horseId: pepper, service: 'Trim', billTo: 'farm', estimateCents: 4500 },
    { key: 'l3', horseId: maple, service: 'Trim', billTo: 'farm', estimateCents: 4500 },
  ] });

  progress('Expenses');
  await run(recordExpense, { datePaid: addDays(T, -12), vendor: 'Sample Feed & Hay', categoryId: 'hay', amountCents: 48000, method: 'check', description: 'Hay delivery (sample)' });
  await run(recordExpense, { datePaid: addDays(T, -4), vendor: 'Sample Farm Supply', categoryId: 'bedding', amountCents: 16000, method: 'cash', description: 'Shavings (sample)' });
  flush();
  progress('Saving');
  await Promise.all(pending);
  progress('Done');
}
