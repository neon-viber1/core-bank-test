import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createRepository,
  TransferError,
  type DemoSession,
  type TransferSubmission,
} from './index.ts';

const raySession: DemoSession = {
  customerId: 'customer-ray-01',
  role: 'customer',
  expiresAt: '2027-01-01T00:00:00.000Z',
};
const maraSession: DemoSession = {
  customerId: 'customer-mara-02',
  role: 'customer',
  expiresAt: '2027-01-01T00:00:00.000Z',
};
const submittedAt = '2026-02-03T12:00:00.000Z';
let nextKey = 1;

function transferRepository() {
  const repository = createRepository();
  repository.getStore().sessions.push(raySession, maraSession);
  return repository;
}

function submission(overrides: Partial<TransferSubmission> = {}): TransferSubmission {
  return {
    session: raySession,
    sourceAccountId: 'acct-checking-01',
    beneficiaryId: 'beneficiary-ray-01',
    amount: { minor: 1_000, currency: 'EUR' },
    fee: { minor: 0, currency: 'EUR' },
    idempotencyKey: `key-${nextKey++}`,
    submittedAt,
    ...overrides,
  };
}

function submitOrThrow(repository: ReturnType<typeof createRepository>, input: TransferSubmission) {
  return repository.submitTransfer(input);
}

function assertTransferError(action: () => unknown, code: string): void {
  assert.throws(action, (error: unknown) => error instanceof TransferError && error.code === code);
}

function snapshot(repository: ReturnType<typeof createRepository>): string {
  return JSON.stringify(repository.getStore());
}

function assertBalancedPostingGroups(repository: ReturnType<typeof createRepository>): void {
  const groups = new Map<string, number>();
  for (const entry of repository.getStore().ledgerEntries) {
    groups.set(entry.postingGroupId, (groups.get(entry.postingGroupId) ?? 0) + entry.amount.minor);
  }
  for (const total of groups.values()) assert.equal(total, 0);
}

test('allows the exact fee-inclusive per-payment limit and rejects one minor unit over', () => {
  const repository = transferRepository();
  const checking = repository.getStore().accounts[0]!;
  checking.currentBalance.minor = 500_000;
  checking.availableBalance.minor = 500_000;

  const accepted = submitOrThrow(repository, submission({
    amount: { minor: 99_900, currency: 'EUR' },
    fee: { minor: 100, currency: 'EUR' },
    idempotencyKey: 'exact-payment-limit',
  }));
  assert.equal(accepted.amount.minor + accepted.fee.minor, 100_000);
  assert.equal(checking.availableBalance.minor, 400_000);

  const beforeRejected = snapshot(repository);
  assertTransferError(() => submitOrThrow(repository, submission({
    amount: { minor: 99_901, currency: 'EUR' },
    fee: { minor: 100, currency: 'EUR' },
    idempotencyKey: 'over-payment-limit',
  })), 'payment_limit_exceeded');
  assert.equal(snapshot(repository), beforeRejected);
});

test('uses per-repository configured limits instead of demo defaults', () => {
  const repository = createRepository({
    limits: { perPaymentMinor: 2_000, perCustomerDailyMinor: 3_000 },
  });
  repository.getStore().sessions.push(raySession);
  const first = submitOrThrow(repository, submission({
    amount: { minor: 1_900, currency: 'EUR' },
    fee: { minor: 100, currency: 'EUR' },
    idempotencyKey: 'configured-exact-payment',
  }));
  assert.equal(first.amount.minor + first.fee.minor, 2_000);
  assertTransferError(() => submitOrThrow(repository, submission({
    amount: { minor: 2_001, currency: 'EUR' },
    idempotencyKey: 'configured-payment-over',
  })), 'payment_limit_exceeded');
  assertTransferError(() => submitOrThrow(repository, submission({
    amount: { minor: 1_001, currency: 'EUR' },
    idempotencyKey: 'configured-daily-over',
  })), 'daily_limit_exceeded');

  const disabled = createRepository({ limits: { perPaymentMinor: 0 } });
  disabled.getStore().sessions.push(raySession);
  const beforeDisabled = snapshot(disabled);
  assertTransferError(() => submitOrThrow(disabled, submission({ idempotencyKey: 'zero-limit' })), 'payment_limit_exceeded');
  assert.equal(snapshot(disabled), beforeDisabled);
});

test('allows exactly 500,000 minor units per customer across accounts and isolates customers and days', () => {
  const repository = transferRepository();
  repository.getStore().accounts[0]!.availableBalance.minor = 500_000;
  repository.getStore().accounts[0]!.currentBalance.minor = 500_000;
  for (let index = 0; index < 5; index += 1) {
    submitOrThrow(repository, submission({
      sourceAccountId: index % 2 === 0 ? 'acct-checking-01' : 'acct-savings-01',
      amount: { minor: 99_900, currency: 'EUR' },
      fee: { minor: 100, currency: 'EUR' },
      idempotencyKey: `daily-${index}`,
    }));
  }
  const atLimit = snapshot(repository);
  assertTransferError(() => submitOrThrow(repository, submission({
    amount: { minor: 1, currency: 'EUR' },
    idempotencyKey: 'daily-over',
  })), 'daily_limit_exceeded');
  assert.equal(snapshot(repository), atLimit);

  submitOrThrow(repository, submission({
    session: maraSession,
    sourceAccountId: 'acct-checking-02',
    beneficiaryId: 'beneficiary-mara-01',
    amount: { minor: 100_000, currency: 'EUR' },
    idempotencyKey: 'mara-capacity',
  }));
  submitOrThrow(repository, submission({
    amount: { minor: 1, currency: 'EUR' },
    idempotencyKey: 'next-utc-day',
    submittedAt: '2026-02-04T00:00:00.000Z',
  }));
});

test('uses scheduled UTC date for daily capacity across UTC midnight', () => {
  const repository = transferRepository();
  repository.getStore().accounts[0]!.availableBalance.minor = 500_000;
  repository.getStore().accounts[0]!.currentBalance.minor = 500_000;
  const scheduled = submitOrThrow(repository, submission({
    amount: { minor: 100_000, currency: 'EUR' },
    submittedAt: '2026-02-03T23:59:59.999Z',
    scheduledFor: '2026-02-04T00:00:00.000Z',
    idempotencyKey: 'scheduled-utc-day',
  }));
  assert.equal(scheduled.status, 'scheduled');
  assert.equal(scheduled.countedDay, '2026-02-04');
  const baseline = snapshot(repository);
  for (let index = 0; index < 4; index += 1) {
    submitOrThrow(repository, submission({
      amount: { minor: 100_000, currency: 'EUR' },
      submittedAt: '2026-02-04T23:59:59.999Z',
      idempotencyKey: `scheduled-day-${index}`,
    }));
  }
  const fullDay = snapshot(repository);
  assertTransferError(() => submitOrThrow(repository, submission({
    amount: { minor: 1, currency: 'EUR' },
    submittedAt: '2026-02-04T23:59:59.999Z',
    idempotencyKey: 'scheduled-day-over',
  })), 'daily_limit_exceeded');
  assert.notEqual(fullDay, baseline);
  assert.equal(snapshot(repository), fullDay);
});

test('fee-inclusive available balance check rejects without mutating repository state', () => {
  const repository = transferRepository();
  const checking = repository.getStore().accounts[0]!;
  checking.availableBalance.minor = 1_000;
  const before = snapshot(repository);
  assertTransferError(() => submitOrThrow(repository, submission({
    amount: { minor: 900, currency: 'EUR' },
    fee: { minor: 101, currency: 'EUR' },
    idempotencyKey: 'insufficient-fee',
  })), 'insufficient_funds');
  assert.equal(snapshot(repository), before);
});

test('rejects invalid currencies and unsafe amounts or sums without mutation', () => {
  const repository = transferRepository();
  const baseline = snapshot(repository);
  const wrongCurrency = submission({
    amount: { minor: 1, currency: 'USD' },
    idempotencyKey: 'bad-currency',
  });
  assertTransferError(() => submitOrThrow(repository, wrongCurrency), 'invalid_currency');
  assert.equal(snapshot(repository), baseline);
  assertTransferError(() => submitOrThrow(repository, submission({
    fee: { minor: 1, currency: 'USD' },
    idempotencyKey: 'bad-fee-currency',
  })), 'invalid_currency');
  assert.equal(snapshot(repository), baseline);

  assertTransferError(() => submitOrThrow(repository, submission({
    amount: { minor: Number.MAX_SAFE_INTEGER + 1, currency: 'EUR' },
    idempotencyKey: 'unsafe-amount',
  })), 'invalid_amount');
  assert.equal(snapshot(repository), baseline);

  assertTransferError(() => submitOrThrow(repository, submission({
    amount: { minor: Number.MAX_SAFE_INTEGER, currency: 'EUR' },
    fee: { minor: 1, currency: 'EUR' },
    idempotencyKey: 'unsafe-sum',
  })), 'invalid_amount');
  assert.equal(snapshot(repository), baseline);
});

test('identical retries return original payment after status changes; conflicting payloads fail', () => {
  const repository = transferRepository();
  const originalInput = submission({ idempotencyKey: 'retry-key' });
  const payment = submitOrThrow(repository, originalInput);
  const account = repository.getStore().accounts[0]!;
  const afterSubmitBalance = account.availableBalance.minor;
  repository.transitionTransfer({
    session: raySession,
    paymentId: payment.id,
    status: 'posted',
    transitionedAt: '2026-02-03T12:01:00.000Z',
  });
  const currentBalance = account.currentBalance.minor;
  const retry = submitOrThrow(repository, { ...originalInput, submittedAt: '2026-02-03T12:05:00.000Z' });
  assert.strictEqual(retry, payment);
  assert.equal(account.availableBalance.minor, afterSubmitBalance);
  assert.equal(account.currentBalance.minor, currentBalance);
  assert.equal(repository.getStore().payments.length, 1);

  const beforeConflict = snapshot(repository);
  assertTransferError(() => submitOrThrow(repository, submission({
    idempotencyKey: 'retry-key',
    amount: { minor: 1_001, currency: 'EUR' },
  })), 'idempotency_conflict');
  assertTransferError(() => submitOrThrow(repository, submission({
    idempotencyKey: 'retry-key',
    amount: { minor: 1_000, currency: 'USD' },
  })), 'idempotency_conflict');
  assert.equal(snapshot(repository), beforeConflict);
});

test('failed and cancelled payments release reservations; reversal releases original daily capacity', () => {
  const repository = createRepository({
    limits: { perPaymentMinor: 100_000, perCustomerDailyMinor: 100_000 },
  });
  repository.getStore().sessions.push(raySession);
  const account = repository.getStore().accounts[0]!;
  const failed = submitOrThrow(repository, submission({
    amount: { minor: 100_000, currency: 'EUR' },
    idempotencyKey: 'will-fail',
  }));
  repository.transitionTransfer({ session: raySession, paymentId: failed.id, status: 'failed' });
  assert.equal(account.availableBalance.minor, 250_000);

  const cancelled = submitOrThrow(repository, submission({
    amount: { minor: 100_000, currency: 'EUR' },
    idempotencyKey: 'will-cancel',
  }));
  repository.transitionTransfer({ session: raySession, paymentId: cancelled.id, status: 'cancelled' });
  assert.equal(account.availableBalance.minor, 250_000);

  const posted = submitOrThrow(repository, submission({
    amount: { minor: 100_000, currency: 'EUR' },
    idempotencyKey: 'will-reverse',
  }));
  repository.transitionTransfer({ session: raySession, paymentId: posted.id, status: 'posted' });
  const fullDay = snapshot(repository);
  assertTransferError(() => submitOrThrow(repository, submission({
    amount: { minor: 1, currency: 'EUR' },
    idempotencyKey: 'posted-consumes-capacity',
  })), 'daily_limit_exceeded');
  assert.equal(snapshot(repository), fullDay);
  repository.transitionTransfer({
    session: raySession,
    paymentId: posted.id,
    status: 'reversed',
    transitionedAt: '2026-02-04T12:00:00.000Z',
  });
  assert.equal(posted.status, 'reversed');
  assert.equal(account.currentBalance.minor, 250_000);
  assert.equal(account.availableBalance.minor, 250_000);
  assertBalancedPostingGroups(repository);

  const remainingCapacity = submitOrThrow(repository, submission({
    amount: { minor: 100_000, currency: 'EUR' },
    submittedAt: '2026-02-03T23:59:59.999Z',
    idempotencyKey: 'capacity-after-reversal',
  }));
  assert.equal(remainingCapacity.status, 'pending');
  assert.equal(repository.getStore().payments.map(({ status }) => status).join(','), 'failed,cancelled,reversed,pending');
});

test('scheduled payments transition through pending to posted with reserved and current balances', () => {
  const repository = transferRepository();
  const account = repository.getStore().accounts[0]!;
  const payment = submitOrThrow(repository, submission({
    amount: { minor: 2_500, currency: 'EUR' },
    fee: { minor: 100, currency: 'EUR' },
    scheduledFor: '2026-02-05T09:00:00.000Z',
    idempotencyKey: 'scheduled-lifecycle',
  }));
  assert.equal(payment.status, 'scheduled');
  assert.equal(account.currentBalance.minor, 250_000);
  assert.equal(account.availableBalance.minor, 247_400);

  repository.transitionTransfer({ session: raySession, paymentId: payment.id, status: 'pending' });
  repository.transitionTransfer({ session: raySession, paymentId: payment.id, status: 'posted' });
  assert.equal(payment.status, 'posted');
  assert.equal(account.currentBalance.minor, 247_400);
  assert.equal(account.availableBalance.minor, 247_400);
  assert.deepEqual(payment.statusHistory.map(({ status }) => status), ['scheduled', 'pending', 'posted']);
  assertBalancedPostingGroups(repository);
});

test('same-state transitions are idempotent and terminal transitions reject without mutation', () => {
  const repository = transferRepository();
  const payment = submitOrThrow(repository, submission());
  const same = repository.transitionTransfer({ session: raySession, paymentId: payment.id, status: 'pending' });
  assert.strictEqual(same, payment);
  repository.transitionTransfer({ session: raySession, paymentId: payment.id, status: 'failed' });
  const before = snapshot(repository);
  assertTransferError(() => repository.transitionTransfer({
    session: raySession,
    paymentId: payment.id,
    status: 'posted',
  }), 'invalid_transition');
  assert.equal(snapshot(repository), before);
});

test('validates session expiry and account and beneficiary ownership', () => {
  const repository = transferRepository();
  const baseline = snapshot(repository);
  assertTransferError(() => submitOrThrow(repository, submission({
    session: { ...raySession, expiresAt: '2026-02-03T12:00:00.000Z' },
    idempotencyKey: 'expired',
  })), 'unauthorized');
  assertTransferError(() => submitOrThrow(repository, submission({
    session: maraSession,
    idempotencyKey: 'wrong-account',
  })), 'forbidden_account');
  assertTransferError(() => submitOrThrow(repository, submission({
    beneficiaryId: 'beneficiary-mara-01',
    idempotencyKey: 'wrong-beneficiary',
  })), 'forbidden_beneficiary');
  assert.equal(snapshot(repository), baseline);
});

test('competing submissions cannot exceed available balance or mutate on rejection', async () => {
  const repository = transferRepository();
  const account = repository.getStore().accounts[0]!;
  account.availableBalance.minor = 100_000;
  let snapshotWhenRejected = '';
  const firstInput = submission({
    amount: { minor: 60_000, currency: 'EUR' },
    idempotencyKey: 'race-a',
  });
  const secondInput = submission({
    amount: { minor: 60_000, currency: 'EUR' },
    idempotencyKey: 'race-b',
  });
  const outcomes = await Promise.allSettled([
    Promise.resolve().then(() => submitOrThrow(repository, firstInput)),
    Promise.resolve().then(() => {
      try {
        return submitOrThrow(repository, secondInput);
      } catch (error) {
        snapshotWhenRejected = snapshot(repository);
        throw error;
      }
    }),
  ]);
  assert.equal(outcomes.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter(({ status }) => status === 'rejected').length, 1);
  assert.equal(repository.getStore().payments.length, 1);
  assert.equal(account.availableBalance.minor, 40_000);
  const rejected = outcomes.find(({ status }) => status === 'rejected');
  assert.ok(rejected && rejected.status === 'rejected' && rejected.reason instanceof TransferError);
  assert.equal(snapshot(repository), snapshotWhenRejected);
});

test('reset clears payments, retry keys and restores deterministic fixture state', () => {
  const repository = transferRepository();
  const input = submission({ idempotencyKey: 'reset-key' });
  const first = submitOrThrow(repository, input);
  repository.reset();
  assert.equal(repository.getStore().payments.length, 0);
  repository.getStore().sessions.push(raySession);
  const afterReset = submitOrThrow(repository, input);
  assert.notStrictEqual(afterReset, first);
  assert.equal(afterReset.id, 'payment-0001');
});
