import { useState } from 'react';
import { Link } from 'react-router-dom';
import { signOutAndClear } from '../lib/firebase';
import { can, useProfile } from '../lib/auth';
import { useModules } from '../lib/modules';
import { ENV } from '../lib/env';
import { Card, Page } from '../ui/kit';

export function More() {
  const me = useProfile();
  const { on } = useModules();
  const items: [string, string, string, boolean][] = [
    ['/boarding', 'Boarding', 'Horses in board, monthly billing', on('boarding')],
    ['/care', 'Horse care', 'Farrier, vet and dental visits', on('care')],
    ['/finances/expense', 'Record an expense', 'Feed, hay, supplies and more', on('expenses')],
    ['/studio', 'Website', 'Pages, announcements, testimonials', on('website') && can(me, 'website')],
    ['/settings', 'Settings', 'Your barn, boarding, billing, services', me.role === 'owner'],
    ['/settings/account', 'Account & security', 'Sign-in and this device', true],
    ...(__SCE_ENV__ !== 'business' ? [['/lab/storage', 'Photo storage test', 'Demo only: try saving photos to Google Drive', me.role === 'owner'] as [string, string, string, boolean]] : []),
  ];
  return (
    <Page title="More">
      <Card><ul className="list">{items.filter((i) => i[3]).map(([to, label, sub]) => <li key={to}><Link className="rowlink" to={to}><span className="grow"><span className="title">{label}</span><br /><span className="sub">{sub}</span></span>›</Link></li>)}</ul></Card>
      {__SCE_ENV__ !== 'business' && me.role === 'owner' && !me.visitor && <SampleDataCard />}
      {me.visitor && (
        <Card title="Your demo">
          <p className="small" style={{ marginTop: 0 }}>Everything here is fictional and visible only to you. Demos are removed automatically after a few days.</p>
          <button className="btn btn-quiet btn-block" onClick={() => { if (__SCE_ENV__ !== 'business') void import('../lib/visitor').then((v) => v.confirmStartOver()); }}>Start over with fresh sample data</button>
        </Card>
      )}
      {!me.visitor && <Card>
        <p className="small muted" style={{ marginTop: 0 }}>Signed in as {me.email}.{ENV !== 'business' ? ' This is the demo.' : ''}</p>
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
      setMsg('Sample data added. Explore Today, Clients, Horses and Finances.');
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card title="Sample data">
      <p className="small" style={{ marginTop: 0 }}>Adds fictional clients, horses, lessons, packages, invoices, board and a farrier visit, so you can try everything. Only works on an empty demo.</p>
      <button className="btn btn-secondary btn-block" onClick={load} disabled={busy}>{busy ? 'Adding…' : 'Add sample data'}</button>
      {msg && <p className="notice" role="status">{msg}</p>}
    </Card>
  );
}
