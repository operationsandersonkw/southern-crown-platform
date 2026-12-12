/**
 * One Firebase app per environment, under its own name, so the demo and the
 * business platform never share auth state or local storage (D37).
 * No Analytics, no Storage.
 */
import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, browserSessionPersistence, connectAuthEmulator, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import { clearIndexedDbPersistence, connectFirestoreEmulator, initializeFirestore, memoryLocalCache, persistentLocalCache, persistentSingleTabManager, terminate } from 'firebase/firestore';
import { ENV, firebaseConfig, isEmulator } from './env';

const TRUST_KEY = `sce:${ENV}:trustedDevice`;
export const isTrustedDevice = () => localStorage.getItem(TRUST_KEY) === 'yes';

export const app = initializeApp(firebaseConfig, `sce-${ENV}`);
// Persistence is chosen up front (no async switch at start-up). The Google popup helper is NOT
// preloaded here; it is passed only when someone taps "Continue with Google" (faster start).
//  - business: untrusted devices keep the session only for this browser tab session (D37)
//  - demo: visitors stay signed in so they come back to their own fictional data
const remember = ENV !== 'business' || isTrustedDevice();
export const auth = initializeAuth(app, { persistence: remember ? [indexedDBLocalPersistence, browserLocalPersistence] : [browserSessionPersistence] });
export const db = initializeFirestore(app, {
  // Offline cache is off unless the owner marks this device as trusted (D37).
  localCache: isTrustedDevice() ? persistentLocalCache({ tabManager: persistentSingleTabManager({}) }) : memoryLocalCache(),
});
if (isEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export function setTrustedDevice(trusted: boolean): void {
  if (trusted) localStorage.setItem(TRUST_KEY, 'yes');
  else localStorage.removeItem(TRUST_KEY);
}

/** Sign out and remove every local trace of business data (D37). */
/** Set while signing out, so the sign-in screen does not flash (and cannot be tapped) before the reload. */
export const leaving = { now: false };

export async function signOutAndClear(next = '/'): Promise<void> {
  leaving.now = true;
  await auth.signOut();
  await terminate(db);
  try { await clearIndexedDbPersistence(db); } catch { /* memory cache: nothing to clear */ }
  setTrustedDevice(false);
  sessionStorage.clear();
  location.replace(next);
}
