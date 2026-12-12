import { useState } from 'react';
import { Link } from 'react-router-dom';
import { isTrustedDevice, setTrustedDevice, signOutAndClear } from '../lib/firebase';
import { useProfile } from '../lib/auth';
import { useModules } from '../lib/modules';
import { ENV } from '../lib/env';
import { Card, Page } from '../ui/kit';

export function More() {
  const me = useProfile();
  const { on } = useModules();
  const [trusted, setTrusted] = useState(isTrustedDevice());
  const items: [string, string, boolean][] = [
    ['/horses', 'Horses', true], ['/care', 'Horse care (farrier, vet, dental)', on('care')], ['/boarding', 'Boarding', on('boarding')], ['/boarding/batch', 'Monthly board billing', on('boarding')],
    ['/money/expense', 'Record an expense', on('expenses')], ['/settings', 'Settings', me.role === 'owner'], ['/settings/services', 'Services & modules', me.role === 'owner'],
  ];
  return (
    <Page title="More">
      <Card><ul className="list">{items.filter((i) => i[2]).map(([to, label]) => <li key={to}><Link className="rowlink" to={to}><span className="grow">{label}</span>›</Link></li>)}</ul></Card>
      <Card title="This device">
        <label className="check"><input type="checkbox" checked={trusted} onChange={(e) => { setTrustedDevice(e.target.checked); setTrusted(e.target.checked); }} />Trusted device (keeps you signed in and allows offline viewing)</label>
        <p className="hint">Only turn this on for your own phone. Takes effect the next time the app opens. Signing out always removes stored data.</p>
      </Card>
      <Card>
        <p className="small muted" style={{ marginTop: 0 }}>Signed in as {me.email} ({me.role}). Environment: {ENV}.</p>
        <button className="btn btn-quiet btn-block" onClick={signOutAndClear}>Sign out</button>
      </Card>
    </Page>
  );
}
