import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, leaving } from './firebase';
import { setDataRoot } from './data';

export interface Profile { email: string; displayName: string; role: 'owner' | 'staff'; permissions: string[]; active: boolean; visitor?: boolean }
export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'unverified'; user: User }
  | { status: 'invited'; user: User; role: string }
  | { status: 'notInvited'; user: User }
  | { status: 'ready'; user: User; profile: Profile };

const Ctx = createContext<{ state: AuthState; refresh: () => void }>({ state: { status: 'loading' }, refresh: () => {} });

async function resolve(user: User | null): Promise<AuthState> {
  setDataRoot('');
  if (!user) return { status: 'signedOut' };
  if (__SCE_ENV__ !== 'business') {
    // Demo visitor: owner of their own isolated sandbox only (rules enforce it, D52).
    const v = await import('./visitor');
    if (v.isVisitorUser(user)) {
      setDataRoot(v.visitorRoot(user.uid));
      return { status: 'ready', user, profile: { email: '', displayName: '', role: 'owner', permissions: [], active: true, visitor: true } };
    }
  }
  const p = await getDoc(doc(db, 'users', user.uid)).catch(() => null);
  if (p?.exists() && p.data().active === true) return { status: 'ready', user, profile: p.data() as Profile };
  if (!user.emailVerified) return { status: 'unverified', user };
  const inv = await getDoc(doc(db, 'invitations', (user.email ?? '').toLowerCase())).catch(() => null);
  if (inv?.exists() && inv.data().status === 'pending') return { status: 'invited', user, role: String(inv.data().role) };
  return { status: 'notInvited', user };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  useEffect(() => onAuthStateChanged(auth, (u) => { if (leaving.now) { setState({ status: 'loading' }); return; } void resolve(u).then((s) => { if (!leaving.now) setState(s); }); }), [tick]);
  return <Ctx.Provider value={{ state, refresh: () => setTick((t) => t + 1) }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
export function useProfile(): Profile & { uid: string } {
  const { state } = useAuth();
  if (state.status !== 'ready') throw new Error('Not signed in');
  return { ...state.profile, uid: state.user.uid };
}
export const can = (p: Profile, perm: string) => p.role === 'owner' || p.permissions.includes(perm);

/** Accept a pending invitation: rules copy exactly the invited role and permissions. */
export async function acceptInvitation(user: User, displayName: string): Promise<void> {
  const email = (user.email ?? '').toLowerCase();
  const inv = await getDoc(doc(db, 'invitations', email));
  if (!inv.exists()) throw new Error('No invitation found');
  await setDoc(doc(db, 'users', user.uid), {
    email: user.email, displayName: displayName.trim().slice(0, 80), role: inv.data().role, permissions: inv.data().permissions ?? [], active: true, createdAt: serverTimestamp(),
  });
}
