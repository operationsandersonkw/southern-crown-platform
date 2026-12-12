import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { where } from 'firebase/firestore';
import {
  createDraftInvoice, discardDraftInvoice, EXPENSE_CATEGORIES, finalizeInvoice, formatCents, invoiceStatus, invoiceTotals, parseDollars,
  recordExpense, todayInBusinessTz, voidInvoice, type Charge, type Invoice,
} from '@sce/domain';
import { useCol, useDocData } from '../lib/data';
import { download, pdfDate, renderPdf, shareOrDownload, type PdfDoc } from '../lib/pdf';
import { useCommand } from '../lib/commands';
import { useAccounts } from '../lib/lookups';
import { Badge, Card, Empty, Field, Money as M, Page, prettyDate, Segmented, Select, TextArea } from '../ui/kit';

const tone = (s: string) => (s === 'paid' ? 'good' : s === 'overdue' ? 'bad' : s === 'draft' || s === 'void' ? 'neutral' : 'warn') as 'good' | 'bad' | 'neutral' | 'warn';

export function Money() {
  const today = todayInBusinessTz();
  const [params] = useSearchParams();
  const focus = params.get('account');
  const [tab, setTab] = useState<'unbilled' | 'invoices'>(focus ? 'unbilled' : 'invoices');
  const accounts = useAccounts();
  const open = useCol<Charge>('charges', [where('status', '==', 'open')], 'open');
  const invoices = useCol<Invoice>('invoices');
  const { run } = useCommand();
  const nav = useNavigate();
  const byAccount = new Map<string, (Charge & { id: string })[]>();
  for (const c of open.data) byAccount.set(c.accountId, [...(byAccount.get(c.accountId) ?? []), c]);
  const groups = [...byAccount.entries()].sort((a, b) => (a[0] === focus ? -1 : b[0] === focus ? 1 : (accounts.byId[a[0]]?.name ?? '').localeCompare(accounts.byId[b[0]]?.name ?? '')));
  const list = invoices.data.filter((i) => i.status !== 'void').sort((a, b) => (a.status === 'draft' ? -1 : b.status === 'draft' ? 1 : b.issueDate.localeCompare(a.issueDate)));

  const invoiceFor = async (accountId: string, ids: string[]) => {
    const ok = await run('Create draft invoice', createDraftInvoice, { accountId, chargeIds: ids, issueDate: today });
    if (ok) setTab('invoices');
  };

  return (
    <Page title="Money" action={<Link className="btn btn-quiet btn-sm" to="/money/expense">+ Expense</Link>}>
      <div style={{ marginBottom: 12 }}><Segmented label="Show" value={tab} onChange={setTab} options={[{ value: 'invoices', label: 'Invoices' }, { value: 'unbilled', label: `Not invoiced (${open.data.length})` }]} /></div>
      {tab === 'unbilled' ? (groups.length === 0 ? <Card><Empty>Every charge is on an invoice.</Empty></Card> : groups.map(([acc, cs]) => (
        <Card key={acc} title={accounts.byId[acc]?.name ?? 'Client'} action={<button className="btn btn-primary btn-sm" onClick={() => invoiceFor(acc, cs.sort((a, b) => a.date.localeCompare(b.date)).map((c) => c.id))}>Invoice all</button>}>
          <ul className="list">{cs.map((c) => <li key={c.id}><div className="grow"><div className="title">{c.description}</div><div className="sub">{prettyDate(c.date)}</div></div><M c={c.amountCents} /></li>)}</ul>
        </Card>
      ))) : (
        <Card>
          {list.length === 0 ? <Empty>No invoices yet.</Empty> : (
            <ul className="list">{list.map((i) => {
              const st = invoiceStatus(i, today);
              return <li key={i.id}><button className="rowlink" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer' }} onClick={() => nav(`/money/invoice/${i.id}`)}><span className="grow"><span className="title">{i.number ?? 'Draft'} · {accounts.byId[i.accountId]?.name}</span><br /><span className="sub">{prettyDate(i.issueDate)} · due {prettyDate(i.dueDate)}{st === 'partial' || st === 'overdue' ? ` · ${formatCents(i.totalCents - i.paidCents - i.creditedCents)} outstanding` : ''}</span></span><Badge tone={tone(st)}>{st}</Badge>&nbsp;<M c={i.totalCents} /></button></li>;
            })}</ul>
          )}
        </Card>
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
  if (!inv.data) return <Page title="Invoice" back="/money"><Empty>{inv.loading ? 'Loading…' : 'Not found.'}</Empty></Page>;
  const i = inv.data;
  const st = invoiceStatus(i, today);
  const lines = i.status === 'draft' ? draftCharges.data.filter((c) => c.status === 'invoiced').map((c) => ({ chargeId: c.id, date: c.date, description: c.description, amountCents: c.amountCents })) : (i.lines ?? []);
  const t = invoiceTotals(i);
  const finalize = () => run('Finalize invoice', finalizeInvoice, {
    invoiceId: id,
    snapshot: {
      businessName: business.data?.displayName ?? 'Southern Crown Equestrian', city: business.data?.city ?? '', phone: business.data?.phone ?? '', email: business.data?.email ?? '',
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
        business: { name: String(snap.businessName ?? live.displayName ?? 'Southern Crown Equestrian'), lines: [str('city'), str('phone'), str('email')] },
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
  return (
    <Page title={i.number ?? 'Draft invoice'} back="/money">
      <Card>
        <p style={{ marginTop: 0 }}><strong>{accounts.byId[i.accountId]?.name}</strong> <Badge tone={tone(st)}>{st}</Badge></p>
        <p className="muted small">Issued {prettyDate(i.issueDate)} · Due {prettyDate(i.dueDate)}</p>
        <ul className="list">{lines.map((l) => <li key={l.chargeId}><div className="grow"><div className="title">{l.description}</div><div className="sub">{prettyDate(l.date)}</div></div><M c={l.amountCents} /></li>)}</ul>
        <dl className="effects" style={{ marginTop: 10 }}>
          <dt>Total</dt><dd className="num">{formatCents(i.totalCents)}</dd>
          {i.status === 'finalized' && <><dt>Paid</dt><dd className="num">{formatCents(t.paid)}</dd>{t.credited > 0 && <><dt>Credits applied</dt><dd className="num">{formatCents(t.credited)}</dd></>}<dt><strong>Balance</strong></dt><dd className="num"><strong>{formatCents(t.outstanding)}</strong></dd></>}
        </dl>
        {i.status === 'finalized' && i.snapshot?.remainingLessonCredits != null && <p className="small muted">Remaining Lesson Credits: {String(i.snapshot.remainingLessonCredits)} as of {prettyDate(String(i.snapshot.creditsAsOf), { month: 'long', day: 'numeric', year: 'numeric' })}</p>}
      </Card>
      <div className="actions">
        {i.status === 'draft' && <button className="btn btn-primary" onClick={finalize}>Finalize</button>}
        {i.status === 'draft' && <button className="btn btn-quiet" onClick={async () => { if (await run('Discard draft', discardDraftInvoice, { invoiceId: id })) nav('/money'); }}>Discard draft</button>}
        {i.status === 'finalized' && <Link className="btn btn-primary" to={`/clients/${i.accountId}?action=payment`}>Record payment</Link>}
        {i.status === 'finalized' && i.paidCents === 0 && i.creditedCents === 0 && <button className="btn btn-danger" onClick={() => { const r = prompt('Why void this invoice? Its charges return to "not invoiced" and the number is not reused.'); if (r?.trim()) void run('Void invoice', voidInvoice, { invoiceId: id, reason: r }); }}>Void</button>}
      </div>
      {i.status !== 'void' && (
        <Card title="Send or save">
          <div className="actions" style={{ marginTop: 0 }}>
            <button className="btn btn-secondary" disabled={pdfBusy} onClick={() => makePdf('share')}>Share PDF</button>
            <button className="btn btn-quiet" disabled={pdfBusy} onClick={() => makePdf('download')}>Download PDF</button>
          </div>
          <p className="hint">{i.status === 'draft' ? 'A draft PDF is marked DRAFT. Finalize before sending.' : 'Share opens your phone\u2019s share sheet (text, email, Drive). Nothing is sent by the app itself.'}</p>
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
    <Page title="Expense" back="/money">
      <form onSubmit={async (e) => { e.preventDefault(); if (await run('Record expense', recordExpense, { datePaid: f.datePaid, vendor: f.vendor, categoryId: f.categoryId, amountCents: parseDollars(f.amount), method: f.method || methods[0]?.id || 'cash', description: f.description, reimbursable: f.reimbursable })) nav('/money'); }}>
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
