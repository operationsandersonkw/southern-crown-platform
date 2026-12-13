import { describe, expect, it } from 'vitest';
import { careReminders, suggestNextDue, dueText, dueState, addMonths, ageText, heightText, horseHealth, type HorseRecord } from '../src';

const r = (id: string, x: Partial<HorseRecord>): HorseRecord & { id: string } => ({ id, horseId: 'h1', kind: 'coggins', date: '2026-01-10', title: 'Coggins', sharing: 'barn', ...x });

describe('horse care records', () => {
  it('suggests the next due date from the usual interval', () => {
    expect(suggestNextDue('coggins', '2026-01-10')).toBe('2027-01-10');
    expect(suggestNextDue('farrier', '2026-12-01')).toBe('2027-01-12');
    expect(suggestNextDue('deworming', '2026-11-30')).toBe('2027-02-28');
    expect(suggestNextDue('vet', '2026-01-01')).toBeNull();
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
  });
  it('words due dates plainly', () => {
    expect(dueText('2026-12-13', '2026-12-13')).toBe('Due today');
    expect(dueText('2026-12-18', '2026-12-13')).toBe('Due in 5 days');
    expect(dueText('2026-12-10', '2026-12-13')).toBe('3 days overdue');
    expect(dueState('2027-02-01', '2026-12-13')).toBe('ok');
  });
  it('a newer record replaces the older reminder; vaccines are tracked per vaccine', () => {
    const recs = [
      r('a', { date: '2025-12-20', nextDue: '2026-12-20' }),                       // old Coggins: due soon
      r('b', { kind: 'vaccination', title: 'Rabies', date: '2025-12-01', nextDue: '2026-12-01' }),   // overdue
      r('c', { kind: 'vaccination', title: 'West Nile', date: '2026-04-01', nextDue: '2027-04-01' }), // fine
      r('d', { kind: 'farrier', title: 'Trim', date: '2026-11-10', nextDue: '2026-12-22', horseId: 'h2' }),
      r('e', { kind: 'farrier', title: 'Trim', date: '2026-10-01', nextDue: '2026-11-12', horseId: 'h2' }), // superseded
    ];
    expect(careReminders(recs, '2026-12-13').map((x) => [x.recordId, x.state])).toEqual([['b', 'overdue'], ['a', 'soon'], ['d', 'soon']]);
    const renewed = [...recs, r('f', { date: '2026-12-12', nextDue: '2027-12-12' })];
    expect(careReminders(renewed, '2026-12-13').map((x) => x.recordId)).toEqual(['b', 'd']);
    expect(careReminders(recs, '2026-12-13', 30, new Set(['h2'])).map((x) => x.recordId)).toEqual(['d']);
  });
  it('age and height', () => {
    expect(ageText(2014, '2026-12-13')).toBe('12 years');
    expect(heightText(15, 2)).toBe('15.2 hh');
    expect(heightText(14, 0)).toBe('14 hh');
  });
});

describe('R2-5 horse health at a glance', () => {
  const T = '2027-03-01';
  const rec = (kind: HorseRecord['kind'], date: string, nextDue: string | null, title: string = kind): HorseRecord & { id: string } => ({ id: `${kind}${date}${title}`, horseId: 'h1', kind, date, title, nextDue, sharing: 'barn' });
  it('no Coggins on file is unknown, never current', () => {
    const h = horseHealth('h1', [], T);
    expect(h.coggins).toBe('unknown');
    expect(h.vaccines).toBe('unknown');
    expect(h.cogginsExpires).toBeNull();
  });
  it('Coggins expires a year after the test when no date was entered; overdue after that', () => {
    expect(horseHealth('h1', [rec('coggins', '2026-03-10', null)], T)).toMatchObject({ cogginsExpires: '2027-03-10', coggins: 'soon' });
    expect(horseHealth('h1', [rec('coggins', '2026-02-01', null)], T).coggins).toBe('overdue');
    expect(horseHealth('h1', [rec('coggins', '2026-02-01', null), rec('coggins', '2027-02-20', '2028-02-20')], T).coggins).toBe('ok');
  });
  it('one general vaccination date: the earliest due among each vaccine’s latest record', () => {
    const h = horseHealth('h1', [rec('vaccination', '2026-04-01', '2027-04-01', 'Rabies'), rec('vaccination', '2026-09-01', '2027-03-15', 'Flu/Rhino'), rec('vaccination', '2025-09-01', '2026-09-01', 'Flu/Rhino')], T);
    expect(h).toMatchObject({ vaccinesDue: '2027-03-15', vaccines: 'soon' });
  });
  it('a scheduled appointment counts as the next farrier date when it is sooner', () => {
    const h = horseHealth('h1', [rec('farrier', '2027-02-01', '2027-03-20')], T, [{ horseIds: ['h1'], kind: 'farrier', date: '2027-03-08' }]);
    expect(h).toMatchObject({ nextFarrier: '2027-03-08', farrier: 'soon', dental: 'unknown' });
  });
});
