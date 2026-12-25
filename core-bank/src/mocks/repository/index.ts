import { clearAuthenticatedSessions } from '../audit/session-authority.ts';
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
  reversalOfPostingGroupId?: string;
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

export type PostingLeg = {
  accountId: string;
  amount: Money;
};

export type LedgerReservation = {
  id: string;
  accountId: string;
  amount: Money;
  createdAt: string;
};

export type LedgerPosting = {
  postingGroupId: string;
  entries: LedgerEntry[];
};

export type LedgerErrorCode =
  | 'invalid_amount'
  | 'invalid_posting'
  | 'unbalanced_posting'
  | 'unknown_account'
  | 'insufficient_funds'
  | 'unknown_reservation'
  | 'reservation_mismatch'
  | 'unknown_posting_group'
  | 'cannot_reverse_reversal';

export class LedgerError extends Error {
  readonly code: LedgerErrorCode;

  constructor(code: LedgerErrorCode, message: string) {
    super(message);
    this.name = 'LedgerError';
    this.code = code;
  }
}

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
  /** Explicit fee supplied with the submission; this mock does not calculate fees. */
  fee: Money;
  /** UTC calendar day (YYYY-MM-DD) against which the payment counts toward the daily limit. */
  countedDay: string;
  idempotencyKey: string;
  status: PaymentStatus;
  scheduledFor?: string;
  history: PaymentTransition[];
};

export type AuditRecord = {
  actor: string;
  action: 'session.sign_in' | 'payment.submitted';
  result: 'success' | 'denied';
  timestamp: string;
  correlationId: string;
};

export type RepositoryStore = {
  customers: Customer[];
  accounts: Account[];
  ledgerEntries: readonly LedgerEntry[];
  transfers: TransferSnapshot[];
  transferIdempotencyRecords: TransferIdempotencyRecord[];
  beneficiaries: Beneficiary[];
  operationsUsers: OperationsUser[];
  sessions: DemoSession[];
  payments: Payment[];
};

const fixtureTimestamp = '2026-01-15T10:00:00.000Z';
export const clearingAccountId = 'acct-clearing-eur';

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
    ledgerEntries: freezeEntries(ledgerEntries),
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
  /** Registers a callback that runs on every reset, for state kept outside the store. */
  onReset: (listener: () => void) => () => void;
  post: (
    legs: PostingLeg[],
    options?: { description?: string; consumeReservationId?: string; allowClearingAccount?: boolean },
  ) => LedgerPosting;
  reserve: (accountId: string, amount: Money) => LedgerReservation;
  release: (reservationId: string) => LedgerReservation;
  getReservations: () => LedgerReservation[];
  reverse: (postingGroupId: string) => LedgerPosting;
};

const repositoriesByStore = new WeakMap<RepositoryStore, MockRepository>();

/** Resolves the repository that produced a store view returned by `getStore()`. */
export function getRepositoryForStore(store: RepositoryStore): MockRepository | undefined {
  return repositoriesByStore.get(store);
}

export type TestMockRepository = MockRepository & {
  advanceTime: (milliseconds: number) => string;
};

export type PaymentLedgerRecord = {
  reservationId?: string;
  postingGroupId?: string;
};

const demoOneTimeCodes: Record<string, string> = {
  'customer-ray-01': '246810',
  'customer-mara-02': '135790',
};
const sessionLifetimeMilliseconds = 30 * 60 * 1000;

export type RepositoryOptions = { openingBalances?: Record<string, number> };

function createRepositoryWithAccess(
  source: RepositoryOptions | RepositoryStore,
  exposeClockControl: boolean,
): MockRepository | TestMockRepository {
  const providedStore: RepositoryStore | undefined = 'accounts' in source ? structuredClone(source) : undefined;
  const openingBalances = { ...(providedStore ? {} : (source as RepositoryOptions).openingBalances) };
  let resetGeneration = 0n;
  let currentTime = Date.parse(fixtureTimestamp);
  let issuedSessions = new WeakSet<DemoSession>();
  let activeSessions: DemoSession[] = [];
  const paymentLedger = new Map<string, PaymentLedgerRecord>();
  const resetListeners = new Set<() => void>();
  const createInitialStore = (generation = 0n): RepositoryStore => {
    const initialStore = providedStore ? structuredClone(providedStore) : createFreshStore();
    const initialLedgerEntries = initialStore.ledgerEntries.map((entry) => ({
      ...entry,
      amount: { ...entry.amount },
    }));
    for (const [accountId, minor] of Object.entries(openingBalances)) {
      if (!Number.isSafeInteger(minor) || minor < 0) {
        throw new LedgerError('invalid_amount', 'Opening balance must be a non-negative safe integer');
      }
      const account = initialStore.accounts.find(({ id }) => id === accountId);
      if (!account) {
        throw new LedgerError('unknown_account', `Unknown account: ${accountId}`);
      }
      account.currentBalance = { minor, currency: 'EUR' };
      account.availableBalance = { minor, currency: 'EUR' };
      const openingPostingGroupId = initialLedgerEntries.find(
        (entry) => entry.accountId === accountId,
      )?.postingGroupId;
      for (const entry of initialLedgerEntries) {
        if (entry.postingGroupId === openingPostingGroupId) {
          entry.amount.minor = entry.accountId === accountId ? minor : -minor;
        }
      }
    }
    if (generation > 0n) {
      for (const entry of initialLedgerEntries) {
        entry.id = `${entry.id}-reset-${generation}`;
        entry.postingGroupId = `${entry.postingGroupId}-reset-${generation}`;
      }
    }
    initialStore.ledgerEntries = freezeEntries(initialLedgerEntries);
    return initialStore;
  };

  let store = createInitialStore();
  let ledgerEntries: readonly LedgerEntry[] = freezeEntries(store.ledgerEntries);
  const now = () => new Date(currentTime).toISOString();
  // Independent repositories stamp ledger entries with their deterministic clock.
  const ledgerNow = () => (exposeClockControl ? now() : new Date().toISOString());
  let setLedgerEntries = attachLedgerHistory(store, ledgerEntries);
  let reservations: LedgerReservation[] = [];
  let nextId = 1;
  const reversals = new Map<string, LedgerPosting>();

  const postInternal = (
    legs: PostingLeg[],
    options: {
      description?: string;
      consumeReservationId?: string;
      reversalOfPostingGroupId?: string;
    } = {},
    allowClearingAccount = false,
  ): LedgerPosting => {
    validateLegs(legs);
    const accountById = new Map(store.accounts.map((account) => [account.id, account]));
    const deltas = new Map<string, bigint>();
    let total = 0n;

    for (const leg of legs) {
      if (!leg || typeof leg.accountId !== 'string') {
        throw new LedgerError('invalid_posting', 'Each posting leg requires an account ID');
      }
      const account = accountById.get(leg.accountId);
      if (!account && !(allowClearingAccount && leg.accountId === clearingAccountId)) {
        throw new LedgerError('unknown_account', `Unknown account: ${leg.accountId}`);
      }
      validateMoney(leg.amount);
      const amount = BigInt(leg.amount.minor);
      total += amount;
      deltas.set(leg.accountId, (deltas.get(leg.accountId) ?? 0n) + amount);
    }

    if (total !== 0n) {
      throw new LedgerError('unbalanced_posting', 'Posting legs must sum to zero EUR minor units');
    }

    let reservationsAfter = reservations;
    if (options.consumeReservationId !== undefined) {
      const reservationIndex = reservations.findIndex(
        ({ id }) => id === options.consumeReservationId,
      );
      if (reservationIndex < 0) {
        throw new LedgerError('unknown_reservation', 'Reservation does not exist');
      }
      const reservation = reservations[reservationIndex]!;
      const debit = deltas.get(reservation.accountId) ?? 0n;
      if (debit !== -BigInt(reservation.amount.minor)) {
        throw new LedgerError('reservation_mismatch', 'Posting debit must match the reservation');
      }
      reservationsAfter = reservations.filter((_, index) => index !== reservationIndex);
    }

    const balancesAfter = new Map<string, { current: number; available: number }>();
    for (const account of store.accounts) {
      validateMoney(account.currentBalance);
      const current = BigInt(account.currentBalance.minor) + (deltas.get(account.id) ?? 0n);
      const held = reservationsAfter
        .filter((reservation) => reservation.accountId === account.id)
        .reduce((sum, reservation) => sum + BigInt(reservation.amount.minor), 0n);
      const available = current - held;
      if (!isSafeBigInt(current) || !isSafeBigInt(available)) {
        throw new LedgerError('invalid_amount', 'Resulting balance exceeds safe integer range');
      }
      if (available < 0n) {
        throw new LedgerError('insufficient_funds', `Insufficient available balance for ${account.id}`);
      }
      balancesAfter.set(account.id, {
        current: Number(current),
        available: Number(available),
      });
    }

    const postingGroupId = `posting-mock-${nextId}`;
    const createdAt = ledgerNow();
    const entries = legs.map((leg, index) => freezeEntry({
      id: `ledger-mock-${nextId}-${index + 1}`,
      postingGroupId,
      ...(options.reversalOfPostingGroupId
        ? { reversalOfPostingGroupId: options.reversalOfPostingGroupId }
        : {}),
      accountId: leg.accountId,
      amount: { minor: leg.amount.minor, currency: 'EUR' },
      status: 'posted',
      description: options.description ?? 'Mock ledger posting',
      createdAt,
    }));
    const ledgerEntriesAfter = freezeEntries([...ledgerEntries, ...entries]);

    for (const account of store.accounts) {
      const balance = balancesAfter.get(account.id)!;
      account.currentBalance = { minor: balance.current, currency: 'EUR' };
      account.availableBalance = { minor: balance.available, currency: 'EUR' };
    }
    reservations = reservationsAfter;
    setLedgerEntries(ledgerEntriesAfter);
    ledgerEntries = ledgerEntriesAfter;
    nextId += 1;
    return clonePosting({ postingGroupId, entries });
  };

  const post: MockRepository['post'] = (legs, options = {}) => postInternal(legs, {
    description: options.description,
    consumeReservationId: options.consumeReservationId,
  }, options.allowClearingAccount === true);

  const reserve = (accountId: string, amount: Money): LedgerReservation => {
    validateMoney(amount);
    if (amount.minor <= 0) {
      throw new LedgerError('invalid_amount', 'Reservation amount must be positive');
    }
    const account = store.accounts.find(({ id }) => id === accountId);
    if (!account) {
      throw new LedgerError('unknown_account', `Unknown account: ${accountId}`);
    }
    validateMoney(account.currentBalance);
    const held = reservations
      .filter((reservation) => reservation.accountId === accountId)
      .reduce((sum, reservation) => sum + BigInt(reservation.amount.minor), 0n);
    const available = BigInt(account.currentBalance.minor) - held;
    if (available < BigInt(amount.minor)) {
      throw new LedgerError('insufficient_funds', `Insufficient available balance for ${accountId}`);
    }
    const reservation = freezeReservation({
      id: `reservation-mock-${nextId}`,
      accountId,
      amount: { minor: amount.minor, currency: 'EUR' },
      createdAt: ledgerNow(),
    });
    reservations = [...reservations, reservation];
    account.availableBalance = { minor: Number(available - BigInt(amount.minor)), currency: 'EUR' };
    nextId += 1;
    return cloneReservation(reservation);
  };

  const release = (reservationId: string): LedgerReservation => {
    const reservationIndex = reservations.findIndex(({ id }) => id === reservationId);
    if (reservationIndex < 0) {
      throw new LedgerError('unknown_reservation', 'Reservation does not exist');
    }
    const reservation = reservations[reservationIndex]!;
    const account = store.accounts.find(({ id }) => id === reservation.accountId);
    if (!account) {
      throw new LedgerError('unknown_account', `Unknown account: ${reservation.accountId}`);
    }
    validateMoney(account.currentBalance);
    const reservationsAfter = reservations.filter((_, index) => index !== reservationIndex);
    const held = reservationsAfter
      .filter(({ accountId }) => accountId === account.id)
      .reduce((sum, item) => sum + BigInt(item.amount.minor), 0n);
    const available = BigInt(account.currentBalance.minor) - held;
    if (!isSafeBigInt(available)) {
      throw new LedgerError('invalid_amount', 'Resulting available balance exceeds safe integer range');
    }
    reservations = reservations.filter((_, index) => index !== reservationIndex);
    account.availableBalance = { minor: Number(available), currency: 'EUR' };
    return cloneReservation(reservation);
  };

  const reverse = (postingGroupId: string): LedgerPosting => {
    const existing = reversals.get(postingGroupId);
    if (existing) return clonePosting(existing);
    const originalEntries = ledgerEntries.filter((entry) => entry.postingGroupId === postingGroupId);
    if (originalEntries.length === 0) {
      throw new LedgerError('unknown_posting_group', 'Posting group does not exist');
    }
    if (originalEntries.some((entry) => entry.reversalOfPostingGroupId)) {
      throw new LedgerError('cannot_reverse_reversal', 'A reversal posting cannot be reversed');
    }
    const result = postInternal(
      originalEntries.map((entry) => ({
        accountId: entry.accountId,
        amount: { minor: -entry.amount.minor, currency: 'EUR' as const },
      })),
      { description: 'Reversal', reversalOfPostingGroupId: postingGroupId },
      true,
    );
    reversals.set(postingGroupId, result);
    return clonePosting(result);
  };

  const revokeAll = () => {
    issuedSessions = new WeakSet<DemoSession>();
    activeSessions = [];
  };

  const advanceTime = (milliseconds: number): string => {
    if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) {
      throw new RangeError('Clock advancement must be a non-negative safe integer');
    }
    const nextTime = currentTime + milliseconds;
    if (!Number.isSafeInteger(nextTime) || nextTime > 8_640_000_000_000_000) {
      throw new RangeError('Clock advancement exceeds the supported range');
    }
    currentTime = nextTime;
    return now();
  };

  const view = (): RepositoryStore => {
    const snapshot = cloneStoreForRead(store, revokeAll);
    repositoriesByStore.set(snapshot, repository as unknown as MockRepository);
    return snapshot;
  };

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
      activeSessions.push(session);
      return session;
    },
    getStore: view,
    getNow: now,
    isActiveSession: (session: DemoSession) =>
      Boolean(
        session &&
        issuedSessions.has(session) &&
        activeSessions.includes(session) &&
        Date.parse(session.expiresAt) > currentTime,
      ),
    revokeSession: (session: DemoSession) => {
      issuedSessions.delete(session);
      activeSessions = activeSessions.filter((activeSession) => activeSession !== session);
    },
    post,
    reserve,
    release,
    getReservations: () => reservations.map(cloneReservation),
    reverse,
    reset: () => {
      clearAuthenticatedSessions();
      resetGeneration += 1n;
      currentTime = Date.parse(fixtureTimestamp);
      revokeAll();
      paymentLedger.clear();
      store = createInitialStore(resetGeneration);
      ledgerEntries = freezeEntries(store.ledgerEntries);
      setLedgerEntries = attachLedgerHistory(store, ledgerEntries);
      reservations = [];
      reversals.clear();
      for (const listener of resetListeners) listener();
      return view();
    },
    onReset: (listener: () => void) => {
      resetListeners.add(listener);
      return () => {
        resetListeners.delete(listener);
      };
    },
  };

  const exposedRepository = exposeClockControl
    ? Object.assign(repository, { advanceTime })
    : repository;

  registerRepositoryAccess(exposedRepository, {
    getMutableStore: () => store,
    advanceTime,
    paymentLedger,
    postWithClearing: (legs, options) => postInternal(legs, options, true),
  });
  return Object.freeze(exposedRepository);
}

export function createRepository(
  source: RepositoryOptions | RepositoryStore = {},
): TestMockRepository {
  return createRepositoryWithAccess(source, true) as TestMockRepository;
}

function validateLegs(legs: PostingLeg[]): void {
  if (!Array.isArray(legs) || legs.length < 2) {
    throw new LedgerError('invalid_posting', 'A posting requires at least two legs');
  }
}

function validateMoney(money: Money): void {
  if (!money || money.currency !== 'EUR' || !Number.isSafeInteger(money.minor)) {
    throw new LedgerError('invalid_amount', 'Amount must be a safe integer number of EUR minor units');
  }
}

function isSafeBigInt(value: bigint): boolean {
  return value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER);
}

function freezeEntry(entry: LedgerEntry): LedgerEntry {
  Object.freeze(entry.amount);
  return Object.freeze(entry);
}

function freezeEntries(entries: readonly LedgerEntry[]): readonly LedgerEntry[] {
  return Object.freeze(entries.map((entry) => freezeEntry({ ...entry, amount: { ...entry.amount } })));
}

function attachLedgerHistory(
  store: RepositoryStore,
  initialEntries: readonly LedgerEntry[],
): (entries: readonly LedgerEntry[]) => void {
  let entries = initialEntries;
  Object.defineProperty(store, 'ledgerEntries', {
    configurable: false,
    enumerable: true,
    get: () => entries,
  });
  return (updatedEntries) => {
    entries = updatedEntries;
  };
}

function freezeReservation(reservation: LedgerReservation): LedgerReservation {
  Object.freeze(reservation.amount);
  return Object.freeze(reservation);
}

function cloneReservation(reservation: LedgerReservation): LedgerReservation {
  return { ...reservation, amount: { ...reservation.amount } };
}

function clonePosting(posting: LedgerPosting): LedgerPosting {
  return {
    postingGroupId: posting.postingGroupId,
    entries: posting.entries.map((entry) => ({ ...entry, amount: { ...entry.amount } })),
  };
}

function cloneStoreForRead(store: RepositoryStore, onSessionsReplaced: () => void): RepositoryStore {
  const snapshot = {} as RepositoryStore;
  Object.defineProperties(snapshot, {
    customers: {
      enumerable: true,
      get: () => store.customers,
      set: (customers: Customer[]) => {
        store.customers = customers;
      },
    },
    accounts: {
      enumerable: true,
      get: () => store.accounts.map((account) => ({
        ...account,
        currentBalance: { ...account.currentBalance },
        availableBalance: { ...account.availableBalance },
      })),
    },
    ledgerEntries: {
      enumerable: true,
      get: () => store.ledgerEntries,
    },
    transfers: {
      enumerable: true,
      get: () => store.transfers,
    },
    transferIdempotencyRecords: {
      enumerable: true,
      get: () => store.transferIdempotencyRecords,
    },
    payments: {
      enumerable: true,
      get: () => [],
    },
    beneficiaries: {
      enumerable: true,
      get: () => store.beneficiaries,
      set: (beneficiaries: Beneficiary[]) => {
        store.beneficiaries = beneficiaries;
      },
    },
    operationsUsers: {
      enumerable: true,
      get: () => store.operationsUsers,
      set: (operationsUsers: OperationsUser[]) => {
        store.operationsUsers = operationsUsers;
      },
    },
    sessions: {
      enumerable: true,
      get: () => store.sessions,
      set: (sessions: DemoSession[]) => {
        store.sessions = sessions;
        onSessionsReplaced();
      },
    },
  });
  return snapshot;
}

const defaultRepository = createRepositoryWithAccess({}, false) as MockRepository;

export function getRepository(): MockRepository {
  return defaultRepository;
}

export function getStore(): RepositoryStore {
  return defaultRepository.getStore();
}

export function resetStore(): RepositoryStore {
  return defaultRepository.reset();
}

export function post(
  legs: PostingLeg[],
  options?: { description?: string; consumeReservationId?: string; allowClearingAccount?: boolean },
): LedgerPosting {
  return defaultRepository.post(legs, options);
}

export function reserve(accountId: string, amount: Money): LedgerReservation {
  return defaultRepository.reserve(accountId, amount);
}

export function release(reservationId: string): LedgerReservation {
  return defaultRepository.release(reservationId);
}

export function getReservations(): LedgerReservation[] {
  return defaultRepository.getReservations();
}

export function reverse(postingGroupId: string): LedgerPosting {
  return defaultRepository.reverse(postingGroupId);
}
