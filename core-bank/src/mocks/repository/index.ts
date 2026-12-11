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
  customerId: string;
  role: 'customer' | 'operations';
  expiresAt: string;
};

export type PaymentStatus =
  | 'scheduled'
  | 'pending'
  | 'posted'
  | 'failed'
  | 'cancelled'
  | 'reversed';

export type PaymentTransition = {
  status: PaymentStatus;
  at: string;
  description: string;
};

export type Payment = {
  id: string;
  customerId: string;
  sourceAccountId: string;
  beneficiaryId: string;
  amount: Money;
  idempotencyKey: string;
  status: PaymentStatus;
  scheduledFor?: string;
  history: PaymentTransition[];
};

export type RepositoryStore = {
  customers: Customer[];
  accounts: Account[];
  ledgerEntries: LedgerEntry[];
  beneficiaries: Beneficiary[];
  operationsUsers: OperationsUser[];
  sessions: DemoSession[];
  payments: Payment[];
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
    payments: [],
  };
}

export type MockRepository = {
  createSession: (customerId: string, role: DemoSession['role'], expiresAt: string) => DemoSession;
  getStore: () => RepositoryStore;
  getNow: () => string;
  isActiveSession: (session: DemoSession) => boolean;
  revokeSession: (session: DemoSession) => void;
  advanceTime: (milliseconds: number) => string;
  reset: () => RepositoryStore;
};

export function createRepository(): MockRepository {
  let store = createFreshStore();
  let currentTime = Date.parse(fixtureTimestamp);
  let issuedSessions = new WeakSet<DemoSession>();

  function createSession(
    customerId: string,
    role: DemoSession['role'],
    expiresAt: string,
  ): DemoSession {
    const isKnownUser =
      role === 'customer'
        ? store.customers.some((customer) => customer.id === customerId)
        : store.operationsUsers.some((user) => user.id === customerId);
    const expiry = Date.parse(expiresAt);
    if (
      !isKnownUser ||
      !Number.isFinite(expiry) ||
      new Date(expiry).toISOString() !== expiresAt ||
      expiry <= currentTime
    ) {
      throw new RangeError('Session identity or expiry is invalid');
    }
    const session = Object.freeze({ customerId, role, expiresAt });
    issuedSessions.add(session);
    store.sessions.push(session);
    return session;
  }

  return {
    createSession,
    getStore: () => store,
    getNow: () => new Date(currentTime).toISOString(),
    isActiveSession: (session) =>
      Boolean(
        session &&
        issuedSessions.has(session) &&
        store.sessions.includes(session) &&
        Date.parse(session.expiresAt) > currentTime,
      ),
    revokeSession: (session) => {
      issuedSessions.delete(session);
      store.sessions = store.sessions.filter((activeSession) => activeSession !== session);
    },
    advanceTime: (milliseconds) => {
      if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) {
        throw new RangeError('Clock advancement must be a non-negative safe integer');
      }
      const nextTime = currentTime + milliseconds;
      if (!Number.isSafeInteger(nextTime) || nextTime > 8_640_000_000_000_000) {
        throw new RangeError('Clock advancement exceeds the supported range');
      }
      currentTime = nextTime;
      return new Date(currentTime).toISOString();
    },
    reset: () => {
      store = createFreshStore();
      currentTime = Date.parse(fixtureTimestamp);
      issuedSessions = new WeakSet<DemoSession>();
      return store;
    },
  };
}

const defaultRepository = createRepository();

export function getRepository(): MockRepository {
  return defaultRepository;
}

export function getStore(): RepositoryStore {
  return defaultRepository.getStore();
}

export function resetStore(): RepositoryStore {
  return defaultRepository.reset();
}
