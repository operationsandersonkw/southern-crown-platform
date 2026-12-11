/** Money is ALWAYS integer cents. No floating-point value ever enters the ledger. */
export type Cents = number & { readonly __cents: unique symbol };

export function cents(n: number): Cents {
  if (!Number.isSafeInteger(n)) throw new Error(`Not integer cents: ${n}`);
  return n as Cents;
}

/** Parse input like "75", "75.5", "$1,234.56" into cents without float arithmetic. */
export function parseDollars(input: string): Cents {
  const s = input.replace(/[$,\s]/g, '');
  const m = /^(-)?(\d+)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) throw new Error(`Invalid amount: ${input}`);
  const whole = Number(m[2]);
  const frac = Number((m[3] ?? '').padEnd(2, '0'));
  const v = whole * 100 + frac;
  return cents(m[1] ? -v : v);
}

export function formatCents(c: number): string {
  const neg = c < 0;
  const abs = Math.abs(c);
  const s = `$${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
  return neg ? `-${s}` : s;
}

/** Integer division rounding half up (half away from zero for negatives). */
export function divRoundHalfUp(numerator: number, denominator: number): number {
  if (denominator <= 0) throw new Error('denominator must be positive');
  if (numerator < 0) return -divRoundHalfUp(-numerator, denominator);
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

/** Split a total into n parts that sum exactly to the total (remainder goes to the first parts). */
export function splitEvenly(total: Cents, n: number): Cents[] {
  if (!Number.isInteger(n) || n <= 0) throw new Error('n must be a positive integer');
  const base = Math.trunc(total / n);
  let remainder = total - base * n;
  return Array.from({ length: n }, () => {
    const extra = remainder > 0 ? 1 : remainder < 0 ? -1 : 0;
    remainder -= extra;
    return cents(base + extra);
  });
}
