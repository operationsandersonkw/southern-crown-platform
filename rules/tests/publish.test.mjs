// T11/T12: publishing across the two projects, run through BOTH projects' real rules.
import { describe, it, beforeAll, beforeEach, afterAll, expect } from 'vitest';
import { doc, getDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { env } from './helpers.mjs';
import { publish, unpublish } from '../../packages/data/src/publish.ts';
import { project, defaultSitePages } from '../../packages/site/src/index.ts';

let biz, web;
const OWNER = 'owner1', STAFF = 'staff1';
const bizAs = (uid) => biz.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const webAs = (uid) => web.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const publicWeb = () => web.unauthenticatedContext().firestore();
const pages = () => defaultSitePages().map((p) => (p.id === 'home' || p.id === 'about' ? { ...p, state: 'public' } : p));

async function seed(kind = 'production') {
  await biz.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'users', OWNER), { email: 'owner1@example.com', role: 'owner', permissions: [], active: true });
    await setDoc(doc(db, 'users', STAFF), { email: 'staff1@example.com', role: 'staff', permissions: ['website'], active: true });
    await setDoc(doc(db, 'settings', 'environment'), { kind });
  });
  await web.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'publishers', OWNER), { addedAt: 1 }));
}
const readPublic = async (pubId) => getDocs(collection(publicWeb(), `publications/${pubId}/pages`));
const raw = async (path) => { let out; await web.withSecurityRulesDisabled(async (c) => { out = (await getDoc(doc(c.firestore(), path))).exists(); }); return out; };

beforeAll(async () => { biz = await env('demo-sce-pubbiz', 'business.rules'); web = await env('demo-sce-pubweb', 'website.rules'); });
beforeEach(async () => { await biz.clearFirestore(); await web.clearFirestore(); });
afterAll(async () => { await biz.cleanup(); await web.cleanup(); });

describe('publish and unpublish (T11, T12)', () => {
  it('before publishing, the public sees no content; publishing makes only public pages readable', async () => {
    await seed();
    await assertFails(getDocs(collection(publicWeb(), 'publications')));
    const proj = project(pages(), new Set());
    const r = await publish({ business: bizAs(OWNER), website: webAs(OWNER), uid: OWNER }, proj, 'First publish');
    expect(r.pages).toBe(2);
    const live = await getDoc(doc(publicWeb(), 'site', 'current'));
    expect(live.data()).toMatchObject({ mode: 'published', publicationId: r.pubId });
    const got = await readPublic(r.pubId);
    expect(got.docs.map((d) => d.id).sort()).toEqual(['about', 'home']);
    expect(JSON.stringify(got.docs.map((d) => d.data()))).not.toMatch(/placeholder|note|Write this introduction/);
    const rec = await getDoc(doc(bizAs(OWNER), 'publications', r.pubId));
    expect(rec.data()).toMatchObject({ status: 'switched', approvedBy: OWNER });
  });
  it('a second publish replaces the first and removes its content', async () => {
    await seed();
    const t = { business: bizAs(OWNER), website: webAs(OWNER), uid: OWNER };
    const a = await publish(t, project(pages(), new Set()), 'A');
    const b = await publish(t, project(pages(), new Set()), 'B');
    expect(b.removedPrevious).toBe(true);
    expect(await raw(`publications/${a.pubId}`)).toBe(false);
    expect(await raw(`publications/${a.pubId}/pages/home`)).toBe(false);
    await assertFails(getDoc(doc(publicWeb(), `publications/${a.pubId}/pages/home`)));
    await assertSucceeds(getDoc(doc(publicWeb(), `publications/${b.pubId}/pages/home`)));
  });
  it('unpublish hides everything at once and deletes the published content', async () => {
    await seed();
    const t = { business: bizAs(OWNER), website: webAs(OWNER), uid: OWNER };
    const a = await publish(t, project(pages(), new Set()), 'A');
    await unpublish(t);
    expect((await getDoc(doc(publicWeb(), 'site', 'current'))).data()).toMatchObject({ mode: 'private', publicationId: null });
    await assertFails(getDoc(doc(publicWeb(), `publications/${a.pubId}/pages/home`)));
    expect(await raw(`publications/${a.pubId}/pages/home`)).toBe(false);
  });
  it('the demo can never publish (environment marker), and nothing reaches the website', async () => {
    await seed('demo');
    await expect(publish({ business: bizAs(OWNER), website: webAs(OWNER), uid: OWNER }, project(pages(), new Set()), 'x')).rejects.toThrow();
    expect(await raw('site/current')).toBe(false);
  });
  it('staff without the publish permission cannot publish', async () => {
    await seed();
    await expect(publish({ business: bizAs(STAFF), website: webAs(STAFF), uid: STAFF }, project(pages(), new Set()), 'x')).rejects.toThrow();
    expect(await raw('site/current')).toBe(false);
  });
  it('a signed-in account that is not an allowlisted publisher is refused by the website; the live site is untouched', async () => {
    await seed();
    await web.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'publishers', OWNER), {}).then(() => undefined));
    const t = { business: bizAs(OWNER), website: webAs('intruder'), uid: OWNER };
    await expect(publish(t, project(pages(), new Set()), 'x')).rejects.toThrow();
    expect(await raw('site/current')).toBe(false);
  });
  it('refuses to publish when nothing is public', async () => {
    await seed();
    await expect(publish({ business: bizAs(OWNER), website: webAs(OWNER), uid: OWNER }, project(defaultSitePages(), new Set()), 'x')).rejects.toThrow('Nothing is set to appear');
  });
});
