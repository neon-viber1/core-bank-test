import { createDemoGateway, type DemoRequestContext } from '../demo-pages/gateway.ts';
import { getRepositoryAccess } from '../repository/internal.ts';
import type { DemoSession, MockRepository } from '../repository/index.ts';
import type { SpendingRecord } from '../spending/aggregate.ts';
import { createSpendingFixtures } from '../spending/data.ts';
import { createRecurringFixtures } from './data.ts';
import { detectSubscriptions, type Subscription, type TransactionRecord } from './detect.ts';

export * from './detect.ts';

export type SubscriptionsSummary = {
  subscriptions: Subscription[];
  /** Sum of the listed subscriptions. */
  totalMinor: number;
};

export type SubscriptionsAdapter = {
  repository: MockRepository;
  fetchSubscriptions: (session: DemoSession | null) => Promise<SubscriptionsSummary>;
  /** Makes the next `count` requests fail with a recoverable error. */
  failNext: (count?: number) => void;
  /** Clears injected failures. */
  reset: () => void;
};

/** Debits posted to the customer's accounts that leave their own accounts. */
function ledgerTransactions({ customerId, repository }: DemoRequestContext): TransactionRecord[] {
  const store = repository.getStore();
  const owned = new Set(store.accounts.filter((account) => account.customerId === customerId).map(({ id }) => id));
  const beneficiaries = new Map(
    store.beneficiaries.filter((entry) => entry.customerId === customerId).map(({ id, name }) => [id, name]),
  );
  // Payment settlements carry a generic description; the payment record names the payee.
  // Store views hide payments, so read them from the backing store, limited to this customer.
  const { paymentLedger, getMutableStore } = getRepositoryAccess(repository);
  const paymentPayees = new Map<string, string>();
  for (const payment of getMutableStore().payments) {
    const postingGroupId = paymentLedger.get(payment.id)?.postingGroupId;
    const name = beneficiaries.get(payment.beneficiaryId);
    if (payment.customerId === customerId && postingGroupId && name) paymentPayees.set(postingGroupId, name);
  }
  const reversed = new Set(store.ledgerEntries.map((entry) => entry.reversalOfPostingGroupId));
  const ownTransfers = new Set(
    store.ledgerEntries
      .filter((entry) => owned.has(entry.accountId) && entry.amount.minor > 0)
      .map((entry) => entry.postingGroupId),
  );

  return store.ledgerEntries.flatMap((entry) => {
    const group = entry.postingGroupId;
    if (!owned.has(entry.accountId) || entry.amount.minor >= 0) return [];
    if (entry.reversalOfPostingGroupId || reversed.has(group) || ownTransfers.has(group)) return [];

    const beneficiaryId = /^Transfer \S+ to (\S+)$/.exec(entry.description)?.[1];
    const name = paymentPayees.get(group) ?? (beneficiaryId ? beneficiaries.get(beneficiaryId) : undefined);
    // Without a payee name, unrelated payments must not be grouped together.
    if (!name && (beneficiaryId || ['Payment settlement', 'Mock ledger posting'].includes(entry.description))) return [];

    return [{
      date: entry.createdAt,
      payee: name ? `Payment to ${name}` : entry.description,
      amountMinor: entry.amount.minor,
      status: entry.status,
      kind: name ? 'beneficiary-transfer' : 'purchase',
    }];
  });
}

export function createSubscriptionsAdapter(
  options: {
    repository?: MockRepository;
    /** Replaces the synthetic purchase records; the repository ledger is always read. */
    records?: readonly SpendingRecord[];
    wait?: (milliseconds: number) => Promise<void>;
  } = {},
): SubscriptionsAdapter {
  const gateway = createDemoGateway({ repository: options.repository, wait: options.wait });
  const records = structuredClone([...(options.records ?? [...createSpendingFixtures(), ...createRecurringFixtures()])]);
  gateway.repository.onReset(() => gateway.failNext(0));

  return {
    repository: gateway.repository,
    fetchSubscriptions(session) {
      return gateway.run(session, (context) => {
        if (context.isEmpty) return { subscriptions: [], totalMinor: 0 };
        const owned = new Set(
          context.repository.getStore().accounts
            .filter((account) => account.customerId === context.customerId)
            .map(({ id }) => id),
        );
        const purchases = records
          .filter((record) => owned.has(record.accountId))
          .map((record) => ({
            date: record.date,
            payee: record.description,
            amountMinor: record.amount.minor,
            status: record.status,
            kind: record.kind,
          }));
        const subscriptions = detectSubscriptions([...purchases, ...ledgerTransactions(context)], context.now);
        return { subscriptions, totalMinor: subscriptions.reduce((sum, item) => sum + item.amountMinor, 0) };
      });
    },
    failNext: gateway.failNext,
    reset() {
      gateway.failNext(0);
    },
  };
}

let shared: SubscriptionsAdapter | undefined;

export function getSubscriptionsAdapter(): SubscriptionsAdapter {
  shared ??= createSubscriptionsAdapter();
  return shared;
}
