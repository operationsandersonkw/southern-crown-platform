import { describe, expect, it } from 'vitest';
import { boardDueDate, describeBoardingPolicy, normalizeBoarding, formatDay, formatMonth, formatTime, formatPeriod } from '../src';

describe('board due dates', () => {
  it('last day of the service month, including February in leap and common years', () => {
    expect(boardDueDate('2027-01', { timing: 'during', dueDay: 'last' })).toBe('2027-01-31');
    expect(boardDueDate('2027-02', { timing: 'during', dueDay: 'last' })).toBe('2027-02-28');
    expect(boardDueDate('2028-02', { timing: 'during', dueDay: 'last' })).toBe('2028-02-29');
  });
  it('a fixed day that a short month lacks falls on that month\'s last day', () => {
    expect(boardDueDate('2027-04', { timing: 'during', dueDay: 31 })).toBe('2027-04-30');
    expect(boardDueDate('2027-02', { timing: 'during', dueDay: 30 })).toBe('2027-02-28');
    expect(boardDueDate('2027-03', { timing: 'during', dueDay: 1 })).toBe('2027-03-01');
  });
  it('in advance: due in the month before service, across a year boundary', () => {
    expect(boardDueDate('2027-01', { timing: 'advance', dueDay: 1 })).toBe('2026-12-01');
    expect(boardDueDate('2027-03', { timing: 'advance', dueDay: 'last' })).toBe('2027-02-28');
    expect(boardDueDate('2027-03', { timing: 'advance', dueDay: 25 })).toBe('2027-02-25');
  });
  it('after service: due in the following month', () => {
    expect(boardDueDate('2027-12', { timing: 'after', dueDay: 5 })).toBe('2028-01-05');
    expect(boardDueDate('2027-01', { timing: 'after', dueDay: 31 })).toBe('2027-02-28');
  });
  it('rejects an impossible due day', () => {
    expect(() => boardDueDate('2027-01', { timing: 'during', dueDay: 0 })).toThrow();
    expect(() => boardDueDate('2027-01', { timing: 'during', dueDay: 32 })).toThrow();
  });
  it('reads the earlier stored shape without a migration', () => {
    expect(normalizeBoarding({ serviceMonth: 'current', dueRule: 'lastDayOfMonth' }, false)).toMatchObject({ timing: 'during', dueDay: 'last', prorationEnabled: false });
    expect(normalizeBoarding({ serviceMonth: 'upcoming' }).timing).toBe('advance');
    expect(normalizeBoarding({ timing: 'after', dueDay: 5, prorationEnabled: true, lateFeeCents: 2500 })).toMatchObject({ timing: 'after', dueDay: 5, lateFeeCents: 2500 });
    expect(normalizeBoarding({ dueDay: 99 }).dueDay).toBe('last');
  });
  it('describes the policy in plain English', () => {
    expect(describeBoardingPolicy({ timing: 'advance', dueDay: 1 })).toBe('Due on the 1st of the month before service');
    expect(describeBoardingPolicy({ timing: 'during', dueDay: 'last' })).toBe('Due on the last day of the month of service');
    expect(describeBoardingPolicy({ timing: 'during', dueDay: 31 })).toBe('Due on the 31st (or the last day in shorter months) of the month of service');
    expect(describeBoardingPolicy({ timing: 'after', dueDay: 22 })).toBe('Due on the 22nd of the month after service');
  });
});

describe('formatting', () => {
  it('times in 12-hour form', () => {
    expect(formatTime('00:05')).toBe('12:05 AM');
    expect(formatTime('09:30')).toBe('9:30 AM');
    expect(formatTime('12:00')).toBe('12:00 PM');
    expect(formatTime('16:45')).toBe('4:45 PM');
    expect(formatTime('')).toBe('');
  });
  it('dates and months', () => {
    expect(formatDay('2027-01-08')).toBe('Jan 8, 2027');
    expect(formatDay('2027-01-08', 'long')).toBe('January 8, 2027');
    expect(formatDay('2027-01-08', 'weekday')).toBe('Fri, Jan 8');
    expect(formatDay('2027-01-08', 'full')).toBe('Friday, January 8, 2027');
    expect(formatMonth('2027-02')).toBe('February 2027');
    expect(formatPeriod('2027-01-08', '2027-01-31')).toBe('Jan 8 – Jan 31, 2027');
    expect(formatPeriod('2026-12-15', '2027-01-14')).toBe('Dec 15, 2026 – Jan 14, 2027');
  });
});

import { methodName as mn } from '../src/format';
describe('payment method names', () => {
  it('shows names, never raw ids', () => {
    expect(mn('venmo')).toBe('Venmo');
    expect(mn('bank')).toBe('Bank transfer');
    expect(mn('applepay')).toBe('Applepay');
    expect(mn(undefined)).toBe('');
  });
});
