import { parseEuroAmount } from '../demo-pages/amount.ts';
import { createDemoGateway, DemoRequestError, type DemoGatewayOptions, type DemoRequestContext } from '../demo-pages/gateway.ts';
import { createDemoStore } from '../demo-pages/storage.ts';
import type { DemoSession } from '../repository/index.ts';
import { toPurchase, type SpendingRecord } from '../spending/aggregate.ts';
import { createSpendingFixtures } from '../spending/data.ts';
import { isValidDay } from '../spending/periods.ts';

export type BudgetPeriod = Readonly<{ kind: 'month' | 'year'; value: string }>;
export type BudgetSummary = { budgetMinor: number | null; spendingMinor: number; isEmptyScenario: boolean };

type SavedBudget = { customerId: string; period: BudgetPeriod; amountMinor: number };

export class BudgetValidationError extends Error {
  constructor(readonly field: 'period' | 'amount', message: string) {
    super(message);
    this.name = 'BudgetValidationError';
  }
}

function isBudgetPeriod(period: BudgetPeriod | undefined): period is BudgetPeriod {
  if (!period || typeof period.value !== 'string' || period.value.startsWith('0000')) return false;
  if (period.kind === 'month') return isValidDay(`${period.value}-01`);
  return period.kind === 'year' && isValidDay(`${period.value}-01-01`);
}

function isBudgetList(value: unknown): value is SavedBudget[] {
  return Array.isArray(value) && value.every((item) =>
    item && typeof item.customerId === 'string' && isBudgetPeriod(item.period) &&
    Number.isSafeInteger(item.amountMinor) && item.amountMinor > 0);
}

function periodBounds(period: BudgetPeriod, now: string) {
  const firstDay = period.kind === 'month' ? `${period.value}-01` : `${period.value}-01-01`;
  const nextPeriod = new Date(`${firstDay}T00:00:00.000Z`);
  const from = nextPeriod.getTime();
  nextPeriod.setUTCMonth(nextPeriod.getUTCMonth() + (period.kind === 'month' ? 1 : 12));

  const lastInstant = nextPeriod.getTime() - 1;
  const clock = new Date(now);
  if (clock.getTime() >= lastInstant) return { from, to: lastInstant };
  return { from, to: clock.setUTCHours(23, 59, 59, 999) };
}

export function createBudgetAdapter(
  options: DemoGatewayOptions & { storage?: Storage; records?: readonly SpendingRecord[] } = {},
) {
  const gateway = createDemoGateway(options);
  const { repository } = gateway;
  const records = options.records ? structuredClone(options.records) : createSpendingFixtures();
  const store = createDemoStore<SavedBudget[]>({
    key: 'core-bank.budgets',
    seed: () => [],
    isValid: isBudgetList,
    repository,
    storage: options.storage,
  });

  function spendingFor({ customerId, now }: DemoRequestContext, period: BudgetPeriod): number {
    const { from, to } = periodBounds(period, now);
    const owned = new Set(repository.getStore().accounts
      .filter((account) => account.customerId === customerId)
      .map((account) => account.id));
    let spendingMinor = 0;
    for (const record of records) {
      if (!owned.has(record.accountId)) continue;
      const purchase = toPurchase(record);
      if (!purchase) continue;
      const purchasedAt = Date.parse(purchase.date);
      if (purchasedAt >= from && purchasedAt <= to) spendingMinor += purchase.amountMinor;
    }
    if (!Number.isSafeInteger(spendingMinor)) {
      throw new DemoRequestError('unavailable', 'Spending exceeds the supported total for this budget period.');
    }
    return spendingMinor;
  }

  function run(session: DemoSession | null, period: BudgetPeriod, change?: { amount: string } | 'remove'): Promise<BudgetSummary> {
    return gateway.run(session, (context) => {
      if (!isBudgetPeriod(period)) {
        throw new BudgetValidationError('period', 'Choose a valid calendar month or enter a four-digit year.');
      }
      if (context.isEmpty) {
        if (change) throw new DemoRequestError('unavailable', 'Switch to Normal to change budgets.');
        return { budgetMinor: null, spendingMinor: 0, isEmptyScenario: true };
      }

      const budgets = store.read();
      const matchesPeriod = (budget: SavedBudget) => budget.customerId === context.customerId &&
        budget.period.kind === period.kind && budget.period.value === period.value;
      let budgetMinor = budgets.find(matchesPeriod)?.amountMinor ?? null;
      if (change === 'remove') {
        budgetMinor = null;
      } else if (change) {
        budgetMinor = parseEuroAmount(change.amount);
        if (budgetMinor === null) {
          throw new BudgetValidationError(
            'amount',
            'Enter a EUR amount above zero and up to 90,071,992,547,409.91, with up to two decimal places.',
          );
        }
      }

      const spendingMinor = spendingFor(context, period);
      if (change) {
        const updated = budgets.filter((budget) => !matchesPeriod(budget));
        if (budgetMinor !== null) updated.push({ customerId: context.customerId, period, amountMinor: budgetMinor });
        store.write(updated);
      }
      return { budgetMinor, spendingMinor, isEmptyScenario: false };
    });
  }

  return {
    repository,
    load: (session: DemoSession | null, period: BudgetPeriod) => run(session, period),
    save: (session: DemoSession | null, period: BudgetPeriod, amount: string) => run(session, period, { amount }),
    remove: (session: DemoSession | null, period: BudgetPeriod) => run(session, period, 'remove'),
  };
}

// Register the reset hook even when the customer resets before opening Spending.
const sharedAdapter = createBudgetAdapter();

export function getBudgetAdapter() {
  return sharedAdapter;
}
