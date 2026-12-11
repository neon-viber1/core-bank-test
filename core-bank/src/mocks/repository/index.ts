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

export type TransferStatus = 'scheduled' | 'pending' | 'posted' | 'failed' | 'cancelled' | 'reversed';

export type TransferStatusChange = {
  status: TransferStatus;
  changedAt: string;
};

export type TransferPayment = {
  id: string;
  reference: string;
  customerId: string;
  sourceAccountId: string;
  beneficiaryId: string;
  amount: Money;
  fee: Money;
  status: TransferStatus;
  createdAt: string;
  updatedAt: string;
  scheduledFor?: string;
  countedDay: string;
  statusHistory: TransferStatusChange[];
};

export type TransferLimits = {
  perPaymentMinor: number;
  perCustomerDailyMinor: number;
};

export type TransferSubmission = {
  session: DemoSession;
  sourceAccountId: string;
  beneficiaryId: string;
  amount: { minor: number; currency: string };
  fee: { minor: number; currency: string };
  idempotencyKey: string;
  scheduledFor?: string;
};

export class TransferError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'TransferError';
    this.code = code;
  }
}

export type RepositoryStore = {
  customers: Customer[];
  accounts: Account[];
  ledgerEntries: LedgerEntry[];
  beneficiaries: Beneficiary[];
  operationsUsers: OperationsUser[];
  sessions: DemoSession[];
  payments: TransferPayment[];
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
  getStore: () => RepositoryStore;
  reset: () => RepositoryStore;
  submitTransfer: (submission: TransferSubmission) => TransferPayment;
  transitionTransfer: (input: {
    session: DemoSession;
    paymentId: string;
    status: TransferStatus;
  }) => TransferPayment;
  limits: Readonly<TransferLimits>;
};

const defaultTransferLimits: TransferLimits = {
  perPaymentMinor: 100_000,
  perCustomerDailyMinor: 500_000,
};

type IdempotencyRecord = {
  payload: string;
  paymentId: string;
};

export function createRepository(options: {
  limits?: Partial<TransferLimits>;
  clock?: () => Date;
} = {}): MockRepository {
  let store = createFreshStore();
  const limits: Readonly<TransferLimits> = Object.freeze({ ...defaultTransferLimits, ...options.limits });
  const idempotency = new Map<string, IdempotencyRecord>();
  const clock = options.clock ?? (() => new Date());
  let nextPaymentNumber = 1;

  for (const [name, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new TransferError('invalid_limits', `${name} must be a nonnegative safe integer`);
    }
  }

  function authorize(session: DemoSession, at: string): void {
    const sessionExpiry = Date.parse(session.expiresAt);
    const requestTime = Date.parse(at);
    if (
      session.role !== 'customer' ||
      !store.customers.some(({ id }) => id === session.customerId) ||
      !store.sessions.some(
        (registered) =>
          registered.customerId === session.customerId &&
          registered.role === session.role &&
          registered.expiresAt === session.expiresAt,
      ) ||
      !Number.isFinite(sessionExpiry) ||
      !Number.isFinite(requestTime) ||
      sessionExpiry <= requestTime
    ) {
      throw new TransferError('unauthorized', 'A valid, unexpired customer session is required');
    }
  }

  function currentTimestamp(): string {
    const currentTime = clock();
    if (!(currentTime instanceof Date) || !Number.isFinite(currentTime.getTime())) {
      throw new TransferError('invalid_clock', 'Repository clock must return a valid date');
    }
    return currentTime.toISOString();
  }

  function parseScheduledTimestamp(value: string): string {
    const parsed = Date.parse(value);
    if (!Number.isFinite(parsed)) {
      throw new TransferError('invalid_date', 'scheduledFor must be a valid date-time');
    }
    return new Date(parsed).toISOString();
  }

  function validateMoney(value: { minor: number; currency: string }, field: string, positive: boolean): void {
    if (value.currency !== 'EUR') {
      throw new TransferError('invalid_currency', `${field} must use EUR`);
    }
    if (!Number.isSafeInteger(value.minor) || (positive ? value.minor <= 0 : value.minor < 0)) {
      throw new TransferError('invalid_amount', `${field} must be ${positive ? 'a positive' : 'a nonnegative'} safe integer`);
    }
  }

  function submitTransfer(submission: TransferSubmission): TransferPayment {
    const submittedAt = currentTimestamp();
    authorize(submission.session, submittedAt);

    const sourceAccount = store.accounts.find(({ id }) => id === submission.sourceAccountId);
    const beneficiary = store.beneficiaries.find(({ id }) => id === submission.beneficiaryId);
    if (!sourceAccount || sourceAccount.customerId !== submission.session.customerId) {
      throw new TransferError('forbidden_account', 'Source account is not owned by the customer');
    }
    if (!beneficiary || beneficiary.customerId !== submission.session.customerId) {
      throw new TransferError('forbidden_beneficiary', 'Beneficiary is not owned by the customer');
    }
    if (!submission.idempotencyKey.trim()) {
      throw new TransferError('invalid_idempotency_key', 'An idempotency key is required');
    }

    const scheduledFor = submission.scheduledFor === undefined
      ? undefined
      : parseScheduledTimestamp(submission.scheduledFor);
    const countedDay = (scheduledFor ?? submittedAt).slice(0, 10);
    const payload = JSON.stringify({
      sourceAccountId: submission.sourceAccountId,
      beneficiaryId: submission.beneficiaryId,
      amountMinor: submission.amount.minor,
      amountCurrency: submission.amount.currency,
      feeMinor: submission.fee.minor,
      feeCurrency: submission.fee.currency,
      scheduledFor,
    });
    const idempotencyKey = `${submission.session.customerId}:${submission.idempotencyKey}`;
    const existing = idempotency.get(idempotencyKey);
    if (existing) {
      if (existing.payload !== payload) {
        throw new TransferError('idempotency_conflict', 'Idempotency key was already used with a different payload');
      }
      const original = store.payments.find(({ id }) => id === existing.paymentId);
      if (!original) {
        throw new TransferError('payment_not_found', 'Original payment no longer exists');
      }
      return copyPayment(original);
    }

    if (scheduledFor && Date.parse(scheduledFor) < Date.parse(submittedAt)) {
      throw new TransferError('invalid_schedule', 'scheduledFor must not be in the past');
    }

    validateMoney(submission.amount, 'amount', true);
    validateMoney(submission.fee, 'fee', false);
    const totalMinor = submission.amount.minor + submission.fee.minor;
    if (!Number.isSafeInteger(totalMinor)) {
      throw new TransferError('invalid_amount', 'Amount plus fee must be a safe integer');
    }

    if (totalMinor > limits.perPaymentMinor) {
      throw new TransferError('payment_limit_exceeded', 'Amount plus fee exceeds the per-payment limit');
    }
    let dailyTotal = 0;
    for (const payment of store.payments) {
      if (
        payment.customerId === submission.session.customerId &&
        payment.countedDay === countedDay &&
        isCapacityConsuming(payment.status)
      ) {
        dailyTotal += payment.amount.minor + payment.fee.minor;
      }
    }
    if (!Number.isSafeInteger(dailyTotal + totalMinor) || dailyTotal + totalMinor > limits.perCustomerDailyMinor) {
      throw new TransferError('daily_limit_exceeded', 'Amount plus fee exceeds the customer daily limit');
    }
    if (sourceAccount.availableBalance.currency !== 'EUR') {
      throw new TransferError('invalid_currency', 'Available balance must use EUR');
    }
    if (!Number.isSafeInteger(sourceAccount.availableBalance.minor - totalMinor)) {
      throw new TransferError('invalid_balance', 'Available balance calculation is unsafe');
    }
    if (sourceAccount.availableBalance.minor < totalMinor) {
      throw new TransferError('insufficient_funds', 'Available EUR balance does not cover amount plus fee');
    }

    const status: TransferStatus = scheduledFor ? 'scheduled' : 'pending';
    const payment: TransferPayment = {
      id: `payment-${String(nextPaymentNumber).padStart(4, '0')}`,
      reference: `transfer-${String(nextPaymentNumber).padStart(4, '0')}`,
      customerId: submission.session.customerId,
      sourceAccountId: sourceAccount.id,
      beneficiaryId: beneficiary.id,
      amount: { minor: submission.amount.minor, currency: 'EUR' },
      fee: { minor: submission.fee.minor, currency: 'EUR' },
      status,
      createdAt: submittedAt,
      updatedAt: submittedAt,
      ...(scheduledFor ? { scheduledFor } : {}),
      countedDay,
      statusHistory: [{ status, changedAt: submittedAt }],
    };

    sourceAccount.availableBalance.minor -= totalMinor;
    store.payments.push(payment);
    idempotency.set(idempotencyKey, { payload, paymentId: payment.id });
    nextPaymentNumber += 1;
    return copyPayment(payment);
  }

  function transitionTransfer(input: {
    session: DemoSession;
    paymentId: string;
    status: TransferStatus;
  }): TransferPayment {
    const transitionedAt = currentTimestamp();
    authorize(input.session, transitionedAt);
    const payment = store.payments.find(({ id }) => id === input.paymentId);
    if (!payment || payment.customerId !== input.session.customerId) {
      throw new TransferError('payment_not_found', 'Payment is not available to this customer');
    }
    if (payment.status === input.status) return copyPayment(payment);
    if (
      payment.scheduledFor &&
      (input.status === 'pending' || input.status === 'posted') &&
      Date.parse(transitionedAt) < Date.parse(payment.scheduledFor)
    ) {
      throw new TransferError('payment_not_due', 'Scheduled payment is not due yet');
    }

    const allowed: Record<TransferStatus, TransferStatus[]> = {
      scheduled: ['pending', 'failed', 'cancelled'],
      pending: ['posted', 'failed', 'cancelled'],
      posted: ['reversed'],
      failed: [],
      cancelled: [],
      reversed: [],
    };
    if (!allowed[payment.status].includes(input.status)) {
      throw new TransferError('invalid_transition', `Cannot transition payment from ${payment.status} to ${input.status}`);
    }

    const account = store.accounts.find(({ id }) => id === payment.sourceAccountId);
    if (!account) throw new TransferError('account_not_found', 'Payment source account no longer exists');
    const totalMinor = payment.amount.minor + payment.fee.minor;
    if (input.status === 'posted') {
      if (account.currentBalance.currency !== 'EUR') {
        throw new TransferError('invalid_currency', 'Current balance must use EUR');
      }
      if (account.currentBalance.minor < totalMinor) {
        throw new TransferError('insufficient_funds', 'Current EUR balance does not cover the reserved payment');
      }
      if (!Number.isSafeInteger(account.currentBalance.minor - totalMinor)) {
        throw new TransferError('invalid_balance', 'Current balance calculation is unsafe');
      }
    } else if (input.status === 'failed' || input.status === 'cancelled' || input.status === 'reversed') {
      if (!Number.isSafeInteger(account.availableBalance.minor + totalMinor)) {
        throw new TransferError('invalid_balance', 'Available balance calculation is unsafe');
      }
      if (input.status === 'reversed' && !Number.isSafeInteger(account.currentBalance.minor + totalMinor)) {
        throw new TransferError('invalid_balance', 'Current balance calculation is unsafe');
      }
    }

    if (input.status === 'posted') {
      account.currentBalance.minor -= totalMinor;
      appendTransferPostings(store, payment, -totalMinor, transitionedAt, 'Transfer posted');
    } else if (input.status === 'failed' || input.status === 'cancelled') {
      account.availableBalance.minor += totalMinor;
    } else if (input.status === 'reversed') {
      account.currentBalance.minor += totalMinor;
      account.availableBalance.minor += totalMinor;
      appendTransferPostings(store, payment, totalMinor, transitionedAt, 'Transfer reversal');
    }

    payment.status = input.status;
    payment.updatedAt = transitionedAt;
    payment.statusHistory.push({ status: input.status, changedAt: transitionedAt });
    return copyPayment(payment);
  }

  return {
    getStore: () => store,
    limits,
    submitTransfer,
    transitionTransfer,
    reset: () => {
      store = createFreshStore();
      idempotency.clear();
      nextPaymentNumber = 1;
      return store;
    },
  };
}

function copyPayment(payment: TransferPayment): TransferPayment {
  return {
    ...payment,
    amount: { ...payment.amount },
    fee: { ...payment.fee },
    statusHistory: payment.statusHistory.map((change) => ({ ...change })),
  };
}

function isCapacityConsuming(status: TransferStatus): boolean {
  return status === 'scheduled' || status === 'pending' || status === 'posted';
}

function appendTransferPostings(
  store: RepositoryStore,
  payment: TransferPayment,
  accountAmount: number,
  createdAt: string,
  description: string,
): void {
  const postingGroupId = `posting-${payment.id}-${payment.statusHistory.length}`;
  store.ledgerEntries.push(
    {
      id: `ledger-${payment.id}-${payment.statusHistory.length}-account`,
      postingGroupId,
      accountId: payment.sourceAccountId,
      amount: { minor: accountAmount, currency: 'EUR' },
      status: 'posted',
      description,
      createdAt,
    },
    {
      id: `ledger-${payment.id}-${payment.statusHistory.length}-clearing`,
      postingGroupId,
      accountId: clearingAccountId,
      amount: { minor: -accountAmount, currency: 'EUR' },
      status: 'posted',
      description: `${description} clearing`,
      createdAt,
    },
  );
}

const defaultRepository = createRepository();

export function getStore(): RepositoryStore {
  return defaultRepository.getStore();
}

export function resetStore(): RepositoryStore {
  return defaultRepository.reset();
}
