/**
 * First-run configuration (§30): writes the default catalog, categories, settings and counters once.
 *  - Reads what already exists with one query per collection, all in parallel (one round trip),
 *    instead of one read per document (86 sequential reads made setup take 35+ s on a phone).
 *  - Writes everything missing in ONE atomic batch: it either fully happens or not at all,
 *    so an interrupted attempt never leaves a half-configured business. Retrying is always safe:
 *    documents that already exist are never overwritten.
 *  - Every network step has a timeout, so the screen can never wait forever.
 */
import { getDocsFromServer, serverTimestamp, writeBatch } from 'firebase/firestore';
import { seedDocs } from '@sce/domain';
import { db } from './firebase';
import { cref, dref } from './data';

export class TimeoutError extends Error {}
export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new TimeoutError(`${what} is taking too long. Check the connection and try again.`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** Human message for any setup failure (never a raw stack). */
export function setupErrorMessage(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  if (e instanceof TimeoutError) return e.message;
  if (code === 'permission-denied') return 'This account is not allowed to set up the business. Ask the owner to check your invitation.';
  if (code === 'unavailable' || !navigator.onLine) return 'No connection to the server right now. Check Wi-Fi or mobile data and try again.';
  return `Setup did not finish (${code || (e as Error).message}). Nothing partial was saved; please try again.`;
}

export async function seedConfiguration(onStep: (msg: string) => void = () => {}): Promise<{ written: number }> {
  const docs = seedDocs();
  onStep('Checking what is already set up');
  const collections = [...new Set(docs.map((d) => d.path.split('/')[0]!))];
  // From the SERVER only: a cached (possibly empty) answer could make us overwrite real settings.
  const snaps = await withTimeout(Promise.all(collections.map((c) => getDocsFromServer(cref(c)))), 20000, 'Checking existing settings');
  const existing = new Set(snaps.flatMap((s, i) => s.docs.map((d) => `${collections[i]}/${d.id}`)));
  const missing = docs.filter((d) => !existing.has(d.path));
  if (!missing.length) return { written: 0 };
  onStep(`Saving ${missing.length} default settings`);
  const b = writeBatch(db);
  for (const d of missing) b.set(dref(d.path), d.path === 'settings/onboarding' ? { ...d.data, welcomed: true, welcomedAt: serverTimestamp() } : d.data);
  // If onboarding already existed but setup is resuming, mark it welcomed too.
  if (existing.has('settings/onboarding')) b.set(dref('settings/onboarding'), { welcomed: true, welcomedAt: serverTimestamp() }, { merge: true });
  await withTimeout(b.commit(), 30000, 'Saving your settings');
  return { written: missing.length };
}
