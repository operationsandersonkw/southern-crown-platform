/** Shared amount correction for billed lines (board, care): never edits a finalized invoice. */
import { Doc, EngineError, PlanBuilder } from '../plan';
import type { Charge, CreditMemo, Invoice } from '../types';
import { Ctx, issueMemoToInvoice, neutralizeCharge, nextRevisionId, P, postCharge } from './common';
import { attachCharges } from './invoices';

/**
 * Correct a charge line to a new amount. Returns the line's base id and the id of the
 * charge that now carries the line (a new revision while unfinalized, otherwise unchanged).
 *  - not yet on a finalized invoice: remove it and post revision r(n+1) with the new amount
 *    (re-attached to the same draft, if it was on one)
 *  - on a finalized invoice: the invoice is untouched; the difference posts as a
 *    supplemental charge (increase) or a credit memo applied to that invoice (decrease)
 * The effective amount counts every live revision minus correction memos, so repeated
 * corrections always work from the current amount.
 */
export async function correctChargeAmount(b: PlanBuilder, ctx: Ctx, ch: Doc<Charge>, newAmountCents: number, reason: string, adjustmentLabel: string): Promise<{ base: string; currentId: string }> {
  const c = ch.data;
  if (c.status === 'void') throw new EngineError('void', 'This charge was already removed');
  const base = ch.id.replace(/_r\d+$/, '');
  const revisions = (await b.query<Charge>('charges', [['sourceId', '==', c.sourceId], ['date', '==', c.date]]))
    .filter((x) => x.id.replace(/_r\d+$/, '') === base && x.data.status !== 'void');
  const memos = await b.query<CreditMemo>('creditMemos', [['chargeBase', '==', base]]);
  const effective = revisions.reduce((t, x) => t + x.data.amountCents, 0) - memos.reduce((t, m) => t + m.data.amountCents, 0);
  const diff = newAmountCents - effective;
  if (diff === 0) throw new EngineError('no-change', 'The amount is unchanged');
  b.line({ label: `Current amount ${(effective / 100).toFixed(2)} → ${(newAmountCents / 100).toFixed(2)}`, kind: 'info' });
  const inv = c.invoiceId ? await b.get<Invoice>(P.invoice(c.invoiceId)) : null;
  const finalized = inv?.data.status === 'finalized';
  if (!finalized && revisions.length + memos.length > 1) throw new EngineError('mixed', 'Internal: unexpected revisions on an unfinalized charge');
  if (!finalized) {
    await neutralizeCharge(b, ch, 'correction', reason, `memo_${ctx.commandId}`);
    const id = await nextRevisionId(b, 'charges', base, 1);
    postCharge(b, id, { ...stripCharge(c), unitCents: newAmountCents, amountCents: newAmountCents, description: `${c.description.replace(/ \(corrected\)$/, '')} (corrected)`, revisionOf: ch.id });
    if (inv?.data.status === 'draft') {
      const invNow = (await b.get<Invoice>(P.invoice(inv.id)))!;
      await attachCharges(b, c.accountId, [id], inv.id);
      b.update(invNow, { chargeIds: [...invNow.data.chargeIds, id], totalCents: invNow.data.totalCents + newAmountCents });
    }
    return { base, currentId: id };
  } else if (diff > 0) {
    const id = await nextRevisionId(b, 'charges', base, 1);
    postCharge(b, id, { ...stripCharge(c), unitCents: diff, amountCents: diff, description: `${adjustmentLabel}: ${reason}`, revisionOf: ch.id });
  } else {
    issueMemoToInvoice(b, `memo_${ctx.commandId}`, c.accountId, -diff, 'correction', `${adjustmentLabel}: ${reason}`, inv as Doc<Invoice>, [ch.id], base);
  }
  return { base, currentId: ch.id };
}

export function stripCharge(c: Charge): Omit<Charge, 'status' | 'invoiceId'> {
  const { status: _s, invoiceId: _i, voidedByCommand: _v, ...rest } = c as Charge & { rev?: number; commandId?: string; createdAt?: unknown; createdBy?: string; updatedAt?: unknown; updatedBy?: string };
  const r = rest as Record<string, unknown>;
  for (const k of ['rev', 'commandId', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy']) delete r[k];
  return r as unknown as Omit<Charge, 'status' | 'invoiceId'>;
}
