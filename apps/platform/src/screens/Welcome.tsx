import { useState } from 'react';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { seedDocs } from '@sce/domain';
import { db } from '../lib/firebase';
import { useProfile } from '../lib/auth';

/** First run (§30): warm welcome, then default configuration written once. Never publishes anything. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const me = useProfile();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const first = me.displayName.split(' ')[0];
  const start = async () => {
    setBusy(true); setErr(null);
    try {
      const docs = seedDocs();
      const b = writeBatch(db);
      for (const d of docs) {
        // Never overwrite configuration that already exists.
        if ((await getDoc(doc(db, d.path))).exists()) continue;
        b.set(doc(db, d.path), d.path === 'settings/onboarding' ? { ...d.data, welcomed: true, welcomedAt: serverTimestamp() } : d.data);
      }
      await b.commit();
      onDone();
    } catch (e) { setErr(`Setup did not finish: ${(e as Error).message}. Nothing partial was saved; please try again.`); } finally { setBusy(false); }
  };
  return (
    <div className="gate"><div className="gate-card">
      <span className="wordmark">SOUTHERN CROWN</span><span className="wordmark-sub">EQUESTRIAN</span>
      <h1 className="greeting">Welcome{first ? `, ${first}` : ''}!</h1>
      <p>Your new Southern Crown business management platform is ready. Everything has been designed to help you spend less time managing paperwork and more time doing what you love.</p>
      {me.role === 'owner' ? (
        <>
          <p className="muted small">We will start with suggested lesson, package and boarding settings. Every price and option can be changed in Settings, and nothing is published to the website.</p>
          <button className="btn btn-primary btn-block" onClick={start} disabled={busy}>{busy ? 'Setting up…' : 'Get started'}</button>
        </>
      ) : <p className="muted">The owner needs to finish first-time setup before you can continue.</p>}
      {err && <p className="notice">{err}</p>}
    </div></div>
  );
}
