export type Money = {
  minor: number;
  currency: 'EUR';
};

export type Customer = {
  id: string;
  name: string;
};

export type Account = {
  id: string;
  customerId: string;
  kind: 'checking' | 'savings';
  maskedNumber: string;
  currentBalance: Money;
  availableBalance: Money;
};

export type LedgerEntry = {
  id: string;
  postingGroupId: string;
  accountId: string;
  amount: Money;
  status: 'posted';
  description: string;
  createdAt: string;
};

export type TransferStatus = 'pending' | 'posted' | 'failed';

export type TransferStatusTransition = {
  status: TransferStatus;
  createdAt: string;
  detail: string;
};

export type Transfer = {
  id: string;
  customerId: string;
  idempotencyKey: string;
  sourceAccountId: string;
  beneficiaryId: string;
  amount: Money;
  status: TransferStatus;
  reference: string;
  createdAt: string;
  statusHistory: TransferStatusTransition[];
};

export type TransferSnapshot = Readonly<Omit<Transfer, 'amount' | 'statusHistory'>> & {
  amount: Readonly<Money>;
  statusHistory: readonly Readonly<TransferStatusTransition>[];
};

export type TransferSubmissionPayload = {
  sourceAccountId: string;
  beneficiaryId: string;
  amount: Money;
};

export type TransferIdempotencyRecord = {
  readonly customerId: string;
  readonly key: string;
  readonly transferId: string;
  readonly payload: Readonly<{
    sourceAccountId: string;
    beneficiaryId: string;
    amount: Readonly<Money>;
  }>;
  readonly result?: TransferSnapshot;
};

export type Beneficiary = {
  id: string;
  customerId: string;
  name: string;
  maskedAccountNumber: string;
};

export type OperationsUser = {
  id: string;
  role: 'operations';
  displayName: string;
};

export type DemoSession = {
  readonly customerId: string;
  readonly role: 'customer' | 'operations';
  readonly expiresAt: string;
};

export type RepositoryStore = {
  customers: Customer[];
  accounts: Account[];
  ledgerEntries: LedgerEntry[];
  transfers: TransferSnapshot[];
  transferIdempotencyRecords: TransferIdempotencyRecord[];
  beneficiaries: Beneficiary[];
  operationsUsers: OperationsUser[];
  sessions: DemoSession[];
};

const fixtureTimestamp = '2026-01-15T10:00:00.000Z';
const clearingAccountId = 'acct-clearing-eur';

export function createFreshStore(): RepositoryStore {
  const customers: Customer[] = [
    { id: 'customer-ray-01', name: 'Ray Penber' },
    { id: 'customer-mara-02', name: 'Mara Venn' },
  ];

  const accounts: Account[] = [
    {
      id: 'acct-checking-01',
      customerId: 'customer-ray-01',
      kind: 'checking',
      maskedNumber: '•••• 0042',
      currentBalance: { minor: 250_000, currency: 'EUR' },
      availableBalance: { minor: 250_000, currency: 'EUR' },
    },
    {
      id: 'acct-savings-01',
      customerId: 'customer-ray-01',
      kind: 'savings',
      maskedNumber: '•••• 0084',
      currentBalance: { minor: 500_000, currency: 'EUR' },
      availableBalance: { minor: 500_000, currency: 'EUR' },
    },
    {
      id: 'acct-checking-02',
      customerId: 'customer-mara-02',
      kind: 'checking',
      maskedNumber: '•••• 0017',
      currentBalance: { minor: 175_500, currency: 'EUR' },
      availableBalance: { minor: 175_500, currency: 'EUR' },
    },
  ];

  const openingBalances = [
    { accountId: 'acct-checking-01', minor: 250_000, suffix: 'checking-01' },
    { accountId: 'acct-savings-01', minor: 500_000, suffix: 'savings-01' },
    { accountId: 'acct-checking-02', minor: 175_500, suffix: 'checking-02' },
  ];

  const ledgerEntries: LedgerEntry[] = openingBalances.flatMap(
    ({ accountId, minor, suffix }) => {
      const postingGroupId = `posting-opening-${suffix}`;
      return [
        {
          id: `ledger-opening-${suffix}`,
          postingGroupId,
          accountId,
          amount: { minor, currency: 'EUR' },
          status: 'posted',
          description: 'Opening balance',
          createdAt: fixtureTimestamp,
        },
        {
          id: `ledger-clearing-${suffix}`,
          postingGroupId,
          accountId: clearingAccountId,
          amount: { minor: -minor, currency: 'EUR' },
          status: 'posted',
          description: 'Opening balance clearing',
          createdAt: fixtureTimestamp,
        },
      ];
    },
  );

  return {
    customers,
    accounts,
    ledgerEntries,
    transfers: [],
    transferIdempotencyRecords: [],
    beneficiaries: [
      {
        id: 'beneficiary-ray-01',
        customerId: 'customer-ray-01',
        name: 'Ari Kato',
        maskedAccountNumber: '•••• 3321',
      },
      {
        id: 'beneficiary-mara-01',
        customerId: 'customer-mara-02',
        name: 'Nia Sol',
        maskedAccountNumber: '•••• 7750',
      },
    ],
    operationsUsers: [
      { id: 'user-operations-01', role: 'operations', displayName: 'Operations Demo' },
    ],
    sessions: [],
  };
}

export type MockRepository = {
  getStore: () => RepositoryStore;
  reset: () => RepositoryStore;
};

export function registerSession(store: RepositoryStore, session: DemoSession): DemoSession {
  const registeredSession = Object.freeze({ ...session });
  store.sessions.push(registeredSession);
  return registeredSession;
}

export function createRepository(): MockRepository {
  let store = createFreshStore();

  return {
    getStore: () => store,
    reset: () => {
      store = createFreshStore();
      return store;
    },
  };
}

const defaultRepository = createRepository();

export function getStore(): RepositoryStore {
  return defaultRepository.getStore();
}

export function resetStore(): RepositoryStore {
  return defaultRepository.reset();
}
