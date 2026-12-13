import { businessHeaderLines } from '../lib/business';
import { useState } from 'react';
import { where } from 'firebase/firestore';
import { accountStatement, formatCents, todayInBusinessTz, type Charge, type CreditMemo, type Invoice, type Payment } from '@sce/domain';
import { useCol, useDocData, type Row } from '../lib/data';
import { download, pdfDate, renderPdf, shareOrDownload, type PdfDoc } from '../lib/pdf';
import type { Account, Summary } from '../lib/lookups';
import { FormSheet } from '../ui/FormSheet';
import { Field } from '../ui/kit';

/** Statement by date range (§19): preview on screen, then share or download a branded PDF. */
export function StatementSheet({ accountId, account, summary, charges, payments, invoices, onClose }: {
  accountId: string; account: Account; summary: Summary; charges: Row<Charge>[]; payments: Row<Payment>[]; invoices: Row<Invoice>[]; onClose: () => void;
}) {
  const today = todayInBusinessTz();
  const memos = useCol<CreditMemo>('creditMemos', [where('accountId', '==', accountId)], accountId);
  const business = useDocData<Record<string, unknown>>('settings/businessProfile');
  const invoicing = useDocData<{ paymentInstructions?: string; footer?: string }>('settings/invoicing');
  const [range, setRange] = useState({ from: `${today.slice(0, 4)}-01-01`, to: today });
  const [busy, setBusy] = useState(false);
  const valid = range.from <= range.to;
  const st = valid ? accountStatement(accountId, range.from, range.to, { charges, payments, memos: memos.data }) : null;
  const unpaid = invoices.filter((i) => i.status === 'finalized' && i.totalCents - i.paidCents - i.creditedCents > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const make = async (how: 'share' | 'download') => {
    if (!st) return;
    setBusy(true);
    try {
      const b: Record<string, unknown> = business.data ?? {};
      const credits = summary.lessonCredits ?? 0;
      const doc: PdfDoc = {
        kind: 'Statement', title: 'Statement',
        business: { name: String(b.displayName ?? 'Southern Crown Equestrian'), lines: businessHeaderLines(b) },
        billTo: [account.billingContact?.name || account.name],
        meta: [['From', pdfDate(st.from)], ['To', pdfDate(st.to)], ['Prepared', pdfDate(today)]],
        rows: [{ description: 'Opening balance', amountCents: st.openingCents, bold: true }, ...st.entries.map((e) => ({ date: e.date, description: e.description, amountCents: e.amountCents, note: `Balance ${formatCents(e.balanceCents)}` }))],
        totals: [['Opening balance', st.openingCents], ['Charges', st.chargesCents], ['Payments received', st.paymentsCents], ...(st.creditsCents ? [['Credits', st.creditsCents] as [string, number]] : []), ...(st.refundsCents ? [['Refunds', st.refundsCents] as [string, number]] : []), [st.closingCents < 0 ? 'Closing balance (in credit)' : 'Closing balance', st.closingCents, true]],
        notes: [
          unpaid.length ? `Unpaid invoices: ${unpaid.map((i) => `${i.number} (${formatCents(i.totalCents - i.paidCents - i.creditedCents)}, due ${pdfDate(i.dueDate)})`).join('; ')}.` : '',
          `Lesson credits remaining: ${credits}${(summary.boardCreditCents ?? 0) > 0 ? `. Horse-use credit: ${formatCents(summary.boardCreditCents ?? 0)} (applies to board only)` : ''}. Credits are not money and are shown separately from the balance.`,
          'Negative amounts are payments or credits. A negative balance means the account is in credit.',
          'This statement lists every charge, including any not yet on an invoice, so its closing balance can be higher than the unpaid invoices.',
          String(invoicing.data?.paymentInstructions ?? ''),
          String(invoicing.data?.footer ?? ''),
        ],
      };
      const blob = await renderPdf(doc);
      const name = `statement-${account.name.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-${st.to}.pdf`;
      if (how === 'share') await shareOrDownload(blob, name, `Statement for ${account.name}`); else download(blob, name);
    } finally { setBusy(false); }
  };

  return (
    <FormSheet title="Statement" onClose={onClose} onSubmit={() => make('share')} submitLabel={busy ? 'Preparing…' : 'Share PDF'}>
      <div className="row2">
        <Field label="From" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
        <Field label="To" type="date" value={range.to} max={today} onChange={(e) => setRange({ ...range, to: e.target.value })} />
      </div>
      {st ? (
        <dl className="kv" aria-label="Statement summary">
          <dt>Opening balance</dt><dd>{formatCents(st.openingCents)}</dd>
          <dt>Charges ({st.entries.filter((e) => e.kind === 'charge').length})</dt><dd>{formatCents(st.chargesCents)}</dd>
          <dt>Payments received</dt><dd>{formatCents(st.paymentsCents)}</dd>
          {st.creditsCents !== 0 && <><dt>Credits</dt><dd>{formatCents(st.creditsCents)}</dd></>}
          {st.refundsCents !== 0 && <><dt>Refunds</dt><dd>{formatCents(st.refundsCents)}</dd></>}
          <dt><strong>Closing balance</strong></dt><dd>{formatCents(st.closingCents)}</dd>
        </dl>
      ) : <p className="error">The start date must be before the end date.</p>}
      <button type="button" className="btn btn-quiet btn-block" style={{ marginTop: 10 }} disabled={busy || !st} onClick={() => make('download')}>Download PDF</button>
    </FormSheet>
  );
}
