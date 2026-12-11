import { describe, expect, it } from 'vitest';
import { createMoney } from './money';

describe('createMoney', () => {
  it('creates EUR money for safe integer minor units', () => {
    expect(createMoney(2500)).toEqual({ minor: 2500, currency: 'EUR' });
    expect(createMoney(-1)).toEqual({ minor: -1, currency: 'EUR' });
    expect(createMoney(Number.MAX_SAFE_INTEGER)).toEqual({ minor: Number.MAX_SAFE_INTEGER, currency: 'EUR' });
    expect(createMoney(Number.MIN_SAFE_INTEGER)).toEqual({ minor: Number.MIN_SAFE_INTEGER, currency: 'EUR' });
  });

  it.each([1.5, Number.MAX_SAFE_INTEGER + 1, Number.MIN_SAFE_INTEGER - 1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid minor units: %s',
    (minor) => {
      expect(() => createMoney(minor)).toThrow(TypeError);
    },
  );

  it('rejects non-EUR currency values at runtime', () => {
    expect(() => createMoney(2500, 'USD')).toThrow(new TypeError('Money currency must be EUR.'));
  });
});
