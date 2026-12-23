import { describe, expect, it } from 'vitest';
import { addOneMonth, detectSubscriptions, type TransactionRecord } from './detect.ts';

const now = '2026-01-15T10:00:00.000Z';
const pay = (date: string, over: Partial<TransactionRecord> = {}): TransactionRecord => ({
  date: `${date}T09:00:00.000Z`, payee: 'Gym', amountMinor: -1000, status: 'posted', kind: 'purchase', ...over,
});
const series = (dates: string[], over: Partial<TransactionRecord> = {}) => dates.map((date) => pay(date, over));
const detect = (records: TransactionRecord[], at = now) => detectSubscriptions(records, at);
const monthly = ['2025-11-10', '2025-12-10', '2026-01-10'];

describe('addOneMonth', () => {
  it('keeps the day or uses the month end', () => {
    expect(addOneMonth('2026-01-09')).toBe('2026-02-09');
    expect(addOneMonth('2026-01-31')).toBe('2026-02-28');
    expect(addOneMonth('2028-01-31')).toBe('2028-02-29');
    expect(addOneMonth('2025-03-31')).toBe('2025-04-30');
    expect(addOneMonth('2025-12-31')).toBe('2026-01-31');
  });
});

describe('detectSubscriptions', () => {
  it('detects a monthly series, counting pending payments', () => {
    const [found] = detect([...series(monthly.slice(0, 2)), pay('2026-01-10', { status: 'pending' })]);
    expect(found).toMatchObject({
      payee: 'Gym', amountMinor: 1000, lastPaymentDate: '2026-01-10', nextPaymentDate: '2026-02-10', daysOverdue: 0, paymentCount: 3,
    });
  });

  it('tolerates weekends and short months', () => {
    expect(detect(series(['2025-11-08', '2025-12-12', '2026-01-09']))).toHaveLength(1);
    const [found] = detect(series(['2025-12-31', '2026-01-31', '2026-02-28']), '2026-03-01T00:00:00Z');
    expect(found?.nextPaymentDate).toBe('2026-03-28');
    expect(detect(series(['2025-11-30', '2025-12-31', '2026-01-31']), '2026-02-01T00:00:00Z')[0]?.nextPaymentDate).toBe('2026-02-28');
  });

  it('ignores one-off, two-month, skipped-month and irregular payments', () => {
    expect(detect([pay('2026-01-10')])).toEqual([]);
    expect(detect(series(monthly.slice(1)))).toEqual([]);
    expect(detect(series(['2025-10-10', '2025-12-10', '2026-01-10']))).toEqual([]);
    expect(detect(series(['2025-11-02', '2025-12-27', '2026-01-05']))).toEqual([]);
  });

  it('needs the same amount and one payment per month', () => {
    expect(detect([pay(monthly[0]!), pay(monthly[1]!), pay(monthly[2]!, { amountMinor: -1001 })])).toEqual([]);
    expect(detect([...series(monthly), pay('2025-12-20')])).toEqual([]);
  });

  it('only looks at the latest run, and ignores other amounts to the same payee', () => {
    const [found, ...rest] = detect([
      ...series(['2025-05-01', '2025-05-20', '2025-06-10', '2025-08-10']),
      ...series(monthly),
      pay('2025-12-15', { amountMinor: -4200 }),
    ]);
    expect(rest).toEqual([]);
    expect(found?.paymentCount).toBe(3);
    // An older run does not rescue a latest run that is too short.
    expect(detect(series(['2025-06-10', '2025-07-10', '2025-08-10', '2025-12-10', '2026-01-10']))).toEqual([]);
  });

  it('keeps a series through 7 days overdue and ends it after that', () => {
    const records = series(['2025-10-08', '2025-11-08', '2025-12-08']);
    expect(detect(records)[0]).toMatchObject({ nextPaymentDate: '2026-01-08', daysOverdue: 7 });
    expect(detect(records, '2026-01-16T00:00:00Z')).toEqual([]);
  });

  it('ignores failed, cancelled, reversed, scheduled, future, incoming and own-account records', () => {
    for (const status of ['failed', 'cancelled', 'reversed', 'scheduled']) {
      expect(detect(series(monthly, { status }))).toEqual([]);
    }
    for (const kind of ['income', 'own-transfer']) expect(detect(series(monthly, { kind }))).toEqual([]);
    expect(detect(series(monthly, { amountMinor: 1000 }))).toEqual([]);
    expect(detect(series(['2025-12-20', '2026-01-20', '2026-02-20']))).toEqual([]);
  });
});
