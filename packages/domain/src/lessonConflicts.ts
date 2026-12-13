/**
 * Lesson scheduling checks (second usability review, R2-7). Pure: given the lessons that would be
 * created and the lessons already on the schedule, say what clashes. Nothing here blocks on its own;
 * the screen shows the result and Esther can still schedule on purpose (a group lesson, a make-up).
 *
 * - duplicate: the same rider on the same day at the same time (or both without a time). This is the
 *   accidental double entry, including a repeating lesson set up twice.
 * - rider:   the same rider in another lesson that overlaps.
 * - horse:   the same horse in another lesson that overlaps.
 * - trainer: the same trainer teaching another rider at an overlapping time. Fine for group lessons.
 * Canceled lessons and no-shows never clash.
 */
import type { Day } from './dates';

export interface ScheduledLessonLike {
  id?: string; date: Day; time?: string | null; riderId: string; horseId?: string | null; trainerId?: string | null; status?: string;
}
export type LessonClashKind = 'duplicate' | 'rider' | 'horse' | 'trainer';
export interface LessonClash { kind: LessonClashKind; date: Day; time: string; existing: ScheduledLessonLike }

/** Without a length on lesson types, a lesson is assumed to take an hour. */
export const LESSON_MINUTES = 60;
const INACTIVE = new Set(['canceled', 'cancelled', 'noShow', 'no_show', 'void']);
const mins = (t?: string | null): number | null => {
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const overlaps = (a: number, b: number, length: number) => Math.abs(a - b) < length;

export function lessonClashes(candidates: ScheduledLessonLike[], existing: ScheduledLessonLike[], length = LESSON_MINUTES): LessonClash[] {
  const out: LessonClash[] = [];
  const live = existing.filter((l) => !INACTIVE.has(l.status ?? ''));
  for (const c of candidates) {
    const ct = mins(c.time);
    for (const e of live) {
      if (e.date !== c.date || (c.id && e.id === c.id)) continue;
      const et = mins(e.time);
      const sameTime = ct === et;
      const overlap = ct != null && et != null && overlaps(ct, et, length);
      let kind: LessonClashKind | null = null;
      if (e.riderId === c.riderId && sameTime) kind = 'duplicate';
      else if (!overlap) continue;
      else if (e.riderId === c.riderId) kind = 'rider';
      else if (c.horseId && e.horseId === c.horseId) kind = 'horse';
      else if (c.trainerId && e.trainerId === c.trainerId) kind = 'trainer';
      if (kind) out.push({ kind, date: c.date, time: c.time ?? '', existing: e });
    }
  }
  const rank: Record<LessonClashKind, number> = { duplicate: 0, rider: 1, horse: 2, trainer: 3 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || a.date.localeCompare(b.date));
}

/** Two candidate lists of the same lesson (a series set up twice) produce duplicates on every date. */
export const hasDuplicate = (c: LessonClash[]): boolean => c.some((x) => x.kind === 'duplicate');
