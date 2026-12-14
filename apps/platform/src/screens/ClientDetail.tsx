import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { addDoc, collection, doc, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import {
  addTradeCredit, correctBoardCharge, formatCents, invoiceStatus, parseDollars, recordOpeningBalance, recordPackagePurchase, recordPayment,
  suggestAllocation, todayInBusinessTz, type BoardCredit, type Charge, type CoverMode, type CreditLot, type Invoice, type Payment,
  methodName, moneyPosition,
} from '@sce/domain';
import { db } from '../lib/firebase';
import { useProfile } from '../lib/auth';
import { useCol, useDocData, type Row, cref } from '../lib/data';
import { useCommand } from '../lib/commands';
import { useModules } from '../lib/modules';
import { useCatalog, useHorses, useRiders, type Account, type LessonDoc, type Summary } from '../lib/lookups';
import { Badge, Card, Empty, Field, Money, Page, prettyDate, Segmented, Select } from '../ui/kit';
import { FormSheet } from '../ui/FormSheet';
import { HorseAvatar } from '../ui/HorsePortrait';
import { can } from '../lib/auth';
import { StatementSheet } from './Statement';

type SheetKind = null | 'package' | 'trade' | 'payment' | 'opening' | 'rider' | 'statement';

export function ClientDetail() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const me = useProfile();
  const today = todayInBusinessTz();
  const { on } = useModules();
  const account = useDocData<Account>(`accounts/${id}`);
  const summary = useDocData<Summary>(`accountSummaries/${id}`);
  const riders = useRiders(id);
  const horses = useHorses();
  const byAcct = [where('accountId', '==', id)];
  const lots = useCol<CreditLot>('creditLots', byAcct, id);
  const charges = useCol<Charge>('charges', byAcct, id);
  const invoices = useCol<Invoice>('invoices', byAcct, id);
  const payments = useCol<Payment>('payments', byAcct, id);
  const boardCredits = useCol<BoardCredit>('boardCredits', byAcct, id);
  const access = useCol<{ horseId: string; role: string }>(can(me, 'horses') ? 'horseAccess' : null, [where('accountId', '==', id)], `acc-${id}`);
  const [sheet, setSheet] = useState<SheetKind>(null);
  useEffect(() => { const a = params.get('action'); if (a === 'package' || a === 'payment') setSheet(a); }, [params]);

  if (account.loading) return <Page title="Client" back="/clients"><Empty>Loading…</Empty></Page>;
  if (!account.data) return <Page title="Client" back="/clients"><Empty>{account.error ?? 'This client was not found.'}</Empty></Page>;
  const a = account.data;
  const s: Summary = summary.data ?? {};
  const pos = moneyPosition({ charges: charges.data, invoices: invoices.data.filter((i) => i.status !== 'void'), credits: [{ id, ...s }] }, today, id);
  const openCharges = charges.data.filter((c) => c.status === 'open').sort((x, y) => x.date.localeCompare(y.date));
  const openInvoices = invoices.data.filter((i) => i.status === 'finalized' && i.totalCents - i.paidCents - i.creditedCents > 0).sort((x, y) => x.dueDate.localeCompare(y.dueDate));
  const activeLots = lots.data.filter((l) => l.remainingUnits > 0).sort((x, y) => x.date.localeCompare(y.date));
  const ROLE: Record<string, string> = { owner: 'Owner', coowner: 'Co-owner', lessee: 'Leases', authorized: 'Authorized person', contact: 'Contact' };
  const linked = [...new Map([
    ...horses.sorted.filter((h) => h.ownerAccountId === id).map((h) => [h.id, { h, role: 'Billed for board and care' }] as const),
    ...access.data.flatMap((a) => (horses.byId[a.horseId] ? [[a.horseId, { h: horses.byId[a.horseId]!, role: ROLE[a.role] ?? a.role }] as const] : [])),
  ]).values()].filter((x) => x.h.status !== 'archived');
  const boardCharges = charges.data.filter((c) => (c.sourceType === 'board' || c.sourceType === 'boardAddOn') && c.status !== 'void').sort((x, y) => y.date.localeCompare(x.date));

  return (
    <Page title={a.name} back="/clients">
      <Card>
        <dl className="stat">
          <div><dt>Unpaid invoices</dt><dd data-testid="client-unpaid"><Money c={pos.unpaidCents} /></dd>{pos.overdueCents > 0 && <span className="sub error-text"><Money c={pos.overdueCents} /> overdue</span>}</div>
          {pos.unbilledCents + pos.draftCents > 0 && <div><dt>Not invoiced yet</dt><dd><Money c={pos.unbilledCents + pos.draftCents} /></dd></div>}
          {pos.creditCents > 0 && <div><dt>Credit on account</dt><dd><Money c={pos.creditCents} /></dd><span className="sub">Applied to the next invoice when you choose</span></div>}
          <div><dt>Lesson credits</dt><dd>{s.lessonCredits ?? 0}</dd></div>
          {(s.boardCreditCents ?? 0) !== 0 && <div><dt>Horse-use credit</dt><dd><Money c={s.boardCreditCents} /></dd></div>}
        </dl>
        <p className="muted small" style={{ marginBottom: 0 }}>{a.billingContact?.name}{a.billingContact?.phone ? ` · ${a.billingContact.phone}` : ''}{a.billingContact?.email ? ` · ${a.billingContact.email}` : ''}</p>
        <div className="actions">
          {on('lessons') && <button className="btn btn-primary btn-sm" onClick={() => setSheet('package')}>Package</button>}
          {on('invoices') && <button className="btn btn-primary btn-sm" onClick={() => setSheet('payment')}>Payment</button>}
          {on('lessons') && <button className="btn btn-quiet btn-sm" onClick={() => setSheet('trade')}>Trade credit</button>}
          <Link className="btn btn-quiet btn-sm" to={`/lessons/new`}>Lesson</Link>
          <button className="btn btn-quiet btn-sm" onClick={() => setSheet('opening')}>Starting balance</button>
          {on('invoices') && <button className="btn btn-quiet btn-sm" onClick={() => setSheet('statement')}>Statement</button>}
        </div>
      </Card>

      <Card title="Riders" action={<button className="btn btn-quiet btn-sm" onClick={() => setSheet('rider')}>+ Rider</button>}>
        {riders.data.length === 0 ? <Empty>No riders yet.</Empty> : <ul className="list">{riders.data.map((r) => <li key={r.id}><span className="grow">{r.name}</span>{r.active === false && <Badge>inactive</Badge>}</li>)}</ul>}
      </Card>

      {activeLots.length > 0 && (
        <Card title="Lesson credits">
          <ul className="list">{activeLots.map((l) => <li key={l.id}><div className="grow"><div className="title">{l.remainingUnits} of {l.units} left</div><div className="sub">{l.kind === 'trade' ? `Trade: ${l.description ?? ''}` : l.kind === 'opening' ? 'Brought forward' : 'Package'} · {prettyDate(l.date)}{l.riderId ? ` · ${riders.byId[l.riderId]?.name ?? 'one rider'} only` : ' · shared'}</div></div></li>)}</ul>
        </Card>
      )}

      {linked.length > 0 && (
        <Card title="Horses">
          <ul className="list">{linked.map(({ h, role }) => <li key={h.id}><Link className="rowlink" to={`/horses/${h.id}`}><HorseAvatar h={h} size={40} /><span className="grow"><span className="title">{h.name}</span><br /><span className="sub">{role}{h.stall ? ` · Stall ${h.stall}` : ''}</span></span>{h.lessonUse?.creditEligible && <Badge tone="accent">earns horse-use credit</Badge>}<span aria-hidden="true">›</span></Link></li>)}</ul>
          {boardCredits.data.length > 0 && <p className="small muted">Horse-use history: {boardCredits.data.length} entries, balance {formatCents(boardCredits.data.reduce((t, e) => t + e.amountCents, 0))}.</p>}
        </Card>
      )}

      <Card title="Not yet invoiced">
        {openCharges.length === 0 ? <Empty>{pos.draftCount > 0 ? `Every charge is already on ${pos.draftCount === 1 ? 'a draft invoice' : `${pos.draftCount} draft invoices`} below. Finalize ${pos.draftCount === 1 ? 'it' : 'them'} to bill the client.` : 'No charges waiting. New lessons, board and care charges appear here until you invoice them.'}</Empty> : <ul className="list">{openCharges.map((c) => <li key={c.id}><div className="grow"><div className="title">{c.description}</div><div className="sub">{prettyDate(c.date)}</div></div><Money c={c.amountCents} /></li>)}</ul>}
        {openCharges.length > 0 && on('invoices') && <Link className="btn btn-quiet btn-sm" to={`/finances?account=${id}`}>Create invoice</Link>}
      </Card>

      <Card title="Invoices">
        {invoices.data.filter((i) => i.status !== 'void').length === 0 ? <Empty>No invoices yet.</Empty> : (
          <ul className="list">{invoices.data.filter((i) => i.status !== 'void').sort((x, y) => y.issueDate.localeCompare(x.issueDate)).map((i) => {
            const st = invoiceStatus(i, today);
            return <li key={i.id}><Link className="rowlink" to={`/finances/invoice/${i.id}`}><span className="grow"><span className="title">{i.number ?? 'Draft'}</span><br /><span className="sub">{prettyDate(i.issueDate)} · due {prettyDate(i.dueDate)}</span></span><Badge tone={st === 'paid' ? 'good' : st === 'overdue' ? 'bad' : st === 'draft' ? 'neutral' : 'warn'}>{({ draft: 'Draft', unpaid: 'Unpaid', partial: 'Partly paid', overdue: 'Overdue', paid: 'Paid', void: 'Voided' } as Record<string, string>)[st] ?? st}</Badge> <Money c={i.totalCents} /></Link></li>;
          })}</ul>
        )}
      </Card>

      {boardCharges.length > 0 && <BoardChargesCard charges={boardCharges} />}

      <Card title="Payments">
        {payments.data.length === 0 ? <Empty>No payments recorded.</Empty> : <ul className="list">{[...payments.data].sort((x, y) => y.date.localeCompare(x.date)).slice(0, 10).map((p) => <li key={p.id}><div className="grow"><div className="title">{p.type === 'refund' ? 'Refund' : 'Payment'} · {methodName(p.method)}</div><div className="sub">{prettyDate(p.date)}{p.unallocatedCents > 0 ? ` · ${formatCents(p.unallocatedCents)} not yet applied` : ''}</div></div><Money c={p.type === 'refund' ? -p.amountCents : p.amountCents} /></li>)}</ul>}
      </Card>

      {sheet === 'package' && <PackageSheet accountId={id} riders={riders.data} onClose={() => setSheet(null)} />}
      {sheet === 'trade' && <TradeSheet accountId={id} riders={riders.data} onClose={() => setSheet(null)} />}
      {sheet === 'payment' && <PaymentSheet accountId={id} invoices={openInvoices} onClose={() => setSheet(null)} />}
      {sheet === 'opening' && <OpeningSheet accountId={id} onClose={() => setSheet(null)} />}
      {sheet === 'statement' && <StatementSheet accountId={id} account={a} summary={s} charges={charges.data} payments={payments.data} invoices={invoices.data} onClose={() => setSheet(null)} />}
      {sheet === 'rider' && <RiderSheet accountId={id} uid={me.uid} onClose={() => setSheet(null)} />}
    </Page>
  );
}

function RiderSheet({ accountId, uid, onClose }: { accountId: string; uid: string; onClose: () => void }) {
  const [name, setName] = useState('');
  return (
    <FormSheet title="Add rider" submitLabel="Save" onClose={onClose} onSubmit={async () => { if (!name.trim()) return; await addDoc(cref('riders'), { accountId, name: name.trim(), active: true, createdAt: serverTimestamp(), createdBy: uid }); onClose(); }}>
      <Field label="Rider name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoFocus />
    </FormSheet>
  );
}

function CoverPicker({ accountId, riderId, mode, setMode, picked, setPicked }: { accountId: string; riderId: string; mode: CoverMode['mode']; setMode: (m: CoverMode['mode']) => void; picked: string[]; setPicked: (p: string[]) => void }) {
  const lessons = useCol<LessonDoc>('lessons', [where('accountId', '==', accountId), where('status', '==', 'completed')], `cov-${accountId}`);
  const unpaid = lessons.data.filter((l) => l.settlement?.type === 'charge' && (!riderId || l.riderId === riderId)).sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <div className="field"><span className="field-label">Use the new credits for</span>
        <Segmented label="Allocation" value={mode} onChange={setMode} options={[{ value: 'retro', label: 'Unpaid lessons first' }, { value: 'future', label: 'Future lessons' }, { value: 'custom', label: 'Choose' }]} />
        <span className="hint">{mode === 'retro' ? `Covers earlier unpaid lessons, oldest first (${unpaid.length} charged lesson${unpaid.length === 1 ? '' : 's'} on record). Already-paid lessons are never covered.` : mode === 'future' ? 'Keeps all credits for upcoming lessons.' : 'Pick which earlier lessons to cover.'}</span>
      </div>
      {mode === 'custom' && (unpaid.length === 0 ? <p className="empty">No charged lessons to cover.</p> : unpaid.map((l) => (
        <label key={l.id} className="check"><input type="checkbox" checked={picked.includes(l.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, l.id] : picked.filter((x) => x !== l.id))} />{prettyDate(l.date)}</label>
      )))}
    </>
  );
}

function PackageSheet({ accountId, riders, onClose }: { accountId: string; riders: Row<{ name: string }>[]; onClose: () => void }) {
  const pkgs = useCatalog('package');
  const { run } = useCommand();
  const [packageId, setPkg] = useState('');
  const [riderId, setRider] = useState('');
  const [day, setDay] = useState(todayInBusinessTz());
  const [mode, setMode] = useState<CoverMode['mode']>('retro');
  const [picked, setPicked] = useState<string[]>([]);
  const pid = packageId || pkgs.usable[0]?.id || '';
  return (
    <FormSheet title="Record a package" onClose={onClose} onSubmit={async () => {
      const cover: CoverMode = mode === 'custom' ? { mode, lessonIds: picked } : { mode };
      if (await run('Record package', recordPackagePurchase, { accountId, riderId: riderId || null, packageId: pid, day, cover })) onClose();
    }}>
      <Select label="Package" value={pid} onChange={(e) => setPkg(e.target.value)} options={pkgs.usable.map((p) => ({ value: p.id, label: `${p.name}${p.units ? ` (${p.units})` : ''}` }))} />
      {riders.length > 1 && <Select label="Who can use it" value={riderId} onChange={(e) => setRider(e.target.value)} placeholder="Shared by the family" options={riders.map((r) => ({ value: r.id, label: `${r.name} only` }))} />}
      <Field label="Date" type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
      <CoverPicker accountId={accountId} riderId={riderId} mode={mode} setMode={setMode} picked={picked} setPicked={setPicked} />
      <p className="hint">Credits are available immediately. Payment is tracked separately.</p>
    </FormSheet>
  );
}

function TradeSheet({ accountId, riders, onClose }: { accountId: string; riders: Row<{ name: string }>[]; onClose: () => void }) {
  const { run } = useCommand();
  const [f, setF] = useState({ units: '1', description: '', value: '', riderId: '', day: todayInBusinessTz() });
  const [mode, setMode] = useState<CoverMode['mode']>('future');
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <FormSheet title="Trade credit" onClose={onClose} onSubmit={async () => {
      const cover: CoverMode = mode === 'custom' ? { mode, lessonIds: picked } : { mode };
      if (await run('Add trade credit', addTradeCredit, { accountId, units: Number(f.units), description: f.description, valueMemoCents: f.value ? parseDollars(f.value) : null, riderId: f.riderId || null, day: f.day, cover })) onClose();
    }}>
      <div className="row2"><Field label="Lessons" type="number" min={1} max={200} value={f.units} onChange={(e) => setF({ ...f, units: e.target.value })} required /><Field label="Date" type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} required /></div>
      <Field label="What is it for?" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required maxLength={200} placeholder="e.g. Barn help in December" />
      <Field label="Value (memo only, optional)" inputMode="decimal" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} hint="For your records. Trade credits are never income or cash." />
      {riders.length > 1 && <Select label="Who can use it" value={f.riderId} onChange={(e) => setF({ ...f, riderId: e.target.value })} placeholder="Shared by the family" options={riders.map((r) => ({ value: r.id, label: `${r.name} only` }))} />}
      <CoverPicker accountId={accountId} riderId={f.riderId} mode={mode} setMode={setMode} picked={picked} setPicked={setPicked} />
    </FormSheet>
  );
}

function PaymentSheet({ accountId, invoices, onClose }: { accountId: string; invoices: Row<Invoice>[]; onClose: () => void }) {
  const { run } = useCommand();
  const settings = useDocData<{ paymentMethods?: { id: string; name: string; enabled: boolean }[] }>('settings/invoicing');
  const methods = (settings.data?.paymentMethods ?? []).filter((m) => m.enabled);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('');
  const [day, setDay] = useState(todayInBusinessTz());
  const [reference, setRef] = useState('');
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  let cents = 0; try { cents = amount ? parseDollars(amount) : 0; } catch { cents = 0; }
  const suggest = () => { const s = suggestAllocation(invoices.map((i) => ({ id: i.id, data: i })), cents); setAlloc(Object.fromEntries(s.map((x) => [x.invoiceId, (x.amountCents / 100).toFixed(2)]))); };
  return (
    <FormSheet title="Record a payment" onClose={onClose} onSubmit={async () => {
      const allocations = Object.entries(alloc).filter(([, v]) => v && Number(v) > 0).map(([invoiceId, v]) => ({ invoiceId, amountCents: parseDollars(v) }));
      if (await run('Record payment', recordPayment, { accountId, day, amountCents: cents, method: method || methods[0]?.id || 'cash', reference, allocations })) onClose();
    }}>
      <div className="row2"><Field label="Amount received" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} onBlur={suggest} required placeholder="0.00" /><Field label="Date" type="date" value={day} onChange={(e) => setDay(e.target.value)} required /></div>
      <div className="row2"><Select label="Method" value={method || methods[0]?.id || ''} onChange={(e) => setMethod(e.target.value)} options={methods.map((m) => ({ value: m.id, label: m.name }))} /><Field label="Reference (optional)" value={reference} onChange={(e) => setRef(e.target.value)} placeholder="Check #" maxLength={60} /></div>
      {invoices.length > 0 ? (
        <div className="field"><span className="field-label">Apply to invoices <button type="button" className="btn btn-quiet btn-sm" onClick={suggest}>Oldest first</button></span>
          {invoices.map((i) => <div key={i.id} className="row2" style={{ alignItems: 'center' }}><span>{i.number} · {formatCents(i.totalCents - i.paidCents - i.creditedCents)} due</span><input aria-label={`Apply to ${i.number}`} inputMode="decimal" value={alloc[i.id] ?? ''} onChange={(e) => setAlloc({ ...alloc, [i.id]: e.target.value })} placeholder="0.00" style={{ minHeight: 44, border: '1px solid #C9BEA9', borderRadius: 8, padding: '8px 10px' }} /></div>)}
          <span className="hint">Anything not applied stays on the account as a credit.</span>
        </div>
      ) : <p className="hint">No open invoices. The payment will be kept on the account and can be applied later.</p>}
    </FormSheet>
  );
}

function OpeningSheet({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const { run } = useCommand();
  const fin = useDocData<{ financialStartDate?: string }>('settings/finance');
  const [f, setF] = useState({ owed: '', prepaid: '', lessons: '', trade: '', horseUse: '', note: '' });
  const day = fin.data?.financialStartDate ?? '2027-01-01';
  const c = (v: string) => (v ? parseDollars(v) : undefined);
  return (
    <FormSheet title="Starting balance" onClose={onClose} onSubmit={async () => {
      if (await run('Record opening balance', recordOpeningBalance, { accountId, day, owedCents: c(f.owed), prepaidCents: c(f.prepaid), lessonCredits: f.lessons ? Number(f.lessons) : undefined, tradeCredits: f.trade ? Number(f.trade) : undefined, horseUseCents: c(f.horseUse), note: f.note })) onClose();
    }}>
      <p className="hint">Amounts as of {prettyDate(day, { month: 'long', day: 'numeric', year: 'numeric' })}, your financial start date. These are not counted as income or cash. Entered once per client.</p>
      <div className="row2"><Field label="Amount owed" inputMode="decimal" value={f.owed} onChange={(e) => setF({ ...f, owed: e.target.value })} placeholder="0.00" /><Field label="Prepaid credit" inputMode="decimal" value={f.prepaid} onChange={(e) => setF({ ...f, prepaid: e.target.value })} placeholder="0.00" /></div>
      <div className="row2"><Field label="Lesson credits" type="number" min={0} value={f.lessons} onChange={(e) => setF({ ...f, lessons: e.target.value })} /><Field label="Trade credits" type="number" min={0} value={f.trade} onChange={(e) => setF({ ...f, trade: e.target.value })} /></div>
      <Field label="Horse-use credit" inputMode="decimal" value={f.horseUse} onChange={(e) => setF({ ...f, horseUse: e.target.value })} placeholder="0.00" />
      <Field label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={200} />
    </FormSheet>
  );
}

function BoardChargesCard({ charges }: { charges: Row<Charge>[] }) {
  const { run } = useCommand();
  const [editing, setEditing] = useState<Row<Charge> | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  return (
    <Card title="Board charges">
      <ul className="list">{charges.slice(0, 8).map((c) => <li key={c.id}><div className="grow"><div className="title">{c.description}</div><div className="sub">{c.status === 'invoiced' ? 'invoiced' : 'not yet invoiced'}</div></div><Money c={c.amountCents} /><button className="btn btn-quiet btn-sm" onClick={() => { setEditing(c); setAmount(''); setReason(''); }}>Correct</button></li>)}</ul>
      {editing && (
        <FormSheet title="Correct board amount" onClose={() => setEditing(null)} onSubmit={async () => {
          if (await run('Correct board charge', correctBoardCharge, { chargeId: editing.id, newAmountCents: parseDollars(amount), reason })) setEditing(null);
        }}>
          <p className="hint">{editing.description}. A finalized invoice is never changed: an increase adds a new charge and a decrease adds a credit. The preview shows any horse-use credit affected.</p>
          <Field label="Correct total for this line" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0.00" />
          <Field label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={200} />
        </FormSheet>
      )}
    </Card>
  );
}

