// Security tests for the BUSINESS (and DEMO) project rules.
// These talk to Firestore directly, as an attacker's script would; no app code involved.
import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, Bytes, collection, getDocs } from 'firebase/firestore';
import { env } from './helpers.mjs';

let t;
const OWNER = 'owner1', STAFF = 'staff1', STAFFFIN = 'staff2', STRANGER = 'stranger';
const as = (uid, email) => t.authenticatedContext(uid, { email: email ?? `${uid}@example.com`, email_verified: true }).firestore();
const anon = () => t.unauthenticatedContext().firestore();

async function seed(extra = async () => {}) {
  await t.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', OWNER), { email: 'owner1@example.com', role: 'owner', permissions: [], active: true });
    await setDoc(doc(db, 'users', STAFF), { email: 'staff1@example.com', role: 'staff', permissions: ['lessons', 'website'], active: true });
    await setDoc(doc(db, 'users', STAFFFIN), { email: 'staff2@example.com', role: 'staff', permissions: ['finance', 'lessons'], active: true });
    await setDoc(doc(db, 'settings', 'security'), { staffEnabled: true });
    await setDoc(doc(db, 'settings', 'environment'), { kind: 'production' });
    await setDoc(doc(db, 'accounts', 'a1'), { name: 'Test Family' });
    await setDoc(doc(db, 'charges', 'c1'), { accountId: 'a1', amountCents: 7500, status: 'open', commandId: 'seed' });
    await setDoc(doc(db, 'lessons', 'l1'), { accountId: 'a1', status: 'scheduled' });
    await setDoc(doc(db, 'creditLots', 'lot1'), { accountId: 'a1', units: 8, remainingUnits: 8, rev: 0, commandId: 'seed' });
    await setDoc(doc(db, 'payments', 'p1'), { accountId: 'a1', type: 'receipt', amountCents: 75000, unallocatedCents: 75000, rev: 0, commandId: 'seed' });
    await setDoc(doc(db, 'invoices', 'inv1'), { accountId: 'a1', status: 'finalized', totalCents: 75000, paidCents: 0, creditedCents: 0, rev: 0, lines: [{ d: 'Board', c: 75000 }], commandId: 'seed' });
    await setDoc(doc(db, 'siteMedia', 'img1'), { permission: 'unknown', parentConsent: 'unknown', containsMinors: true, isPlaceholder: false, approvedByOwner: false });
    await extra(db);
  });
}

// Fields every engine update carries (who, when, next revision).
const stamp = (uid, cid, rev) => ({ commandId: cid, rev, updatedBy: uid, updatedAt: serverTimestamp() });

// A financial write wrapped in a proper command + audit entry, as the engine does it.
function commandBatch(db, uid, cid, type = 'test') {
  const b = writeBatch(db);
  b.set(doc(db, 'commands', cid), { type, actorUid: uid, at: serverTimestamp() });
  b.set(doc(db, 'auditLog', cid), { actorUid: uid, at: serverTimestamp(), action: type });
  return b;
}

beforeAll(async () => { t = await env('demo-sce-business', 'business.rules'); });
beforeEach(async () => { await t.clearFirestore(); await seed(); });
afterAll(async () => { await t.cleanup(); });

describe('no public access (T12)', () => {
  for (const path of ['accounts/a1', 'charges/c1', 'invoices/inv1', 'payments/p1', 'settings/security', 'users/owner1', 'lessons/l1', 'siteMedia/img1']) {
    it(`unauthenticated cannot read ${path}`, async () => { await assertFails(getDoc(doc(anon(), path))); });
  }
  it('unauthenticated cannot list charges', async () => { await assertFails(getDocs(collection(anon(), 'charges'))); });
  it('signed-in but uninvited user cannot read anything', async () => {
    const db = as(STRANGER);
    await assertFails(getDoc(doc(db, 'accounts', 'a1')));
    await assertFails(getDoc(doc(db, 'horses', 'h1')));
    await assertFails(getDoc(doc(db, 'charges', 'c1')));
  });
});

describe('invitation-only registration', () => {
  it('cannot self-register without an invitation', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'users', STRANGER), { email: 'stranger@example.com', displayName: 'X', role: 'owner', permissions: [], active: true }));
  });
  it('can register exactly as invited', async () => {
    await t.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'invitations', 'new@example.com'), { role: 'staff', permissions: ['lessons'], status: 'pending' }));
    await assertSucceeds(setDoc(doc(as('new1', 'new@example.com'), 'users', 'new1'), { email: 'new@example.com', displayName: 'New', role: 'staff', permissions: ['lessons'], active: true }));
  });
  it('cannot escalate role or permissions beyond the invitation', async () => {
    await t.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'invitations', 'new@example.com'), { role: 'staff', permissions: ['lessons'], status: 'pending' }));
    const db = as('new1', 'new@example.com');
    await assertFails(setDoc(doc(db, 'users', 'new1'), { email: 'new@example.com', displayName: 'New', role: 'owner', permissions: ['lessons'], active: true }));
    await assertFails(setDoc(doc(db, 'users', 'new1'), { email: 'new@example.com', displayName: 'New', role: 'staff', permissions: ['lessons', 'finance'], active: true }));
  });
  it('unverified email cannot use an invitation', async () => {
    await t.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'invitations', 'new@example.com'), { role: 'staff', permissions: ['lessons'], status: 'pending' }));
    const db = t.authenticatedContext('new1', { email: 'new@example.com', email_verified: false }).firestore();
    await assertFails(setDoc(doc(db, 'users', 'new1'), { email: 'new@example.com', displayName: 'New', role: 'staff', permissions: ['lessons'], active: true }));
  });
  it('a user cannot change their own role', async () => {
    await assertFails(updateDoc(doc(as(STAFF), 'users', STAFF), { role: 'owner' }));
  });
});

describe('staff separation (T12)', () => {
  it('staff without finance cannot read financial records', async () => {
    const db = as(STAFF);
    await assertFails(getDoc(doc(db, 'charges', 'c1')));
    await assertFails(getDoc(doc(db, 'payments', 'p1')));
    await assertFails(getDoc(doc(db, 'invoices', 'inv1')));
    await assertFails(getDoc(doc(db, 'creditLots', 'lot1')));
  });
  it('staff with lessons can read lessons', async () => { await assertSucceeds(getDoc(doc(as(STAFF), 'lessons', 'l1'))); });
  it('staff cannot settle a lesson (D35)', async () => {
    await assertFails(updateDoc(doc(as(STAFF), 'lessons', 'l1'), { status: 'completed' }));
    await assertFails(updateDoc(doc(as(STAFF), 'lessons', 'l1'), { settlement: 'credit' }));
  });
  it('staff can record activity for owner settlement', async () => {
    await assertSucceeds(updateDoc(doc(as(STAFF), 'lessons', 'l1'), { status: 'pending_settlement' }));
  });
  it('when staff access is switched off, even finance staff are denied', async () => {
    await t.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'settings', 'security'), { staffEnabled: false }));
    await assertFails(getDoc(doc(as(STAFFFIN), 'charges', 'c1')));
    await assertFails(getDoc(doc(as(STAFF), 'lessons', 'l1')));
  });
  it('staff cannot turn staff access or the environment marker on/off', async () => {
    await assertFails(setDoc(doc(as(STAFFFIN), 'settings', 'security'), { staffEnabled: true }));
    await assertFails(setDoc(doc(as(OWNER), 'settings', 'environment'), { kind: 'production' }));
  });
});

describe('financial writes require a recorded command (D23)', () => {
  it('owner cannot write a charge without a command + audit entry', async () => {
    await assertFails(setDoc(doc(as(OWNER), 'charges', 'c2'), { accountId: 'a1', amountCents: 7500, status: 'open', commandId: 'nope' }));
  });
  it('owner can write a charge inside a command batch', async () => {
    const db = as(OWNER); const b = commandBatch(db, OWNER, 'cmd1');
    b.set(doc(db, 'charges', 'c2'), { accountId: 'a1', amountCents: 7500, status: 'open', commandId: 'cmd1' });
    await assertSucceeds(b.commit());
  });
  it('a command cannot be attributed to someone else', async () => {
    const db = as(STAFFFIN); const b = commandBatch(db, OWNER, 'cmd2');
    b.set(doc(db, 'charges', 'c2'), { accountId: 'a1', amountCents: 7500, status: 'open', commandId: 'cmd2' });
    await assertFails(b.commit());
  });
  it('a command id cannot be reused (idempotency)', async () => {
    const db = as(OWNER);
    const b1 = commandBatch(db, OWNER, 'cmd3'); b1.set(doc(db, 'charges', 'c3'), { amountCents: 1, status: 'open', commandId: 'cmd3' });
    await assertSucceeds(b1.commit());
    const b2 = commandBatch(db, OWNER, 'cmd3'); b2.set(doc(db, 'charges', 'c4'), { amountCents: 1, status: 'open', commandId: 'cmd3' });
    await assertFails(b2.commit());
  });
  it('a write cannot cite a command recorded by an earlier request', async () => {
    const db = as(OWNER); const b = commandBatch(db, OWNER, 'cmd9');
    b.set(doc(db, 'charges', 'c9'), { amountCents: 1, status: 'open', commandId: 'cmd9' });
    await assertSucceeds(b.commit());
    await assertFails(setDoc(doc(db, 'charges', 'c10'), { amountCents: 1, status: 'open', commandId: 'cmd9' }));
  });
  it('malformed money is rejected (float / string)', async () => {
    const db = as(OWNER);
    const b1 = commandBatch(db, OWNER, 'cmd4'); b1.set(doc(db, 'charges', 'c5'), { amountCents: 75.5, status: 'open', commandId: 'cmd4' });
    await assertFails(b1.commit());
    const b2 = commandBatch(db, OWNER, 'cmd5'); b2.set(doc(db, 'charges', 'c6'), { amountCents: '7500', status: 'open', commandId: 'cmd5' });
    await assertFails(b2.commit());
  });
});

describe('append-only ledgers and duplicates (D24, D33)', () => {
  it('a deterministic id cannot be posted twice', async () => {
    const db = as(OWNER);
    const b1 = commandBatch(db, OWNER, 'k1'); b1.set(doc(db, 'creditUses', 'use_l1_r0'), { lotId: 'lot1', lessonId: 'l1', units: 1, commandId: 'k1' });
    await assertSucceeds(b1.commit());
    const b2 = commandBatch(db, OWNER, 'k2'); b2.set(doc(db, 'creditUses', 'use_l1_r0'), { lotId: 'lot1', lessonId: 'l1', units: 1, commandId: 'k2' });
    await assertFails(b2.commit());
  });
  it('a correction posts the next revision', async () => {
    const db = as(OWNER);
    const b = commandBatch(db, OWNER, 'k3'); b.set(doc(db, 'creditUses', 'use_l1_r1'), { lotId: 'lot1', lessonId: 'l1', units: 1, commandId: 'k3' });
    await assertSucceeds(b.commit());
  });
  it('financial records cannot be deleted', async () => {
    await assertFails(deleteDoc(doc(as(OWNER), 'charges', 'c1')));
    await assertFails(deleteDoc(doc(as(OWNER), 'payments', 'p1')));
    await assertFails(deleteDoc(doc(as(OWNER), 'invoices', 'inv1')));
  });
  it('a charge amount can never be edited', async () => {
    const db = as(OWNER); const b = commandBatch(db, OWNER, 'k4');
    b.update(doc(db, 'charges', 'c1'), { amountCents: 100, commandId: 'k4' });
    await assertFails(b.commit());
  });
});

describe('consumable balances (D32)', () => {
  it('credit lot cannot go below zero', async () => {
    const db = as(OWNER); const b = commandBatch(db, OWNER, 'm1');
    b.update(doc(db, 'creditLots', 'lot1'), { remainingUnits: -1, rev: 1, commandId: 'm1' });
    await assertFails(b.commit());
  });
  it('credit lot update must advance the revision (stale writers lose)', async () => {
    const db = as(OWNER);
    const b1 = commandBatch(db, OWNER, 'm2'); b1.update(doc(db, 'creditLots', 'lot1'), { remainingUnits: 7, ...stamp(OWNER, 'm2', 1) });
    await assertSucceeds(b1.commit());
    const b2 = commandBatch(db, OWNER, 'm3'); b2.update(doc(db, 'creditLots', 'lot1'), { remainingUnits: 7, ...stamp(OWNER, 'm3', 1) });
    await assertFails(b2.commit()); // second writer computed from rev 0: rejected
  });
  it('payment unallocated cannot exceed the payment or go negative', async () => {
    const db = as(OWNER);
    const b1 = commandBatch(db, OWNER, 'm4'); b1.update(doc(db, 'payments', 'p1'), { unallocatedCents: 80000, rev: 1, commandId: 'm4' });
    await assertFails(b1.commit());
    const b2 = commandBatch(db, OWNER, 'm5'); b2.update(doc(db, 'payments', 'p1'), { unallocatedCents: -1, rev: 1, commandId: 'm5' });
    await assertFails(b2.commit());
  });
});

describe('finalized invoices are immutable (D8)', () => {
  it('lines cannot change after finalize', async () => {
    const db = as(OWNER); const b = commandBatch(db, OWNER, 'f1');
    b.update(doc(db, 'invoices', 'inv1'), { lines: [], rev: 1, commandId: 'f1' });
    await assertFails(b.commit());
  });
  it('payment status cache can update with a revision', async () => {
    const db = as(OWNER); const b = commandBatch(db, OWNER, 'f2');
    b.update(doc(db, 'invoices', 'inv1'), { paidCents: 30000, ...stamp(OWNER, 'f2', 1) });
    await assertSucceeds(b.commit());
  });
  it('settlements can never exceed the invoice total', async () => {
    const db = as(OWNER); const b = commandBatch(db, OWNER, 'f3');
    b.update(doc(db, 'invoices', 'inv1'), { paidCents: 50000, creditedCents: 30000, ...stamp(OWNER, 'f3', 1) });
    await assertFails(b.commit());
  });
  it('an invoice with payments applied cannot be voided', async () => {
    const db = as(OWNER);
    const b1 = commandBatch(db, OWNER, 'f4'); b1.update(doc(db, 'invoices', 'inv1'), { paidCents: 100, ...stamp(OWNER, 'f4', 1) });
    await assertSucceeds(b1.commit());
    const b2 = commandBatch(db, OWNER, 'f5'); b2.update(doc(db, 'invoices', 'inv1'), { status: 'void', voidReason: 'x', ...stamp(OWNER, 'f5', 2) });
    await assertFails(b2.commit());
  });
  it('an update without the who/when stamp is rejected', async () => {
    const db = as(OWNER); const b = commandBatch(db, OWNER, 'f6');
    b.update(doc(db, 'invoices', 'inv1'), { paidCents: 100, rev: 1, commandId: 'f6' });
    await assertFails(b.commit());
  });
  it('an update cannot claim to be made by another user', async () => {
    const db = as(OWNER); const b = commandBatch(db, OWNER, 'f7');
    b.update(doc(db, 'invoices', 'inv1'), { paidCents: 100, ...stamp(STAFFFIN, 'f7', 1) });
    await assertFails(b.commit());
  });
});

describe('charges born on a draft invoice', () => {
  it('cannot be attached at creation to a finalized invoice or one from another command', async () => {
    const db = as(OWNER);
    const b1 = commandBatch(db, OWNER, 'bd1');
    b1.set(doc(db, 'charges', 'x1'), { accountId: 'a1', amountCents: 100, status: 'invoiced', invoiceId: 'inv1', commandId: 'bd1' });
    await assertFails(b1.commit());
    const b2 = commandBatch(db, OWNER, 'bd2');
    b2.set(doc(db, 'invoices', 'd1'), { accountId: 'a1', status: 'draft', chargeIds: ['x2'], totalCents: 100, commandId: 'bd2' });
    b2.set(doc(db, 'charges', 'x2'), { accountId: 'a1', amountCents: 100, status: 'invoiced', invoiceId: 'd1', commandId: 'bd2' });
    await assertSucceeds(b2.commit());
    const b3 = commandBatch(db, OWNER, 'bd3');
    b3.set(doc(db, 'charges', 'x3'), { accountId: 'a1', amountCents: 100, status: 'invoiced', invoiceId: 'd1', commandId: 'bd3' });
    await assertFails(b3.commit());
  });
});

describe('credit memos (noncash)', () => {
  it('unapplied balance cannot exceed the memo, and the amount cannot change', async () => {
    const db = as(OWNER);
    const b1 = commandBatch(db, OWNER, 'cm1');
    b1.set(doc(db, 'creditMemos', 'm1'), { accountId: 'a1', amountCents: 5000, unappliedCents: 6000, reason: 'goodwill', commandId: 'cm1' });
    await assertFails(b1.commit());
    const b2 = commandBatch(db, OWNER, 'cm2');
    b2.set(doc(db, 'creditMemos', 'm1'), { accountId: 'a1', amountCents: 5000, unappliedCents: 5000, reason: 'goodwill', commandId: 'cm2', rev: 0 });
    await assertSucceeds(b2.commit());
    const b3 = commandBatch(db, OWNER, 'cm3');
    b3.update(doc(db, 'creditMemos', 'm1'), { amountCents: 9000, unappliedCents: 9000, ...stamp(OWNER, 'cm3', 1) });
    await assertFails(b3.commit());
    const b4 = commandBatch(db, OWNER, 'cm4');
    b4.update(doc(db, 'creditMemos', 'm1'), { unappliedCents: 2000, ...stamp(OWNER, 'cm4', 1) });
    await assertSucceeds(b4.commit());
  });
});

describe('website drafts and publishing (T11, T12c)', () => {
  it('owner cannot approve media lacking photographer permission / parent consent', async () => {
    await assertFails(setDoc(doc(as(OWNER), 'siteMedia', 'img1'), { permission: 'unknown', parentConsent: 'unknown', containsMinors: true, isPlaceholder: false, approvedByOwner: true }));
    await assertFails(setDoc(doc(as(OWNER), 'siteMedia', 'img1'), { permission: 'granted', parentConsent: 'unknown', containsMinors: true, isPlaceholder: false, approvedByOwner: true }));
  });
  it('owner can approve fully consented media; placeholders never', async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), 'siteMedia', 'img1'), { permission: 'granted', parentConsent: 'granted', containsMinors: true, isPlaceholder: false, approvedByOwner: true }));
    await assertFails(setDoc(doc(as(OWNER), 'siteMedia', 'img2'), { permission: 'granted', parentConsent: 'n/a', containsMinors: false, isPlaceholder: true, approvedByOwner: true }));
  });
  it('website staff cannot approve media', async () => {
    await assertFails(setDoc(doc(as(STAFF), 'siteMedia', 'img1'), { permission: 'granted', parentConsent: 'granted', containsMinors: true, isPlaceholder: false, approvedByOwner: true }));
  });
  it('oversized image variants are rejected', async () => {
    const big = Bytes.fromUint8Array(new Uint8Array(151 * 1024));
    await assertFails(setDoc(doc(as(OWNER), 'siteMediaBlobs', 'img1@1_thumb'), { variant: 'thumb', bytes: big }));
    await assertSucceeds(setDoc(doc(as(OWNER), 'siteMediaBlobs', 'img1@1_medium'), { variant: 'medium', bytes: big }));
  });
  it('publish grant refused for unapproved media', async () => {
    await assertFails(setDoc(doc(as(OWNER), 'publications/pub1/grants/img1'), { at: 1 }));
  });
  it('staff without publish permission cannot create a publication', async () => {
    await assertFails(setDoc(doc(as(STAFF), 'publications', 'pub1'), { approvedBy: STAFF, status: 'pending' }));
  });
  it('owner can create a publication in production', async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), 'publications', 'pub1'), { approvedBy: OWNER, status: 'pending' }));
  });
  it('demo environment can never publish (D36)', async () => {
    await t.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'settings', 'environment'), { kind: 'demo' }));
    await assertFails(setDoc(doc(as(OWNER), 'publications', 'pub1'), { approvedBy: OWNER, status: 'pending' }));
  });
  it('publishing is refused if the environment marker is missing (fail-safe)', async () => {
    await t.withSecurityRulesDisabled(async (c) => deleteDoc(doc(c.firestore(), 'settings', 'environment')));
    await assertFails(setDoc(doc(as(OWNER), 'publications', 'pub1'), { approvedBy: OWNER, status: 'pending' }));
  });
});

describe('website announcements and testimonials (Website Studio stage 3)', () => {
  const ann = (uid, over = {}) => ({ type: 'openings', title: 'Two stalls open', state: 'internal', updatedBy: uid, updatedAt: serverTimestamp(), ...over });
  const quote = (uid, over = {}) => ({ quote: 'Wonderful barn.', attribution: 'Parent of a young rider', permissionGranted: false, approvedByOwner: false, state: 'internal', updatedBy: uid, updatedAt: serverTimestamp(), ...over });
  it('website editors can save announcements; others cannot read or write them', async () => {
    await assertSucceeds(setDoc(doc(as(STAFF), 'siteAnnouncements', 'a1'), ann(STAFF, { startOn: '2027-03-01', endOn: '2027-03-31', cta: { label: 'Ask', href: '/contact' } })));
    await assertFails(setDoc(doc(as(STAFFFIN), 'siteAnnouncements', 'a2'), ann(STAFFFIN)));
    await assertFails(getDoc(doc(as(STAFFFIN), 'siteAnnouncements', 'a1')));
    await assertFails(getDoc(doc(anon(), 'siteAnnouncements', 'a1')));
  });
  it('refuses malformed announcements', async () => {
    const db = as(STAFF);
    await assertFails(setDoc(doc(db, 'siteAnnouncements', 'a1'), ann(STAFF, { type: 'sale' })));
    await assertFails(setDoc(doc(db, 'siteAnnouncements', 'a1'), ann(STAFF, { title: '' })));
    await assertFails(setDoc(doc(db, 'siteAnnouncements', 'a1'), ann(STAFF, { startOn: '2027-03-05', endOn: '2027-03-01' })));
    await assertFails(setDoc(doc(db, 'siteAnnouncements', 'a1'), ann(STAFF, { startOn: 'next week' })));
    await assertFails(setDoc(doc(db, 'siteAnnouncements', 'a1'), ann(STAFF, { clientName: 'Grace' })));
    await assertFails(setDoc(doc(db, 'siteAnnouncements', 'a1'), ann(OWNER)));   // must record who saved it
  });
  it('only the owner approves a quote, and only with permission', async () => {
    await assertFails(setDoc(doc(as(OWNER), 'siteTestimonials', 'q1'), quote(OWNER, { approvedByOwner: true })));
    await assertFails(setDoc(doc(as(STAFF), 'siteTestimonials', 'q1'), quote(STAFF, { permissionGranted: true, approvedByOwner: true })));
    await assertSucceeds(setDoc(doc(as(STAFF), 'siteTestimonials', 'q1'), quote(STAFF, { permissionGranted: true, permissionNote: 'Email, March 2' })));
    await assertSucceeds(setDoc(doc(as(OWNER), 'siteTestimonials', 'q1'), quote(OWNER, { permissionGranted: true, approvedByOwner: true, state: 'public' })));
  });
  it('a change by anyone but the owner must clear the approval', async () => {
    await t.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'siteTestimonials', 'q1'), quote(OWNER, { permissionGranted: true, approvedByOwner: true, state: 'public' })));
    await assertFails(setDoc(doc(as(STAFF), 'siteTestimonials', 'q1'), quote(STAFF, { quote: 'Edited words.', permissionGranted: true, approvedByOwner: true, state: 'public' })));
    await assertSucceeds(setDoc(doc(as(STAFF), 'siteTestimonials', 'q1'), quote(STAFF, { quote: 'Edited words.', permissionGranted: true, approvedByOwner: false, state: 'public' })));
    await assertFails(deleteDoc(doc(as(STAFF), 'siteTestimonials', 'q1')));
    await assertSucceeds(deleteDoc(doc(as(OWNER), 'siteTestimonials', 'q1')));
  });
});

describe('horse profiles (assignment C, D58)', () => {
  beforeEach(() => seed());
  const rec = (uid, x = {}) => ({ horseId: 'h1', kind: 'coggins', date: '2026-12-01', title: 'Coggins', nextDue: '2027-12-01', sharing: 'barn', updatedBy: uid, ...x });
  it('owner records a Coggins test; barn-only by default; staff without horse or care access cannot read it', async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), 'horseRecords', 'r1'), rec(OWNER)));
    await assertFails(getDoc(doc(as(STAFF), 'horseRecords', 'r1')));
    await assertFails(getDoc(doc(as(STRANGER), 'horseRecords', 'r1')));
  });
  it('rejects malformed records, unknown sharing and records attributed to someone else', async () => {
    await assertFails(setDoc(doc(as(OWNER), 'horseRecords', 'r2'), rec(OWNER, { sharing: 'public' })));
    await assertFails(setDoc(doc(as(OWNER), 'horseRecords', 'r2'), rec(OWNER, { kind: 'surgery' })));
    await assertFails(setDoc(doc(as(OWNER), 'horseRecords', 'r2'), rec(OWNER, { date: 'yesterday' })));
    await assertFails(setDoc(doc(as(OWNER), 'horseRecords', 'r2'), rec(OWNER, { amountCents: 5000 })));
    await assertFails(setDoc(doc(as(OWNER), 'horseRecords', 'r2'), rec(STAFF)));
  });
  it('ride logs: lesson staff can log a ride; ratings and minutes are checked', async () => {
    const log = (x = {}) => ({ horseId: 'h1', date: '2026-12-01', kind: 'ride', rider: 'Esther', minutes: 45, sharing: 'barn', updatedBy: STAFF, ...x });
    await assertSucceeds(setDoc(doc(as(STAFF), 'rideLogs', 'g1'), log()));
    await assertFails(setDoc(doc(as(STAFF), 'rideLogs', 'g2'), log({ minutes: 9999 })));
    await assertFails(setDoc(doc(as(STAFF), 'rideLogs', 'g2'), log({ rating: 9 })));
    await assertFails(deleteDoc(doc(as(STAFF), 'rideLogs', 'g1')));
  });
  it('horse access: id must match horse and account; roles are fixed; only horse managers write', async () => {
    const acc = (uid, x = {}) => ({ horseId: 'h1', accountId: 'a1', role: 'owner', emergencyContact: { name: 'Pat', phone: '555-0100', relation: 'Spouse' }, updatedBy: uid, ...x });
    await assertSucceeds(setDoc(doc(as(OWNER), 'horseAccess', 'h1_a1'), acc(OWNER)));
    await assertFails(setDoc(doc(as(OWNER), 'horseAccess', 'h1_a2'), acc(OWNER)));
    await assertFails(setDoc(doc(as(OWNER), 'horseAccess', 'h1_a1'), acc(OWNER, { role: 'admin' })));
    await assertFails(setDoc(doc(as(STAFF), 'horseAccess', 'h1_a1'), acc(STAFF)));
  });
  it('horse records cannot be made public', async () => {
    await assertFails(setDoc(doc(as(OWNER), 'horses', 'hx'), { name: 'Test', sharing: 'public' }));
    await assertSucceeds(setDoc(doc(as(OWNER), 'horses', 'hx'), { name: 'Test', sharing: 'barn' }));
  });
});

describe('recurring lessons (D62)', () => {
  beforeEach(() => seed());
  const series = (uid, x = {}) => ({ accountId: 'a1', riderId: 'r1', lessonTypeId: 'lesson_private', weekday: 2, time: '16:00', intervalWeeks: 1, start: '2027-01-05', end: null, status: 'active', updatedBy: uid, ...x });
  it('lesson staff can create a valid series; bad times, intervals and end-before-start are refused', async () => {
    await assertSucceeds(setDoc(doc(as(STAFF), 'lessonSeries', 's1'), series(STAFF)));
    await assertFails(setDoc(doc(as(STAFF), 'lessonSeries', 's2'), series(STAFF, { time: '4pm' })));
    await assertFails(setDoc(doc(as(STAFF), 'lessonSeries', 's2'), series(STAFF, { intervalWeeks: 3 })));
    await assertFails(setDoc(doc(as(STAFF), 'lessonSeries', 's2'), series(STAFF, { end: '2027-01-01' })));
    await assertFails(setDoc(doc(as(STAFF), 'lessonSeries', 's2'), series(STAFF, { amountCents: 100 })));
    await assertFails(deleteDoc(doc(as(OWNER), 'lessonSeries', 's1')));
  });
  it('series lessons must use the id {seriesId}_{date}', async () => {
    const l = { accountId: 'a1', riderId: 'r1', lessonTypeId: 'lesson_private', date: '2027-01-05', time: '16:00', status: 'scheduled', seriesId: 's1' };
    await assertSucceeds(setDoc(doc(as(STAFF), 'lessons', 's1_2027-01-05'), l));
    await assertFails(setDoc(doc(as(STAFF), 'lessons', 'random'), l));
  });
  it('a series change can never alter a completed lesson', async () => {
    await t.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'lessons', 's1_2027-01-12'), { accountId: 'a1', status: 'completed', seriesId: 's1', date: '2027-01-12', settlement: { type: 'charge' } }));
    await assertFails(updateDoc(doc(as(STAFF), 'lessons', 's1_2027-01-12'), { status: 'canceled', seriesRemoved: true }));
  });
});
