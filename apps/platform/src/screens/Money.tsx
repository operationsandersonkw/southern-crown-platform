import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { where } from 'firebase/firestore';
import {
  createDraftInvoice, discardDraftInvoice, EXPENSE_CATEGORIES, finalizeInvoice, formatCents, invoiceStatus, invoiceTotals, parseDollars,
  recordExpense, moneyPosition, todayInBusinessTz, voidInvoice, formatDay, formatPeriod, type Charge, type Invoice,
} from '@sce/domain';
import { useCol, useDocData } from '../lib/data';
import { download, pdfDate, renderPdf, shareOrDownload, type PdfDoc } from '../lib/pdf';
import { businessHeaderLines } from '../lib/business';
import { useCommand } from '../lib/commands';
import { useAccounts } from '../lib/lookups';
import { Badge, Card, Empty, Field, Money as M, Page, prettyDate, Segmented, Select, TextArea } from '../ui/kit';
import { toast } from '../ui/toast';

const tone = (s: string) => (s === 'paid' ? 'good' : s === 'overdue' ? 'bad' : s === 'draft' || s === 'void' ? 'neutral' : 'warn') as 'good' | 'bad' | 'neutral' | 'warn';
export const STATUS_LABEL: Record<string, string> = { draft: 'Draft', unpaid: 'Unpaid', partial: 'Partly paid', overdue: 'Overdue', paid: 'Paid', void: 'Voided' };
const owed = (i: Invoice) => i.totalCents - i.paidCents - i.creditedCents;
function dueWords(i: Invoice, today: string): string {
  const d = Math.round((Date.parse(`${i.dueDate}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5);
  if (d === 0) return 'due today';
  if (d > 0) return d === 1 ? 'due tomorrow' : `due in ${d} days`;
  return d === -1 ? '1 day overdue' : `${-d} days overdue`;
}

export function Money() {
  const today = todayInBusinessTz();
  const [params] = useSearchParams();
  const focus = params.get('account');
  const [tab, setTab] = useState<'unbilled' | 'invoices'>(focus || params.get('tab') === 'unbilled' ? 'unbilled' : 'invoices');
  const [filter, setFilter] = useState<'attention' | 'unpaid' | 'paid' | 'all'>('attention');
  const accounts = useAccounts();
  const open = useCol<Charge>('charges', [where('status', '==', 'open')], 'open');
  const invoices = useCol<Invoice>('invoices');
  const { run } = useCommand();
  const nav = useNavigate();
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const byAccount = new Map<string, (Charge & { id: string })[]>();
  for (const c of open.data) byAccount.set(c.accountId, [...(byAccount.get(c.accountId) ?? []), c]);
  const groups = [...byAccount.entries()].sort((a, b) => (a[0] === focus ? -1 : b[0] === focus ? 1 : (accounts.byId[a[0]]?.name ?? '').localeCompare(accounts.byId[b[0]]?.name ?? '')));
  const live = invoices.data.filter((i) => i.status !== 'void');
  const st = (i: Invoice) => invoiceStatus(i, today);
  const drafts = live.filter((i) => i.status === 'draft');
  const unpaid = live.filter((i) => ['unpaid', 'partial', 'overdue'].includes(st(i)));
  const overdue = unpaid.filter((i) => st(i) === 'overdue');
  const shown = (filter === 'attention' ? [...drafts, ...overdue] : filter === 'unpaid' ? unpaid : filter === 'paid' ? live.filter((i) => st(i) === 'paid') : invoices.data)
    .sort((a, b) => (a.status === 'draft' ? -1 : b.status === 'draft' ? 1 : b.issueDate.localeCompare(a.issueDate)));
  const summaries = useCol<{ unallocatedCents?: number; unappliedCreditCents?: number }>('accountSummaries');
  const pos = moneyPosition({ charges: open.data, invoices: live, credits: summaries.data }, today);
  const isPicked = (c: { id: string }) => picked[c.id] !== false;   // everything is included unless unticked

  const invoiceFor = async (accountId: string, ids: string[]) => {
    if (!ids.length) return;
    const ok = await run('Create draft invoice', createDraftInvoice, { accountId, chargeIds: ids, issueDate: today });
    if (ok) { setTab('invoices'); setFilter('attention'); }
  };

  return (
    <Page title="Finances" action={<Link className="btn btn-quiet btn-sm" to="/finances/expense">+ Expense</Link>}>
      <div className="stats3">
        <button className="stat-tile" onClick={() => { setTab('invoices'); setFilter('unpaid'); }}><span className="qf-label">Unpaid invoices</span><span className="stat-num" data-testid="fin-unpaid">{formatCents(pos.unpaidCents)}</span><span className="sub">{pos.unpaidCount} invoice{pos.unpaidCount === 1 ? '' : 's'}</span></button>
        <button className={`stat-tile${pos.overdueCount ? ' bad' : ''}`} onClick={() => { setTab('invoices'); setFilter('attention'); }}><span className="qf-label">Overdue</span><span className="stat-num">{formatCents(pos.overdueCents)}</span><span className="sub">{pos.overdueCount} invoice{pos.overdueCount === 1 ? '' : 's'}</span></button>
        <button className="stat-tile" onClick={() => setTab(pos.unbilledCount ? 'unbilled' : 'invoices')}><span className="qf-label">Not invoiced yet</span><span className="stat-num">{formatCents(pos.unbilledCents + pos.draftCents)}</span><span className="sub">{[pos.unbilledCount ? `${pos.unbilledCount} charge${pos.unbilledCount === 1 ? '' : 's'}` : '', pos.draftCount ? `${pos.draftCount} draft${pos.draftCount === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') || 'Nothing waiting'}</span></button>
      </div>
      <p className="hint" style={{ marginTop: -4 }}>Unpaid invoices are finalized invoices not yet paid. Drafts and charges not on an invoice are “Not invoiced yet” and are not counted as owed.{pos.creditCents > 0 ? ` Clients also hold ${formatCents(pos.creditCents)} of credit not yet applied.` : ''}</p>
      <div style={{ marginBottom: 12 }}><Segmented label="Show" value={tab} onChange={setTab} options={[{ value: 'invoices', label: 'Invoices' }, { value: 'unbilled', label: `Ready to invoice (${byAccount.size})` }]} /></div>
      {tab === 'unbilled' ? (groups.length === 0 ? <Card><Empty>Every charge is on an invoice.</Empty></Card> : groups.map(([acc, cs]) => {
        const sorted = [...cs].sort((a, b) => a.date.localeCompare(b.date));
        const chosen = sorted.filter(isPicked);
        return (
          <Card key={acc} title={accounts.byId[acc]?.name ?? 'Client'}>
            <ul className="list">{sorted.map((c) => <li key={c.id}><label className="check grow" style={{ minHeight: 0 }}><input type="checkbox" checked={isPicked(c)} onChange={(e) => setPicked({ ...picked, [c.id]: e.target.checked })} /><span className="grow"><span className="title">{c.description}</span><br /><span className="sub">{formatDay(c.date)}</span></span></label><M c={c.amountCents} /></li>)}</ul>
            <button className="btn btn-primary btn-block" style={{ marginTop: 10 }} disabled={!chosen.length} onClick={() => invoiceFor(acc, chosen.map((c) => c.id))}>
              {chosen.length === sorted.length ? 'Create invoice' : `Create invoice for ${chosen.length} of ${sorted.length}`} · {formatCents(chosen.reduce((t, c) => t + c.amountCents, 0))}
            </button>
            <p className="hint">You will see the draft before anything is final. Nothing is sent automatically.</p>
          </Card>
        );
      })) : (
        <>
          <div className="chips" style={{ marginBottom: 10 }} role="radiogroup" aria-label="Filter invoices">
            {([['attention', `Needs attention (${drafts.length + overdue.length})`], ['unpaid', 'Unpaid'], ['paid', 'Paid'], ['all', 'All']] as const).map(([k, l]) => <button key={k} role="radio" aria-checked={filter === k} className={`chip${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}
          </div>
          <Card>
            {shown.length === 0 ? <Empty>{filter === 'attention' ? 'Nothing needs attention. No drafts and nothing overdue.' : 'No invoices here.'}</Empty> : (
              <ul className="list">{shown.map((i) => {
                const s0 = st(i);
                return <li key={i.id}><button className="rowlink linkish-row" onClick={() => nav(`/finances/invoice/${i.id}`)}><span className="grow"><span className="title">{accounts.byId[i.accountId]?.name ?? 'Client'}</span><br /><span className="sub">{i.number ?? 'Draft, not sent yet'} · {formatDay(i.issueDate, 'short')}{s0 === 'unpaid' || s0 === 'partial' || s0 === 'overdue' ? ` · ${dueWords(i, today)}` : ''}</span></span>
                  <span className="inv-right"><M c={s0 === 'partial' || s0 === 'overdue' ? owed(i) : i.totalCents} /><Badge tone={tone(s0)}>{STATUS_LABEL[s0] ?? s0}</Badge></span></button></li>;
              })}</ul>
            )}
          </Card>
        </>
      )}
    </Page>
  );
}

export function InvoiceView() {
  const { id = '' } = useParams();
  const today = todayInBusinessTz();
  const nav = useNavigate();
  const inv = useDocData<Invoice>(`invoices/${id}`);
  const accounts = useAccounts();
  const business = useDocData<Record<string, unknown>>('settings/businessProfile');
  const invoicing = useDocData<{ paymentInstructions?: string; footer?: string; paymentMethods?: { name: string; enabled: boolean }[] }>('settings/invoicing');
  const draftCharges = useCol<Charge>('charges', [where('invoiceId', '==', id)], id);
  const { run } = useCommand();
  const [pdfBusy, setPdfBusy] = useState(false);
  if (!inv.data) return <Page title="Invoice" back="/finances"><Empty>{inv.loading ? 'Loading…' : 'Not found.'}</Empty></Page>;
  const i = inv.data;
  const st = invoiceStatus(i, today);
  const lines = i.status === 'draft' ? draftCharges.data.filter((c) => c.status === 'invoiced').map((c) => ({ chargeId: c.id, date: c.date, description: c.description, amountCents: c.amountCents })) : (i.lines ?? []);
  const t = invoiceTotals(i);
  const finalize = () => run('Finalize invoice', finalizeInvoice, {
    invoiceId: id,
    snapshot: {
      businessName: business.data?.displayName ?? 'Southern Crown Equestrian', city: business.data?.city ?? '', phone: business.data?.phone ?? '', email: business.data?.email ?? '', headerLines: businessHeaderLines(business.data ?? {}),
      paymentInstructions: invoicing.data?.paymentInstructions ?? '', acceptedMethods: (invoicing.data?.paymentMethods ?? []).filter((m) => m.enabled).map((m) => m.name), footer: invoicing.data?.footer ?? '',
      billTo: accounts.byId[i.accountId]?.billingContact?.name ?? accounts.byId[i.accountId]?.name ?? '',
    },
  });
  const makePdf = async (how: 'share' | 'download') => {
    setPdfBusy(true);
    try {
      const snap = (i.status === 'finalized' ? i.snapshot ?? {} : {}) as Record<string, unknown>;
      const live: Record<string, unknown> = business.data ?? {};
      const str = (k: string) => String(snap[k] ?? live[k] ?? '');
      const acct = accounts.byId[i.accountId];
      const doc: PdfDoc = {
        kind: 'Invoice', title: i.number ? `Invoice ${i.number}` : 'Draft invoice', watermark: i.status === 'draft' ? 'DRAFT' : undefined,
        business: { name: String(snap.businessName ?? live.displayName ?? 'Southern Crown Equestrian'), lines: Array.isArray(snap.headerLines) ? (snap.headerLines as string[]) : i.status === 'finalized' ? [str('city'), str('phone'), str('email')] : businessHeaderLines(live) },
        billTo: [String(snap.billTo ?? acct?.billingContact?.name ?? acct?.name ?? '')],
        meta: [['Issued', pdfDate(i.issueDate)], ['Due', pdfDate(i.dueDate)], ...(i.servicePeriod ? [['Service', `${pdfDate(i.servicePeriod.from)} – ${pdfDate(i.servicePeriod.to)}`] as [string, string]] : [])],
        rows: lines.map((l) => ({ date: l.date, description: l.description, amountCents: l.amountCents })),
        totals: i.status === 'finalized'
          ? [['Total', i.totalCents], ['Paid', t.paid], ...(t.credited ? [['Credits applied', t.credited] as [string, number]] : []), ['Balance due', t.outstanding, true]]
          : [['Total', i.totalCents, true]],
        notes: [
          i.status === 'finalized' ? `Payments and balance as of ${pdfDate(today)}.` : '',
          snap.remainingLessonCredits != null ? `Remaining Lesson Credits: ${String(snap.remainingLessonCredits)} as of ${pdfDate(String(snap.creditsAsOf))}` : '',
          String(snap.paymentInstructions ?? invoicing.data?.paymentInstructions ?? ''),
          (() => { const m = (snap.acceptedMethods as string[] | undefined) ?? (invoicing.data?.paymentMethods ?? []).filter((x) => x.enabled).map((x) => x.name); return m.length ? `Accepted: ${m.join(', ')}` : ''; })(),
          String(snap.footer ?? invoicing.data?.footer ?? ''),
        ],
      };
      const blob = await renderPdf(doc);
      const name = `${i.number ?? 'draft-invoice'}.pdf`;
      if (how === 'share') await shareOrDownload(blob, name, doc.title); else download(blob, name);
    } finally { setPdfBusy(false); }
  };
  const step = i.status === 'draft' ? 1 : st === 'paid' ? 4 : 3;
  return (
    <Page title={i.number ? `Invoice ${i.number}` : 'Draft invoice'} back="/finances">
      {i.status !== 'void' && <ol className="steps" aria-label="Invoice steps">
        {['Review', 'Finalize', 'Share', 'Paid'].map((n, k) => <li key={n} className={k + 1 < step || (k + 1 === 4 && step === 4) ? 'done' : k + 1 === step ? 'now' : ''}><span>{k + 1 < step || (step === 4 && k === 3) ? '✓' : k + 1}</span>{n}</li>)}
      </ol>}
      {i.status === 'draft' && <p className="notice small">Check the lines below. <strong>Finalize</strong> gives the invoice its number and locks it; then share it with the client. Nothing is sent automatically.</p>}
      <Card>
        <p style={{ marginTop: 0 }}><strong>{accounts.byId[i.accountId]?.name}</strong> <Badge tone={tone(st)}>{STATUS_LABEL[st] ?? st}</Badge></p>
        <p className="muted small">Dated {formatDay(i.issueDate, 'long')} · Due {formatDay(i.dueDate, 'long')}{st === 'unpaid' || st === 'partial' || st === 'overdue' ? ` (${dueWords(i, today)})` : ''}{i.servicePeriod ? ` · For ${formatPeriod(i.servicePeriod.from, i.servicePeriod.to)}` : ''}</p>
        <ul className="list">{lines.map((l) => <li key={l.chargeId}><div className="grow"><div className="title">{l.description}</div><div className="sub">{formatDay(l.date)}</div></div><M c={l.amountCents} /></li>)}</ul>
        <dl className="effects" style={{ marginTop: 10 }}>
          <dt>Total</dt><dd className="num">{formatCents(i.totalCents)}</dd>
          {i.status === 'finalized' && <><dt>Paid</dt><dd className="num">{formatCents(t.paid)}</dd>{t.credited > 0 && <><dt>Credits applied</dt><dd className="num">{formatCents(t.credited)}</dd></>}<dt><strong>Balance</strong></dt><dd className="num"><strong>{formatCents(t.outstanding)}</strong></dd></>}
        </dl>
        {i.status === 'finalized' && i.snapshot?.remainingLessonCredits != null && <p className="small muted">Remaining Lesson Credits: {String(i.snapshot.remainingLessonCredits)} as of {prettyDate(String(i.snapshot.creditsAsOf), { month: 'long', day: 'numeric', year: 'numeric' })}</p>}
      </Card>
      <div className="actions">
        {i.status === 'draft' && <button className="btn btn-primary" onClick={async () => { if (await finalize()) toast('Invoice finalized. Share it when you are ready.'); }}>Finalize invoice</button>}
        {i.status === 'draft' && <button className="btn btn-quiet" onClick={async () => { if (await run('Discard draft', discardDraftInvoice, { invoiceId: id })) nav('/finances'); }}>Discard draft</button>}
        {i.status === 'finalized' && st !== 'paid' && <Link className="btn btn-primary" to={`/clients/${i.accountId}?action=payment`}>Record a payment</Link>}
        {i.status === 'finalized' && i.paidCents === 0 && i.creditedCents === 0 && <button className="btn btn-danger" onClick={() => { const r = prompt('Why void this invoice? Its charges return to "not invoiced" and the number is not reused.'); if (r?.trim()) void run('Void invoice', voidInvoice, { invoiceId: id, reason: r }); }}>Void</button>}
      </div>
      {i.status !== 'void' && (
        <Card title={i.status === 'draft' ? 'Preview' : 'Share with the client'}>
          <div className="actions" style={{ marginTop: 0 }}>
            {i.status !== 'draft' && <button className="btn btn-secondary" disabled={pdfBusy} onClick={() => makePdf('share')}>Share PDF</button>}
            <button className="btn btn-quiet" disabled={pdfBusy} onClick={() => makePdf('download')}>{i.status === 'draft' ? 'Preview PDF' : 'Download PDF'}</button>
          </div>
          <p className="hint">{i.status === 'draft' ? 'The preview is marked DRAFT. Finalize the invoice before sending it.' : 'Share opens your phone\u2019s share sheet (text, email, Drive). Nothing is sent by the app itself.'}</p>
        </Card>
      )}
    </Page>
  );
}

export function ExpenseForm() {
  const nav = useNavigate();
  const { run } = useCommand();
  const settings = useDocData<{ paymentMethods?: { id: string; name: string; enabled: boolean }[] }>('settings/invoicing');
  const methods = (settings.data?.paymentMethods ?? []).filter((m) => m.enabled);
  const [f, setF] = useState({ datePaid: todayInBusinessTz(), vendor: '', categoryId: 'feed', amount: '', method: '', description: '', reimbursable: false });
  return (
    <Page title="Expense" back="/finances">
      <form onSubmit={async (e) => { e.preventDefault(); if (await run('Record expense', recordExpense, { datePaid: f.datePaid, vendor: f.vendor, categoryId: f.categoryId, amountCents: parseDollars(f.amount), method: f.method || methods[0]?.id || 'cash', description: f.description, reimbursable: f.reimbursable })) nav('/finances'); }}>
        <Card>
          <p className="hint" style={{ marginTop: 0 }}>Record an expense when it is actually paid.</p>
          <div className="row2"><Field label="Amount paid" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required placeholder="0.00" /><Field label="Date paid" type="date" value={f.datePaid} onChange={(e) => setF({ ...f, datePaid: e.target.value })} required /></div>
          <Field label="Paid to" value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} required maxLength={100} />
          <div className="row2"><Select label="Category" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} options={EXPENSE_CATEGORIES.map(([k, n]) => ({ value: k, label: n }))} /><Select label="Method" value={f.method || methods[0]?.id || ''} onChange={(e) => setF({ ...f, method: e.target.value })} options={methods.map((m) => ({ value: m.id, label: m.name }))} /></div>
          <TextArea label="Description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={500} />
          <label className="check"><input type="checkbox" checked={f.reimbursable} onChange={(e) => setF({ ...f, reimbursable: e.target.checked })} />A client will reimburse this</label>
        </Card>
        <button className="btn btn-primary btn-block">Preview</button>
      </form>
    </Page>
  );
}
