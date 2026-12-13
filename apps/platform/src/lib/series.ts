/** Recurring lessons in the app (D62). All money stays in the engine: these write scheduled lessons only. */
import { getDocs, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { datesToCreate, endSeriesPlan, seriesLessonId, splitSeriesPlan, todayInBusinessTz, type LessonSeries, type SeriesLesson } from '@sce/domain';
import { db } from './firebase';
import { cref, dref, newId } from './data';

const lessonFor = (seriesId: string, s: LessonSeries, date: string, uid: string) => ({
  accountId: s.accountId, riderId: s.riderId, horseId: s.horseId ?? null, lessonTypeId: s.lessonTypeId, trainerId: s.trainerId ?? null,
  date, time: s.time, notes: s.notes ?? '', status: 'scheduled', seriesId, createdAt: serverTimestamp(), createdBy: uid,
});

async function lessonsOf(seriesId: string): Promise<SeriesLesson[]> {
  const snap = await getDocs(query(cref('lessons'), where('seriesId', '==', seriesId)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SeriesLesson, 'id'>) }));
}

/** Create the series and its first weeks of lessons. Returns the series id and how many lessons were added. */
export async function createSeries(s: LessonSeries, uid: string): Promise<{ id: string; count: number }> {
  const id = newId().slice(0, 20);
  const dates = datesToCreate(s, [], todayInBusinessTz() > s.start ? todayInBusinessTz() : s.start);
  const b = writeBatch(db);
  b.set(dref('lessonSeries', id), { ...s, createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp(), updatedBy: uid });
  for (const d of dates) b.set(dref('lessons', seriesLessonId(id, d)), lessonFor(id, s, d, uid));
  await b.commit();
  return { id, count: dates.length };
}

/** Keep every active series filled for the coming weeks. Safe to run any time: ids are deterministic. */
export async function topUpSeries(uid: string): Promise<number> {
  const today = todayInBusinessTz();
  const series = await getDocs(query(cref('lessonSeries'), where('status', '==', 'active')));
  let added = 0;
  for (const d of series.docs) {
    const s = d.data() as LessonSeries;
    if (s.end && s.end < today) continue;
    const dates = datesToCreate(s, await lessonsOf(d.id), today > s.start ? today : s.start);
    if (!dates.length) continue;
    const b = writeBatch(db);
    for (const day of dates) b.set(dref('lessons', seriesLessonId(d.id, day)), lessonFor(d.id, s, day, uid));
    await b.commit();
    added += dates.length;
  }
  return added;
}

/** Change one occurrence only: it becomes an exception the series never overwrites. */
export async function changeOne(lessonId: string, patch: { date?: string; time?: string; horseId?: string | null; trainerId?: string | null; notes?: string }, uid: string): Promise<void> {
  const b = writeBatch(db);
  b.update(dref('lessons', lessonId), { ...patch, seriesException: true, updatedAt: serverTimestamp(), updatedBy: uid });
  await b.commit();
}

/** End the series after `endOn`; later scheduled lessons nobody changed are removed (canceled, kept in history). */
export async function endSeries(seriesId: string, endOn: string, uid: string): Promise<number> {
  const { remove } = endSeriesPlan(await lessonsOf(seriesId), endOn);
  const b = writeBatch(db);
  b.update(dref('lessonSeries', seriesId), { end: endOn, status: 'ended', updatedAt: serverTimestamp(), updatedBy: uid });
  for (const id of remove) b.update(dref('lessons', id), { status: 'canceled', seriesRemoved: true, updatedAt: serverTimestamp(), updatedBy: uid });
  await b.commit();
  return remove.length;
}

/** Change this and future occurrences: ends the old series the day before and starts a linked new one. */
export async function changeFuture(seriesId: string, old: LessonSeries, fromDate: string, changes: Partial<LessonSeries>, uid: string): Promise<{ id: string; count: number }> {
  const { id: _id, createdAt: _c, createdBy: _cb, updatedAt: _u, ...clean } = old as LessonSeries & Record<string, unknown>;
  const plan = splitSeriesPlan(clean as LessonSeries, await lessonsOf(seriesId), fromDate, changes, seriesId);
  const nextId = newId().slice(0, 20);
  const dates = datesToCreate(plan.next, [], fromDate);
  const b = writeBatch(db);
  b.update(dref('lessonSeries', seriesId), { end: plan.oldEnd, status: 'ended', updatedAt: serverTimestamp(), updatedBy: uid });
  for (const id of plan.remove) b.update(dref('lessons', id), { status: 'canceled', seriesRemoved: true, updatedAt: serverTimestamp(), updatedBy: uid });
  b.set(dref('lessonSeries', nextId), { ...plan.next, createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp(), updatedBy: uid });
  for (const d of dates) b.set(dref('lessons', seriesLessonId(nextId, d)), lessonFor(nextId, plan.next, d, uid));
  await b.commit();
  return { id: nextId, count: dates.length };
}
