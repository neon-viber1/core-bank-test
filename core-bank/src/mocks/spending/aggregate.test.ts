import { describe, expect, it } from 'vitest';
import { summarizeSpending, toPurchase, type SpendingRecord } from './aggregate.ts';
import { resolvePeriod, SpendingValidationError } from './periods.ts';

const NOW = '2026-01-15T10:00:00.000Z';

function record(id: string, date: string, description: string, minor: number, extra: Partial<SpendingRecord> = {}): SpendingRecord {
  return { id, accountId: 'a', date, description, amount: { minor, currency: 'EUR' }, status: 'posted', kind: 'purchase', ...extra };
}

const base = [
  record('1', '2026-01-05T09:00:00Z', 'Green Basket Supermarket', -4250),
  record('2', '2026-01-10T09:00:00Z', 'Corner Cafe', -780),
  record('3', '2025-12-20T09:00:00Z', 'City Transit Ticket', -2900),
  record('4', '2025-11-03T09:00:00Z', 'Central Pharmacy', -1240),
  record('5', '2026-01-02T09:00:00Z', 'Salary', 200000, { kind: 'income' }),
];
const total = (id: Parameters<typeof resolvePeriod>[0]['id'], category: Parameters<typeof summarizeSpending>[2] = 'all') =>
  summarizeSpending(base, { id }, category, NOW).totalMinor;

describe('period totals', () => {
  it('matches the worked example', () => {
    expect(total('this-month')).toBe(5030);
    expect(total('last-month')).toBe(2900);
    expect(total('last-3-months')).toBe(9170);
    expect(total('this-month', 'Dining')).toBe(780);
    expect(total('last-12-months')).toBe(9170);
  });

  it('shows all categories in the by-category chart and the selected filter narrows the rest', () => {
    const result = summarizeSpending(base, { id: 'this-month' }, 'Dining', NOW);
    expect(result.byCategory).toHaveLength(8);
    expect(result.byCategory.find((r) => r.category === 'Groceries')).toMatchObject({ amountMinor: 4250, sharePercent: 84.5 });
    expect(result.purchases.map((p) => p.description)).toEqual(['Corner Cafe']);
    expect(result.overTime.buckets.reduce((s, b) => s + b.amountMinor, 0)).toBe(780);
  });

  it('lists newest first with exactly one category each', () => {
    const result = summarizeSpending(base, { id: 'last-3-months' }, 'all', NOW);
    expect(result.purchases.map((p) => p.id)).toEqual(['2', '1', '3', '4']);
  });
});

describe('period boundaries (inclusive, UTC)', () => {
  it('resolves each preset', () => {
    expect(resolvePeriod({ id: 'this-month' }, NOW)).toMatchObject({ from: '2026-01-01', to: '2026-01-15' });
    expect(resolvePeriod({ id: 'last-month' }, NOW)).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
    expect(resolvePeriod({ id: 'last-3-months' }, NOW)).toMatchObject({ from: '2025-11-01', to: '2026-01-15' });
    expect(resolvePeriod({ id: 'last-12-months' }, NOW)).toMatchObject({ from: '2025-02-01', to: '2026-01-15' });
  });

  it('includes first and last instants of each day and excludes the neighbours', () => {
    const edge = [
      record('a', '2025-11-30T23:59:59.999Z', 'Corner Cafe', -100),
      record('b', '2025-12-01T00:00:00.000Z', 'Corner Cafe', -200),
      record('c', '2025-12-31T23:59:59.999Z', 'Corner Cafe', -400),
      record('d', '2026-01-01T00:00:00.000Z', 'Corner Cafe', -800),
      record('e', '2026-01-15T23:59:59.999Z', 'Corner Cafe', -1600),
      record('f', '2026-01-16T00:00:00.000Z', 'Corner Cafe', -3200),
      record('g', '2025-01-31T23:59:59.999Z', 'Corner Cafe', -6400),
      record('h', '2025-02-01T00:00:00.000Z', 'Corner Cafe', -12800),
    ];
    const sum = (id: Parameters<typeof resolvePeriod>[0]['id']) => summarizeSpending(edge, { id }, 'all', NOW).totalMinor;
    expect(sum('last-month')).toBe(600);
    expect(sum('this-month')).toBe(2400);
    expect(sum('last-3-months')).toBe(3100);
    expect(sum('last-12-months')).toBe(3100 + 12800);
  });

  it('includes both custom dates', () => {
    const r = [record('a', '2026-01-05T00:00:00Z', 'Corner Cafe', -100), record('b', '2026-01-10T23:59:59Z', 'Corner Cafe', -200), record('c', '2026-01-11T00:00:00Z', 'Corner Cafe', -400)];
    expect(summarizeSpending(r, { id: 'custom', from: '2026-01-05', to: '2026-01-10' }, 'all', NOW).totalMinor).toBe(300);
    expect(summarizeSpending(r, { id: 'custom', from: '2026-01-05', to: '2026-01-05' }, 'all', NOW).totalMinor).toBe(100);
  });

  it('rejects incomplete, reversed and impossible custom ranges', () => {
    const run = (from?: string, to?: string) => resolvePeriod({ id: 'custom', from, to }, NOW);
    expect(() => run(undefined, '2026-01-10')).toThrow(SpendingValidationError);
    expect(() => run('2026-01-10', '')).toThrow(/both a start date and an end date/);
    expect(() => run('2026-01-10', '2026-01-09')).toThrow(/end date must be on or after/);
    expect(() => run('2026-02-30', '2026-03-01')).toThrow(/valid dates/);
    expect(() => run('2026-01-10', '2026-01-10')).not.toThrow();
  });

  it('crosses year boundaries correctly', () => {
    expect(resolvePeriod({ id: 'last-month' }, '2026-01-01T00:00:00Z')).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
    expect(resolvePeriod({ id: 'last-3-months' }, '2026-02-10T00:00:00Z')).toMatchObject({ from: '2025-12-01' });
  });
});

describe('what counts as a purchase', () => {
  it('excludes incoming money, own and beneficiary transfers', () => {
    expect(toPurchase(record('x', NOW, 'Corner Cafe', 500))).toBeNull();
    expect(toPurchase(record('x', NOW, 'Salary', -500, { kind: 'income' }))).toBeNull();
    expect(toPurchase(record('x', NOW, 'To savings', -500, { kind: 'own-transfer' }))).toBeNull();
    expect(toPurchase(record('x', NOW, 'To Ari Kato', -500, { kind: 'beneficiary-transfer' }))).toBeNull();
  });

  it('counts posted and pending but not failed, cancelled, reversed or scheduled', () => {
    expect(toPurchase(record('x', NOW, 'Corner Cafe', -500, { status: 'pending' }))).toMatchObject({ status: 'pending', amountMinor: 500 });
    expect(toPurchase(record('x', NOW, 'Corner Cafe', -500))).not.toBeNull();
    for (const status of ['failed', 'cancelled', 'reversed', 'scheduled', 'unknown']) {
      expect(toPurchase(record('x', NOW, 'Corner Cafe', -500, { status }))).toBeNull();
    }
  });

  it('rejects unsafe, fractional and non-EUR amounts', () => {
    expect(toPurchase(record('x', NOW, 'Corner Cafe', -Number.MAX_SAFE_INTEGER - 2))).toBeNull();
    expect(toPurchase(record('x', NOW, 'Corner Cafe', -5.5))).toBeNull();
    expect(toPurchase(record('x', NOW, 'Corner Cafe', Number.NaN))).toBeNull();
    expect(toPurchase(record('x', NOW, 'Corner Cafe', -500, { amount: { minor: -500, currency: 'USD' } }))).toBeNull();
    expect(toPurchase(record('x', 'not a date', 'Corner Cafe', -500))).toBeNull();
  });

  it('uses daily buckets for short ranges and monthly buckets for long ones', () => {
    expect(summarizeSpending(base, { id: 'this-month' }, 'all', NOW).overTime.buckets).toHaveLength(15);
    const monthly = summarizeSpending(base, { id: 'last-3-months' }, 'all', NOW).overTime;
    expect(monthly.granularity).toBe('month');
    expect(monthly.buckets.map((b) => b.amountMinor)).toEqual([1240, 2900, 5030]);
  });
});
