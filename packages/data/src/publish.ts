/**
 * Publishing the website (docs/02 §4). Two projects, two sign-ins, no privileged credentials:
 *  1. The business project records an owner-authorized publication request (its rules require the
 *     `publish` permission and a production environment marker, so the demo can never publish).
 *  2. The website project receives only the whitelist projection (its rules accept only allowlisted
 *     publishers and validate the shape of every public document).
 *  3. One final write switches the public pointer. If anything fails before that, the previous site
 *     stays live and the request is marked failed.
 * Publishing is SWITCHED OFF in the apps until Esther approves the website (publishingEnabled).
 */
import {
  deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore,
} from 'firebase/firestore';
import type { Projection } from '@sce/site';

export interface PublishTarget {
  /** The business (private) project, signed in as the owner. */
  business: Firestore;
  /** The website (public) project, signed in as an allowlisted publisher. */
  website: Firestore;
  uid: string;
}
export interface PublishResult { pubId: string; pages: number; sections: number; removedPrevious: boolean }
export type PublishStep = 'recording' | 'uploading' | 'switching' | 'tidying' | 'done';

interface Record { approvedBy: string; status: string; pages: string[]; sections: string[]; previous: string | null; label: string }

const newPubId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function chunked(db: Firestore, refs: { path: string; data?: object }[], del = false) {
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db);
    for (const r of refs.slice(i, i + 400)) del ? b.delete(doc(db, r.path)) : b.set(doc(db, r.path), r.data!);
    await b.commit();
  }
}

/** Removes a publication the public no longer sees, using the ids the business record kept. */
async function removePublication(website: Firestore, pubId: string, rec: Pick<Record, 'pages' | 'sections'>) {
  await chunked(website, [
    ...rec.pages.map((p) => ({ path: `publications/${pubId}/pages/${p}` })),
    ...rec.sections.map((s) => ({ path: `publications/${pubId}/sections/${s}` })),
  ], true);
  await deleteDoc(doc(website, 'publications', pubId));
}

/** The publication currently live, per the public pointer. */
export async function livePublication(website: Firestore): Promise<{ mode: string; publicationId: string | null }> {
  const cur = await getDoc(doc(website, 'site', 'current'));
  return { mode: (cur.get('mode') as string) ?? 'private', publicationId: (cur.get('publicationId') as string | null) ?? null };
}

export async function publish(t: PublishTarget, projection: Projection, label: string, onStep: (s: PublishStep) => void = () => {}): Promise<PublishResult> {
  const pages = Object.keys(projection.pages), sections = Object.keys(projection.sections);
  if (!pages.length) throw new Error('Nothing is set to appear on the website yet.');
  if (projection.mediaKeys.length) throw new Error('Photos cannot be published yet (the media library is not built).');
  const pubId = newPubId();
  const previous = (await livePublication(t.website)).publicationId;
  const reqRef = doc(t.business, 'publications', pubId);

  onStep('recording');
  await setDoc(reqRef, { approvedBy: t.uid, status: 'pending', pages, sections, previous, label: label.slice(0, 80), createdAt: serverTimestamp() });
  try {
    onStep('uploading');
    await updateDoc(reqRef, { status: 'uploading' });
    await setDoc(doc(t.website, 'publications', pubId), { createdAt: serverTimestamp(), pageCount: pages.length, label: label.slice(0, 80) });
    await chunked(t.website, [
      ...Object.entries(projection.pages).map(([id, p]) => ({ path: `publications/${pubId}/pages/${id}`, data: p })),
      ...Object.entries(projection.sections).map(([id, s]) => ({ path: `publications/${pubId}/sections/${id}`, data: s })),
    ]);
    onStep('switching');
    await setDoc(doc(t.website, 'site', 'current'), { mode: 'published', publicationId: pubId, updatedAt: serverTimestamp() });
  } catch (e) {
    await updateDoc(reqRef, { status: 'failed', error: String((e as { code?: string }).code ?? (e as Error).message).slice(0, 200) }).catch(() => undefined);
    throw e;
  }
  await updateDoc(reqRef, { status: 'switched', switchedAt: serverTimestamp() });
  let removedPrevious = false;
  if (previous) {
    onStep('tidying');
    const old = await getDoc(doc(t.business, 'publications', previous)).catch(() => null);
    if (old?.exists()) { await removePublication(t.website, previous, old.data() as Record).then(() => { removedPrevious = true; }).catch(() => undefined); }
  }
  onStep('done');
  return { pubId, pages: pages.length, sections: sections.length, removedPrevious };
}

/** Takes the website offline at once (the pointer goes private first), then deletes the published content. */
export async function unpublish(t: PublishTarget): Promise<{ removed: string | null }> {
  const { publicationId } = await livePublication(t.website);
  await setDoc(doc(t.website, 'site', 'current'), { mode: 'private', publicationId: null, updatedAt: serverTimestamp() });
  if (!publicationId) return { removed: null };
  const rec = await getDoc(doc(t.business, 'publications', publicationId));
  if (rec.exists()) {
    await removePublication(t.website, publicationId, rec.data() as Record);
    await updateDoc(rec.ref, { status: 'switched', unpublishedAt: serverTimestamp(), unpublishedBy: t.uid });
  }
  return { removed: publicationId };
}

