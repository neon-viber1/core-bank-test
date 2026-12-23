import { describe, expect, it } from 'vitest';
import { createSpendingRecords, type SpendingRecord } from '../../mocks/spending/records.ts';
import { categories } from './categorize.ts';
import { buildReport, resolvePeriod, toPurchases, type CategoryFilter, type PeriodId } from './report.ts';

const now = '2026-01-15T10:00:00Z';

function record(date: string, description: string, minor: number, overrides: Partial<SpendingRecord> = {}): SpendingRecord {
  return {
    id: `${date}-${description}-${minor}`,
    customerId: 'customer-ray-01',
    accountId: 'acct-checking-01',
    occurredAt: `${date}T12:00:00.000Z`,
    description,
    amount: { minor, currency: 'EUR' },
    kind: 'purchase',
    status: 'posted',
    ...overrides,
  };
}

function report(records: SpendingRecord[], period: PeriodId, filter: CategoryFilter = 'all', custom = { from: '', to: '' }) {
  const resolved = resolvePeriod(period, now, custom);
  if (!resolved.range) throw new Error(resolved.error);
  return buildReport(toPurchases(records), resolved.range, filter);
}

const example = [
  record('2026-01-05', 'Green Basket Supermarket', -4250),
  record('2026-01-10', 'Corner Cafe', -780),
  record('2025-12-20', 'City Transit Ticket', -2900),
  record('2025-11-03', 'Central Pharmacy', -1240),
  record('2026-01-02', 'Salary', 200_000, { kind: 'income' }),
];

describe('spending report', () => {
  it.each([
    ['this-month', 'all', 5030],
    ['last-month', 'all', 2900],
    ['last-3-months', 'all', 9170],
    ['this-month', 'Dining', 780],
  ] as const)('totals the example purchases for %s / %s', (period, filter, total) => {
    expect(report(example, period, filter).total).toBe(total);
  });

  it('resolves each period in UTC calendar days relative to the current date', () => {
    expect(resolvePeriod('this-month', now).range).toEqual({ from: '2026-01-01', to: '2026-01-15' });
    expect(resolvePeriod('last-month', now).range).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(resolvePeriod('last-3-months', now).range).toEqual({ from: '2025-11-01', to: '2026-01-15' });
    expect(resolvePeriod('last-12-months', now).range).toEqual({ from: '2025-02-01', to: '2026-01-15' });
    expect(resolvePeriod('last-month', '2024-03-31T23:59:59Z').range).toEqual({ from: '2024-02-01', to: '2024-02-29' });
  });

  it('includes both boundary days, in UTC', () => {
    const edges = [
      record('2025-12-31', 'before', -1),
      record('2026-01-01', 'first', -10, { occurredAt: '2026-01-01T00:00:00.000Z' }),
      record('2026-01-15', 'last', -100, { occurredAt: '2026-01-15T23:59:59.999Z' }),
      record('2026-01-16', 'after', -1000),
    ];
    expect(report(edges, 'this-month').total).toBe(110);
    expect(report(edges, 'custom', 'all', { from: '2026-01-15', to: '2026-01-15' }).total).toBe(100);
    expect(report(edges, 'custom', 'all', { from: '2025-12-31', to: '2026-01-01' }).total).toBe(11);
  });

  it.each([
    ['', '2026-01-10', 'Choose both'],
    ['2026-01-10', '', 'Choose both'],
    ['2026-01-10', '2026-01-09', 'on or after'],
    ['2026-02-30', '2026-03-01', 'valid dates'],
    ['0002-01-01', '2026-01-01', 'valid dates'],
    ['2026-01-01', '2100-01-01', 'valid dates'],
  ])('rejects the custom range "%s" to "%s"', (from, to, message) => {
    const resolved = resolvePeriod('custom', now, { from, to });
    expect(resolved.range).toBeUndefined();
    expect(resolved.error).toContain(message);
  });

  it('counts only outgoing posted and pending purchases', () => {
    const records = [
      record('2026-01-02', 'posted', -1),
      record('2026-01-02', 'pending', -2, { status: 'pending' }),
      record('2026-01-02', 'failed', -4, { status: 'failed' }),
      record('2026-01-02', 'cancelled', -8, { status: 'cancelled' }),
      record('2026-01-02', 'reversed', -16, { status: 'reversed' }),
      record('2026-01-02', 'income', 32, { kind: 'income' }),
      record('2026-01-02', 'own', -64, { kind: 'own-transfer' }),
      record('2026-01-02', 'payee', -128, { kind: 'beneficiary-transfer' }),
      record('2026-01-02', 'incoming purchase', 256),
    ];
    const result = report(records, 'this-month');
    expect(result.total).toBe(3);
    expect(result.purchases.map(({ description, pending }) => [description, pending])).toEqual([
      ['pending', true],
      ['posted', false],
    ]);
  });

  it('lists newest first and keeps the category chart unfiltered', () => {
    const result = report(example, 'last-3-months', 'Dining');
    expect(result.purchases.map(({ description }) => description)).toEqual(['Corner Cafe']);
    expect(report(example, 'last-3-months').purchases.map(({ date }) => date)).toEqual(
      ['2026-01-10', '2026-01-05', '2025-12-20', '2025-11-03'],
    );
    expect(result.periodTotal).toBe(9170);
    expect(result.byCategory.map(({ category }) => category)).toEqual([...categories]);
    expect(result.byCategory.find(({ category }) => category === 'Groceries')).toMatchObject({ minor: 4250, share: 4250 / 9170 });
    expect(result.overTime.map(({ label, minor }) => [label, minor])).toEqual([
      ['Nov 2025', 0], ['Dec 2025', 0], ['Jan 2026', 780],
    ]);
  });

  it.each([
    ['2026-01-01', '2026-01-01', 1],
    ['2026-01-01', '2026-01-14', 14],
    ['2026-01-01', '2026-01-15', 3],
    ['2025-12-01', '2026-01-31', 9],
    ['2025-11-15', '2026-01-31', 3],
    ['2023-02-01', '2026-01-31', 36],
    ['2000-01-01', '2099-12-31', 100],
  ])('splits %s to %s into contiguous buckets', (from, to, count) => {
    const { overTime } = buildReport([], { from, to });
    expect(overTime).toHaveLength(count);
    expect(overTime[0]!.from).toBe(from);
    expect(overTime.at(-1)!.to).toBe(to);
    for (const [index, bucket] of overTime.slice(1).entries()) {
      expect(Date.parse(bucket.from) - Date.parse(overTime[index]!.to)).toBe(86_400_000);
    }
  });

  it('seeds every customer with every category over at least three months up to now', () => {
    for (const customerId of ['customer-ray-01', 'customer-mara-02']) {
      const purchases = toPurchases(createSpendingRecords().filter((item) => item.customerId === customerId));
      expect(new Set(purchases.map(({ category }) => category))).toEqual(new Set(categories));
      for (const month of ['2025-11', '2025-12', '2026-01']) {
        expect(purchases.some(({ date }) => date.startsWith(month))).toBe(true);
      }
      expect(purchases.every(({ date }) => date <= '2026-01-15')).toBe(true);
    }
  });
});
