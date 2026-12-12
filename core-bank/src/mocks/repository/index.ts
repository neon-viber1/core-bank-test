import { registerRepositoryAccess } from './internal.ts';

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
  authenticate: (customerId: string, oneTimeCode: string) => DemoSession;
  getStore: () => RepositoryStore;
  getNow: () => string;
  isActiveSession: (session: DemoSession) => boolean;
  revokeSession: (session: DemoSession) => void;
  reset: () => RepositoryStore;
};

export type TestMockRepository = MockRepository & {
  advanceTime: (milliseconds: number) => string;
};

const demoOneTimeCodes: Record<string, string> = {
  'customer-ray-01': '246810',
  'customer-mara-02': '135790',
};
const sessionLifetimeMilliseconds = 30 * 60 * 1000;

function createRepositoryWithAccess(
  initialStore: RepositoryStore,
  exposeClockControl: boolean,
): MockRepository | TestMockRepository {
  let store = structuredClone(initialStore);
  const resetState = structuredClone(initialStore);
  let currentTime = Date.parse(fixtureTimestamp);
  let issuedSessions = new WeakSet<DemoSession>();

  function getSnapshot(): RepositoryStore {
    const snapshot = structuredClone(store);
    snapshot.sessions = [];
    snapshot.payments = [];
    return snapshot;
  }

  function advanceTime(milliseconds: number): string {
    if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) {
      throw new RangeError('Clock advancement must be a non-negative safe integer');
    }
    const nextTime = currentTime + milliseconds;
    if (!Number.isSafeInteger(nextTime) || nextTime > 8_640_000_000_000_000) {
      throw new RangeError('Clock advancement exceeds the supported range');
    }
    currentTime = nextTime;
    return new Date(currentTime).toISOString();
  }

  const repository = {
    authenticate: (customerId: string, oneTimeCode: string) => {
      const isKnownCustomer = store.customers.some((customer) => customer.id === customerId);
      if (!isKnownCustomer || demoOneTimeCodes[customerId] !== oneTimeCode) {
        throw new Error('Demo sign-in credentials are invalid');
      }
      const session: DemoSession = Object.freeze({
        customerId,
        role: 'customer',
        expiresAt: new Date(currentTime + sessionLifetimeMilliseconds).toISOString(),
      });
      issuedSessions.add(session);
      store.sessions.push(session);
      return session;
    },
    getStore: getSnapshot,
    getNow: () => new Date(currentTime).toISOString(),
    isActiveSession: (session: DemoSession) =>
      Boolean(
        session &&
        issuedSessions.has(session) &&
        store.sessions.includes(session) &&
        Date.parse(session.expiresAt) > currentTime,
      ),
    revokeSession: (session: DemoSession) => {
      issuedSessions.delete(session);
      store.sessions = store.sessions.filter((activeSession) => activeSession !== session);
    },
    reset: () => {
      store = structuredClone(resetState);
      currentTime = Date.parse(fixtureTimestamp);
      issuedSessions = new WeakSet<DemoSession>();
      return getSnapshot();
    },
  };

  const exposedRepository = exposeClockControl
    ? Object.assign(repository, { advanceTime })
    : repository;

  registerRepositoryAccess(exposedRepository, {
    getMutableStore: () => store,
    advanceTime,
  });
  return Object.freeze(exposedRepository);
}

export function createRepository(initialStore: RepositoryStore = createFreshStore()): TestMockRepository {
  return createRepositoryWithAccess(initialStore, true) as TestMockRepository;
}

const defaultRepository = createRepositoryWithAccess(createFreshStore(), false) as MockRepository;

export function getRepository(): MockRepository {
  return defaultRepository;
}

export function getStore(): RepositoryStore {
  return defaultRepository.getStore();
}

export function resetStore(): RepositoryStore {
  return defaultRepository.reset();
}
