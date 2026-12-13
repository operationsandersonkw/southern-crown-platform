/**
 * Barn Care (R2-4): manage the barn collectively, track the horses individually.
 * One appointment covers any number of horses. It is completed once: who was seen, a note and
 * the actual amount for each, and the next appointment. Completing writes each horse's history.
 * Money stays in the engine: advance billing, actual-cost adjustment, a review before owners are
 * charged, and deterministic charge ids so nothing is ever billed twice.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { orderBy, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import {
  addDaysTo, billCareVisit, careKindOf, careReconciliation, completeCareVisit, formatCents, formatDay, formatTime, parseDollars, payCareProvider,
  recordCareActuals, reconcileCareVisit, saveCareVisit, splitEvenly, suggestNextDue, todayInBusinessTz, methodName,
  CARE_KINDS, CARE_KIND_CATEGORY, CARE_KIND_LABEL, CARE_KIND_RECORD, CARE_KIND_SERVICE, CARE_KIND_WEEKS,
  type CareKind, type CareLine, type CareVisit, type Charge,
} from '@sce/domain';
import { useProfile } from '../lib/auth';
import { careNextStep } from '../lib/careStatus';
import { useCommand } from '../lib/commands';
import { db } from '../lib/firebase';
import { useCol, useDocData, newId, dref, type Row } from '../lib/data';
import { useAccounts, useHorses } from '../lib/lookups';
import { useUnsavedWarning } from '../lib/unsaved';
import { FormSheet } from '../ui/FormSheet';
import { toast } from '../ui/toast';
import { HorsesNav } from './Horses';
import { Badge, Card, Empty, Field, Money, Page, Segmented, Select, TextArea } from '../ui/kit';

const dollars = (s: string): number | null => { try { return s.trim() === '' ? null : parseDollars(s); } catch { return null; } };
const amountOf = (l: CareLine) => l.actualCents ?? l.estimateCents;
const kindLabel = (v: CareVisit) => CARE_KIND_LABEL[careKindOf(v)];

const horseNames = (v: CareVisit, names: Record<string, { name: string } | undefined>, max = 3) => {
  const n = [...new Set(v.lines.map((l) => names[l.horseId]?.name ?? 'Horse'))];
  return n.length <= max ? n.join(', ') : `${n.length} horses`;
};

export function Care() {
  const today = todayInBusinessTz();
  const visits = useCol<CareVisit>('careVisits', [orderBy('date', 'desc')], 'all');
  const horses = useHorses();
  const upcoming = visits.data.filter((v) => !v.completedOn && v.status === 'planned').sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));
  const followUp = visits.data.filter((v) => (v.completedOn || v.status !== 'planned') && v.status !== 'reconciled' && careNextStep(v, today).label !== 'Closed');
  const closed = visits.data.filter((v) => v.status === 'reconciled');
  const row = (v: Row<CareVisit>) => {
    const s = careNextStep(v, today);
    return (
      <li key={v.id}><Link className="rowlink" to={`/care/${v.id}`}>
        <span className="grow"><span className="title">{kindLabel(v)}{v.providerName ? ` · ${v.providerName}` : ''}</span><br />
          <span className="sub">{formatDay(v.date, 'weekday')}{v.time ? ` at ${formatTime(v.time)}` : ''} · {horseNames(v, horses.byId)}</span></span>
        <Badge tone={s.tone}>{s.label}</Badge>
      </Link></li>
    );
  };
  return (
    <Page title="Barn Care" action={<Link className="btn btn-primary btn-sm" to="/care/new">+ Appointment</Link>}>
      <HorsesNav />
      <div className="chips" style={{ marginBottom: 10 }}>
        <Link className="chip" to="/horses/health">Health overview</Link>
        <Link className="chip" to="/horses/vaccinations">Update vaccinations</Link>
      </div>
      <Card title="Upcoming">{upcoming.length ? <ul className="list">{upcoming.map(row)}</ul> : <Empty>No appointments scheduled. Add the next farrier, vet or dental visit for one horse or the whole barn.</Empty>}</Card>
      {followUp.length > 0 && <Card title="To finish"><p className="hint" style={{ marginTop: 0 }}>Done appointments with amounts, billing or the provider payment still open.</p><ul className="list">{followUp.map(row)}</ul></Card>}
      {closed.length > 0 && <Card title="History"><ul className="list">{closed.slice(0, 30).map(row)}</ul></Card>}
    </Page>
  );
}

interface DraftLine { key: string; horseId: string; service: string; billTo: 'owner' | 'farm'; accountId: string; estimate: string }
type CostMode = 'each' | 'shared' | 'per' | 'none';

export function CareForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { run } = useCommand();
  const existing = useDocData<CareVisit>(id ? `careVisits/${id}` : null);
  const past = useCol<CareVisit>('careVisits', [orderBy('date', 'desc')], 'recent');
  const horses = useHorses();
  const accounts = useAccounts();
  const [visitId] = useState(() => id ?? newId());
  const initialKind = (CARE_KINDS as readonly string[]).includes(params.get('kind') ?? '') ? params.get('kind') as CareKind : 'farrier';
  const [kind, setKind] = useState<CareKind>(initialKind);
  const [f, setF] = useState({ date: todayInBusinessTz(), time: '', providerName: '', notes: '', service: CARE_KIND_SERVICE[initialKind], repeat: String(CARE_KIND_WEEKS[initialKind] ?? '') });
  const [cost, setCost] = useState<{ mode: CostMode; amount: string }>({ mode: 'each', amount: '' });
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [touched, setTouched] = useState(false);
  const [err, setErr] = useState('');
  useUnsavedWarning(touched);
  useEffect(() => {
    const v = existing.data;
    if (!v) return;
    const k = careKindOf(v);
    setKind(k);
    setF({ date: v.date, time: v.time ?? '', providerName: v.providerName, notes: v.notes ?? '', service: v.lines[0]?.service ?? CARE_KIND_SERVICE[k], repeat: v.repeatWeeks ? String(v.repeatWeeks) : '' });
    setCost({ mode: 'per', amount: '' });
    setLines(v.lines.map((l) => ({ key: l.key, horseId: l.horseId, service: l.service, billTo: l.billTo, accountId: l.accountId ?? '', estimate: (l.estimateCents / 100).toFixed(2) })));
  }, [existing.data]);
  // Suggest the provider used last time for this type.
  useEffect(() => {
    if (id || f.providerName) return;
    const last = past.data.find((v) => careKindOf(v) === kind && v.providerName);
    if (last) setF((s) => ({ ...s, providerName: last.providerName }));
  }, [past.data, kind, id, f.providerName]);
  const billed = new Set((existing.data?.lines ?? []).filter((l) => l.chargeId).map((l) => l.key));
  const active = horses.sorted.filter((h) => h.status !== 'archived');
  const chosen = new Set(lines.map((l) => l.horseId));
  const nextKey = (taken: DraftLine[]) => { let n = 0; while (taken.some((l) => l.key === `l${n}`)) n++; return `l${n}`; };
  const lineFor = (horseId: string, taken: DraftLine[]): DraftLine => {
    const owner = horses.byId[horseId]?.ownerAccountId ?? '';
    const ownerActive = owner && accounts.active.some((a) => a.id === owner);
    return { key: nextKey(taken), horseId, service: f.service, billTo: ownerActive ? 'owner' : 'farm', accountId: ownerActive ? owner : '', estimate: '' };
  };
  const toggle = (horseId: string) => {
    setTouched(true);
    if (chosen.has(horseId)) { if ([...billed].some((k) => lines.find((l) => l.key === k)?.horseId === horseId)) return; setLines(lines.filter((l) => l.horseId !== horseId)); return; }
    setLines([...lines, lineFor(horseId, lines)]);
  };
  const all = () => { setTouched(true); const out = [...lines]; for (const h of active) if (!chosen.has(h.id)) out.push(lineFor(h.id, out)); setLines(out); };
  const none = () => { setTouched(true); setLines(lines.filter((l) => billed.has(l.key))); };
  const upd = (key: string, p: Partial<DraftLine>) => { setTouched(true); setLines(lines.map((l) => (l.key === key ? { ...l, ...p } : l))); };
  const pickKind = (k: CareKind) => { setKind(k); setTouched(true); setF((s) => ({ ...s, service: s.service && s.service !== CARE_KIND_SERVICE[kind] ? s.service : CARE_KIND_SERVICE[k], repeat: String(CARE_KIND_WEEKS[k] ?? ''), providerName: id ? s.providerName : '' })); };

  // The amount for each line, from the cost choice.
  const amounts = useMemo((): (number | null)[] => {
    if (cost.mode === 'per') return lines.map((l) => dollars(l.estimate));
    if (cost.mode === 'none') return lines.map(() => 0);
    const a = dollars(cost.amount);
    if (a == null) return lines.map(() => null);
    if (cost.mode === 'each') return lines.map(() => a);
    return lines.length ? (splitEvenly(a as Parameters<typeof splitEvenly>[0], lines.length) as unknown as number[]) : [];
  }, [cost, lines]);

  const save = async () => {
    setErr('');
    if (!lines.length) { setErr('Choose at least one horse.'); return; }
    const out = [];
    for (const [i, l] of lines.entries()) {
      const c = billed.has(l.key) ? dollars(l.estimate) : amounts[i];
      if (c == null || c < 0) { setErr(cost.mode === 'per' ? `Enter an amount for ${horses.byId[l.horseId]?.name ?? 'each horse'} (0 is fine).` : 'Enter the cost, or choose "No cost yet".'); return; }
      if (l.billTo === 'owner' && !l.accountId) { setErr(`Choose who pays for ${horses.byId[l.horseId]?.name ?? 'each horse'}.`); return; }
      out.push({ key: l.key, horseId: l.horseId, service: (cost.mode === 'per' ? l.service : f.service || l.service).trim() || CARE_KIND_LABEL[kind], billTo: l.billTo, accountId: l.billTo === 'owner' ? l.accountId : null, estimateCents: c });
    }
    const repeatWeeks = f.repeat ? Number(f.repeat) : null;
    const ok = await run(id ? 'Update appointment' : 'Schedule appointment', saveCareVisit, { visitId, date: f.date, time: f.time, providerName: f.providerName, categoryId: CARE_KIND_CATEGORY[kind], kind, repeatWeeks, lines: out, notes: f.notes });
    if (ok) { setTouched(false); nav(`/care/${visitId}`, { replace: true }); }
  };
  const total = amounts.reduce<number>((t, a) => t + (a ?? 0), 0);
  return (
    <Page title={id ? 'Edit appointment' : 'New appointment'} back={id ? `/care/${id}` : '/care'}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Card>
          <div className="field"><span className="field-label">Type</span>
            <div className="type-pick" role="radiogroup" aria-label="Appointment type">{CARE_KINDS.map((k) => (
              <button type="button" key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => pickKind(k)}><span className="title">{CARE_KIND_LABEL[k]}</span></button>))}</div>
          </div>
          <div className="row2"><Field label="Date" type="date" value={f.date} onChange={(e) => { setTouched(true); setF({ ...f, date: e.target.value }); }} required disabled={billed.size > 0} /><Field label="Time (optional)" type="time" value={f.time} onChange={(e) => { setTouched(true); setF({ ...f, time: e.target.value }); }} /></div>
          <Field label="Provider" value={f.providerName} onChange={(e) => { setTouched(true); setF({ ...f, providerName: e.target.value }); }} required maxLength={80} placeholder={kind === 'farrier' ? 'Farrier name' : kind === 'dental' ? 'Equine dentist or vet' : 'Vet or clinic'} />
          <Select label="Repeats" value={f.repeat} onChange={(e) => { setTouched(true); setF({ ...f, repeat: e.target.value }); }} options={[{ value: '', label: 'Does not repeat' }, ...[4, 5, 6, 7, 8, 10, 12, 26, 52].map((w) => ({ value: String(w), label: w === 26 ? 'Every 6 months' : w === 52 ? 'Every year' : `Every ${w} weeks` }))]} />
          <p className="hint" style={{ marginTop: -6 }}>When you mark it done, the next appointment is suggested on this schedule.</p>
        </Card>

        <Card title={`Horses${lines.length ? ` (${lines.length})` : ''}`}>
          <div className="actions" style={{ marginTop: 0 }}><button type="button" className="btn btn-quiet btn-sm" onClick={all}>All horses</button>{lines.length > 0 && <button type="button" className="btn btn-quiet btn-sm" onClick={none}>Clear</button>}</div>
          <ul className="list pick-list">{active.map((h) => (
            <li key={h.id}><label className="check grow" style={{ minHeight: 0 }}><input type="checkbox" checked={chosen.has(h.id)} onChange={() => toggle(h.id)} aria-label={h.name} />
              <span className="grow"><span className="title">{h.name}</span><br /><span className="sub">{h.ownerAccountId ? accounts.byId[h.ownerAccountId]?.name ?? 'Owner' : 'Farm horse'}</span></span></label></li>
          ))}</ul>
        </Card>

        {lines.length > 0 && <Card title="Service and cost">
          {cost.mode !== 'per' && <Field label="Service" value={f.service} onChange={(e) => { setTouched(true); setF({ ...f, service: e.target.value }); }} maxLength={80} placeholder="Trim, front shoes, spring vaccines…" />}
          <div className="field"><span className="field-label">Cost</span>
            <Segmented label="Cost" value={cost.mode} onChange={(m) => { setTouched(true); setCost({ ...cost, mode: m }); }} options={[{ value: 'each', label: 'Same per horse' }, { value: 'shared', label: 'Split a total' }, { value: 'per', label: 'Each horse' }, { value: 'none', label: 'Not known yet' }]} />
          </div>
          {(cost.mode === 'each' || cost.mode === 'shared') && <Field label={cost.mode === 'each' ? 'Price per horse' : 'Total to split'} inputMode="decimal" value={cost.amount} onChange={(e) => { setTouched(true); setCost({ ...cost, amount: e.target.value }); }} placeholder="0.00" />}
          {cost.mode === 'none' && <p className="hint">Enter the amounts when you mark the appointment done. Nothing is charged until you review and bill.</p>}
          <ul className="list">{lines.map((l, i) => (
            <li key={l.key} className="care-line">
              <div className="grow">
                <div className="title">{horses.byId[l.horseId]?.name ?? 'Horse'} {billed.has(l.key) && <Badge tone="good">billed</Badge>}</div>
                {cost.mode === 'per' && <Field label={`Service for ${horses.byId[l.horseId]?.name ?? 'this horse'}`} value={l.service} onChange={(e) => upd(l.key, { service: e.target.value })} maxLength={80} />}
                <Select label={`Who pays for ${horses.byId[l.horseId]?.name ?? 'this horse'}`} value={l.billTo === 'farm' ? 'farm' : l.accountId} disabled={billed.has(l.key)}
                  onChange={(e) => upd(l.key, e.target.value === 'farm' ? { billTo: 'farm', accountId: '' } : { billTo: 'owner', accountId: e.target.value })}
                  options={[{ value: 'farm', label: 'The farm' }, ...accounts.active.map((a) => ({ value: a.id, label: `${a.name} (reimburses)` }))]} />
              </div>
              {cost.mode === 'per'
                ? <Field label="Amount" inputMode="decimal" value={l.estimate} onChange={(e) => upd(l.key, { estimate: e.target.value })} disabled={billed.has(l.key)} placeholder="0.00" />
                : <div className="right">{amounts[i] != null ? <Money c={amounts[i]!} /> : <span className="muted">—</span>}</div>}
            </li>
          ))}</ul>
          {cost.mode !== 'none' && <p className="small">Total {formatCents(total)}. {lines.filter((l) => l.billTo === 'farm').length > 0 ? `The farm pays for ${lines.filter((l) => l.billTo === 'farm').length}.` : ''}</p>}
          <p className="hint">Horses with an owner on file are billed to that owner; others are a farm cost. Owners are only charged after you review the bill.</p>
        </Card>}

        <Card><TextArea label="Notes for everyone" value={f.notes} onChange={(e) => { setTouched(true); setF({ ...f, notes: e.target.value }); }} maxLength={1000} /><p className="hint">Shared notes, such as which horses to bring in first.</p></Card>
        {err && <p className="notice" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" disabled={!lines.length}>{id ? 'Review changes' : 'Review appointment'}</button>
      </form>
    </Page>
  );
}

export function CareDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const me = useProfile();
  const today = todayInBusinessTz();
  const { run } = useCommand();
  const visit = useDocData<CareVisit>(`careVisits/${id}`);
  const charges = useCol<Charge>('charges', [where('sourceId', '==', id)], id);
  const expenses = useCol<{ amountCents: number; datePaid: string; method: string; reversalOf?: string }>('expenses', [where('links.careVisitId', '==', id)], id);
  const bases = [...new Set((visit.data?.lines ?? []).filter((l) => l.chargeId).map((l) => l.chargeId!.replace(/_r\d+$/, '')))];
  const memos = useCol<{ amountCents: number }>('creditMemos', [where('chargeBase', 'in', bases.length ? bases.slice(0, 30) : ['-'])], bases.join());
  const horses = useHorses();
  const accounts = useAccounts();
  const [sheet, setSheet] = useState<null | 'complete' | 'review' | 'actuals' | 'pay'>(null);
  const [actuals, setActuals] = useState<Record<string, string>>({});
  const [pay, setPay] = useState({ amount: '', method: 'check', datePaid: today, note: '' });
  const [err, setErr] = useState('');
  if (visit.loading) return <Page title="Appointment" back="/care"><Empty>Loading…</Empty></Page>;
  const v = visit.data;
  if (!v) return <Page title="Appointment" back="/care"><Empty>This appointment was not found.</Empty></Page>;
  const careCharges = charges.data.filter((c) => c.sourceType === 'care' && c.date === v.date);
  const memoCents = memos.data.reduce((t, m) => t + m.amountCents, 0);
  const rec = v.reconciliation ?? careReconciliation(v, careCharges, memoCents, expenses.data);
  const unbilled = v.lines.filter((l) => l.billTo === 'owner' && !l.chargeId && l.seen !== false && amountOf(l) > 0);
  const closed = v.status === 'reconciled';
  const done = !!v.completedOn || v.status !== 'planned';
  const invoiceIds = [...new Set(careCharges.map((c) => c.invoiceId).filter(Boolean))] as string[];
  const step = careNextStep(v, today);
  const name = (horseId: string) => horses.byId[horseId]?.name ?? 'Horse';

  const openActuals = () => { setActuals(Object.fromEntries(v.lines.map((l) => [l.key, ((l.actualCents ?? l.estimateCents) / 100).toFixed(2)]))); setErr(''); setSheet('actuals'); };
  const submitActuals = async () => {
    const out: Record<string, number> = {};
    for (const l of v.lines) { if (l.seen === false) continue; const c = dollars(actuals[l.key] ?? ''); if (c == null || c < 0) { setErr('Enter every actual amount (0 is fine)'); return; } if (c !== l.actualCents) out[l.key] = c; }
    if (!Object.keys(out).length) { setSheet(null); return; }
    setSheet(null);
    await run('Actual amounts', recordCareActuals, { visitId: id, actuals: out });
  };
  const openPay = () => { setPay({ amount: (rec.actualCents / 100).toFixed(2), method: 'check', datePaid: today, note: '' }); setErr(''); setSheet('pay'); };
  const submitPay = async () => {
    const c = dollars(pay.amount);
    if (!c || c <= 0) { setErr('Enter the amount paid'); return; }
    setSheet(null);
    await run(`Pay ${v.providerName}`, payCareProvider, { visitId: id, datePaid: pay.datePaid, amountCents: c, method: pay.method, note: pay.note });
  };
  const reconcile = async () => {
    if (rec.differenceCents !== 0 && !window.confirm(`What owners were billed and what you paid the provider differ by ${formatCents(Math.abs(rec.differenceCents))}. Close this appointment anyway?`)) return;
    await run('Close appointment', reconcileCareVisit, { visitId: id, acceptDifference: rec.differenceCents !== 0 });
  };

  return (
    <Page title={`${kindLabel(v)} appointment`} back="/care" action={!done ? <Link className="btn btn-quiet btn-sm" to={`/care/${id}/edit`}>Edit</Link> : undefined}>
      <Card>
        <p style={{ marginTop: 0 }}><strong>{v.providerName}</strong> · {formatDay(v.date, 'full')}{v.time ? ` at ${formatTime(v.time)}` : ''} <Badge tone={step.tone}>{step.label}</Badge></p>
        <p className="muted small">{v.lines.length} horse{v.lines.length === 1 ? '' : 's'}{v.repeatWeeks ? ` · repeats every ${v.repeatWeeks === 52 ? 'year' : v.repeatWeeks === 26 ? '6 months' : `${v.repeatWeeks} weeks`}` : ''}{v.completedOn ? ` · marked done ${formatDay(v.completedOn, 'short')}` : ''}</p>
        {v.notes && <p className="small">{v.notes}</p>}
        {v.nextVisitId && <p className="small"><Link to={`/care/${v.nextVisitId}`}>Next appointment</Link></p>}
        {!closed && <div className="actions">
          {!done && <button className="btn btn-primary" onClick={() => setSheet('complete')}>Mark as done</button>}
          {unbilled.length > 0 && <button className={done ? 'btn btn-primary' : 'btn btn-quiet'} onClick={() => setSheet('review')}>{done ? 'Review and bill owners' : 'Bill owners in advance'}</button>}
          {done && <button className="btn btn-quiet" onClick={openActuals}>Actual amounts</button>}
          {done && <button className="btn btn-quiet" onClick={openPay}>Pay provider</button>}
          {v.status === 'completed' && !unbilled.length && ((v.providerExpenseIds ?? []).length > 0 || rec.actualCents === 0) && <button className="btn btn-quiet" onClick={reconcile}>Close</button>}
        </div>}
      </Card>
      <Card title="Horses">
        <ul className="list">{v.lines.map((l) => (
          <li key={l.key}><div className="grow"><div className="title">{name(l.horseId)}: {l.service} {l.seen === false && <Badge tone="neutral">Not seen</Badge>}</div>
            <div className="sub">{l.billTo === 'farm' ? 'Farm cost' : `${accounts.byId[l.accountId ?? '']?.name ?? 'Owner'} reimburses`}{l.billTo === 'owner' && l.seen !== false ? (l.chargeId ? ' · billed' : ' · not billed yet') : ''}</div>
            {l.note && <div className="sub">“{l.note}”</div>}</div>
            <div className="right"><Money c={amountOf(l)} /><div className="sub">{l.seen === false ? 'no charge' : l.actualCents != null ? 'actual' : 'estimate'}</div></div></li>
        ))}</ul>
      </Card>
      {(done || v.lines.some((l) => l.chargeId)) && <Card title="Money">
        <dl className="kv">
          <dt>Billed to owners</dt><dd><Money c={rec.billedCents} /></dd>
          <dt>Farm's share</dt><dd><Money c={rec.farmCents} /></dd>
          <dt>Paid to provider</dt><dd><Money c={rec.paidToProviderCents} /></dd>
          <dt>Difference</dt><dd className={rec.differenceCents ? 'warn' : ''}><Money c={rec.differenceCents} /></dd>
        </dl>
        {invoiceIds.length > 0 && <p className="small">Care invoices: {invoiceIds.map((i, n) => <span key={i}>{n > 0 && ', '}<Link to={`/finances/invoice/${i}`}>view</Link></span>)}</p>}
        <p className="hint">Owners reimburse through their care invoices. Paying the provider is recorded as an expense only when you actually pay.</p>
      </Card>}
      {expenses.data.length > 0 && <Card title="Provider payments"><ul className="list">{expenses.data.map((e) => <li key={e.id}><span className="grow">{formatDay(e.datePaid)} · {methodName(e.method)}{e.reversalOf ? ' (reversal)' : ''}</span><Money c={e.amountCents} /></li>)}</ul></Card>}

      {sheet === 'complete' && <CompleteSheet visitId={id} v={v} uid={me.uid} onClose={() => setSheet(null)} onDone={() => setSheet(null)} />}
      {sheet === 'review' && (
        <FormSheet title="Review before billing" submitLabel="Continue" onClose={() => setSheet(null)} onSubmit={async () => { setSheet(null); if (await run('Bill owners', billCareVisit, { visitId: id })) nav(`/care/${id}`, { replace: true }); }}>
          <p style={{ marginTop: 0 }}>{done ? 'These owners will get a draft care invoice.' : 'Bill the estimate now, as an advance. Actual amounts adjust it later, and horses not seen are taken off.'} Nothing is sent.</p>
          {[...new Set(unbilled.map((l) => l.accountId!))].map((acc) => {
            const ls = unbilled.filter((l) => l.accountId === acc);
            return <div key={acc} className="subcard" data-testid="care-review"><div className="title">{accounts.byId[acc]?.name ?? 'Client'} · {formatCents(ls.reduce((t, l) => t + amountOf(l), 0))}</div>
              <ul className="list">{ls.map((l) => <li key={l.key}><span className="grow">{name(l.horseId)}: {l.service}{l.actualCents == null ? ' (estimate)' : ''}</span><Money c={amountOf(l)} /></li>)}</ul></div>;
          })}
          {v.lines.some((l) => l.billTo === 'farm' && l.seen !== false) && <p className="hint">Farm horses are not billed to anyone.</p>}
        </FormSheet>
      )}
      {sheet === 'actuals' && (
        <FormSheet title="Actual amounts" onClose={() => setSheet(null)} onSubmit={submitActuals}>
          {v.lines.filter((l) => l.seen !== false).map((l) => <Field key={l.key} label={`${name(l.horseId)}: ${l.service}`} inputMode="decimal" value={actuals[l.key] ?? ''} onChange={(e) => setActuals({ ...actuals, [l.key]: e.target.value })} hint={l.chargeId ? 'Already billed: a difference is adjusted on the owner’s account' : undefined} />)}
          {err && <p className="notice" role="alert">{err}</p>}
        </FormSheet>
      )}
      {sheet === 'pay' && (
        <FormSheet title={`Pay ${v.providerName}`} onClose={() => setSheet(null)} onSubmit={submitPay}>
          <Field label="Amount paid" inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
          <Field label="Date paid" type="date" value={pay.datePaid} onChange={(e) => setPay({ ...pay, datePaid: e.target.value })} />
          <Select label="Method" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} options={[{ value: 'check', label: 'Check' }, { value: 'cash', label: 'Cash' }, { value: 'venmo', label: 'Venmo' }, { value: 'card', label: 'Card' }, { value: 'other', label: 'Other' }]} />
          <Field label="Note (optional)" value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} maxLength={200} />
          {err && <p className="notice" role="alert">{err}</p>}
        </FormSheet>
      )}
    </Page>
  );
}

/** Mark the whole appointment done in one step, with exceptions for individual horses. */
function CompleteSheet({ visitId, v, uid, onClose, onDone }: { visitId: string; v: CareVisit; uid: string; onClose: () => void; onDone: (next: boolean) => void }) {
  const { run } = useCommand();
  const horses = useHorses();
  const kind = careKindOf(v);
  const weeks = v.repeatWeeks ?? CARE_KIND_WEEKS[kind];
  const [seen, setSeen] = useState<Record<string, boolean>>(() => Object.fromEntries(v.lines.map((l) => [l.key, true])));
  const [amount, setAmount] = useState<Record<string, string>>(() => Object.fromEntries(v.lines.map((l) => [l.key, ((l.actualCents ?? l.estimateCents) / 100).toFixed(2)])));
  const [note, setNote] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [planNext, setPlanNext] = useState(!!v.repeatWeeks);
  const [next, setNext] = useState(weeks ? addDaysTo(v.date, weeks * 7) : addDaysTo(v.date, 42));
  const [err, setErr] = useState('');
  const seenCount = v.lines.filter((l) => seen[l.key]).length;
  const submit = async () => {
    setErr('');
    if (!seenCount) { setErr('Choose at least one horse that was seen. If nobody came, edit the date instead.'); return; }
    const actuals: Record<string, number> = {};
    for (const l of v.lines) {
      if (!seen[l.key]) continue;
      const c = dollars(amount[l.key] ?? '');
      if (c == null || c < 0) { setErr(`Enter the amount for ${horses.byId[l.horseId]?.name ?? 'each horse'} (0 is fine).`); return; }
      actuals[l.key] = c;
    }
    const nextDate = planNext ? next : null;
    const ok = await run('Mark appointment done', completeCareVisit, { visitId, seen, notes: note, actuals, nextDate });
    if (!ok) return;
    // Each horse seen gets a history entry. Deterministic ids: a retry never duplicates them.
    const recordKind = CARE_KIND_RECORD[kind];
    const b = writeBatch(db);
    for (const l of v.lines) {
      if (!seen[l.key]) continue;
      b.set(dref('horseRecords', `care-${visitId}-${l.key}`), {
        horseId: l.horseId, kind: recordKind, date: v.date, title: l.service || CARE_KIND_LABEL[kind], provider: v.providerName,
        notes: [note[l.key]?.trim(), v.notes?.trim()].filter(Boolean).join(' · ').slice(0, 2000),
        nextDue: nextDate ?? suggestNextDue(recordKind, v.date), sharing: 'barn', careVisitId: visitId, updatedBy: uid, updatedAt: serverTimestamp(),
      });
    }
    try { await b.commit(); toast(`History updated for ${seenCount} horse${seenCount === 1 ? '' : 's'}${nextDate ? '. Next appointment scheduled.' : ''}`); } catch { toast('The appointment is done, but the horse history could not be saved. Open it again to retry.'); }
    onDone(!!nextDate);
  };
  return (
    <FormSheet title="Mark as done" submitLabel="Continue" onClose={onClose} onSubmit={submit}>
      <p style={{ marginTop: 0 }}>Uncheck any horse that was not seen. They are not charged, and anything billed in advance for them is taken back.</p>
      <ul className="list complete-list">{v.lines.map((l) => (
        <li key={l.key} className={seen[l.key] ? '' : 'off'}>
          <div className="grow">
            <label className="check" style={{ minHeight: 0 }}><input type="checkbox" checked={seen[l.key]} onChange={(e) => setSeen({ ...seen, [l.key]: e.target.checked })} aria-label={`${horses.byId[l.horseId]?.name ?? 'Horse'} was seen`} /><span><strong>{horses.byId[l.horseId]?.name ?? 'Horse'}</strong> · {l.service}</span></label>
            {seen[l.key] && (open[l.key] || note[l.key]
              ? <Field label={`Note for ${horses.byId[l.horseId]?.name ?? 'this horse'}`} value={note[l.key] ?? ''} onChange={(e) => setNote({ ...note, [l.key]: e.target.value })} maxLength={500} />
              : <button type="button" className="linkish" onClick={() => setOpen({ ...open, [l.key]: true })}>Add a note</button>)}
          </div>
          {seen[l.key] ? <input className="amount" aria-label={`Amount for ${horses.byId[l.horseId]?.name ?? 'Horse'}`} inputMode="decimal" value={amount[l.key] ?? ''} onChange={(e) => setAmount({ ...amount, [l.key]: e.target.value })} /> : <span className="muted small">Not seen</span>}
        </li>
      ))}</ul>
      <label className="check"><input type="checkbox" checked={planNext} onChange={(e) => setPlanNext(e.target.checked)} />Schedule the next appointment</label>
      {planNext && <Field label="Next appointment" type="date" value={next} min={addDaysTo(v.date, 1)} onChange={(e) => setNext(e.target.value)} hint="Same horses, provider and prices. It shows on Today when it comes up." />}
      {err && <p className="notice" role="alert">{err}</p>}
    </FormSheet>
  );
}
