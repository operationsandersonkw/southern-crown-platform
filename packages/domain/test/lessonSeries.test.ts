import { describe, expect, it } from 'vitest';
import { datesToCreate, describeSeries, endSeriesPlan, formatTime, seriesDates, seriesLessonId, splitSeriesPlan, type LessonSeries, type SeriesLesson } from '../src';

const S: LessonSeries = { accountId: 'a', riderId: 'r', lessonTypeId: 'lesson_private', weekday: 2, time: '16:00', intervalWeeks: 1, start: '2027-01-04', end: null, status: 'active' };
const L = (date: string, status = 'scheduled', extra: Partial<SeriesLesson> = {}): SeriesLesson => ({ id: seriesLessonId('s1', date), date, status, seriesId: 's1', ...extra });

describe('lesson series (D62)', () => {
  it('weekly dates start on the first matching weekday and stop at the end date', () => {
    expect(seriesDates(S, '2027-01-01', '2027-01-31')).toEqual(['2027-01-05', '2027-01-12', '2027-01-19', '2027-01-26']);
    expect(seriesDates({ ...S, end: '2027-01-19' }, '2027-01-01', '2027-01-31')).toEqual(['2027-01-05', '2027-01-12', '2027-01-19']);
  });
  it('every other week stays in step with the start, whatever the window', () => {
    const s2 = { ...S, intervalWeeks: 2 as const };
    expect(seriesDates(s2, '2027-01-01', '2027-02-10')).toEqual(['2027-01-05', '2027-01-19', '2027-02-02']);
    expect(seriesDates(s2, '2027-01-13', '2027-02-10')).toEqual(['2027-01-19', '2027-02-02']);
  });
  it('fills only the rolling window and never duplicates existing lessons', () => {
    const made = datesToCreate(S, [L('2027-01-12', 'completed'), L('2027-01-19')], '2027-01-10', 21);
    expect(made).toEqual(['2027-01-26']);
    expect(datesToCreate({ ...S, status: 'ended' }, [], '2027-01-10')).toEqual([]);
  });
  it('ending the series removes only later scheduled lessons nobody changed', () => {
    const ex = [L('2027-01-12', 'completed'), L('2027-01-19'), L('2027-01-26', 'scheduled', { seriesException: true }), L('2027-02-02'), L('2027-02-09', 'canceled')];
    expect(endSeriesPlan(ex, '2027-01-12').remove).toEqual([seriesLessonId('s1', '2027-01-19'), seriesLessonId('s1', '2027-02-02')]);
  });
  it('this and future: old series ends the day before; completed and one-off changes are kept', () => {
    const ex = [L('2027-01-12', 'completed'), L('2027-01-19'), L('2027-01-26', 'scheduled', { seriesException: true }), L('2027-02-02')];
    const p = splitSeriesPlan(S, ex, '2027-01-19', { time: '17:00', weekday: 3 }, 's1');
    expect(p.oldEnd).toBe('2027-01-18');
    expect(p.next).toMatchObject({ start: '2027-01-19', time: '17:00', weekday: 3, previousSeriesId: 's1', status: 'active' });
    expect(p.remove).toEqual([seriesLessonId('s1', '2027-01-19'), seriesLessonId('s1', '2027-02-02')]);
    expect(() => splitSeriesPlan(S, ex, '2027-02-01', { end: '2027-01-20' }, 's1')).toThrow();
  });
  it('describes the series plainly', () => {
    expect(describeSeries(S, formatTime)).toBe('Every Tuesday at 4:00 PM');
    expect(describeSeries({ ...S, intervalWeeks: 2 }, formatTime)).toBe('Every other Tuesday at 4:00 PM');
  });
});
