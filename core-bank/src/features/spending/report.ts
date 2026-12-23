import type { SpendingRecord } from '../../mocks/spending/records.ts';
import { categories, categorize, type Category } from './categorize.ts';

export const periods = [
  { id: 'this-month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
  { id: 'last-3-months', label: 'Last 3 months' },
  { id: 'last-12-months', label: 'Last 12 months' },
  { id: 'custom', label: 'Custom range' },
] as const;

export type PeriodId = (typeof periods)[number]['id'];
export type CategoryFilter = Category | 'all';

/** Inclusive UTC calendar days (YYYY-MM-DD). */
export type DateRange = { from: string; to: string };

export type Purchase = {
  id: string;
  date: string;
  description: string;
  /** Positive EUR minor units spent. */
  minor: number;
  pending: boolean;
  category: Category;
};

export type CategoryTotal = { category: Category; minor: number; share: number };
export type TimeBucket = DateRange & { label: string; minor: number };

export type SpendingReport = {
  /** Purchases in the period that match the category filter, newest first. */
  purchases: Purchase[];
  total: number;
  /** Every category for the whole period, regardless of the filter. */
  byCategory: CategoryTotal[];
  periodTotal: number;
  /** The filtered purchases split across the period. */
  overTime: TimeBucket[];
};

export const earliestDate = '2000-01-01';
export const latestDate = '2099-12-31';

/** Keeps only outgoing posted or pending purchases and categorizes them. */
export function toPurchases(records: readonly SpendingRecord[]): Purchase[] {
  return records
    .filter(({ kind, status, amount }) =>
      kind === 'purchase' &&
      (status === 'posted' || status === 'pending') &&
      amount.currency === 'EUR' &&
      Number.isSafeInteger(amount.minor) &&
      amount.minor < 0)
    .map((record) => ({
      id: record.id,
      date: new Date(record.occurredAt).toISOString().slice(0, 10),
      description: record.description,
      minor: -record.amount.minor,
      pending: record.status === 'pending',
      category: categorize(record.description),
    }))
    .sort((left, right) => right.date.localeCompare(left.date) || left.id.localeCompare(right.id));
}

function utcDay(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

function parseDay(value: string): number {
  const time = Date.parse(`${value}T00:00:00.000Z`);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === value;
  return valid ? time : Number.NaN;
}

/** Turns a period choice into a date range, or explains why a custom range cannot be used. */
export function resolvePeriod(
  period: PeriodId,
  now: string,
  custom: DateRange = { from: '', to: '' },
): { range: DateRange; error?: undefined } | { range?: undefined; error: string } {
  if (period === 'custom') {
    const { from, to } = custom;
    if (!from || !to) return { error: 'Choose both a start date and an end date.' };
    if ([from, to].some((day) => Number.isNaN(parseDay(day)) || day < earliestDate || day > latestDate)) {
      return { error: 'Enter valid dates between 2000 and 2099.' };
    }
    if (to < from) return { error: 'The end date must be on or after the start date.' };
    return { range: { from, to } };
  }

  const today = new Date(now);
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  if (period === 'last-month') {
    // Day 0 is the last day of the month before.
    return { range: { from: utcDay(year, month - 1, 1), to: utcDay(year, month, 0) } };
  }
  const monthsBack = period === 'last-12-months' ? 11 : period === 'last-3-months' ? 2 : 0;
  return { range: { from: utcDay(year, month - monthsBack, 1), to: utcDay(year, month, today.getUTCDate()) } };
}

export function buildReport(
  purchases: readonly Purchase[],
  range: DateRange,
  filter: CategoryFilter = 'all',
): SpendingReport {
  const inPeriod = purchases.filter(({ date }) => date >= range.from && date <= range.to);
  const filtered = filter === 'all' ? inPeriod : inPeriod.filter(({ category }) => category === filter);
  const periodTotal = sum(inPeriod);

  return {
    purchases: filtered,
    total: sum(filtered),
    periodTotal,
    byCategory: categories.map((category) => {
      const minor = sum(inPeriod.filter((purchase) => purchase.category === category));
      return { category, minor, share: periodTotal === 0 ? 0 : minor / periodTotal };
    }),
    overTime: timeBuckets(range).map((bucket) => ({
      ...bucket,
      minor: sum(filtered.filter(({ date }) => date >= bucket.from && date <= bucket.to)),
    })),
  };
}

function sum(purchases: readonly Purchase[]): number {
  return purchases.reduce((total, { minor }) => {
    const next = total + minor;
    if (!Number.isSafeInteger(next)) throw new RangeError('Spending total exceeds the safe integer range');
    return next;
  }, 0);
}

const dayMs = 86_400_000;
const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function formatDay(day: string): string {
  return dayFormat.format(new Date(`${day}T00:00:00.000Z`));
}

/** Days for up to two weeks, weeks up to two months, then months, then years past three years. */
function timeBuckets({ from, to }: DateRange): Array<DateRange & { label: string }> {
  const start = new Date(`${from}T00:00:00.000Z`);
  const days = (parseDay(to) - parseDay(from)) / dayMs + 1;
  const months = (Number(to.slice(0, 4)) - start.getUTCFullYear()) * 12 +
    Number(to.slice(5, 7)) - start.getUTCMonth();
  const unit = days <= 14 ? 'day' : days <= 62 ? 'week' : months <= 36 ? 'month' : 'year';
  const buckets: Array<DateRange & { label: string }> = [];

  for (let first = from; first <= to;) {
    const date = new Date(`${first}T00:00:00.000Z`);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    const day = date.getUTCDate();
    const next = unit === 'day' ? utcDay(year, month, day + 1)
      : unit === 'week' ? utcDay(year, month, day + 7)
        : unit === 'month' ? utcDay(year, month + 1, 1)
          : utcDay(year + 1, 0, 1);
    const end = new Date(parseDay(next) - dayMs).toISOString().slice(0, 10);
    const last = end < to ? end : to;
    const label = unit === 'year' ? String(year)
      : unit === 'month' ? monthFormat.format(date)
        : first === last ? formatDay(first)
          : `${formatDay(first)} – ${formatDay(last)}`;
    buckets.push({ from: first, to: last, label });
    first = next;
  }
  return buckets;
}
