import { useEffect, useState, type FormEvent } from 'react';
import { browserPopupRedirectResolver, GoogleAuthProvider, sendEmailVerification, signInWithEmailAndPassword, signInWithPopup, sendPasswordResetEmail } from 'firebase/auth';
import { auth, signOutAndClear } from '../lib/firebase';
import { acceptInvitation, useAuth } from '../lib/auth';
import { isDemo } from '../lib/env';
import { Field } from '../ui/kit';

function GateCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="gate"><div className="gate-card">
      <span className="wordmark">SOUTHERN CROWN</span><span className="wordmark-sub">EQUESTRIAN{isDemo ? ' · DEMO' : ''}</span>
      {children}
    </div></div>
  );
}

const friendly = (code: string) =>
  code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found') ? 'That email and password do not match.'
    : code.includes('too-many-requests') ? 'Too many attempts. Please wait a few minutes and try again.'
      : code.includes('popup-closed') ? 'Sign-in was closed before finishing.' : 'Sign-in did not work. Please try again.';

export function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const google = async () => { setMsg(null); try { await signInWithPopup(auth, new GoogleAuthProvider(), browserPopupRedirectResolver); } catch (e) { setMsg(friendly((e as { code: string }).code)); } };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try { await signInWithEmailAndPassword(auth, email.trim(), password); } catch (err) { setMsg(friendly((err as { code: string }).code)); } finally { setBusy(false); }
  };
  const reset = async () => { if (!email) { setMsg('Enter your email first.'); return; } await sendPasswordResetEmail(auth, email.trim()).catch(() => {}); setMsg('If that email has an account, a reset link is on its way.'); };
  const [exploring, setExploring] = useState(false);
  const explore = async () => {
    if (__SCE_ENV__ === 'business') return;
    setExploring(true); setMsg(null);
    try { const v = await import('../lib/visitor'); await v.startVisitor(); }
    catch (e) { setMsg((e as Error).message.includes('taking too long') ? (e as Error).message : 'The demo could not open. Check the connection and try again.'); setExploring(false); }
  };
  // "Start over" lands here with ?explore=1: open the fresh demo straight away.
  useEffect(() => {
    if (__SCE_ENV__ === 'business' || !new URLSearchParams(location.search).has('explore')) return;
    history.replaceState(null, '', '/');
    void explore();
  }, []);
  return (
    <GateCard>
      {__SCE_ENV__ !== 'business' && (
        <div className="explore">
          <p>See how Southern Crown runs a barn day: lessons, clients, horses, board and invoices, filled with fictional sample data.</p>
          <button className="btn btn-primary btn-block btn-lg" onClick={explore} disabled={exploring}>{exploring ? 'Opening the demo…' : 'Explore the demo'}</button>
          <p className="muted small">No sign-up needed. Your demo is private to this device.</p>
          <div className="divider">invited to the demo?</div>
        </div>
      )}
      {__SCE_ENV__ === 'business' && <p className="muted">Private business platform. Access is by invitation only.</p>}
      <button className="btn btn-secondary btn-block" onClick={google}>Continue with Google</button>
      <div className="divider">or</div>
      <form onSubmit={submit}>
        <Field label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <button className="btn btn-quiet btn-sm" style={{ marginTop: 10 }} onClick={reset}>Forgot password?</button>
      {msg && <p className="notice" role="alert" style={{ marginTop: 12 }}>{msg}</p>}
    </GateCard>
  );
}

export function Unverified() {
  const [sent, setSent] = useState(false);
  const { refresh } = useAuth();
  return (
    <GateCard>
      <p>Please verify your email address first.</p>
      <div className="actions" style={{ justifyContent: 'center' }}>
        <button className="btn btn-primary" onClick={async () => { if (auth.currentUser) await sendEmailVerification(auth.currentUser); setSent(true); }}>{sent ? 'Sent. Check your inbox' : 'Send verification email'}</button>
        <button className="btn btn-quiet" onClick={async () => { await auth.currentUser?.reload(); refresh(); }}>I have verified</button>
        <button className="btn btn-quiet" onClick={() => void signOutAndClear()}>Sign out</button>
      </div>
    </GateCard>
  );
}

export function Invited({ email }: { email: string }) {
  const { refresh } = useAuth();
  const [name, setName] = useState(auth.currentUser?.displayName ?? '');
  const [err, setErr] = useState<string | null>(null);
  return (
    <GateCard>
      <p>You have been invited to Southern Crown as <strong>{email}</strong>.</p>
      <form onSubmit={async (e) => { e.preventDefault(); try { await acceptInvitation(auth.currentUser!, name); refresh(); } catch { setErr('The invitation could not be accepted. Please ask for a new one.'); } }}>
        <Field label="Your name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
        <button className="btn btn-primary btn-block">Accept invitation</button>
      </form>
      {err && <p className="notice">{err}</p>}
    </GateCard>
  );
}

export function NotInvited({ email }: { email: string }) {
  return (
    <GateCard>
      <p><strong>{email}</strong> does not have access to this platform.</p>
      <p className="muted small">Access is by invitation only. If you expected access, ask the owner to invite this exact email address.</p>
      <button className="btn btn-quiet" onClick={() => void signOutAndClear()}>Sign out</button>
    </GateCard>
  );
}

export const Loading = () => <div className="gate"><div className="gate-card"><span className="wordmark">SOUTHERN CROWN</span><p className="muted">Loading…</p></div></div>;
