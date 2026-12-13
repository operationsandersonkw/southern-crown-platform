import { describe, expect, it } from 'vitest';
import { lessonClashes, hasDuplicate, seriesDates } from '../src';

const base = { date: '2027-01-05', time: '16:00', riderId: 'r1', horseId: 'h1', trainerId: 't1', status: 'scheduled' };

describe('lesson clashes', () => {
  it('flags an exact duplicate for the same rider, day and time', () => {
    const c = lessonClashes([base], [{ ...base, id: 'a' }]);
    expect(c.map((x) => x.kind)).toEqual(['duplicate']);
    expect(hasDuplicate(c)).toBe(true);
  });
  it('treats two lessons without a time on the same day as a duplicate', () => {
    expect(lessonClashes([{ ...base, time: '' }], [{ ...base, time: null, id: 'a' }])[0]!.kind).toBe('duplicate');
  });
  it('ignores canceled lessons and no-shows', () => {
    expect(lessonClashes([base], [{ ...base, id: 'a', status: 'canceled' }, { ...base, id: 'b', status: 'noShow' }])).toEqual([]);
  });
  it('warns when the horse is already in an overlapping lesson with another rider', () => {
    expect(lessonClashes([base], [{ ...base, id: 'a', riderId: 'r2', trainerId: 't2', time: '16:30' }])[0]!.kind).toBe('horse');
  });
  it('notes the trainer teaching another rider at the same time (a group lesson is allowed)', () => {
    expect(lessonClashes([base], [{ ...base, id: 'a', riderId: 'r2', horseId: 'h2' }])[0]!.kind).toBe('trainer');
  });
  it('does not clash an hour apart or on a different day', () => {
    expect(lessonClashes([base], [{ ...base, id: 'a', time: '17:00' }, { ...base, id: 'b', date: '2027-01-06' }])).toEqual([]);
  });
  it('the same rider overlapping by half an hour is a rider clash, not a duplicate', () => {
    expect(lessonClashes([base], [{ ...base, id: 'a', time: '15:30' }])[0]!.kind).toBe('rider');
  });
  it('a repeating lesson set up twice duplicates on every date', () => {
    const s = { weekday: 2, intervalWeeks: 1 as const, start: '2027-01-05', end: '2027-01-26' };
    const existing = seriesDates(s, s.start, '2027-01-26').map((d, i) => ({ ...base, id: `s1_${d}${i}`, date: d }));
    const again = seriesDates(s, s.start, '2027-01-26').map((d) => ({ ...base, date: d }));
    const c = lessonClashes(again, existing);
    expect(c.filter((x) => x.kind === 'duplicate')).toHaveLength(4);
  });
  it('does not compare a lesson with itself when editing', () => {
    expect(lessonClashes([{ ...base, id: 'a' }], [{ ...base, id: 'a' }])).toEqual([]);
  });
});
