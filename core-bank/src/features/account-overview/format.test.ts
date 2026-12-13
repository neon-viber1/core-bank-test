import { describe, expect, it } from 'vitest';
import { formatMoney, formatSignedMoney } from './format.ts';

const m = (minor: number) => ({ minor, currency: 'EUR' as const });

describe('money formatting', () => {
  it('formats exact euros and cents', () => {
    expect(formatMoney(m(10000))).toBe('€100.00');
    expect(formatMoney(m(7500))).toBe('€75.00');
    expect(formatMoney(m(5))).toBe('€0.05');
    expect(formatMoney(m(Number.MAX_SAFE_INTEGER))).toBe('€90,071,992,547,409.91');
    expect(formatSignedMoney(m(-3840))).toBe('− €38.40');
    expect(formatSignedMoney(m(212000))).toBe('+ €2,120.00');
  });
  it('rejects unsafe values', () => {
    expect(() => formatMoney(m(1.5))).toThrow(RangeError);
  });
});
