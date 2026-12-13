export type CustomerRole = 'customer' | 'operations';

export interface DemoSession {
  id: string;
  customerId: string;
  role: CustomerRole;
  expiresAt: number;
}

export interface Beneficiary {
  id: string;
  customerId: string;
  name: string;
  accountIdentifier: string;
  active: boolean;
}

export interface Payment {
  id: string;
  customerId: string;
  beneficiaryId: string;
  sourceAccountId: string;
  amountMinor: number;
  currency: 'EUR';
  idempotencyKey: string;
  status: 'pending' | 'posted' | 'failed';
  failureReason?: 'beneficiary_inactive';
}

export interface Posting {
  paymentId: string;
  accountId: string;
  amountMinor: number;
  currency: 'EUR';
}

export interface BeneficiaryInput {
  name: string;
  accountIdentifier?: string;
}

export type MockErrorCode =
  | 'unauthorized'
  | 'not_found'
  | 'validation'
  | 'conflict'
  | 'beneficiary_inactive'
  | 'insufficient_funds';

export class MockError extends Error {
  constructor(
    public readonly code: MockErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'MockError';
  }
}

export function validateBeneficiaryInput(
  input: BeneficiaryInput,
  requireIdentifier: boolean,
): { name: string; accountIdentifier?: string } {
  const name = input.name.trim();
  if (!name) {
    throw new MockError('validation', 'Enter a beneficiary name.');
  }

  const normalizedIdentifier = input.accountIdentifier
    ?.replaceAll(' ', '')
    .toUpperCase();
  if (requireIdentifier && !normalizedIdentifier) {
    throw new MockError('validation', 'Enter an account identifier.');
  }
  if (
    normalizedIdentifier &&
    !/^[A-Z0-9]{5,34}$/.test(normalizedIdentifier)
  ) {
    throw new MockError(
      'validation',
      'Use 5–34 letters and numbers for the simulated account identifier.',
    );
  }

  return {
    name,
    ...(normalizedIdentifier ? { accountIdentifier: normalizedIdentifier } : {}),
  };
}

export function maskAccountIdentifier(identifier: string): string {
  return `•••• ${identifier.slice(-4)}`;
}

function createFixtures(): Beneficiary[] {
  return [
    {
      id: 'beneficiary-01',
      customerId: 'customer-01',
      name: 'Northwind Studio',
      accountIdentifier: 'SIMACCT4821',
      active: true,
    },
    {
      id: 'beneficiary-02',
      customerId: 'customer-01',
      name: 'Aster Supply',
      accountIdentifier: 'SIMACCT9164',
      active: true,
    },
    {
      id: 'beneficiary-03',
      customerId: 'customer-02',
      name: 'Juniper Works',
      accountIdentifier: 'SIMACCT1750',
      active: true,
    },
  ];
}

export class CoreBankMock {
  private beneficiaries = createFixtures();
  private sessions = new Map<string, DemoSession>();
  private payments: Payment[] = [];
  private postings: Posting[] = [];
  private nextSession = 1;
  private nextBeneficiary = 1;
  private nextPayment = 1;
  private readonly startingBalanceMinor = 100_000;

  reset(): void {
    this.beneficiaries = createFixtures();
    this.sessions.clear();
    this.payments = [];
    this.postings = [];
    this.nextBeneficiary = 1;
    this.nextPayment = 1;
  }

  signIn(
    customerId = 'customer-01',
    role: CustomerRole = 'customer',
    now = Date.now(),
    lifetimeMs = 60 * 60 * 1000,
  ): DemoSession {
    if (!['customer-01', 'customer-02'].includes(customerId)) {
      throw new MockError('unauthorized', 'This demo customer is unavailable.');
    }
    const session = {
      id: `demo-session-${this.nextSession++}`,
      customerId,
      role,
      expiresAt: now + lifetimeMs,
    };
    this.sessions.set(session.id, session);
    return { ...session };
  }

  listBeneficiaries(session: DemoSession, now = Date.now()): Beneficiary[] {
    const customerId = this.authorize(session, now);
    return this.beneficiaries
      .filter((beneficiary) => beneficiary.customerId === customerId)
      .map((beneficiary) => ({ ...beneficiary }));
  }

  createBeneficiary(
    session: DemoSession,
    input: BeneficiaryInput,
    now = Date.now(),
  ): Beneficiary {
    const customerId = this.authorize(session, now);
    const valid = validateBeneficiaryInput(input, true);
    const beneficiary: Beneficiary = {
      id: `beneficiary-new-${this.nextBeneficiary++}`,
      customerId,
      name: valid.name,
      accountIdentifier: valid.accountIdentifier!,
      active: true,
    };
    this.beneficiaries.push(beneficiary);
    return { ...beneficiary };
  }

  editBeneficiary(
    session: DemoSession,
    beneficiaryId: string,
    input: BeneficiaryInput,
    now = Date.now(),
  ): Beneficiary {
    const customerId = this.authorize(session, now);
    const beneficiary = this.getOwnedBeneficiary(customerId, beneficiaryId);
    const valid = validateBeneficiaryInput(input, false);
    beneficiary.name = valid.name;
    if (valid.accountIdentifier) {
      beneficiary.accountIdentifier = valid.accountIdentifier;
    }
    return { ...beneficiary };
  }

  deactivateBeneficiary(
    session: DemoSession,
    beneficiaryId: string,
    now = Date.now(),
  ): Beneficiary {
    const customerId = this.authorize(session, now);
    const beneficiary = this.getOwnedBeneficiary(customerId, beneficiaryId);
    beneficiary.active = false;
    return { ...beneficiary };
  }

  submitPayment(
    session: DemoSession,
    beneficiaryId: string,
    amountMinor: number,
    idempotencyKey: string,
    now = Date.now(),
  ): Payment {
    const customerId = this.authorize(session, now);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new MockError('validation', 'Enter a valid payment amount.');
    }
    if (!idempotencyKey.trim()) {
      throw new MockError('validation', 'A payment reference is required.');
    }

    const prior = this.payments.find(
      (payment) =>
        payment.customerId === customerId &&
        payment.idempotencyKey === idempotencyKey,
    );
    if (prior) {
      if (
        prior.beneficiaryId !== beneficiaryId ||
        prior.amountMinor !== amountMinor
      ) {
        throw new MockError(
          'conflict',
          'This payment reference was already used for a different payment.',
        );
      }
      return { ...prior };
    }

    const beneficiary = this.getOwnedBeneficiary(customerId, beneficiaryId);
    if (!beneficiary.active) {
      throw new MockError(
        'beneficiary_inactive',
        'This beneficiary is inactive. Choose an active beneficiary.',
      );
    }
    const accountId = customerId === 'customer-01' ? 'acct-checking-01' : 'acct-checking-02';
    if (this.availableBalanceMinor(accountId) < amountMinor) {
      throw new MockError('insufficient_funds', 'There are not enough available funds.');
    }

    const payment: Payment = {
      id: `payment-${this.nextPayment++}`,
      customerId,
      beneficiaryId,
      sourceAccountId: accountId,
      amountMinor,
      currency: 'EUR',
      idempotencyKey,
      status: 'pending',
    };
    this.payments.push(payment);
    return { ...payment };
  }

  executePayment(
    session: DemoSession,
    paymentId: string,
    now = Date.now(),
  ): Payment {
    const customerId = this.authorize(session, now);
    const payment = this.payments.find(
      (candidate) => candidate.id === paymentId && candidate.customerId === customerId,
    );
    if (!payment) {
      throw new MockError('not_found', 'Payment not found.');
    }
    if (payment.status !== 'pending') {
      return { ...payment };
    }

    const beneficiary = this.getOwnedBeneficiary(customerId, payment.beneficiaryId);
    if (!beneficiary.active) {
      payment.status = 'failed';
      payment.failureReason = 'beneficiary_inactive';
      return { ...payment };
    }
    if (this.availableBalanceMinor(payment.sourceAccountId, payment.id) < payment.amountMinor) {
      payment.status = 'failed';
      return { ...payment };
    }

    this.postings.push(
      {
        paymentId,
        accountId: payment.sourceAccountId,
        amountMinor: -payment.amountMinor,
        currency: payment.currency,
      },
      {
        paymentId,
        accountId: 'acct-simulated-clearing-01',
        amountMinor: payment.amountMinor,
        currency: payment.currency,
      },
    );
    payment.status = 'posted';
    return { ...payment };
  }

  getPayment(session: DemoSession, paymentId: string, now = Date.now()): Payment {
    const customerId = this.authorize(session, now);
    const payment = this.payments.find(
      (candidate) => candidate.id === paymentId && candidate.customerId === customerId,
    );
    if (!payment) {
      throw new MockError('not_found', 'Payment not found.');
    }
    return { ...payment };
  }

  getPostings(session: DemoSession, now = Date.now()): Posting[] {
    const customerId = this.authorize(session, now);
    const paymentIds = new Set(
      this.payments
        .filter((payment) => payment.customerId === customerId)
        .map((payment) => payment.id),
    );
    return this.postings
      .filter((posting) => paymentIds.has(posting.paymentId))
      .map((posting) => ({ ...posting }));
  }

  balance(session: DemoSession, now = Date.now()): {
    currentMinor: number;
    availableMinor: number;
  } {
    const customerId = this.authorize(session, now);
    const accountId = customerId === 'customer-01' ? 'acct-checking-01' : 'acct-checking-02';
    const currentMinor =
      this.startingBalanceMinor +
      this.postings
        .filter((posting) => posting.accountId === accountId)
        .reduce((total, posting) => total + posting.amountMinor, 0);
    return {
      currentMinor,
      availableMinor: this.availableBalanceMinor(accountId),
    };
  }

  private authorize(session: DemoSession, now: number): string {
    const registeredSession = this.sessions.get(session.id);
    if (
      !registeredSession ||
      registeredSession.customerId !== session.customerId ||
      registeredSession.role !== session.role ||
      registeredSession.expiresAt <= now
    ) {
      throw new MockError('unauthorized', 'Your demo session has expired or is invalid.');
    }
    if (registeredSession.role !== 'customer') {
      throw new MockError('unauthorized', 'Customer access is required for this action.');
    }
    return registeredSession.customerId;
  }

  private getOwnedBeneficiary(customerId: string, beneficiaryId: string): Beneficiary {
    const beneficiary = this.beneficiaries.find((candidate) => candidate.id === beneficiaryId);
    if (!beneficiary || beneficiary.customerId !== customerId) {
      throw new MockError('not_found', 'Beneficiary not found.');
    }
    return beneficiary;
  }

  private availableBalanceMinor(accountId: string, excludedPaymentId?: string): number {
    const currentMinor =
      this.startingBalanceMinor +
      this.postings
        .filter((posting) => posting.accountId === accountId)
        .reduce((total, posting) => total + posting.amountMinor, 0);
    const pendingMinor = this.payments
      .filter(
        (payment) =>
          payment.sourceAccountId === accountId &&
          payment.status === 'pending' &&
          payment.id !== excludedPaymentId,
      )
      .reduce((total, payment) => total + payment.amountMinor, 0);
    return currentMinor - pendingMinor;
  }
}
