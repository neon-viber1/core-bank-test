import { getStore, type DemoSession, type LedgerEntry, type RepositoryStore } from './repository/index.ts';

export const activityStatuses = ['posted', 'pending', 'failed', 'reversed', 'scheduled', 'cancelled'] as const;
export type ActivityStatus = (typeof activityStatuses)[number];

export type ActivityTransaction = {
  id: string;
  customerId: string;
  accountId: string;
  date: string;
  merchant?: string;
  counterparty?: string;
  description: string;
  amount: { minor: number; currency: 'EUR' };
  status: ActivityStatus;
};

export type ActivityFilters = {
  accountId?: string;
  startDate?: string;
  endDate?: string;
  status?: ActivityStatus | '';
  merchant?: string;
};

export type ActivityPage = {
  items: ActivityTransaction[];
  page: number;
  pageCount: number;
  total: number;
};

export class ActivityAccessError extends Error {
  constructor() {
    super('An active customer session is required to view this activity.');
    this.name = 'ActivityAccessError';
  }
}

export class ActivityValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ActivityValidationError';
  }
}

const pageSize = 10;

export function createActivityAdapter(
  repository: { getStore: () => RepositoryStore } = { getStore },
  now: () => number = Date.now,
) {
  function authorize(session: DemoSession | null | undefined, store: RepositoryStore): string {
    if (
      !session ||
      session.role !== 'customer' ||
      !store.sessions.includes(session) ||
      !Number.isFinite(Date.parse(session.expiresAt)) ||
      Date.parse(session.expiresAt) <= now()
    ) {
      throw new ActivityAccessError();
    }
    return session.customerId;
  }

  function transactionsFor(customerId: string, store: RepositoryStore): ActivityTransaction[] {
    const accounts = new Map(
      store.accounts
        .filter((account) => account.customerId === customerId)
        .map((account) => [account.id, account]),
    );

    return (store.ledgerEntries as Array<LedgerEntry & {
      status?: string;
      merchant?: string;
      counterparty?: string;
    }>)
      .flatMap((entry) => {
        const account = accounts.get(entry.accountId);
        if (!account || !Number.isSafeInteger(entry.amount.minor) || entry.amount.currency !== 'EUR') {
          return [];
        }

        // Entries with a missing or unrecognised status are excluded rather than shown as settled.
        if (!activityStatuses.includes(entry.status as ActivityStatus)) return [];
        const status = entry.status as ActivityStatus;
        const createdAt = Date.parse(entry.createdAt);
        if (!Number.isFinite(createdAt)) return [];

        return [{
          id: entry.id,
          customerId,
          accountId: entry.accountId,
          date: new Date(createdAt).toISOString(),
          merchant: entry.merchant,
          counterparty: entry.counterparty,
          description: entry.description,
          amount: { minor: entry.amount.minor, currency: 'EUR' as const },
          status,
        }];
      });
  }

  function validateDate(value: string | undefined, label: string): string | undefined {
    if (!value) return undefined;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new ActivityValidationError(`Enter a valid ${label} date.`);
    }
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
      throw new ActivityValidationError(`Enter a valid ${label} date.`);
    }
    return value;
  }

  function list(session: DemoSession | null | undefined, filters: ActivityFilters = {}, requestedPage = 1): ActivityPage {
    const store = repository.getStore();
    const customerId = authorize(session, store);
    if (filters.accountId && !store.accounts.some(
      (account) => account.id === filters.accountId && account.customerId === customerId,
    )) {
      throw new ActivityAccessError();
    }

    const startDate = validateDate(filters.startDate, 'start');
    const endDate = validateDate(filters.endDate, 'end');
    if (startDate && endDate && startDate > endDate) {
      throw new ActivityValidationError('The start date must be on or before the end date.');
    }

    const merchantQuery = filters.merchant?.trim().toLocaleLowerCase() ?? '';
    const filtered = transactionsFor(customerId, store)
      .filter((transaction) => !filters.accountId || transaction.accountId === filters.accountId)
      .filter((transaction) => !startDate || transaction.date.slice(0, 10) >= startDate)
      .filter((transaction) => !endDate || transaction.date.slice(0, 10) <= endDate)
      .filter((transaction) => !filters.status || transaction.status === filters.status)
      .filter((transaction) => {
        if (!merchantQuery) return true;
        return [transaction.merchant, transaction.counterparty, transaction.description]
          .some((value) => value?.toLocaleLowerCase().includes(merchantQuery));
      })
      .sort((left, right) => right.date.localeCompare(left.date) || left.id.localeCompare(right.id));

    const pageCount = Math.ceil(filtered.length / pageSize);
    const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), Math.max(1, pageCount));
    const offset = (page - 1) * pageSize;
    return { items: filtered.slice(offset, offset + pageSize), page, pageCount, total: filtered.length };
  }

  function getReceipt(session: DemoSession | null | undefined, transactionId: string): ActivityTransaction | null {
    const store = repository.getStore();
    const customerId = authorize(session, store);
    return transactionsFor(customerId, store).find(({ id }) => id === transactionId) ?? null;
  }

  return { list, getReceipt };
}

export const activityStatusText: Record<ActivityStatus, { label: string; explanation: string }> = {
  posted: { label: 'Posted', explanation: 'This transaction is complete and included in your account balance.' },
  pending: { label: 'Pending', explanation: 'This transaction is still processing and may affect your available balance.' },
  failed: { label: 'Failed', explanation: 'This transaction did not complete and no final debit was made.' },
  reversed: { label: 'Reversed', explanation: 'This transaction was reversed and the funds were returned.' },
  scheduled: { label: 'Scheduled', explanation: 'This transaction is scheduled to be processed later.' },
  cancelled: { label: 'Cancelled', explanation: 'This transaction was cancelled and will not be processed.' },
};
