import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { where } from 'firebase/firestore';
import {
  createDraftInvoice, discardDraftInvoice, editDraftInvoice, addChargeToDraft, changeDraftLine, markInvoiceSent, recordPayment, changeableOnDraft, EXPENSE_CATEGORIES, finalizeInvoice, formatCents, invoiceStatus, invoiceTotals, parseDollars,
  recordExpense, moneyPosition, todayInBusinessTz, voidInvoice, formatDay, formatPeriod, type Charge, type Invoice,
} from '@sce/domain';
import { useCol, useDocData } from '../lib/data';
import { download, pdfDate, renderPdf, shareOrDownload, type PdfDoc } from '../lib/pdf';
import { businessHeaderLines } from '../lib/business';
import { useCommand } from '../lib/commands';
import { useAccounts } from '../lib/lookups';
import { Badge, Card, Empty, Field, Money as M, Page, prettyDate, Segmented, Select, TextArea } from '../ui/kit';
import { FormSheet } from '../ui/FormSheet';
import { toast } from '../ui/toast';

const tone = (s: string) => (s === 'paid' ? 'good' : s === 'overdue' ? 'bad' : s === 'draft' || s === 'void' || s === 'notSent' ? 'neutral' : 'warn') as 'good' | 'bad' | 'neutral' | 'warn';
export const STATUS_LABEL: Record<string, string> = { draft: 'Draft', unpaid: 'Unpaid', partial: 'Partly paid', overdue: 'Overdue', paid: 'Paid', void: 'Voided', notSent: 'Finalized, not sent', sent: 'Sent' };
/** R2-10: a finalized invoice nobody has paid yet is either still with Esther or with the client. */
export const shownStatus = (i: Invoice, st: string): string => (st === 'unpaid' ? (i.sentOn ? 'sent' : 'notSent') : st);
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
      {tab === 'unbilled' ? (groups.length === 0 ? <Card><Empty>{drafts.length ? `Every charge is on an invoice. ${drafts.length} draft invoice${drafts.length === 1 ? ' is' : 's are'} waiting to be finalized.` : 'Every charge is on an invoice.'}</Empty>{drafts.length > 0 && <button className="btn btn-quiet btn-block" onClick={() => { setTab('invoices'); setFilter('attention'); }}>Show drafts</button>}</Card> : groups.map(([acc, cs]) => {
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
                return <li key={i.id}><button className="rowlink linkish-row" onClick={() => nav(`/finances/invoice/${i.id}`)}><span className="grow"><span className="title">{accounts.byId[i.accountId]?.name ?? 'Client'}</span><br /><span className="sub">{i.number ?? 'Draft, not finalized'} · {formatDay(i.issueDate, 'short')}{s0 === 'unpaid' || s0 === 'partial' || s0 === 'overdue' ? ` · ${dueWords(i, today)}` : ''}{i.sentOn && s0 !== 'paid' ? ` · sent ${formatDay(i.sentOn, 'short')}` : ''}</span></span>
                  <span className="inv-right"><M c={s0 === 'partial' || s0 === 'overdue' ? owed(i) : i.totalCents} /><Badge tone={tone(shownStatus(i, s0))}>{STATUS_LABEL[shownStatus(i, s0)] ?? s0}</Badge></span></button></li>;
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
  const accountId = inv.data?.accountId ?? '';
  const isDraft = inv.data?.status === 'draft';
  const waiting = useCol<Charge>(accountId && isDraft ? 'charges' : null, [where('accountId', '==', accountId), where('status', '==', 'open')], `open-${accountId}-${isDraft}`);
  const { run } = useCommand();
  const [pdfBusy, setPdfBusy] = useState(false);
  const [sheet, setSheet] = useState<null | 'add' | 'paid' | 'sent' | { change: Charge & { id: string } }>(null);
  if (!inv.data) return <Page title="Invoice" back="/finances"><Empty>{inv.loading ? 'Loading…' : 'Not found.'}</Empty></Page>;
  const i = inv.data;
  const st = invoiceStatus(i, today);
  const lines = i.status === 'draft' ? draftCharges.data.filter((c) => c.status === 'invoiced').map((c) => ({ chargeId: c.id, date: c.date, description: c.description, amountCents: c.amountCents, charge: c })) : (i.lines ?? []).map((l) => ({ ...l, charge: null }));
  const shown = shownStatus(i, st);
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
        <p style={{ marginTop: 0 }}><strong>{accounts.byId[i.accountId]?.name}</strong> <Badge tone={tone(shown)}>{STATUS_LABEL[shown] ?? st}</Badge></p>
        <p className="muted small">Dated {formatDay(i.issueDate, 'long')} · Due {formatDay(i.dueDate, 'long')}{st === 'unpaid' || st === 'partial' || st === 'overdue' ? ` (${dueWords(i, today)})` : ''}{i.servicePeriod ? ` · For ${formatPeriod(i.servicePeriod.from, i.servicePeriod.to)}` : ''}</p>
        <ul className="list">{lines.map((l) => <li key={l.chargeId}><div className="grow"><div className="title">{l.description}</div><div className="sub">{formatDay(l.date)}</div>
          {l.charge && <div className="line-actions">
            {changeableOnDraft(l.charge.sourceType) && <button type="button" className="linkish" onClick={() => setSheet({ change: l.charge! })} aria-label={`Change amount of ${l.description}`}>Change amount</button>}
            <button type="button" className="linkish" aria-label={`Take ${l.description} off this invoice`} onClick={async () => { if (await run('Take off this invoice', editDraftInvoice, { invoiceId: id, remove: [l.chargeId] })) toast(`${l.description} is back in Ready to invoice. The client still owes it.`); }}>Take off invoice</button>
          </div>}
          </div><M c={l.amountCents} /></li>)}</ul>
        {i.status === 'draft' && <div className="actions" style={{ marginTop: 6 }}><button type="button" className="btn btn-quiet btn-sm" onClick={() => setSheet('add')}>+ Add a charge</button></div>}
        {i.status === 'draft' && waiting.data.length > 0 && <div className="waiting">
          <p className="small muted" style={{ margin: '10px 0 4px' }}>Also waiting to be invoiced for this client</p>
          <ul className="list">{waiting.data.map((c) => <li key={c.id}><div className="grow"><div className="title">{c.description}</div><div className="sub">{formatDay(c.date)}</div></div><M c={c.amountCents} />
            <button type="button" className="btn btn-quiet btn-sm" aria-label={`Add ${c.description} to this invoice`} onClick={() => run('Add to this invoice', editDraftInvoice, { invoiceId: id, add: [c.id] })}>Add</button></li>)}</ul>
        </div>}
        <dl className="effects" style={{ marginTop: 10 }}>
          <dt>Total</dt><dd className="num">{formatCents(i.totalCents)}</dd>
          {i.status === 'finalized' && <><dt>Paid</dt><dd className="num">{formatCents(t.paid)}</dd>{t.credited > 0 && <><dt>Credits applied</dt><dd className="num">{formatCents(t.credited)}</dd></>}<dt><strong>Balance</strong></dt><dd className="num"><strong>{formatCents(t.outstanding)}</strong></dd></>}
        </dl>
        {i.status === 'finalized' && i.snapshot?.remainingLessonCredits != null && <p className="small muted">Remaining Lesson Credits: {String(i.snapshot.remainingLessonCredits)} as of {prettyDate(String(i.snapshot.creditsAsOf), { month: 'long', day: 'numeric', year: 'numeric' })}</p>}
      </Card>
      <div className="actions">
        {i.status === 'draft' && <button className="btn btn-primary" onClick={async () => { if (await finalize()) toast('Invoice finalized. Share it when you are ready.'); }}>Finalize invoice</button>}
        {i.status === 'draft' && <button className="btn btn-quiet" onClick={async () => { if (await run('Discard draft', discardDraftInvoice, { invoiceId: id })) nav('/finances'); }}>Discard draft</button>}
        {i.status === 'finalized' && st !== 'paid' && <button className="btn btn-primary" onClick={() => setSheet('paid')}>Paid in full · {formatCents(t.outstanding)}</button>}
        {i.status === 'finalized' && st !== 'paid' && <Link className="btn btn-quiet" to={`/clients/${i.accountId}?action=payment`}>Record a partial payment</Link>}
        {i.status === 'finalized' && i.paidCents === 0 && i.creditedCents === 0 && <button className="btn btn-danger" onClick={() => { const r = prompt('Why void this invoice? Its charges return to "not invoiced" and the number is not reused.'); if (r?.trim()) void run('Void invoice', voidInvoice, { invoiceId: id, reason: r }); }}>Void</button>}
      </div>
      {i.status !== 'void' && (
        <Card title={i.status === 'draft' ? 'Preview' : 'Share with the client'}>
          <div className="actions" style={{ marginTop: 0 }}>
            {i.status !== 'draft' && <button className="btn btn-secondary" disabled={pdfBusy} onClick={() => makePdf('share')}>Share PDF</button>}
            <button className="btn btn-quiet" disabled={pdfBusy} onClick={() => makePdf('download')}>{i.status === 'draft' ? 'Preview PDF' : 'Download PDF'}</button>
          </div>
          <p className="hint">{i.status === 'draft' ? 'The preview is marked DRAFT. Finalize the invoice before sending it.' : 'Share opens your phone\u2019s share sheet (text, email, Drive). Nothing is sent by the app itself.'}</p>
          {i.status === 'finalized' && (i.sentOn
            ? <p className="small" data-testid="sent-on">Sent to the client on {formatDay(i.sentOn, 'long')}. <button type="button" className="linkish" onClick={() => run('Mark as not sent', markInvoiceSent, { invoiceId: id, day: null })}>Undo</button></p>
            : <><p className="small muted" data-testid="sent-on">Not marked as sent. Sharing or downloading the PDF does not mark it.</p><button type="button" className="btn btn-secondary" onClick={() => setSheet('sent')}>Mark as sent</button></>)}
        </Card>
      )}
      {sheet === 'add' && <AddDraftChargeSheet invoiceId={id} today={today} onClose={() => setSheet(null)} />}
      {sheet === 'paid' && <PaidInFullSheet invoice={{ ...i, id }} balance={t.outstanding} today={today} onClose={() => setSheet(null)} />}
      {sheet === 'sent' && <MarkSentSheet invoice={{ ...i, id }} today={today} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && <ChangeLineSheet invoiceId={id} charge={sheet.change} onClose={() => setSheet(null)} />}
    </Page>
  );
}

function AddDraftChargeSheet({ invoiceId, today, onClose }: { invoiceId: string; today: string; onClose: () => void }) {
  const { run } = useCommand();
  const [f, setF] = useState({ description: '', amount: '', qty: '1', day: today });
  return (
    <FormSheet title="Add a charge" onClose={onClose} onSubmit={async () => {
      let unit = 0; try { unit = parseDollars(f.amount); } catch { toast('Enter an amount'); return; }
      if (await run('Add a charge', addChargeToDraft, { invoiceId, description: f.description, category: 'other', qty: Math.max(1, Math.round(Number(f.qty) || 1)), unitCents: unit, day: f.day })) onClose();
    }}>
      <Field label="What is it for?" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required maxLength={120} placeholder="Fly spray" />
      <div className="row2"><Field label="Price" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required placeholder="0.00" /><Field label="How many" inputMode="numeric" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} required /></div>
      <Field label="Date" type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} required />
      <p className="hint">This adds to what the client owes. If you take it off the invoice later, it waits in Ready to invoice.</p>
    </FormSheet>
  );
}

function ChangeLineSheet({ invoiceId, charge, onClose }: { invoiceId: string; charge: Charge & { id: string }; onClose: () => void }) {
  const { run } = useCommand();
  const [amount, setAmount] = useState((charge.amountCents / 100).toFixed(2));
  const [reason, setReason] = useState('');
  return (
    <FormSheet title={`Change ${charge.description}`} onClose={onClose} onSubmit={async () => {
      let cents = 0; try { cents = parseDollars(amount); } catch { toast('Enter an amount'); return; }
      if (await run('Change amount', changeDraftLine, { invoiceId, chargeId: charge.id, newAmountCents: cents, reason })) onClose();
    }}>
      <Field label="New amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      <Field label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={120} placeholder="Front shoes reset" />
      <p className="hint">The original amount stays in the history; the corrected line replaces it on this draft.</p>
    </FormSheet>
  );
}

function PaidInFullSheet({ invoice, balance, today, onClose }: { invoice: Invoice & { id: string }; balance: number; today: string; onClose: () => void }) {
  const { run } = useCommand();
  const settings = useDocData<{ paymentMethods?: { id: string; name: string; enabled: boolean }[] }>('settings/invoicing');
  const methods = (settings.data?.paymentMethods ?? []).filter((m) => m.enabled);
  const [method, setMethod] = useState('');
  const [day, setDay] = useState(today);
  const [reference, setRef] = useState('');
  return (
    <FormSheet title={`Paid in full · ${formatCents(balance)}`} onClose={onClose} onSubmit={async () => {
      if (await run('Record payment', recordPayment, { accountId: invoice.accountId, day, amountCents: balance, method: method || methods[0]?.id || 'cash', reference, allocations: [{ invoiceId: invoice.id, amountCents: balance }] })) { toast(`${invoice.number} paid in full`); onClose(); }
    }}>
      <p style={{ marginTop: 0 }}>Records a payment of exactly <strong className="num">{formatCents(balance)}</strong>, the balance of {invoice.number}.</p>
      <div className="row2"><Select label="Method" value={method || methods[0]?.id || ''} onChange={(e) => setMethod(e.target.value)} options={methods.map((m) => ({ value: m.id, label: m.name }))} /><Field label="Date received" type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} required /></div>
      <Field label="Reference (optional)" value={reference} onChange={(e) => setRef(e.target.value)} placeholder="Check #" maxLength={60} />
    </FormSheet>
  );
}

function MarkSentSheet({ invoice, today, onClose }: { invoice: Invoice & { id: string }; today: string; onClose: () => void }) {
  const { run } = useCommand();
  const [day, setDay] = useState(today);
  return (
    <FormSheet title={`Mark ${invoice.number} as sent`} submitLabel="Continue" onClose={onClose} onSubmit={async () => {
      if (await run('Mark as sent', markInvoiceSent, { invoiceId: invoice.id, day })) { toast(`${invoice.number} marked as sent`); onClose(); }
    }}>
      <Field label="Sent on" type="date" value={day} min={invoice.issueDate} max={today} onChange={(e) => setDay(e.target.value)} required />
      <p className="hint">Only records the date. The app does not send anything.</p>
    </FormSheet>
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
