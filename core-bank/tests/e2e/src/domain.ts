export type Money = { minor: number; currency: 'EUR' };
export type Role = 'customer' | 'operations';
export type PaymentStatus = 'scheduled' | 'pending' | 'posted' | 'failed' | 'cancelled' | 'reversed';

type Customer = { id: string; email: string; name: string; role: Role };
type Account = {
  id: string;
  ownerId: string;
  name: string;
  maskedNumber: string;
  current: Money;
};
type Beneficiary = { id: string; ownerId: string; name: string; maskedNumber: string };
type Session = { id: string; customerId: string; role: Role; expiresAt: number };
type Posting = { id: string; paymentId: string; accountId: string; amount: Money; side: 'debit' | 'credit' };
type Payment = {
  id: string;
  reference: string;
  customerId: string;
  sourceAccountId: string;
  beneficiaryId: string;
  amount: Money;
  fee: Money;
  status: PaymentStatus;
  delivery: string;
  createdAt: string;
  history: { status: PaymentStatus; at: string }[];
  fingerprint: string;
  deliveryMode: 'immediate' | 'scheduled';
};
type Activity = { id: string; accountId: string; label: string; amount: Money; status: PaymentStatus; at: string };
type AuditEntry = { id: string; actorId: string; action: string; objectId: string; at: string };
type IdempotencyEntry = { fingerprint: string; paymentId: string };

export type TransferInput = {
  sourceAccountId: string;
  beneficiaryId: string;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
  delivery?: 'immediate' | 'scheduled';
};

export class BankError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message);
  }
}

const safeMoney = (minor: number): Money => {
  if (!Number.isSafeInteger(minor)) throw new BankError(400, 'Amount must use safe integer minor units.');
  return { minor, currency: 'EUR' };
};

export class MockBank {
  private now = Date.parse('2026-12-08T12:00:00.000Z');
  private sessionCounter = 0;
  private paymentCounter = 0;
  private referenceCounter = 0;
  private beneficiaryCounter = 0;
  private codeIssuedAt = new Map<string, number>();
  private sessions = new Map<string, Session>();
  private idempotency = new Map<string, IdempotencyEntry>();
  private referenceReservations = new Map<string, { fingerprint: string; reference: string }>();
  private audit: AuditEntry[] = [];
  private postings: Posting[] = [];
  private activities: Activity[] = [];
  private payments: Payment[] = [];
  private timeoutNext = false;
  private readonly demoCode = '246810';
  private readonly resendCooldown = 30_000;
  private readonly codeLifetime = 5 * 60_000;
  private readonly sessionLifetime = 30 * 60_000;

  readonly customers: Customer[] = [
    { id: 'customer-01', email: 'demo.customer@corebank.test', name: 'Sam Rivera', role: 'customer' },
    { id: 'customer-02', email: 'ray.penber@corebank.test', name: 'Ray Penber', role: 'customer' },
    { id: 'operations-01', email: 'demo.operations@corebank.test', name: 'Taylor Quinn', role: 'operations' },
  ];
  accounts: Account[] = [];
  beneficiaries: Beneficiary[] = [];

  constructor() {
    this.reset();
  }

  reset(): void {
    this.now = Date.parse('2026-12-08T12:00:00.000Z');
    this.paymentCounter = 0;
    this.referenceCounter = 0;
    this.beneficiaryCounter = 0;
    this.codeIssuedAt.clear();
    this.sessions.clear();
    this.idempotency.clear();
    this.referenceReservations.clear();
    this.audit = [];
    this.postings = [];
    this.payments = [];
    this.timeoutNext = false;
    this.accounts = [
      { id: 'acct-checking-01', ownerId: 'customer-01', name: 'Everyday checking', maskedNumber: '•••• 1042', current: safeMoney(10_000) },
      { id: 'acct-savings-01', ownerId: 'customer-01', name: 'Rainy day savings', maskedNumber: '•••• 8821', current: safeMoney(125_000) },
      { id: 'acct-checking-02', ownerId: 'customer-02', name: 'Everyday checking', maskedNumber: '•••• 3308', current: safeMoney(42_000) },
    ];
    this.beneficiaries = [
      { id: 'payee-01', ownerId: 'customer-01', name: 'Maya Chen', maskedNumber: '•••• 4472' },
      { id: 'payee-02', ownerId: 'customer-01', name: 'Jordan Lee', maskedNumber: '•••• 9190' },
      { id: 'payee-03', ownerId: 'customer-02', name: 'Casey Park', maskedNumber: '•••• 2814' },
    ];
    this.activities = [
      { id: 'activity-01', accountId: 'acct-checking-01', label: 'Corner Market', amount: safeMoney(-1_850), status: 'posted', at: '2026-12-07T14:15:00.000Z' },
      { id: 'activity-02', accountId: 'acct-checking-01', label: 'Salary', amount: safeMoney(250_000), status: 'posted', at: '2026-12-01T09:00:00.000Z' },
      { id: 'activity-03', accountId: 'acct-savings-01', label: 'Monthly transfer', amount: safeMoney(10_000), status: 'posted', at: '2026-11-30T10:00:00.000Z' },
    ];
  }

  currentTime(): string {
    return new Date(this.now).toISOString();
  }

  advanceTime(milliseconds: number): void {
    if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) throw new BankError(400, 'Time adjustment must be a non-negative integer.');
    this.now += milliseconds;
  }

  startLogin(email: string): { email: string; code: string; expiresAt: string } {
    const customer = this.customers.find((item) => item.email === email);
    if (!customer) throw new BankError(401, 'We could not verify that demo account.');
    const previous = this.codeIssuedAt.get(customer.id);
    if (previous !== undefined && this.now < previous + this.resendCooldown) {
      const seconds = Math.ceil((previous + this.resendCooldown - this.now) / 1_000);
      throw new BankError(429, `Please wait ${seconds} seconds before requesting a new demo code.`);
    }
    this.codeIssuedAt.set(customer.id, this.now);
    return { email, code: this.demoCode, expiresAt: new Date(this.now + this.codeLifetime).toISOString() };
  }

  login(email: string, code: string): Session {
    const customer = this.customers.find((item) => item.email === email);
    const issuedAt = customer ? this.codeIssuedAt.get(customer.id) : undefined;
    if (!customer || code !== this.demoCode || issuedAt === undefined) throw new BankError(401, 'That code is not valid. Request a new demo code.');
    if (this.now >= issuedAt + this.codeLifetime) throw new BankError(401, 'That code has expired. Request a new demo code.');
    const session: Session = {
      id: `session-${String(++this.sessionCounter).padStart(3, '0')}`,
      customerId: customer.id,
      role: customer.role,
      expiresAt: this.now + this.sessionLifetime,
    };
    this.codeIssuedAt.delete(customer.id);
    this.sessions.set(session.id, session);
    this.audit.push({ id: `audit-${this.audit.length + 1}`, actorId: customer.id, action: 'sign-in', objectId: session.id, at: this.currentTime() });
    return session;
  }

  session(sessionId?: string): Session {
    const session = sessionId ? this.sessions.get(sessionId) : undefined;
    if (!session || this.now >= session.expiresAt) {
      if (sessionId) this.sessions.delete(sessionId);
      throw new BankError(401, 'Your demo session has expired. Sign in again.');
    }
    return session;
  }

  signOut(sessionId: string | undefined): void {
    if (sessionId) this.sessions.delete(sessionId);
  }

  dashboard(sessionId?: string) {
    const session = this.session(sessionId);
    const accounts = session.role === 'customer' ? this.accounts.filter((account) => account.ownerId === session.customerId).map((account) => this.accountSummary(account)) : [];
    const beneficiaries = session.role === 'customer' ? this.beneficiaries.filter((beneficiary) => beneficiary.ownerId === session.customerId) : [];
    return { customer: this.customers.find((item) => item.id === session.customerId), accounts, beneficiaries, simulation: true };
  }

  activity(sessionId: string | undefined, query = ''): Activity[] {
    const session = this.requireCustomer(sessionId);
    const accountIds = this.accounts.filter((account) => account.ownerId === session.customerId).map((account) => account.id);
    const search = query.trim().toLocaleLowerCase();
    return this.activities.filter((item) => accountIds.includes(item.accountId) && (!search || item.label.toLocaleLowerCase().includes(search)));
  }

  createBeneficiary(sessionId: string | undefined, name: string, accountDigits: string): Beneficiary {
    const session = this.requireCustomer(sessionId);
    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 60) throw new BankError(400, 'Enter a payee name between 2 and 60 characters.');
    if (!/^\d{4}$/.test(accountDigits)) throw new BankError(400, 'Enter the final four digits of the synthetic payee account.');
    const beneficiary = {
      id: `payee-new-${String(++this.beneficiaryCounter).padStart(3, '0')}`,
      ownerId: session.customerId,
      name: trimmedName,
      maskedNumber: `•••• ${accountDigits}`,
    };
    this.beneficiaries.push(beneficiary);
    this.audit.push({ id: `audit-${this.audit.length + 1}`, actorId: session.customerId, action: 'payee-created', objectId: beneficiary.id, at: this.currentTime() });
    return beneficiary;
  }

  submitTransfer(sessionId: string | undefined, input: TransferInput, scheduled = false) {
    const session = this.requireCustomer(sessionId);
    if (input.currency !== 'EUR' || !Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new BankError(400, 'Enter a valid EUR amount.');
    if (!input.idempotencyKey.trim()) throw new BankError(400, 'A transfer key is required.');
    const source = this.accounts.find((account) => account.id === input.sourceAccountId && account.ownerId === session.customerId);
    if (!source) throw new BankError(403, 'This source account is not available to your demo profile.');
    const beneficiary = this.beneficiaries.find((item) => item.id === input.beneficiaryId && item.ownerId === session.customerId);
    if (!beneficiary) throw new BankError(403, 'This payee is not available to your demo profile.');

    const fingerprint = this.transferFingerprint(input, scheduled);
    const idempotencyKey = `${session.customerId}:${input.idempotencyKey}`;
    const prior = this.idempotency.get(idempotencyKey);
    if (prior && prior.fingerprint !== fingerprint) throw new BankError(409, 'This transfer key was already used with different details.');
    const existing = prior ? this.payments.find((payment) => payment.id === prior.paymentId) : undefined;
    if (existing && existing.status !== 'pending') return { payment: existing, replayed: true };

    const amount = safeMoney(input.amountMinor);
    const available = this.availableBalance(source.id, existing?.id);
    if (!existing && available.minor < amount.minor) throw new BankError(422, 'There is not enough available balance for this transfer.');
    if (existing && available.minor < amount.minor + existing.fee.minor) throw new BankError(422, 'There is not enough available balance for this transfer.');
    const reference = existing?.reference ?? this.reserveReference(session.customerId, input, scheduled);
    const payment = existing ?? this.newPayment(session.customerId, source.id, beneficiary.id, amount, fingerprint, input.idempotencyKey, scheduled || input.delivery === 'scheduled', reference);

    if (!existing && this.timeoutNext) {
      this.timeoutNext = false;
      payment.status = 'pending';
      this.audit.push({ id: `audit-${this.audit.length + 1}`, actorId: session.customerId, action: 'transfer-timeout', objectId: payment.id, at: this.currentTime() });
      return { payment, replayed: false, timedOut: true };
    }
    if (payment.status === 'scheduled' || payment.status === 'cancelled') return { payment, replayed: true };
    if (payment.status === 'pending' && payment.deliveryMode === 'scheduled') {
      payment.status = 'scheduled';
      payment.history.push({ status: 'scheduled', at: this.currentTime() });
      return { payment, replayed: true };
    }
    this.postPayment(payment, source, beneficiary, session.customerId);
    return { payment, replayed: Boolean(existing) };
  }

  previewReference(sessionId: string | undefined, input: TransferInput): string {
    const session = this.requireCustomer(sessionId);
    if (input.currency !== 'EUR' || !Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new BankError(400, 'Enter a valid EUR amount.');
    if (!input.idempotencyKey.trim()) throw new BankError(400, 'A transfer key is required.');
    if (!this.accounts.some((account) => account.id === input.sourceAccountId && account.ownerId === session.customerId)) throw new BankError(403, 'This source account is not available to your demo profile.');
    if (!this.beneficiaries.some((beneficiary) => beneficiary.id === input.beneficiaryId && beneficiary.ownerId === session.customerId)) throw new BankError(403, 'This payee is not available to your demo profile.');
    const prior = this.idempotency.get(`${session.customerId}:${input.idempotencyKey}`);
    if (prior) {
      if (prior.fingerprint !== this.transferFingerprint(input, false)) throw new BankError(409, 'This transfer key was already used with different details.');
      const payment = this.payments.find((item) => item.id === prior.paymentId);
      if (payment) return payment.reference;
    }
    return this.reserveReference(session.customerId, input, false);
  }

  cancelPayment(sessionId: string | undefined, paymentId: string) {
    const session = this.requireCustomer(sessionId);
    const payment = this.payments.find((item) => item.id === paymentId && item.customerId === session.customerId);
    if (!payment) throw new BankError(404, 'Transfer not found.');
    if (payment.status !== 'scheduled' && payment.status !== 'pending') throw new BankError(409, 'Only a scheduled or pending transfer can be cancelled.');
    payment.status = 'cancelled';
    payment.history.push({ status: 'cancelled', at: this.currentTime() });
    this.audit.push({ id: `audit-${this.audit.length + 1}`, actorId: session.customerId, action: 'transfer-cancelled', objectId: payment.id, at: this.currentTime() });
    return payment;
  }

  enableNextTimeout(): void {
    this.timeoutNext = true;
  }

  operationsAudit(sessionId?: string): AuditEntry[] {
    const session = this.session(sessionId);
    if (session.role !== 'operations') throw new BankError(403, 'Operations access is required.');
    return [...this.audit];
  }

  inspect() {
    return {
      accounts: this.accounts.map((account) => this.accountSummary(account)),
      payments: this.payments.map((payment) => ({ ...payment, history: [...payment.history] })),
      postings: [...this.postings],
      audit: [...this.audit],
      activeSessions: this.sessions.size,
    };
  }

  private requireCustomer(sessionId: string | undefined): Session {
    const session = this.session(sessionId);
    if (session.role !== 'customer') throw new BankError(403, 'This demo page is for customer accounts.');
    return session;
  }

  private transferFingerprint(input: TransferInput, scheduled: boolean): string {
    return JSON.stringify({
      sourceAccountId: input.sourceAccountId,
      beneficiaryId: input.beneficiaryId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      delivery: scheduled || input.delivery === 'scheduled' ? 'scheduled' : 'immediate',
    });
  }

  private reserveReference(customerId: string, input: TransferInput, scheduled: boolean): string {
    const key = `${customerId}:${input.idempotencyKey}`;
    const fingerprint = this.transferFingerprint(input, scheduled);
    const existingReservation = this.referenceReservations.get(key);
    if (existingReservation) {
      if (existingReservation.fingerprint !== fingerprint) throw new BankError(409, 'This transfer key was already used with different details.');
      return existingReservation.reference;
    }
    const reference = `SIM-EUR-${String(++this.referenceCounter).padStart(6, '0')}`;
    this.referenceReservations.set(key, { fingerprint, reference });
    return reference;
  }

  private availableBalance(accountId: string, excludedPaymentId?: string): Money {
    const account = this.accounts.find((item) => item.id === accountId)!;
    const held = this.payments
      .filter((payment) => payment.id !== excludedPaymentId && payment.sourceAccountId === accountId && (payment.status === 'scheduled' || payment.status === 'pending'))
      .reduce((total, payment) => total + payment.amount.minor + payment.fee.minor, 0);
    return safeMoney(account.current.minor - held);
  }

  private accountSummary(account: Account) {
    const pending = this.payments
      .filter((payment) => payment.sourceAccountId === account.id && (payment.status === 'scheduled' || payment.status === 'pending'))
      .reduce((total, payment) => total + payment.amount.minor + payment.fee.minor, 0);
    return { ...account, available: safeMoney(account.current.minor - pending) };
  }

  private newPayment(customerId: string, sourceAccountId: string, beneficiaryId: string, amount: Money, fingerprint: string, idempotencyKey: string, scheduled: boolean, reference: string): Payment {
    const sequence = ++this.paymentCounter;
    const payment: Payment = {
      id: `payment-${String(sequence).padStart(3, '0')}`,
      reference,
      customerId,
      sourceAccountId,
      beneficiaryId,
      amount,
      fee: safeMoney(0),
      status: scheduled ? 'scheduled' : 'pending',
      delivery: scheduled ? 'Scheduled for 9 December 2026' : 'Today · simulated instantly',
      createdAt: this.currentTime(),
      history: [{ status: scheduled ? 'scheduled' : 'pending', at: this.currentTime() }],
      fingerprint,
      deliveryMode: scheduled ? 'scheduled' : 'immediate',
    };
    this.payments.push(payment);
    this.idempotency.set(`${customerId}:${idempotencyKey}`, { fingerprint, paymentId: payment.id });
    return payment;
  }

  private postPayment(payment: Payment, source: Account, beneficiary: Beneficiary, customerId: string): void {
    const available = this.availableBalance(source.id, payment.id);
    if (available.minor < payment.amount.minor + payment.fee.minor) throw new BankError(422, 'There is not enough available balance for this transfer.');
    source.current = safeMoney(source.current.minor - payment.amount.minor - payment.fee.minor);
    this.postings.push(
      { id: `posting-${this.postings.length + 1}`, paymentId: payment.id, accountId: source.id, amount: safeMoney(-payment.amount.minor - payment.fee.minor), side: 'debit' },
      { id: `posting-${this.postings.length + 2}`, paymentId: payment.id, accountId: `beneficiary:${beneficiary.id}`, amount: payment.amount, side: 'credit' },
    );
    payment.status = 'posted';
    payment.history.push({ status: 'posted', at: this.currentTime() });
    this.activities.push({ id: `activity-${this.activities.length + 1}`, accountId: source.id, label: `Transfer to ${beneficiary.name}`, amount: safeMoney(-payment.amount.minor - payment.fee.minor), status: 'posted', at: this.currentTime() });
    this.audit.push({ id: `audit-${this.audit.length + 1}`, actorId: customerId, action: 'transfer-posted', objectId: payment.id, at: this.currentTime() });
  }
}
