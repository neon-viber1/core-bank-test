import { createAuthorizationContract } from '../../auth/authorization.ts';
import { getRepository, type DemoSession, type MockRepository } from '../repository/index.ts';
import { summarizeSpending, type SpendingRecord, type SpendingSummary } from './aggregate.ts';
import type { SpendingCategory } from './categorize.ts';
import { createSpendingFixtures } from './data.ts';
import type { PeriodSelection } from './periods.ts';

export * from './aggregate.ts';
export * from './categorize.ts';
export * from './periods.ts';

export type SpendingErrorCode = 'unauthenticated' | 'access-denied' | 'unavailable';

export class SpendingError extends Error {
  readonly code: SpendingErrorCode;
  constructor(code: SpendingErrorCode, message: string) {
    super(message);
    this.name = 'SpendingError';
    this.code = code;
  }
}

export type SpendingQuery = { period: PeriodSelection; category: SpendingCategory | 'all' };

export type SpendingAdapter = {
  fetchSpending: (session: DemoSession | null, query: SpendingQuery) => Promise<SpendingSummary>;
  /** Makes the next `count` requests fail with a recoverable error. */
  failNext: (count?: number) => void;
  /** Restores the seeded purchase data and clears injected failures. */
  reset: () => void;
};

export function createSpendingAdapter(
  options: { repository?: MockRepository; records?: readonly SpendingRecord[] } = {},
): SpendingAdapter {
  const repository = options.repository ?? getRepository();
  const seed = () => (options.records ? structuredClone([...options.records]) : createSpendingFixtures());
  let records = seed();
  let failures = 0;

  function authorize(session: DemoSession | null): string {
    const result = createAuthorizationContract(() => session, () => new Date(repository.getNow())).requireCustomer();
    if (result.status === 401) throw new SpendingError('unauthenticated', 'Sign in to see your spending.');
    if (result.status === 403) throw new SpendingError('access-denied', 'Only customers can see spending.');
    // Revoked, reset or never-issued sessions are not active in the repository.
    if (!session || !repository.isActiveSession(session)) {
      throw new SpendingError('unauthenticated', 'Your session has expired. Sign in again.');
    }
    return result.body.customerId;
  }

  return {
    async fetchSpending(session, query) {
      const customerId = authorize(session);
      if (failures > 0) {
        failures -= 1;
        throw new SpendingError('unavailable', 'Spending is temporarily unavailable.');
      }
      const owned = new Set(
        repository.getStore().accounts.filter((account) => account.customerId === customerId).map(({ id }) => id),
      );
      return summarizeSpending(
        records.filter((record) => owned.has(record.accountId)),
        query.period,
        query.category,
        repository.getNow(),
      );
    },
    failNext(count = 1) {
      failures = count;
    },
    reset() {
      records = seed();
      failures = 0;
    },
  };
}
