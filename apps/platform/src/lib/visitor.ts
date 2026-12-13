/**
 * One-tap demo visitors (D52). Demo and emulator builds only: every caller is guarded by
 * `__SCE_ENV__ !== 'business'`, so the business bundle never contains this flow.
 *
 * A visitor signs in anonymously (no Google account, no password, no invitation). If the demo
 * project has Anonymous sign-in switched off, a throwaway visitor account is used instead
 * (random address under the reserved .invalid domain, random password never shown).
 * Security rules give each visitor ONLY visitors/{uid}/..., treated as the owner of a
 * fictional business; nothing outside it is readable, and publishing is impossible.
 */
import { createUserWithEmailAndPassword, deleteUser, signInAnonymously, type User } from 'firebase/auth';
import { doc, getDocFromServer, getDocsFromServer, limit, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, leaving, signOutAndClear } from './firebase';
import { cref, dref } from './data';
import { seedConfiguration, withTimeout } from './setup';

const VISITOR_EMAIL = /^v-[a-z0-9]{20}@visitor\.invalid$/;
export const isVisitorUser = (u: User): boolean => u.isAnonymous || VISITOR_EMAIL.test(u.email ?? '');
export const visitorRoot = (uid: string) => `visitors/${uid}/`;

function randomToken(len: number): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

export async function startVisitor(): Promise<void> {
  try {
    await withTimeout(signInAnonymously(auth), 20000, 'Opening the demo');
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (!/operation-not-allowed|admin-restricted-operation/.test(code)) throw e;
    // Anonymous sign-in is off in this project: fall back to a throwaway visitor account.
    await withTimeout(createUserWithEmailAndPassword(auth, `v-${randomToken(20)}@visitor.invalid`, randomToken(32)), 20000, 'Opening the demo');
  }
}

/** Creates the sandbox, default settings and fictional sample data. Safe to run again. */
// One setup at a time per page: a second call (for example, the setup screen mounting twice)
// joins the run already in progress instead of racing it.
let inFlight: Promise<void> | null = null;
export function prepareVisitorSandbox(onStep: (msg: string) => void): Promise<void> {
  if (!inFlight) inFlight = prepare(onStep).finally(() => { inFlight = null; });
  return inFlight;
}
async function prepare(onStep: (msg: string) => void): Promise<void> {
  const uid = auth.currentUser!.uid;
  onStep('Opening your private demo');
  const marker = doc(db, 'visitors', uid);
  const m = await withTimeout(getDocFromServer(marker), 20000, 'Opening your demo');
  if (!m.exists()) {
    try { await withTimeout(setDoc(marker, { createdAt: serverTimestamp() }), 20000, 'Opening your demo'); }
    catch (e) {
      // Another tab may have created it a moment ago; that is fine.
      if (!(await getDocFromServer(marker).catch(() => null))?.exists()) throw e;
    }
  }
  await seedConfiguration(onStep);
  const accounts = await withTimeout(getDocsFromServer(query(cref('accounts'), limit(1))), 20000, 'Checking sample data');
  if (accounts.empty) {
    const { loadSampleData } = await import('./demoData');
    await withTimeout(loadSampleData(onStep), 120000, 'Adding sample data');
  }
  await withTimeout(setDoc(dref('settings/onboarding'), { sampleLoaded: true }, { merge: true }), 20000, 'Finishing');
}

/** Start over: removes this visitor's sign-in (best effort), then opens a fresh demo. */
export async function leaveVisitorDemo(): Promise<void> {
  leaving.now = true;
  const u = auth.currentUser;
  if (u && isVisitorUser(u)) await withTimeout(deleteUser(u), 8000, 'Leaving the demo').catch(() => { /* janitor removes it later */ });
  await signOutAndClear('/?explore=1');
}

export const START_OVER_MESSAGE = 'Start over with fresh sample data? Everything you added or changed in this demo will be removed.';
/** Asks first (UR-4.4); only then removes this demo and opens a fresh one. */
export async function confirmStartOver(): Promise<void> {
  if (window.confirm(START_OVER_MESSAGE)) await leaveVisitorDemo();
}
