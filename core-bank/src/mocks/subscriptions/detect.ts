/** Finds monthly recurring payments in a list of transactions. All dates are UTC calendar days. */

export type TransactionRecord = {
  date: string;
  payee: string;
  /** Signed EUR minor units; outgoing payments are negative. */
  amountMinor: number;
  status: string;
  kind: string;
};

export type Subscription = {
  id: string;
  payee: string;
  /** Positive EUR minor units paid each month. */
  amountMinor: number;
  /** YYYY-MM-DD */
  lastPaymentDate: string;
  /** YYYY-MM-DD */
  nextPaymentDate: string;
  /** 0 unless the next payment date has passed. */
  daysOverdue: number;
  /** Number of payments in the current consecutive run. */
  paymentCount: number;
};

export const minimumPayments = 3;
export const graceDays = 7;
/** How far a payment may land from "one month after the previous one" (weekends, holidays). */
export const toleranceDays = 5;

const dayMilliseconds = 86_400_000;
const countedStatuses = new Set(['posted', 'pending']);
const countedKinds = new Set(['purchase', 'beneficiary-transfer']);

const toDay = (time: number) => Math.floor(time / dayMilliseconds);
const isoDay = (day: number) => new Date(day * dayMilliseconds).toISOString().slice(0, 10);
const monthOf = (day: number) => {
  const date = new Date(day * dayMilliseconds);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
};

/** The same day of the following month, or that month's last day if the date does not exist. */
export function addOneMonth(isoDate: string): string {
  const date = new Date(isoDate);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay))).toISOString().slice(0, 10);
}

/** Length of the latest run of one payment per consecutive month, roughly a month apart. */
function latestRunLength(days: readonly number[]): number {
  const perMonth = new Map<number, number>();
  for (const day of days) perMonth.set(monthOf(day), (perMonth.get(monthOf(day)) ?? 0) + 1);
  let length = 0;
  for (let index = days.length - 1; index >= 0; index -= 1) {
    const day = days[index]!;
    if (perMonth.get(monthOf(day)) !== 1) break;
    if (length > 0) {
      const next = days[index + 1]!;
      const expected = toDay(Date.parse(addOneMonth(isoDay(day))));
      if (monthOf(next) - monthOf(day) !== 1 || Math.abs(next - expected) > toleranceDays) break;
    }
    length += 1;
  }
  return length;
}

export function detectSubscriptions(records: readonly TransactionRecord[], nowIso: string): Subscription[] {
  const now = Date.parse(nowIso);
  const groups = new Map<string, { payee: string; amountMinor: number; days: number[] }>();

  for (const record of records) {
    const time = Date.parse(record.date);
    if (!countedStatuses.has(record.status) || !countedKinds.has(record.kind)) continue;
    if (!Number.isSafeInteger(record.amountMinor) || record.amountMinor >= 0 || !(time <= now)) continue;
    const payee = record.payee.trim().replace(/\s+/g, ' ');
    const id = `${payee.toLowerCase()}|${-record.amountMinor}`;
    const group = groups.get(id) ?? { payee, amountMinor: -record.amountMinor, days: [] };
    group.days.push(toDay(time));
    groups.set(id, group);
  }

  const found: Subscription[] = [];
  for (const [id, { payee, amountMinor, days }] of groups) {
    days.sort((a, b) => a - b);
    const paymentCount = latestRunLength(days);
    if (paymentCount < minimumPayments) continue;
    const lastPaymentDate = isoDay(days[days.length - 1]!);
    const nextPaymentDate = addOneMonth(lastPaymentDate);
    const daysOverdue = Math.max(0, toDay(now) - toDay(Date.parse(nextPaymentDate)));
    if (daysOverdue > graceDays) continue;
    found.push({ id, payee, amountMinor, lastPaymentDate, nextPaymentDate, daysOverdue, paymentCount });
  }
  return found.sort((a, b) => a.nextPaymentDate.localeCompare(b.nextPaymentDate) || a.payee.localeCompare(b.payee));
}
