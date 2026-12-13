/**
 * Recurring lessons (D62, docs/02 §15). A series only ever creates SCHEDULED lessons for a short
 * rolling window, with deterministic ids `{seriesId}_{date}`, so re-running never duplicates.
 * Money moves only when a lesson is completed, through the engine. Completed, canceled and
 * no-show lessons, and lessons changed on their own (`seriesException`), are never touched.
 */
import type { Day } from './dates';
import { addDaysTo, daysBetween } from './horseRecords';

export interface LessonSeries {
  accountId: string; riderId: string; horseId?: string | null; lessonTypeId: string; trainerId?: string | null;
  weekday: number;          // 0 Sunday … 6 Saturday
  time: string;             // 'HH:MM'
  intervalWeeks: 1 | 2;
  start: Day; end?: Day | null;
  previousSeriesId?: string | null;
  notes?: string;
  status: 'active' | 'ended';
}
export interface SeriesLesson { id: string; date: Day; status: string; seriesId?: string; seriesException?: boolean; seriesRemoved?: boolean }

export const SERIES_WINDOW_DAYS = 56;
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const weekdayOf = (d: Day): number => new Date(`${d}T12:00:00Z`).getUTCDay();
export const seriesLessonId = (seriesId: string, date: Day): string => `${seriesId}_${date}`;

/** Dates the series falls on within [from, to], counted from its start so every-2-weeks stays in step. */
export function seriesDates(s: Pick<LessonSeries, 'weekday' | 'intervalWeeks' | 'start' | 'end'>, from: Day, to: Day): Day[] {
  let first = s.start;
  while (weekdayOf(first) !== s.weekday) first = addDaysTo(first, 1);
  const out: Day[] = [];
  const step = 7 * s.intervalWeeks;
  const last = s.end && s.end < to ? s.end : to;
  let d = first;
  if (from > d) { const skip = Math.ceil(daysBetween(d, from) / step); d = addDaysTo(d, skip * step); }
  for (; d <= last; d = addDaysTo(d, step)) out.push(d);
  return out;
}

/** Lessons to create so the window [today, today + window] is filled. */
export function datesToCreate(s: LessonSeries, existing: SeriesLesson[], today: Day, windowDays = SERIES_WINDOW_DAYS): Day[] {
  if (s.status !== 'active') return [];
  const have = new Set(existing.map((l) => l.date));
  return seriesDates(s, today, addDaysTo(today, windowDays)).filter((d) => !have.has(d));
}

/** Only scheduled lessons nobody changed on their own may be removed or replaced. */
export const replaceable = (l: SeriesLesson): boolean => l.status === 'scheduled' && !l.seriesException && !l.seriesRemoved;

/** End the series on `endOn` (inclusive): which lessons after it to remove. */
export function endSeriesPlan(existing: SeriesLesson[], endOn: Day): { remove: string[] } {
  return { remove: existing.filter((l) => l.date > endOn && replaceable(l)).map((l) => l.id) };
}

/**
 * Change this and future occurrences from `fromDate`: the old series ends the day before, a new
 * series starts on `fromDate` with the changes, and the old replaceable lessons from that date on
 * are removed (the new series creates its own).
 */
export function splitSeriesPlan(old: LessonSeries, existing: SeriesLesson[], fromDate: Day, changes: Partial<LessonSeries>, oldId: string): { oldEnd: Day; next: LessonSeries; remove: string[] } {
  if (fromDate <= old.start) {
    // Changing from the very first occurrence: still a new series, so history stays readable.
  }
  const oldEnd = addDaysTo(fromDate, -1);
  const next: LessonSeries = { ...old, ...changes, start: fromDate, end: changes.end !== undefined ? changes.end : old.end ?? null, previousSeriesId: oldId, status: 'active' };
  if (next.end && next.end < next.start) throw new Error('The series cannot end before it starts');
  return { oldEnd, next, remove: existing.filter((l) => l.date >= fromDate && replaceable(l)).map((l) => l.id) };
}

/** "Every Tuesday at 4:00 PM" / "Every other Tuesday …". */
export function describeSeries(s: Pick<LessonSeries, 'weekday' | 'intervalWeeks' | 'time'>, fmtTime: (t: string) => string): string {
  return `${s.intervalWeeks === 2 ? 'Every other' : 'Every'} ${WEEKDAYS[s.weekday]}${s.time ? ` at ${fmtTime(s.time)}` : ''}`;
}
