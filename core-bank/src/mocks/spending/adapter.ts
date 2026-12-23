import { createAuthorizationContract } from '../../auth/authorization.ts';
import type { DemoSession, MockRepository } from '../repository/index.ts';
import { createSpendingRecords, type SpendingRecord } from './records.ts';

export class SpendingAccessError extends Error {
  constructor() {
    super('An active customer session is required to view spending.');
    this.name = 'SpendingAccessError';
  }
}

/**
 * Every record on the signed-in customer's own accounts. The customer comes from
 * the session alone, so a caller cannot ask for anyone else's history.
 */
export function readSpendingRecords(
  repository: Pick<MockRepository, 'getStore' | 'getNow' | 'isActiveSession'>,
  session: DemoSession | null | undefined,
  records: readonly SpendingRecord[] = createSpendingRecords(),
): SpendingRecord[] {
  const authorization = createAuthorizationContract(
    () => session,
    () => new Date(repository.getNow()),
  ).requireCustomer();
  if (authorization.status !== 200 || !session || !repository.isActiveSession(session)) {
    throw new SpendingAccessError();
  }

  const { customerId } = session;
  const accountIds = new Set(
    repository.getStore().accounts
      .filter((account) => account.customerId === customerId)
      .map(({ id }) => id),
  );
  return records.filter((record) => record.customerId === customerId && accountIds.has(record.accountId));
}
