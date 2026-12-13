import { useEffect, useRef, useState } from 'react';
import { useProfile } from '../lib/auth';
import { seedConfiguration, setupErrorMessage } from '../lib/setup';

/** First run (§30): warm welcome, then default configuration written once. Never publishes anything. */
export function Welcome({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const me = useProfile();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const first = me.displayName.split(' ')[0];
  const start = async () => {
    setBusy(true); onBusy(true); setErr(null);
    try { await seedConfiguration(setStep); }
    catch (e) { setErr(setupErrorMessage(e)); }
    finally { setBusy(false); setStep(''); onBusy(false); }
  };
  return (
    <div className="gate"><div className="gate-card">
      <span className="wordmark">SOUTHERN CROWN</span><span className="wordmark-sub">EQUESTRIAN</span>
      <h1 className="greeting">Welcome{first ? `, ${first}` : ''}!</h1>
      <p>Your new Southern Crown business management platform is ready. Everything has been designed to help you spend less time managing paperwork and more time doing what you love.</p>
      {me.role === 'owner' ? (
        <>
          <p className="muted small">We will start with suggested lesson, package and boarding settings. Every price and option can be changed in Settings, and nothing is published to the website.</p>
          <button className="btn btn-primary btn-block" onClick={start} disabled={busy}>{busy ? 'Setting up…' : err ? 'Try again' : 'Get started'}</button>
          {busy && step && <p className="muted small" role="status" aria-live="polite">{step}…</p>}
        </>
      ) : <p className="muted">The owner needs to finish first-time setup before you can continue.</p>}
      {err && <p className="notice" role="alert">{err}</p>}
    </div></div>
  );
}

/** Demo visitors: no button to press. The sandbox fills itself, with progress and a retry. */
export function VisitorSetup({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const [step, setStep] = useState('Opening your private demo');
  const [err, setErr] = useState<string | null>(null);
  const started = useRef(false);
  const run = async () => {
    if (__SCE_ENV__ === 'business') return;
    setErr(null); onBusy(true);
    let last = 'Opening your private demo';
    try { const v = await import('../lib/visitor'); await v.prepareVisitorSandbox((m) => { last = m; setStep(m); }); }
    catch (e) {
      const code = (e as { code?: string }).code ?? '';
      console.error(`[demo setup] failed at "${last}": ${code} ${(e as Error).message ?? ''}`);
      setErr(code === 'permission-denied' ? `The demo could not finish setting up (stopped at “${last}”). Tap Start over for a fresh demo.` : setupErrorMessage(e));
    }
    finally { onBusy(false); }
  };
  useEffect(() => { if (!started.current) { started.current = true; void run(); } }, []);
  return (
    <div className="gate"><div className="gate-card">
      <span className="wordmark">SOUTHERN CROWN</span><span className="wordmark-sub">EQUESTRIAN · DEMO</span>
      <h1 className="greeting">Setting up your demo barn</h1>
      <p className="muted small">Fictional clients, horses, lessons and invoices, just for you. Nothing you do here is seen by anyone else.</p>
      {!err && <p className="muted small" role="status" aria-live="polite"><span className="spinner" aria-hidden="true" /> {step}…</p>}
      {err && (
        <>
          <p className="notice" role="alert">{err}</p>
          <button className="btn btn-primary btn-block" onClick={() => void run()}>Try again</button>
          <button className="btn btn-quiet btn-block" onClick={() => { if (__SCE_ENV__ !== 'business') void import('../lib/visitor').then((v) => v.confirmStartOver()); }}>Start over</button>
        </>
      )}
    </div></div>
  );
}
