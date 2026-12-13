/**
 * Horse health and care records (Assignment C, D58). One collection, `horseRecords`, holds
 * vaccinations, Coggins tests, vet, dental, farrier and deworming entries. Each may carry a
 * `nextDue` date, which drives the care reminders on Today. Every record is barn-only
 * (`sharing: 'barn'`) unless Esther shares it. Money never moves from here: charges come only
 * from care visits through the audited engine.
 */
import type { Day } from './dates';

export const RECORD_KINDS = ['vaccination', 'coggins', 'vet', 'dental', 'farrier', 'deworming', 'other'] as const;
export type RecordKind = typeof RECORD_KINDS[number];
export const RECORD_LABELS: Record<RecordKind, string> = {
  vaccination: 'Vaccination', coggins: 'Coggins test', vet: 'Vet visit', dental: 'Dental', farrier: 'Farrier', deworming: 'Deworming', other: 'Other',
};

export interface HorseRecord {
  horseId: string;
  kind: RecordKind;
  date: Day;
  title: string;          // e.g. 'Rabies', 'Front shoes', 'Annual exam'
  provider?: string;
  notes?: string;
  nextDue?: Day | null;
  sharing: 'barn' | 'owner';
  files?: unknown[];      // FileRef[] once storage is connected
  sample?: boolean;       // demo sample record
}

/** Usual intervals in months (farrier in weeks), offered as a suggestion for "next due". */
export const SUGGESTED_INTERVAL: Partial<Record<RecordKind, { months?: number; weeks?: number }>> = {
  coggins: { months: 12 }, vaccination: { months: 12 }, dental: { months: 12 }, farrier: { weeks: 6 }, deworming: { months: 3 },
};
export const COMMON_VACCINES = ['Rabies', 'Eastern/Western encephalitis + tetanus (EWT)', 'West Nile', 'Flu/Rhino', 'Strangles', 'Potomac horse fever'];

export function addMonths(day: Day, months: number): Day {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const i = y * 12 + (m - 1) + months;
  const ny = Math.floor(i / 12), nm = (i % 12) + 1;
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, dim)).padStart(2, '0')}`;
}
export function addDaysTo(day: Day, n: number): Day {
  const t = new Date(`${day}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10);
}
export function suggestNextDue(kind: RecordKind, date: Day): Day | null {
  const s = SUGGESTED_INTERVAL[kind];
  if (!s) return null;
  return s.months ? addMonths(date, s.months) : addDaysTo(date, (s.weeks ?? 0) * 7);
}
export function daysBetween(a: Day, b: Day): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
}

export type DueState = 'overdue' | 'soon' | 'ok';
export function dueState(nextDue: Day, today: Day, soonDays = 30): DueState {
  const d = daysBetween(today, nextDue);
  return d < 0 ? 'overdue' : d <= soonDays ? 'soon' : 'ok';
}
/** "Due in 5 days", "Due today", "3 days overdue". */
export function dueText(nextDue: Day, today: Day): string {
  const d = daysBetween(today, nextDue);
  if (d === 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  if (d > 0) return `Due in ${d} days`;
  return d === -1 ? '1 day overdue' : `${-d} days overdue`;
}

export interface Reminder { horseId: string; kind: RecordKind; title: string; nextDue: Day; state: DueState; recordId: string }

/**
 * The current reminder for each horse + kind + title is the one from its most recent record:
 * a newer Coggins replaces the older one's due date, so done items disappear from Today.
 */
export function careReminders(records: (HorseRecord & { id: string })[], today: Day, soonDays = 30, activeHorseIds?: Set<string>): Reminder[] {
  const latest = new Map<string, HorseRecord & { id: string }>();
  for (const r of records) {
    if (activeHorseIds && !activeHorseIds.has(r.horseId)) continue;
    const key = `${r.horseId}|${r.kind}|${r.kind === 'vaccination' ? r.title.trim().toLowerCase() : ''}`;
    const cur = latest.get(key);
    if (!cur || r.date > cur.date || (r.date === cur.date && r.id > cur.id)) latest.set(key, r);
  }
  const out: Reminder[] = [];
  for (const r of latest.values()) {
    if (!r.nextDue) continue;
    const state = dueState(r.nextDue, today, soonDays);
    if (state === 'ok') continue;
    out.push({ horseId: r.horseId, kind: r.kind, title: r.kind === 'vaccination' ? r.title : RECORD_LABELS[r.kind], nextDue: r.nextDue, state, recordId: r.id });
  }
  return out.sort((a, b) => a.nextDue.localeCompare(b.nextDue));
}

/** Age from a birth year, e.g. 2014 → '12 years' in 2026. */
export function ageText(birthYear: number | null | undefined, today: Day): string {
  if (!birthYear) return '';
  const a = Number(today.slice(0, 4)) - birthYear;
  return a <= 0 ? 'Foal' : `${a} year${a === 1 ? '' : 's'}`;
}
/** 15.5 → '15.2 hh' style is how horsemen write it: hands.inches. Stored as hands + inches. */
export function heightText(hands: number | null | undefined, inches: number | null | undefined): string {
  if (!hands) return '';
  return `${hands}${inches ? `.${inches}` : ''} hh`;
}

/* ---------------------------------------------------------------- R2-5: simplified health */

export type HealthState = DueState | 'unknown';
export interface HorseHealth {
  horseId: string;
  /** The one general vaccination due date: the earliest due among the latest record of each vaccine. */
  vaccinesDue: Day | null; vaccines: HealthState;
  /** Never assumed current: no Coggins on file is 'unknown'. Expiry is the record's date, or a year after the test. */
  cogginsExpires: Day | null; coggins: HealthState;
  nextFarrier: Day | null; farrier: HealthState;
  nextDental: Day | null; dental: HealthState;
}
export interface PlannedCare { horseIds: string[]; kind: 'farrier' | 'dental' | 'vet' | 'vaccinations' | 'coggins' | 'other'; date: Day }

function latestOf(records: HorseRecord[], kind: RecordKind): HorseRecord | null {
  let best: HorseRecord | null = null;
  for (const r of records) if (r.kind === kind && (!best || r.date > best.date)) best = r;
  return best;
}
/**
 * One horse's health at a glance, from its records and any scheduled Barn Care appointments.
 * A scheduled appointment counts as the next date when it is sooner than the record's due date.
 */
export function horseHealth(horseId: string, records: HorseRecord[], today: Day, planned: PlannedCare[] = [], soonDays = 30): HorseHealth {
  const mine = records.filter((r) => r.horseId === horseId);
  const state = (d: Day | null): HealthState => (d ? dueState(d, today, soonDays) : 'unknown');
  const plannedFor = (kind: PlannedCare['kind']) => planned.filter((p) => p.kind === kind && p.date >= today && p.horseIds.includes(horseId)).map((p) => p.date).sort()[0] ?? null;
  const earliest = (...d: (Day | null | undefined)[]) => (d.filter(Boolean) as Day[]).sort()[0] ?? null;

  const byVaccine = new Map<string, HorseRecord>();
  for (const r of mine) if (r.kind === 'vaccination') { const k = r.title.trim().toLowerCase(); const c = byVaccine.get(k); if (!c || r.date > c.date) byVaccine.set(k, r); }
  const vaccinesDue = earliest(...[...byVaccine.values()].map((r) => r.nextDue));
  const cog = latestOf(mine, 'coggins');
  const cogginsExpires = cog ? cog.nextDue ?? addMonths(cog.date, 12) : null;
  const farrier = latestOf(mine, 'farrier');
  const dental = latestOf(mine, 'dental');
  const nextFarrier = earliest(farrier?.nextDue, plannedFor('farrier'));
  const nextDental = earliest(dental?.nextDue, plannedFor('dental'));
  return {
    horseId,
    vaccinesDue, vaccines: byVaccine.size ? (vaccinesDue ? state(vaccinesDue) : 'ok') : 'unknown',
    cogginsExpires, coggins: state(cogginsExpires),
    nextFarrier, farrier: nextFarrier ? state(nextFarrier) : 'unknown',
    nextDental, dental: nextDental ? state(nextDental) : 'unknown',
  };
}
export const HEALTH_WORDS: Record<HealthState, string> = { ok: 'Current', soon: 'Due soon', overdue: 'Overdue', unknown: 'Not on file' };
