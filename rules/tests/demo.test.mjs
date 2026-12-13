// Security tests for the DEMO project's visitor sandboxes (D52).
// Visitors sign in anonymously (or with a throwaway visitor account) and may use only
// visitors/{their uid}/..., where they act as owner of a fictional business.
import { describe, it, beforeAll, beforeEach, afterAll, expect } from 'vitest';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, writeBatch, serverTimestamp, collection, getDocs, Bytes } from 'firebase/firestore';
import { env } from './helpers.mjs';
import { recordExpense, addTradeCredit } from '../../packages/domain/src/index.ts';
import { FirestoreReader, commitPlan } from '../../packages/data/src/firestore.ts';

let t;
const V1 = 'visitorAAAA', V2 = 'visitorBBBB', OWNER = 'owner1';
const visitor = (uid) => t.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const throwaway = (uid, email) => t.authenticatedContext(uid, { email, firebase: { sign_in_provider: 'password' } }).firestore();
const google = (uid) => t.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true, firebase: { sign_in_provider: 'google.com' } }).firestore();
const anon = () => t.unauthenticatedContext().firestore();
const root = (uid) => `visitors/${uid}/`;

function commandBatch(db, uid, cid, base) {
  const b = writeBatch(db);
  b.set(doc(db, `${base}commands/${cid}`), { type: 'test', actorUid: uid, at: serverTimestamp() });
  b.set(doc(db, `${base}auditLog/${cid}`), { actorUid: uid, at: serverTimestamp(), action: 'test' });
  return b;
}

beforeAll(async () => { t = await env('demo-sce-demo', 'demo.rules'); });
beforeEach(async () => {
  await t.clearFirestore();
  await t.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'users', OWNER), { email: 'owner1@example.com', role: 'owner', permissions: [], active: true });
    await setDoc(doc(db, 'settings', 'environment'), { kind: 'demo' });
    await setDoc(doc(db, 'accounts', 'top1'), { name: 'Invited demo data' });
    await setDoc(doc(db, `${root(V2)}accounts/a1`), { name: 'Other visitor' });
  });
});
afterAll(async () => { await t.cleanup(); });

describe('visitor sandboxes are isolated', () => {
  it('a visitor can create its sandbox marker and work inside it', async () => {
    const db = visitor(V1);
    await assertSucceeds(setDoc(doc(db, `visitors/${V1}`), { createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(db, `${root(V1)}accounts/a1`), { name: 'Sample family' }));
    await assertSucceeds(getDocs(collection(db, `${root(V1)}accounts`)));
    await assertSucceeds(setDoc(doc(db, `${root(V1)}settings/business`), { name: 'Sample' }));
  });
  it('a visitor cannot read or write another visitor', async () => {
    const db = visitor(V1);
    await assertFails(getDoc(doc(db, `${root(V2)}accounts/a1`)));
    await assertFails(getDocs(collection(db, `${root(V2)}accounts`)));
    await assertFails(setDoc(doc(db, `${root(V2)}accounts/a2`), { name: 'x' }));
    await assertFails(deleteDoc(doc(db, `${root(V2)}accounts/a1`)));
  });
  it('a visitor cannot list sandboxes', async () => {
    await assertFails(getDocs(collection(visitor(V1), 'visitors')));
  });
  it('a visitor cannot touch the invited demo data, users or invitations', async () => {
    const db = visitor(V1);
    await assertFails(getDoc(doc(db, 'accounts/top1')));
    await assertFails(getDocs(collection(db, 'users')));
    await assertFails(setDoc(doc(db, `users/${V1}`), { role: 'owner', active: true }));
    await assertFails(getDocs(collection(db, 'invitations')));
  });
  it('signed-out and non-visitor sign-ins cannot use a sandbox', async () => {
    await assertFails(getDoc(doc(anon(), `${root(V1)}accounts/a1`)));
    await assertFails(setDoc(doc(google(V1), `${root(V1)}accounts/a1`), { name: 'x' }));
    await assertFails(setDoc(doc(throwaway(V1, 'someone@example.com'), `${root(V1)}accounts/a1`), { name: 'x' }));
  });
  it('a throwaway visitor account works like an anonymous visitor', async () => {
    await assertSucceeds(setDoc(doc(throwaway(V1, 'v-abcdefghij0123456789@visitor.invalid'), `${root(V1)}accounts/a1`), { name: 'x' }));
  });
  it('the sandbox marker cannot be backdated or altered', async () => {
    const db = visitor(V1);
    await assertFails(setDoc(doc(db, `visitors/${V1}`), { createdAt: new Date('2020-01-01') }));
    await assertFails(setDoc(doc(db, `visitors/${V1}`), { createdAt: serverTimestamp(), admin: true }));
  });
  it('a visitor may clear its own sandbox', async () => {
    const db = visitor(V1);
    await setDoc(doc(db, `${root(V1)}accounts/a1`), { name: 'x' });
    await assertSucceeds(deleteDoc(doc(db, `${root(V1)}accounts/a1`)));
  });
  it('all signed-in demo users can read the environment marker; nobody can change it', async () => {
    await assertSucceeds(getDoc(doc(visitor(V1), 'settings/environment')));
    await assertFails(getDoc(doc(anon(), 'settings/environment')));
    await assertFails(setDoc(doc(visitor(V1), 'settings/environment'), { kind: 'production' }));
    await assertFails(setDoc(doc(visitor(V1), `${root(V1)}settings/environment`), { kind: 'production' }));
  });
});

describe('business rules still hold inside a sandbox', () => {
  it('financial writes still need a recorded command', async () => {
    const db = visitor(V1), base = root(V1);
    await assertFails(setDoc(doc(db, `${base}charges/c1`), { amountCents: 100, status: 'open', commandId: 'nope' }));
    const b = commandBatch(db, V1, 'cmd1', base);
    b.set(doc(db, `${base}charges/c1`), { amountCents: 100, status: 'open', commandId: 'cmd1' });
    await assertSucceeds(b.commit());
  });
  it('a command from an earlier request cannot be cited again', async () => {
    const db = visitor(V1);
    const b = commandBatch(db, V1, 'cmd2', root(V1));
    b.set(doc(db, `${root(V1)}charges/c2`), { amountCents: 100, status: 'open', commandId: 'cmd2' });
    await b.commit();
    await assertFails(setDoc(doc(db, `${root(V1)}charges/c3`), { amountCents: 100, status: 'open', commandId: 'cmd2' }));
  });
  it('a visitor can never publish to the website', async () => {
    const db = visitor(V1);
    await assertFails(setDoc(doc(db, `${root(V1)}publications/p1`), { approvedBy: V1, status: 'pending' }));
  });
  it('real engine commands commit inside a sandbox', async () => {
    const db = visitor(V1), base = root(V1);
    await setDoc(doc(db, `${base}accounts/a1`), { name: 'Family', kind: 'family' });
    const ctx = (cid) => ({ reader: new FirestoreReader(db, base), commandId: cid, actorUid: V1, today: '2027-01-31' });
    const p1 = await recordExpense(ctx('cmd000001'), { datePaid: '2027-01-31', vendor: 'Hay', categoryId: 'feed', amountCents: 20000, method: 'check' });
    await assertSucceeds(commitPlan(db, p1, base));
    const p2 = await addTradeCredit(ctx('cmd000002'), { accountId: 'a1', units: 2, day: '2027-01-31', description: 'Chores', cover: { mode: 'future' } });
    await assertSucceeds(commitPlan(db, p2, base));
    const lot = p2.writes.find((w) => w.path.startsWith('creditLots/'));
    expect(lot).toBeTruthy();
    expect((await getDoc(doc(db, base + lot.path))).exists()).toBe(true);
    // Nothing leaked to the top level.
    await t.withSecurityRulesDisabled(async (c) => { expect((await getDocs(collection(c.firestore(), 'creditLots'))).size).toBe(0); });
  });
});

describe('storage proof of concept: website photo test (D60)', () => {
  const img = (n) => Bytes.fromUint8Array(new Uint8Array(n));
  it('a visitor may store one test image of up to 400 KB in its own sandbox', async () => {
    const db = visitor(V1);
    await assertSucceeds(setDoc(doc(db, `${root(V1)}lab/websiteImage`), { img: img(300000), at: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(db, `${root(V1)}lab/websiteImage`)));
    await assertSucceeds(deleteDoc(doc(db, `${root(V1)}lab/websiteImage`)));
  });
  it('refuses larger images, other documents, extra fields and other visitors', async () => {
    const db = visitor(V1);
    await assertFails(setDoc(doc(db, `${root(V1)}lab/websiteImage`), { img: img(400001), at: serverTimestamp() }));
    await assertFails(setDoc(doc(db, `${root(V1)}lab/other`), { img: img(10), at: serverTimestamp() }));
    await assertFails(setDoc(doc(db, `${root(V1)}lab/websiteImage`), { img: img(10), at: serverTimestamp(), note: 'x' }));
    await assertFails(setDoc(doc(db, `${root(V1)}lab/websiteImage`), { img: 'not bytes', at: serverTimestamp() }));
    await assertFails(setDoc(doc(visitor(V2), `${root(V1)}lab/websiteImage`), { img: img(10), at: serverTimestamp() }));
    await assertFails(getDoc(doc(google(OWNER), `${root(V1)}lab/websiteImage`)));
  });
});
