import { categorize, spendingCategories, type SpendingCategory } from './categorize.ts';
import { resolvePeriod, type PeriodSelection, type ResolvedPeriod } from './periods.ts';

export type SpendingRecordKind = 'purchase' | 'income' | 'own-transfer' | 'beneficiary-transfer';

/** A synthetic account movement. `amount.minor` is signed: negative for money leaving the account. */
export type SpendingRecord = {
  id: string;
  accountId: string;
  /** ISO 8601 instant, interpreted in UTC. */
  date: string;
  description: string;
  amount: { minor: number; currency: string };
  status: string;
  kind: SpendingRecordKind;
};

export type Purchase = {
  id: string;
  accountId: string;
  date: string;
  description: string;
  /** Positive spent amount in EUR minor units. */
  amountMinor: number;
  status: 'posted' | 'pending';
  category: SpendingCategory;
};

export type CategoryTotal = { category: SpendingCategory; amountMinor: number; count: number; sharePercent: number };
export type TimeBucket = { key: string; label: string; amountMinor: number };

export type SpendingSummary = {
  period: ResolvedPeriod;
  category: SpendingCategory | 'all';
  totalMinor: number;
  count: number;
  purchases: Purchase[];
  byCategory: CategoryTotal[];
  overTime: { granularity: 'day' | 'month'; buckets: TimeBucket[] };
};

/** Only outgoing EUR purchases that are posted or pending count as spending. Unsafe or non-EUR amounts are skipped. */
export function toPurchase(record: SpendingRecord): Purchase | null {
  if (record.kind !== 'purchase') return null;
  if (record.status !== 'posted' && record.status !== 'pending') return null;
  const { minor, currency } = record.amount;
  if (currency !== 'EUR' || !Number.isSafeInteger(minor) || minor >= 0 || !Number.isSafeInteger(-minor)) return null;
  if (!Number.isFinite(Date.parse(record.date))) return null;
  return {
    id: record.id,
    accountId: record.accountId,
    date: new Date(record.date).toISOString(),
    description: record.description,
    amountMinor: -minor,
    status: record.status,
    category: categorize(record.description),
  };
}

function monthKeys(from: string, to: string): string[] {
  const keys: string[] = [];
  let year = Number(from.slice(0, 4));
  let month = Number(from.slice(5, 7));
  const last = to.slice(0, 7);
  for (;;) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    keys.push(key);
    if (key >= last) return keys;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
}

function dayKeys(from: string, to: string): string[] {
  const keys: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00.000Z`); t <= Date.parse(`${to}T00:00:00.000Z`); t += 86_400_000) {
    keys.push(new Date(t).toISOString().slice(0, 10));
  }
  return keys;
}

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function summarizeSpending(
  records: readonly SpendingRecord[],
  selection: PeriodSelection,
  category: SpendingCategory | 'all',
  nowIso: string,
): SpendingSummary {
  const period = resolvePeriod(selection, nowIso);
  const inPeriod = records
    .flatMap((record) => toPurchase(record) ?? [])
    .filter(({ date }) => {
      const dayOfPurchase = date.slice(0, 10);
      return dayOfPurchase >= period.from && dayOfPurchase <= period.to;
    });

  const periodTotal = inPeriod.reduce((sum, { amountMinor }) => sum + amountMinor, 0);
  const byCategory: CategoryTotal[] = spendingCategories.map((name) => {
    const matching = inPeriod.filter((purchase) => purchase.category === name);
    const amountMinor = matching.reduce((sum, { amountMinor: amount }) => sum + amount, 0);
    return {
      category: name,
      amountMinor,
      count: matching.length,
      // One decimal place, computed from integers.
      sharePercent: periodTotal === 0 ? 0 : Math.round((amountMinor * 1000) / periodTotal) / 10,
    };
  });

  const purchases = inPeriod
    .filter((purchase) => category === 'all' || purchase.category === category)
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const totalMinor = purchases.reduce((sum, { amountMinor }) => sum + amountMinor, 0);

  const spanDays = (Date.parse(`${period.to}T00:00:00.000Z`) - Date.parse(`${period.from}T00:00:00.000Z`)) / 86_400_000 + 1;
  const granularity = spanDays <= 31 ? 'day' : 'month';
  const keys = granularity === 'day' ? dayKeys(period.from, period.to) : monthKeys(period.from, period.to);
  const sums = new Map(keys.map((key) => [key, 0]));
  for (const purchase of purchases) {
    const key = purchase.date.slice(0, granularity === 'day' ? 10 : 7);
    sums.set(key, (sums.get(key) ?? 0) + purchase.amountMinor);
  }
  const buckets = keys.map((key) => ({
    key,
    label: granularity === 'day'
      ? `${Number(key.slice(8, 10))} ${monthNames[Number(key.slice(5, 7)) - 1]}`
      : `${monthNames[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`,
    amountMinor: sums.get(key) ?? 0,
  }));

  return { period, category, totalMinor, count: purchases.length, purchases, byCategory, overTime: { granularity, buckets } };
}
