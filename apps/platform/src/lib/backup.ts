import { getDocs, Timestamp } from 'firebase/firestore';
import { invoiceStatus, methodName, todayInBusinessTz } from '@sce/domain';
import { cref, getDataRoot } from './data';

/**
 * Owner backups. Everything is read with the signed-in owner's own permissions (Firestore rules still apply)
 * and saved to the owner's device. Nothing is uploaded anywhere.
 */
export const BACKUP_COLLECTIONS = [
  'accounts', 'riders', 'horses', 'horseAccess', 'horseRecords', 'rideLogs', 'careNotes',
  'lessons', 'lessonSeries', 'appointments', 'creditLots', 'creditUses', 'giftCertificates',
  'boardAssignments', 'boardRuns', 'boardCredits', 'careVisits',
  'charges', 'invoices', 'payments', 'allocations', 'creditMemos', 'expenses', 'openings',
  'accountSummaries', 'monthSummaries', 'counters',
  'catalog', 'catalogRates', 'categories', 'modules', 'settings', 'settingsHistory',
  'siteDraft', 'siteAnnouncements', 'siteTestimonials', 'inquiries', 'auditLog',
] as const;

type Plain = Record<string, unknown>;
const plain = (v: unknown): unknown => {
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as Plain).map(([k, x]) => [k, plain(x)]));
  return v;
};

export async function readAll(onProgress?: (done: number, total: number) => void): Promise<{ data: Record<string, Plain[]>; skipped: string[] }> {
  const data: Record<string, Plain[]> = {};
  const skipped: string[] = [];
  let n = 0;
  for (const name of BACKUP_COLLECTIONS) {
    try {
      const snap = await getDocs(cref(name));
      data[name] = snap.docs.map((d) => ({ id: d.id, ...(plain(d.data()) as Plain) }));
    } catch {
      skipped.push(name);
    }
    onProgress?.(++n, BACKUP_COLLECTIONS.length);
  }
  return { data, skipped };
}

export function backupJson(data: Record<string, Plain[]>, skipped: string[]): Blob {
  const today = todayInBusinessTz();
  return new Blob([JSON.stringify({ kind: 'southern-crown-backup', version: 1, createdOn: today, createdAt: new Date().toISOString(), demo: !!getDataRoot() || undefined, skipped, collections: data }, null, 1)], { type: 'application/json' });
}

const cell = (v: unknown): string => {
  const s = v == null ? '' : String(v);
  // Quote, and neutralize spreadsheet formulas (a value starting with = + - @ is shown as text).
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const dollars = (c: unknown) => (typeof c === 'number' ? (c / 100).toFixed(2) : '');
export function csv(rows: unknown[][]): Blob {
  return new Blob(['﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' });
}

/** Spreadsheet-friendly files for an accountant: amounts in dollars, one row per record. */
export function spreadsheets(data: Record<string, Plain[]>): Record<string, Blob> {
  const today = todayInBusinessTz();
  const names = Object.fromEntries((data.accounts ?? []).map((a) => [a.id, String(a.name ?? '')]));
  const inv = (data.invoices ?? []).filter((i) => i.status !== 'draft');
  return {
    clients: csv([['Client', 'Email', 'Phone', 'Status'], ...(data.accounts ?? []).map((a) => [a.name, a.email, a.phone, a.status ?? 'active'])]),
    invoices: csv([['Invoice', 'Client', 'Issued', 'Due', 'Status', 'Total', 'Paid', 'Credits', 'Balance'],
      ...inv.map((i) => {
        const t = Number(i.totalCents ?? 0), p = Number(i.paidCents ?? 0), c = Number(i.creditedCents ?? 0);
        return [i.number, names[String(i.accountId)], i.issueDate, i.dueDate, invoiceStatus(i as never, today), dollars(t), dollars(p), dollars(c), dollars(i.status === 'void' ? 0 : t - p - c)];
      })]),
    payments: csv([['Date', 'Client', 'Type', 'Method', 'Amount', 'Reference'], ...(data.payments ?? []).map((p) => [p.date, names[String(p.accountId)], p.type === 'refund' ? 'Refund' : 'Payment', methodName(String(p.method ?? '')), dollars(p.amountCents), p.reference])]),
    expenses: csv([['Date paid', 'Vendor', 'Category', 'Method', 'Amount', 'Note'], ...(data.expenses ?? []).map((e) => [e.datePaid, e.vendor, String(e.categoryId ?? '').replace(/^expense_/, ''), methodName(String(e.method ?? '')), dollars(e.amountCents), e.description])]),
  };
}
