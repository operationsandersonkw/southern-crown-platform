import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { cref } from '../lib/data';
import { useAccounts, useMoney, useSummaries } from '../lib/lookups';
import { can, useProfile } from '../lib/auth';
import { Badge, Card, Empty, Field, Money, Page, Segmented, TextArea } from '../ui/kit';

export function Clients() {
  const accounts = useAccounts();
  const summaries = useSummaries();
  const me = useProfile();
  const money = useMoney(can(me, 'finance'));
  const [params] = useSearchParams();
  const action = params.get('action');
  const [q, setQ] = useState('');
  const list = accounts.active.filter((a) => a.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title="Clients" action={<Link className="btn btn-primary btn-sm" to="/clients/new">+ Client</Link>}>
      {action && <p className="notice">Choose the client for the {action}.</p>}
      <Field label="Search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name" />
      <Card>
        {accounts.loading ? <Empty>Loading…</Empty> : list.length === 0 ? <Empty>No clients yet. Add your first client.</Empty> : (
          <ul className="list">
            {list.map((a) => {
              const s = summaries.byId[a.id];
              const m = money.of(a.id);
              return (
                <li key={a.id}><Link className="rowlink" to={`/clients/${a.id}${action ? `?action=${action}` : ''}`}>
                  <span className="grow"><span className="title">{a.name}</span><br /><span className="sub">{a.type === 'family' ? 'Family' : 'Individual'}{(s?.lessonCredits ?? 0) > 0 ? ` · ${s?.lessonCredits} lesson credit${s?.lessonCredits === 1 ? '' : 's'}` : ''}{a.status === 'prospective' ? ' · prospective' : ''}</span></span>
                  {m.unpaidCents > 0 ? <Money c={m.unpaidCents} /> : m.creditCents > 0 ? <Badge tone="good">credit <Money c={m.creditCents} /></Badge> : null}
                </Link></li>
              );
            })}
          </ul>
        )}
      </Card>
    </Page>
  );
}

export function ClientForm() {
  const nav = useNavigate();
  const me = useProfile();
  const [type, setType] = useState<'individual' | 'family'>('individual');
  const [f, setF] = useState({ name: '', contactName: '', phone: '', email: '', notes: '', firstRider: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const ref = await addDoc(cref('accounts'), {
        name: f.name.trim(), type, status: 'active', billingContact: { name: f.contactName.trim() || f.name.trim(), phone: f.phone.trim(), email: f.email.trim() },
        contacts: [], notes: f.notes.trim(), tags: [], createdAt: serverTimestamp(), createdBy: me.uid,
      });
      const rider = f.firstRider.trim() || (type === 'individual' ? f.name.trim() : '');
      if (rider) await addDoc(cref('riders'), { accountId: ref.id, name: rider, active: true, createdAt: serverTimestamp(), createdBy: me.uid });
      nav(`/clients/${ref.id}`, { replace: true });
    } finally { setBusy(false); }
  };
  return (
    <Page title="New client" back="/clients">
      <form onSubmit={save}>
        <Card>
          <div style={{ marginBottom: 12 }}><Segmented label="Account type" value={type} onChange={setType} options={[{ value: 'individual', label: 'Individual' }, { value: 'family', label: 'Family' }]} /></div>
          <Field label={type === 'family' ? 'Family name (shown on invoices)' : 'Client name'} value={f.name} onChange={set('name')} required maxLength={100} placeholder={type === 'family' ? 'e.g. The Parker Family' : ''} />
          <Field label={type === 'family' ? 'First rider (optional)' : 'Rider name (if different)'} value={f.firstRider} onChange={set('firstRider')} maxLength={80} />
          <Field label="Billing contact" value={f.contactName} onChange={set('contactName')} maxLength={80} hint="Who receives invoices. Defaults to the client name." />
          <div className="row2"><Field label="Phone" type="tel" value={f.phone} onChange={set('phone')} /><Field label="Email" type="email" value={f.email} onChange={set('email')} /></div>
          <TextArea label="Notes" value={f.notes} onChange={set('notes')} maxLength={1000} />
        </Card>
        <button className="btn btn-primary btn-block" disabled={busy}>Save client</button>
      </form>
    </Page>
  );
}
