import { describe, it, expect } from 'vitest';
import { parseDollars, formatCents, divRoundHalfUp, splitEvenly, cents } from '../src/money';
import { prorateMonthly } from '../src/proration';
import { lastDayOfMonth, todayInBusinessTz } from '../src/dates';

describe('money', () => {
  it('parses dollars without floating-point error', () => {
    expect(parseDollars('75')).toBe(7500);
    expect(parseDollars('$1,234.5')).toBe(123450);
    expect(parseDollars('0.29')).toBe(29);
    expect(() => parseDollars('12.345')).toThrow();
    expect(() => parseDollars('abc')).toThrow();
  });
  it('formats cents', () => {
    expect(formatCents(123450)).toBe('$1,234.50');
    expect(formatCents(-7500)).toBe('-$75.00');
  });
  it('rejects non-integer cents', () => { expect(() => cents(1.5)).toThrow(); });
  it('rounds half up', () => { expect(divRoundHalfUp(5, 2)).toBe(3); expect(divRoundHalfUp(4, 3)).toBe(1); });
  it('splits a total exactly', () => {
    const parts = splitEvenly(cents(10000), 3);
    expect(parts).toEqual([3334, 3333, 3333]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(10000);
  });
});

describe('board proration (Q-B6)', () => {
  it('a full month is the exact rate', () => {
    expect(prorateMonthly(cents(75000), '2027-02', '2027-01-15', null).amount).toBe(75000);
  });
  it('a mid-month start uses actual calendar days', () => {
    // January: 31 days; Jan 15–31 = 17 days; 75000 × 17 / 31 = 41129.03 → 41129
    expect(prorateMonthly(cents(75000), '2027-01', '2027-01-15', null)).toEqual({ days: 17, daysInMonth: 31, amount: 41129 });
  });
  it('handles February and leap years', () => {
    expect(prorateMonthly(cents(75000), '2027-02', '2027-02-15', null).days).toBe(14);
    expect(prorateMonthly(cents(75000), '2028-02', '2028-02-15', null).days).toBe(15);
  });
  it('handles an end date inside the month', () => {
    expect(prorateMonthly(cents(75000), '2027-04', '2027-01-01', '2027-04-10').amount).toBe(25000);
  });
  it('is zero when not active in the month', () => {
    expect(prorateMonthly(cents(75000), '2027-03', '2027-04-01', null).amount).toBe(0);
  });
});

describe('dates', () => {
  it('last day of month (board due date, B2)', () => {
    expect(lastDayOfMonth('2027-02')).toBe('2027-02-28');
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29');
  });
  it('business date uses America/New_York', () => {
    // 03:00 UTC on Jan 1 is still Dec 31 in Georgia
    expect(todayInBusinessTz(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
  });
});
