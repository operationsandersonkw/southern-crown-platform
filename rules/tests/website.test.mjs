// Security tests for the PUBLIC WEBSITE project rules.
import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp, Bytes, collection, getDocs } from 'firebase/firestore';
import { env } from './helpers.mjs';

let t;
const PUB = 'publisher1';
const pub = () => t.authenticatedContext(PUB, { email: 'p@example.com', email_verified: true }).firestore();
const visitor = () => t.unauthenticatedContext().firestore();
const intruder = () => t.authenticatedContext('intruder', { email: 'i@example.com', email_verified: true }).firestore();

const page = { title: 'Home', navLabel: 'Home', slug: 'home', order: 0, showInNav: true, sectionOrder: { s0: 'hero', s1: 'intro' } };
const hero = { type: 'hero', heading: 'Building confident riders.', subheading: 'Developing exceptional partnerships.',
  media: { m0: 'barn' }, cta: { label: 'Schedule a visit', href: 'mailto:scequestriancenter@gmail.com?subject=Visit' } };

async function seed(mode, publicationId = 'pubA') {
  await t.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'publishers', PUB), { addedAt: 1 });
    await setDoc(doc(db, 'publications', 'pubA'), { createdAt: 1, pageCount: 1 });
    await setDoc(doc(db, 'publications/pubA/pages/home'), page);
    await setDoc(doc(db, 'publications/pubA/sections/hero'), hero);
    await setDoc(doc(db, 'publications', 'pubOld'), { createdAt: 0, pageCount: 1 });
    await setDoc(doc(db, 'publications/pubOld/pages/home'), page);
    await setDoc(doc(db, 'media', 'barn'), { alt: 'Barn', width: 1200, height: 800, variants: { medium: true }, pubIds: ['pubA'] });
    await setDoc(doc(db, 'media', 'oldphoto'), { alt: 'Old', width: 1200, height: 800, variants: { medium: true }, pubIds: ['pubOld'] });
    await setDoc(doc(db, 'media', 'logo'), { alt: 'Logo', width: 400, height: 400, variants: { thumb: true }, pubIds: [] });
    await setDoc(doc(db, 'mediaBlobs', 'barn_medium'), { mediaKey: 'barn', variant: 'medium', contentType: 'image/webp', bytes: Bytes.fromUint8Array(new Uint8Array(10)) });
    await setDoc(doc(db, 'mediaBlobs', 'oldphoto_medium'), { mediaKey: 'oldphoto', variant: 'medium', contentType: 'image/webp', bytes: Bytes.fromUint8Array(new Uint8Array(10)) });
    await setDoc(doc(db, 'mediaBlobs', 'logo_thumb'), { mediaKey: 'logo', variant: 'thumb', contentType: 'image/webp', bytes: Bytes.fromUint8Array(new Uint8Array(10)) });
    await setDoc(doc(db, 'comingSoon', 'current'), { headline: 'Coming soon', logoMediaKey: 'logo' });
    await setDoc(doc(db, 'site', 'current'), { mode, publicationId, updatedAt: 1 });
  });
}

beforeAll(async () => { t = await env('demo-sce-website', 'website.rules'); });
beforeEach(async () => { await t.clearFirestore(); });
afterAll(async () => { await t.cleanup(); });

describe('private mode (before launch / after unpublish)', () => {
  beforeEach(() => seed('private'));
  it('site pointer is readable (mode only)', async () => { await assertSucceeds(getDoc(doc(visitor(), 'site', 'current'))); });
  it('pages, sections, media and coming-soon are not readable', async () => {
    await assertFails(getDoc(doc(visitor(), 'publications/pubA/pages/home')));
    await assertFails(getDoc(doc(visitor(), 'publications/pubA/sections/hero')));
    await assertFails(getDoc(doc(visitor(), 'media', 'barn')));
    await assertFails(getDoc(doc(visitor(), 'mediaBlobs', 'barn_medium')));
    await assertFails(getDoc(doc(visitor(), 'comingSoon', 'current')));
  });
});

describe('coming-soon mode exposes only the minimal page', () => {
  beforeEach(() => seed('coming_soon'));
  it('coming-soon document and its logo are readable', async () => {
    await assertSucceeds(getDoc(doc(visitor(), 'comingSoon', 'current')));
    await assertSucceeds(getDoc(doc(visitor(), 'media', 'logo')));
    await assertSucceeds(getDoc(doc(visitor(), 'mediaBlobs', 'logo_thumb')));
  });
  it('full site content and other media are not readable', async () => {
    await assertFails(getDoc(doc(visitor(), 'publications/pubA/pages/home')));
    await assertFails(getDoc(doc(visitor(), 'media', 'barn')));
    await assertFails(getDoc(doc(visitor(), 'mediaBlobs', 'barn_medium')));
  });
});

describe('published mode: only the ACTIVE publication is readable', () => {
  beforeEach(() => seed('published'));
  it('active pages, sections, media and blobs are readable', async () => {
    await assertSucceeds(getDoc(doc(visitor(), 'publications/pubA/pages/home')));
    await assertSucceeds(getDocs(collection(visitor(), 'publications/pubA/sections')));
    await assertSucceeds(getDoc(doc(visitor(), 'media', 'barn')));
    await assertSucceeds(getDoc(doc(visitor(), 'mediaBlobs', 'barn_medium')));
  });
  it('older publications and their media are not readable', async () => {
    await assertFails(getDoc(doc(visitor(), 'publications/pubOld/pages/home')));
    await assertFails(getDoc(doc(visitor(), 'media', 'oldphoto')));
    await assertFails(getDoc(doc(visitor(), 'mediaBlobs', 'oldphoto_medium')));
  });
  it('media cannot be listed / enumerated', async () => {
    await assertFails(getDocs(collection(visitor(), 'media')));
    await assertFails(getDocs(collection(visitor(), 'mediaBlobs')));
  });
  it('publisher allowlist is unreadable', async () => {
    await assertFails(getDoc(doc(visitor(), 'publishers', PUB)));
    await assertFails(getDoc(doc(pub(), 'publishers', PUB)));
  });
});

describe('unpublish blocks subsequent reads (T11)', () => {
  it('switching to private immediately denies page reads', async () => {
    await seed('published');
    await assertSucceeds(getDoc(doc(visitor(), 'publications/pubA/pages/home')));
    await assertSucceeds(updateDoc(doc(pub(), 'site', 'current'), { mode: 'private', publicationId: null, updatedAt: serverTimestamp() }));
    await assertFails(getDoc(doc(visitor(), 'publications/pubA/pages/home')));
    await assertFails(getDoc(doc(visitor(), 'mediaBlobs', 'barn_medium')));
  });
});

describe('only publishers write, and only valid shapes (T12, T12b)', () => {
  beforeEach(() => seed('private'));
  it('visitors and signed-in non-publishers cannot write', async () => {
    await assertFails(setDoc(doc(visitor(), 'site', 'current'), { mode: 'published', publicationId: 'pubA', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(intruder(), 'site', 'current'), { mode: 'published', publicationId: 'pubA', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(intruder(), 'publications/pubX/pages/home'), page));
  });
  it('publisher can write a valid page and section', async () => {
    await assertSucceeds(setDoc(doc(pub(), 'publications/pubB/pages/home'), page));
    await assertSucceeds(setDoc(doc(pub(), 'publications/pubB/sections/hero'), hero));
  });
  it('extra (possibly private) fields are rejected', async () => {
    await assertFails(setDoc(doc(pub(), 'publications/pubB/pages/home'), { ...page, clientName: 'Jane Doe' }));
    await assertFails(setDoc(doc(pub(), 'publications/pubB/sections/hero'), { ...hero, internalRateCents: 7500 }));
  });
  it('nested fields are validated', async () => {
    await assertFails(setDoc(doc(pub(), 'publications/pubB/sections/s1'), { type: 'cards', items: { i0: { title: 'Lessons', balanceCents: 100 } } }));
    await assertFails(setDoc(doc(pub(), 'publications/pubB/sections/s1'), { type: 'cards', items: { i0: { title: 123 } } }));
    await assertFails(setDoc(doc(pub(), 'publications/pubB/sections/s1'), { type: 'cards', items: { i99: { title: 'x' } } }));
    await assertFails(setDoc(doc(pub(), 'publications/pubB/pages/home'), { ...page, sectionOrder: { s0: 'bad id!' } }));
    await assertSucceeds(setDoc(doc(pub(), 'publications/pubB/sections/s1'), { type: 'cards', items: { i0: { title: 'Lessons', body: 'Beginner through advanced.', cta: { label: 'Ask', href: 'tel:7067658860' } } } }));
  });
  it('announcement dates are accepted only as plain dates', async () => {
    await assertSucceeds(setDoc(doc(pub(), 'publications/pubB/sections/n1'), { type: 'announcement', items: { i0: { title: 'Spring camp', startOn: '2027-04-01', endOn: '2027-04-05' } } }));
    await assertFails(setDoc(doc(pub(), 'publications/pubB/sections/n2'), { type: 'announcement', items: { i0: { title: 'Spring camp', startOn: 'April' } } }));
    await assertFails(setDoc(doc(pub(), 'publications/pubB/sections/n3'), { type: 'announcement', items: { i0: { title: 'Spring camp', endOn: 20270405 } } }));
  });
  it('dangerous links are rejected', async () => {
    await assertFails(setDoc(doc(pub(), 'publications/pubB/sections/s2'), { type: 'cta', cta: { label: 'x', href: 'javascript:alert(1)' } }));
    await assertFails(setDoc(doc(pub(), 'publications/pubB/sections/s2'), { type: 'cta', cta: { label: 'x', href: 'http://insecure.example.com' } }));
  });
  it('oversized text and unknown section types are rejected', async () => {
    await assertFails(setDoc(doc(pub(), 'publications/pubB/sections/s3'), { type: 'text', body: 'x'.repeat(5001) }));
    await assertFails(setDoc(doc(pub(), 'publications/pubB/sections/s3'), { type: 'script', body: 'x' }));
  });
  it('publications are immutable; a new publish uses a new id', async () => {
    await assertFails(setDoc(doc(pub(), 'publications/pubA/pages/home'), { ...page, title: 'Changed' }));
  });
  it('pointer cannot target a publication that does not exist', async () => {
    await assertFails(setDoc(doc(pub(), 'site', 'current'), { mode: 'published', publicationId: 'ghost', updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(pub(), 'site', 'current'), { mode: 'published', publicationId: 'pubA', updatedAt: serverTimestamp() }));
  });
  it('oversized or wrong-type image data is rejected', async () => {
    const big = Bytes.fromUint8Array(new Uint8Array(401 * 1024));
    await assertFails(setDoc(doc(pub(), 'mediaBlobs', 'x_medium'), { mediaKey: 'x', variant: 'medium', contentType: 'image/webp', bytes: big }));
    await assertFails(setDoc(doc(pub(), 'mediaBlobs', 'x_thumb'), { mediaKey: 'x', variant: 'thumb', contentType: 'image/svg+xml', bytes: Bytes.fromUint8Array(new Uint8Array(10)) }));
  });
  it('the active publication cannot be deleted', async () => {
    await seed('published');
    const { deleteDoc } = await import('firebase/firestore');
    await assertFails(deleteDoc(doc(pub(), 'publications/pubA/pages/home')));
    await assertSucceeds(deleteDoc(doc(pub(), 'publications/pubOld/pages/home')));
  });
});
