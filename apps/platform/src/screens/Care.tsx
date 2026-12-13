import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { orderBy, where } from 'firebase/firestore';
import {
  billCareVisit, careReconciliation, formatCents, parseDollars, payCareProvider, recordCareActuals, reconcileCareVisit, saveCareVisit,
  todayInBusinessTz, type CareLine, type CareVisit, type Charge,
  methodName,
} from '@sce/domain';
import { useCommand } from '../lib/commands';
import { useCol, useDocData, newId } from '../lib/data';
import { useAccounts, useCatalog, useHorses } from '../lib/lookups';
import { FormSheet } from '../ui/FormSheet';
import { HorsesNav } from './Horses';
import { Badge, Card, Empty, Field, Money, Page, prettyDate, Select, TextArea } from '../ui/kit';

const STATUS: Record<CareVisit['status'], [string, 'neutral' | 'warn' | 'good' | 'gold']> = {
  planned: ['Planned', 'warn'], completed: ['Amounts entered', 'gold'], reconciled: ['Closed', 'good'],
};
const dollars = (s: string): number | null => { try { return s.trim() === '' ? null : parseDollars(s); } catch { return null; } };
const amountOf = (l: CareLine) => l.actualCents ?? l.estimateCents;

export function Care() {
  const visits = useCol<CareVisit>('careVisits', [orderBy('date', 'desc')], 'all');
  const cats = useCatalog('careCategory');
  const horses = useHorses();
  const open = visits.data.filter((v) => v.status !== 'reconciled');
  const done = visits.data.filter((v) => v.status === 'reconciled');
  const row = (v: (typeof visits.data)[number]) => (
    <li key={v.id}><Link className="rowlink" to={`/care/${v.id}`}>
      <span className="grow"><span className="title">{cats.byId[v.categoryId]?.name ?? 'Care'}: {v.providerName}</span><br />
        <span className="sub">{prettyDate(v.date)} · {v.lines.map((l) => horses.byId[l.horseId]?.name ?? 'Horse').filter((x, i, a) => a.indexOf(x) === i).join(', ')}</span></span>
      <Badge tone={STATUS[v.status][1]}>{STATUS[v.status][0]}</Badge>
    </Link></li>
  );
  return (
    <Page title="Farrier, vet & dental" action={<Link className="btn btn-primary btn-sm" to="/care/new">+ Visit</Link>}>
      <HorsesNav />
      <Card title="Open visits">{open.length ? <ul className="list">{open.map(row)}</ul> : <Empty>No open farrier, vet or dental visits.</Empty>}</Card>
      {done.length > 0 && <Card title="Closed visits"><ul className="list">{done.slice(0, 30).map(row)}</ul></Card>}
    </Page>
  );
}

interface DraftLine { key: string; horseId: string; service: string; billTo: 'owner' | 'farm'; accountId: string; estimate: string }

export function CareForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const { run } = useCommand();
  const existing = useDocData<CareVisit>(id ? `careVisits/${id}` : null);
  const cats = useCatalog('careCategory');
  const horses = useHorses();
  const accounts = useAccounts();
  const [visitId] = useState(() => id ?? newId());
  const [f, setF] = useState({ date: todayInBusinessTz(), providerName: '', categoryId: '', notes: '' });
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    const v = existing.data;
    if (!v) return;
    setF({ date: v.date, providerName: v.providerName, categoryId: v.categoryId, notes: v.notes ?? '' });
    setLines(v.lines.map((l) => ({ key: l.key, horseId: l.horseId, service: l.service, billTo: l.billTo, accountId: l.accountId ?? '', estimate: (l.estimateCents / 100).toFixed(2) })));
  }, [existing.data]);
  const categoryId = f.categoryId || (cats.usable.find((c) => c.id === 'care_farrier') ?? cats.usable[0])?.id || '';
  const billed = new Set((existing.data?.lines ?? []).filter((l) => l.chargeId).map((l) => l.key));
  const nextKey = () => { let n = 0; while (lines.some((l) => l.key === `l${n}`)) n++; return `l${n}`; };
  const addHorse = (horseId: string) => {
    if (!horseId) return;
    const h = horses.byId[horseId];
    const owner = h?.ownerAccountId ?? '';
    const last = lines[lines.length - 1];
    setLines([...lines, { key: nextKey(), horseId, service: last?.service ?? '', billTo: owner ? 'owner' : 'farm', accountId: owner, estimate: last?.estimate ?? '' }]);
  };
  const upd = (key: string, p: Partial<DraftLine>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const save = async () => {
    setErr('');
    const out = [];
    for (const l of lines) {
      const c = dollars(l.estimate);
      if (c == null || c < 0) { setErr(`Enter an estimate for ${horses.byId[l.horseId]?.name ?? 'each horse'} (0 is fine)`); return; }
      out.push({ key: l.key, horseId: l.horseId, service: l.service, billTo: l.billTo, accountId: l.billTo === 'owner' ? l.accountId : null, estimateCents: c });
    }
    const ok = await run(id ? 'Update care visit' : 'Plan care visit', saveCareVisit, { visitId, date: f.date, providerName: f.providerName, categoryId, lines: out, notes: f.notes });
    if (ok) nav(`/care/${visitId}`, { replace: true });
  };
  const unused = horses.sorted.filter((h) => h.status !== 'archived');
  return (
    <Page title={id ? 'Edit visit' : 'New care visit'} back={id ? `/care/${id}` : '/care'}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Card>
          <Select label="Type" value={categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} options={cats.usable.map((c) => ({ value: c.id, label: c.name }))} />
          <Field label="Provider" value={f.providerName} onChange={(e) => setF({ ...f, providerName: e.target.value })} required maxLength={80} placeholder="Farrier or vet name" />
          <Field label="Date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required disabled={billed.size > 0} />
        </Card>
        <Card title="Horses and services">
          {lines.length === 0 && <Empty>Add each horse being seen.</Empty>}
          {lines.map((l) => (
            <div key={l.key} className="subcard">
              <div className="title">{horses.byId[l.horseId]?.name ?? 'Horse'} {billed.has(l.key) && <Badge tone="good">billed</Badge>}</div>
              <Field label="Service" value={l.service} onChange={(e) => upd(l.key, { service: e.target.value })} required maxLength={80} placeholder="Trim, front shoes, vaccines…" />
              <Field label="Estimate" inputMode="decimal" value={l.estimate} onChange={(e) => upd(l.key, { estimate: e.target.value })} disabled={billed.has(l.key)} placeholder="0.00" />
              <Select label="Who pays" value={l.billTo === 'farm' ? 'farm' : l.accountId} disabled={billed.has(l.key)}
                onChange={(e) => upd(l.key, e.target.value === 'farm' ? { billTo: 'farm', accountId: '' } : { billTo: 'owner', accountId: e.target.value })}
                options={[{ value: 'farm', label: 'The farm (operating cost)' }, ...accounts.active.map((a) => ({ value: a.id, label: `${a.name} (reimburses)` }))]} />
              {!billed.has(l.key) && <button type="button" className="btn btn-quiet btn-sm" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>Remove</button>}
            </div>
          ))}
          <Select label="Add a horse" value="" onChange={(e) => addHorse(e.target.value)} placeholder="Choose a horse" options={unused.map((h) => ({ value: h.id, label: h.name }))} />
          <p className="hint">Splitting a cost? Add the horse twice: one line for the owner's share, one for the farm's.</p>
        </Card>
        <Card><TextArea label="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={1000} /></Card>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" disabled={!lines.length}>{id ? 'Review changes' : 'Review visit'}</button>
      </form>
    </Page>
  );
}

export function CareDetail() {
  const { id = '' } = useParams();
  const { run } = useCommand();
  const visit = useDocData<CareVisit>(`careVisits/${id}`);
  const charges = useCol<Charge>('charges', [where('sourceId', '==', id)], id);
  const expenses = useCol<{ amountCents: number; datePaid: string; method: string; reversalOf?: string }>('expenses', [where('links.careVisitId', '==', id)], id);
  const bases = [...new Set((visit.data?.lines ?? []).filter((l) => l.chargeId).map((l) => l.chargeId!.replace(/_r\d+$/, '')))];
  const memos = useCol<{ amountCents: number }>('creditMemos', [where('chargeBase', 'in', bases.length ? bases.slice(0, 30) : ['-'])], bases.join());
  const cats = useCatalog('careCategory');
  const horses = useHorses();
  const accounts = useAccounts();
  const [sheet, setSheet] = useState<null | 'actuals' | 'pay'>(null);
  const [actuals, setActuals] = useState<Record<string, string>>({});
  const [pay, setPay] = useState({ amount: '', method: 'check', datePaid: todayInBusinessTz(), note: '' });
  const [err, setErr] = useState('');
  if (visit.loading) return <Page title="Care visit" back="/care"><Empty>Loading…</Empty></Page>;
  const v = visit.data;
  if (!v) return <Page title="Care visit" back="/care"><Empty>This visit was not found.</Empty></Page>;
  const careCharges = charges.data.filter((c) => c.sourceType === 'care' && c.date === v.date);
  const memoCents = memos.data.reduce((t, m) => t + m.amountCents, 0);
  const rec = v.reconciliation ?? careReconciliation(v, careCharges, memoCents, expenses.data);
  const unbilled = v.lines.filter((l) => l.billTo === 'owner' && !l.chargeId && amountOf(l) > 0);
  const closed = v.status === 'reconciled';
  const invoiceIds = [...new Set(careCharges.map((c) => c.invoiceId).filter(Boolean))] as string[];

  const openActuals = () => { setActuals(Object.fromEntries(v.lines.map((l) => [l.key, l.actualCents != null ? (l.actualCents / 100).toFixed(2) : (l.estimateCents / 100).toFixed(2)]))); setErr(''); setSheet('actuals'); };
  const submitActuals = async () => {
    const out: Record<string, number> = {};
    for (const l of v.lines) { const c = dollars(actuals[l.key] ?? ''); if (c == null || c < 0) { setErr('Enter every actual amount (0 is fine)'); return; } if (c !== l.actualCents) out[l.key] = c; }
    if (!Object.keys(out).length) { setSheet(null); return; }
    setSheet(null);
    await run('Actual amounts', recordCareActuals, { visitId: id, actuals: out });
  };
  const openPay = () => { setPay({ amount: (rec.actualCents / 100).toFixed(2), method: 'check', datePaid: todayInBusinessTz(), note: '' }); setErr(''); setSheet('pay'); };
  const submitPay = async () => {
    const c = dollars(pay.amount);
    if (!c || c <= 0) { setErr('Enter the amount paid'); return; }
    setSheet(null);
    await run(`Pay ${v.providerName}`, payCareProvider, { visitId: id, datePaid: pay.datePaid, amountCents: c, method: pay.method, note: pay.note });
  };
  const reconcile = async () => {
    if (rec.differenceCents !== 0 && !window.confirm(`What owners were billed and what you paid the provider differ by ${formatCents(Math.abs(rec.differenceCents))}. Close this visit anyway?`)) return;
    await run('Close visit', reconcileCareVisit, { visitId: id, acceptDifference: rec.differenceCents !== 0 });
  };

  return (
    <Page title={`${cats.byId[v.categoryId]?.name ?? 'Care'} visit`} back="/care" action={!closed ? <Link className="btn btn-quiet btn-sm" to={`/care/${id}/edit`}>Edit</Link> : undefined}>
      <Card>
        <p style={{ marginTop: 0 }}><strong>{v.providerName}</strong> · {prettyDate(v.date, { weekday: 'long', month: 'long', day: 'numeric' })} <Badge tone={STATUS[v.status][1]}>{STATUS[v.status][0]}</Badge></p>
        {v.notes && <p className="muted small">{v.notes}</p>}
        {!closed && <div className="actions">
          {unbilled.length > 0 && <button className="btn btn-primary" onClick={() => run('Bill owners', billCareVisit, { visitId: id })}>Bill owners</button>}
          <button className={unbilled.length ? 'btn btn-quiet' : 'btn btn-primary'} onClick={openActuals}>Actual amounts</button>
          <button className="btn btn-quiet" onClick={openPay}>Pay provider</button>
          {v.status === 'completed' && !unbilled.length && (v.providerExpenseIds ?? []).length > 0 && <button className="btn btn-quiet" onClick={reconcile}>Close visit</button>}
        </div>}
      </Card>
      <Card title="Horses">
        <ul className="list">{v.lines.map((l) => (
          <li key={l.key}><div className="grow"><div className="title">{horses.byId[l.horseId]?.name ?? 'Horse'}: {l.service}</div>
            <div className="sub">{l.billTo === 'farm' ? 'Farm cost' : `Billed to ${accounts.byId[l.accountId ?? '']?.name ?? 'owner'}`}{l.billTo === 'owner' ? (l.chargeId ? ' · billed' : ' · not billed yet') : ''}</div></div>
            <div className="right"><Money c={amountOf(l)} /><div className="sub">{l.actualCents != null ? 'actual' : 'estimate'}</div></div></li>
        ))}</ul>
      </Card>
      <Card title="Money summary">
        <dl className="kv">
          <dt>Billed to owners</dt><dd><Money c={rec.billedCents} /></dd>
          <dt>Farm's share</dt><dd><Money c={rec.farmCents} /></dd>
          <dt>Paid to provider</dt><dd><Money c={rec.paidToProviderCents} /></dd>
          <dt>Difference</dt><dd className={rec.differenceCents ? 'warn' : ''}><Money c={rec.differenceCents} /></dd>
        </dl>
        {invoiceIds.length > 0 && <p className="small">Care invoices: {invoiceIds.map((i, n) => <span key={i}>{n > 0 && ', '}<Link to={`/finances/invoice/${i}`}>view</Link></span>)}</p>}
        <p className="hint">Money from owners is tracked on their care invoices. Paying the provider is recorded as an expense only when you actually pay.</p>
      </Card>
      {expenses.data.length > 0 && <Card title="Provider payments"><ul className="list">{expenses.data.map((e) => <li key={e.id}><span className="grow">{prettyDate(e.datePaid)} · {methodName(e.method)}{e.reversalOf ? ' (reversal)' : ''}</span><Money c={e.amountCents} /></li>)}</ul></Card>}

      {sheet === 'actuals' && (
        <FormSheet title="Actual amounts" onClose={() => setSheet(null)} onSubmit={submitActuals}>
          {v.lines.map((l) => <Field key={l.key} label={`${horses.byId[l.horseId]?.name ?? 'Horse'}: ${l.service}`} inputMode="decimal" value={actuals[l.key] ?? ''} onChange={(e) => setActuals({ ...actuals, [l.key]: e.target.value })} hint={l.chargeId ? 'Already billed: a difference is adjusted on the owner’s account' : undefined} />)}
          {err && <p className="error" role="alert">{err}</p>}
        </FormSheet>
      )}
      {sheet === 'pay' && (
        <FormSheet title={`Pay ${v.providerName}`} onClose={() => setSheet(null)} onSubmit={submitPay}>
          <Field label="Amount paid" inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
          <Field label="Date paid" type="date" value={pay.datePaid} onChange={(e) => setPay({ ...pay, datePaid: e.target.value })} />
          <Select label="Method" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} options={[{ value: 'check', label: 'Check' }, { value: 'cash', label: 'Cash' }, { value: 'venmo', label: 'Venmo' }, { value: 'card', label: 'Card' }, { value: 'other', label: 'Other' }]} />
          <Field label="Note (optional)" value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} maxLength={200} />
          {err && <p className="error" role="alert">{err}</p>}
        </FormSheet>
      )}
    </Page>
  );
}
