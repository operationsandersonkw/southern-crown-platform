import { where } from 'firebase/firestore';
import { useCol, type Row } from './data';
import { moneyPositions, todayInBusinessTz, type Charge, type Invoice, type MoneyPosition } from '@sce/domain';

export interface Account { name: string; type?: 'individual' | 'family'; status: string; billingContact?: { name?: string; phone?: string; email?: string }; notes?: string }
export interface Rider { accountId: string; name: string; active: boolean; level?: string }
export interface Horse {
  name: string; classifications: string[]; ownerAccountId?: string | null;
  lessonUse?: { eligible?: boolean; creditEligible?: boolean; compensationCentsOverride?: number | null }; status?: string; careNotes?: string;
  // Profile (assignment C)
  barnName?: string; breed?: string; coat?: string; color?: string; sex?: 'mare' | 'gelding' | 'stallion' | ''; birthYear?: number | null;
  heightHands?: number | null; heightInches?: number | null; markings?: string;
  stall?: string; turnout?: string; turnoutNotes?: string;
  feeding?: { am?: string; midday?: string; pm?: string; hay?: string; supplements?: string; notes?: string };
  medications?: { name: string; dose?: string; when?: string; until?: string; notes?: string }[];
  vet?: { name?: string; phone?: string }; farrier?: { name?: string; phone?: string }; emergencyNotes?: string; allergies?: string; restrictions?: string;
  sharing?: 'barn' | 'owner'; photo?: { sample?: { coat: string; scene: number; blaze?: boolean } } | null;
  gallery?: { sample?: { coat: string; scene: number; blaze?: boolean }; caption?: string }[];
  documents?: { name: string; kind: string; date?: string; sample?: boolean }[];
  sample?: boolean;
}
export interface CatalogItem { kind: string; module: string; name: string; description?: string; state: 'disabled' | 'internal' | 'public'; units?: number | null; unconfirmed?: boolean; priceVisibility?: string; publicPriceText?: string; incomeCategoryId?: string }
export interface Summary { receivableCents?: number; unallocatedCents?: number; unappliedCreditCents?: number; lessonCredits?: number; boardCreditCents?: number }
export interface LessonDoc { date: string; time?: string; lessonTypeId: string; accountId: string; riderId: string; horseId?: string | null; status: string; notes?: string; settlement?: { type: string }; seriesId?: string; seriesException?: boolean; seriesRemoved?: boolean; trainerId?: string | null }

export function useAccounts() {
  const a = useCol<Account>('accounts');
  const byId = Object.fromEntries(a.data.map((x) => [x.id, x])) as Record<string, Row<Account>>;
  return { ...a, byId, active: a.data.filter((x) => x.status !== 'archived').sort((x, y) => x.name.localeCompare(y.name)) };
}
export function useRiders(accountId?: string) {
  const r = useCol<Rider>('riders', accountId ? [where('accountId', '==', accountId)] : [], accountId ?? 'all');
  return { ...r, byId: Object.fromEntries(r.data.map((x) => [x.id, x])) as Record<string, Row<Rider>> };
}
export function useHorses() {
  const h = useCol<Horse>('horses');
  return { ...h, byId: Object.fromEntries(h.data.map((x) => [x.id, x])) as Record<string, Row<Horse>>, sorted: [...h.data].sort((a, b) => a.name.localeCompare(b.name)) };
}
export function useCatalog(kind?: string) {
  const c = useCol<CatalogItem>('catalog', kind ? [where('kind', '==', kind)] : [], kind ?? 'all');
  return { ...c, usable: c.data.filter((x) => x.state !== 'disabled').sort((a, b) => a.name.localeCompare(b.name)), byId: Object.fromEntries(c.data.map((x) => [x.id, x])) as Record<string, Row<CatalogItem>> };
}
export function useSummaries() {
  const s = useCol<Summary>('accountSummaries');
  return { ...s, byId: Object.fromEntries(s.data.map((x) => [x.id, x])) as Record<string, Row<Summary>> };
}
/**
 * The money figures for every screen (R2-3), from the one shared definition in @sce/domain.
 * Pass enabled=false for people without finance access.
 */
export function useMoney(enabled = true) {
  const open = useCol<Charge>(enabled ? 'charges' : null, [where('status', '==', 'open')], 'money-open');
  const invoices = useCol<Invoice>(enabled ? 'invoices' : null, [where('status', 'in', ['draft', 'finalized'])], 'money-inv');
  const summaries = useCol<Summary>(enabled ? 'accountSummaries' : null);
  const { total, byAccount } = moneyPositions({ charges: open.data, invoices: invoices.data, credits: summaries.data }, todayInBusinessTz());
  const empty: MoneyPosition = { unbilledCents: 0, unbilledCount: 0, draftCents: 0, draftCount: 0, unpaidCents: 0, unpaidCount: 0, overdueCents: 0, overdueCount: 0, creditCents: 0 };
  return { loading: open.loading || invoices.loading || summaries.loading, total, byAccount, of: (id: string) => byAccount[id] ?? empty };
}
/** Ledger balance (includes charges not yet invoiced). Used by statements only; screens use useMoney. */
export const balanceDue = (s?: Summary) => (s?.receivableCents ?? 0) - (s?.unallocatedCents ?? 0) - (s?.unappliedCreditCents ?? 0);
