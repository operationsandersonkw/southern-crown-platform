import { useState } from 'react';
import { Link } from 'react-router-dom';
import { isTrustedDevice, setTrustedDevice, signOutAndClear } from '../lib/firebase';
import { can, useProfile } from '../lib/auth';
import { useModules } from '../lib/modules';
import { ENV } from '../lib/env';
import { Card, Page } from '../ui/kit';

export function More() {
  const me = useProfile();
  const { on } = useModules();
  const [trusted, setTrusted] = useState(isTrustedDevice());
  const items: [string, string, boolean][] = [
    ['/horses', 'Horses', true], ['/care', 'Horse care (farrier, vet, dental)', on('care')], ['/boarding', 'Boarding', on('boarding')], ['/boarding/batch', 'Monthly board billing', on('boarding')],
    ['/money/expense', 'Record an expense', on('expenses')], ['/studio', 'Website Studio', on('website') && can(me, 'website')], ['/settings', 'Settings', me.role === 'owner'], ['/settings/services', 'Services & modules', me.role === 'owner'],
    ...(__SCE_ENV__ !== 'business' ? [['/lab/storage', 'Storage test (demo only)', me.role === 'owner'] as [string, string, boolean]] : []),
  ];
  return (
    <Page title="More">
      <Card><ul className="list">{items.filter((i) => i[2]).map(([to, label]) => <li key={to}><Link className="rowlink" to={to}><span className="grow">{label}</span>›</Link></li>)}</ul></Card>
      {__SCE_ENV__ !== 'business' && me.role === 'owner' && !me.visitor && <SampleDataCard />}
      {me.visitor && (
        <Card title="Your demo">
          <p className="small" style={{ marginTop: 0 }}>Everything here is fictional and visible only to you. Demos are removed automatically after a few days.</p>
          <button className="btn btn-quiet btn-block" onClick={() => { if (__SCE_ENV__ !== 'business') void import('../lib/visitor').then((v) => v.confirmStartOver()); }}>Start over with fresh sample data</button>
        </Card>
      )}
      {!me.visitor && <Card title="This device">
        <label className="check"><input type="checkbox" checked={trusted} onChange={(e) => { setTrustedDevice(e.target.checked); setTrusted(e.target.checked); }} />Trusted device (keeps you signed in and allows offline viewing)</label>
        <p className="hint">Only turn this on for your own phone. Takes effect the next time the app opens. Signing out always removes stored data.</p>
      </Card>}
      {!me.visitor && <Card>
        <p className="small muted" style={{ marginTop: 0 }}>Signed in as {me.email} ({me.role}). Environment: {ENV}.</p>
        <button className="btn btn-quiet btn-block" onClick={() => void signOutAndClear()}>Sign out</button>
      </Card>}
    </Page>
  );
}

/** Demo and emulator builds only; removed from the business app at build time. */
function SampleDataCard() {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    if (__SCE_ENV__ === 'business') return;
    setBusy(true);
    try {
      const m = await import('../lib/demoData');
      await m.loadSampleData(setMsg);
      setMsg('Sample data added. Explore Today, Clients, Money and Horse care.');
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card title="Sample data (demo only)">
      <p className="small" style={{ marginTop: 0 }}>Adds fictional clients, horses, lessons, packages, invoices, board and a farrier visit, so you can try everything. Only works on an empty demo.</p>
      <button className="btn btn-secondary btn-block" onClick={load} disabled={busy}>{busy ? 'Adding…' : 'Add sample data'}</button>
      {msg && <p className="notice" role="status">{msg}</p>}
    </Card>
  );
}
