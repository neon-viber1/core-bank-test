import { expect, test } from 'vitest';
import { createPaymentService, PaymentError } from './index.ts';
import { createFreshStore, createRepository, getRepository, resetStore } from '../repository/index.ts';

const assert = {
  equal: (actual: unknown, expected: unknown) => expect(actual).toBe(expected),
  deepEqual: (actual: unknown, expected: unknown) => expect(actual).toEqual(expected),
  match: (actual: string, pattern: RegExp) => expect(actual).toMatch(pattern),
  throws: (action: () => unknown, accept: RegExp | (new (...args: never[]) => Error) | ((error: unknown) => boolean)) => {
    let thrown: unknown;
    let didThrow = false;
    try {
      action();
    } catch (error) {
      thrown = error;
      didThrow = true;
    }
    expect(didThrow, 'expected the action to throw').toBe(true);
    if (accept instanceof RegExp) expect(String((thrown as Error)?.message ?? thrown)).toMatch(accept);
    else if (typeof accept === 'function' && accept.prototype instanceof Error) expect(thrown).toBeInstanceOf(accept);
    else expect((accept as (error: unknown) => boolean)(thrown)).toBe(true);
  },
};

const startingBalance = 250_000;
const transfer = {
  sourceAccountId: 'acct-checking-01',
  beneficiaryId: 'beneficiary-ray-01',
  amount: { minor: 2_500, currency: 'EUR' as const },
  idempotencyKey: 'transfer-25-eur',
};

function setup(initialStore = createFreshStore()) {
  const repository = createRepository(initialStore);
  const service = createPaymentService(repository);
  const session = repository.authenticate('customer-ray-01', '246810');
  return { repository, service, session };
}

function expectPaymentError(code: PaymentError['code']) {
  return (error: unknown) => error instanceof PaymentError && error.code === code;
}

function paymentLedgerGroups(repository: ReturnType<typeof createRepository>, paymentId: string) {
  return repository
    .getStore()
    .ledgerEntries.filter((entry) => entry.postingGroupId.startsWith(`posting-${paymentId}-`));
}

test('immediate payments begin pending and idempotent retries reserve funds once', () => {
  const { repository, service, session } = setup();
  const first = service.submit(session, transfer);
  const duplicate = service.submit(session, transfer);
  const account = repository.getStore().accounts[0]!;

  assert.equal(first.status, 'pending');
  assert.equal(duplicate.id, first.id);
  assert.deepEqual(duplicate.history, first.history);
  assert.equal(account.availableBalance.minor, startingBalance - 2_500);
  assert.equal(account.currentBalance.minor, startingBalance);
  assert.equal(service.listPayments(session).length, 1);
  assert.equal(service.listPayments(session).length, 1);
});

test('a different payload under the same customer idempotency key conflicts atomically', () => {
  const { repository, service, session } = setup();
  const payment = service.submit(session, transfer);
  const before = structuredClone(repository.getStore());

  assert.throws(
    () => service.submit(session, { ...transfer, amount: { minor: 2_600, currency: 'EUR' } }),
    expectPaymentError('idempotency_conflict'),
  );
  assert.deepEqual(repository.getStore(), before);
  assert.equal(service.getPayment(session, payment.id).history.length, 1);
});

test('invalid changed retries conflict before amount or beneficiary validation', () => {
  const { repository, service, session } = setup();
  service.submit(session, transfer);
  const before = structuredClone(repository.getStore());
  const changedRetries = [
    { ...transfer, amount: { minor: 2_500.5, currency: 'EUR' as const } },
    { ...transfer, beneficiaryId: 'unknown-beneficiary' },
    { ...transfer, scheduledFor: '2026-02-30T10:00:00.000Z' },
  ];

  for (const retry of changedRetries) {
    assert.throws(() => service.submit(session, retry), expectPaymentError('idempotency_conflict'));
    assert.deepEqual(repository.getStore(), before);
  }
  const functionValuedExtra = {
    ...transfer,
    amount: Object.assign({ minor: 2_500, currency: 'EUR' as const }, { metadata: () => 'invalid' }),
  };
  assert.throws(
    () => service.submit(session, functionValuedExtra),
    expectPaymentError('idempotency_conflict'),
  );
  assert.deepEqual(repository.getStore(), before);
});

test('function-valued amount properties are rejected before reservation and storage', () => {
  const { repository, service, session } = setup();
  const invalidSubmission = {
    ...transfer,
    amount: Object.assign({ minor: 2_500, currency: 'EUR' as const }, { metadata: () => 'not cloneable' }),
  };

  assert.throws(
    () => service.submit(session, invalidSubmission),
    expectPaymentError('invalid_payment'),
  );
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, startingBalance);
  assert.deepEqual(service.listPayments(session), []);
  assert.deepEqual(service.listPayments(session), []);

  const valid = service.submit(session, transfer);
  assert.equal(service.submit(session, transfer).id, valid.id);
  assert.equal(service.listPayments(session).length, 1);
});

test('a repeated already-due scheduled request remains idempotent', () => {
  const { repository, service, session } = setup();
  const submission = {
    ...transfer,
    scheduledFor: '2026-01-15T09:59:00.000Z',
  };
  const first = service.submit(session, submission);
  const retry = service.submit(session, submission);

  assert.equal(first.status, 'pending');
  assert.equal(retry.id, first.id);
  assert.equal(service.listPayments(session).length, 1);
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, startingBalance - 2_500);
});

test('scheduled timestamps without an explicit timezone are rejected without mutation', () => {
  const { repository, service, session } = setup();
  const before = structuredClone(repository.getStore());

  assert.throws(
    () => service.submit(session, { ...transfer, scheduledFor: '2026-01-15T10:01:00' }),
    expectPaymentError('invalid_payment'),
  );
  assert.deepEqual(repository.getStore(), before);
});

test('scheduled timestamps reject sub-millisecond precision and invalid calendar dates', () => {
  const { repository, service, session } = setup();
  const before = structuredClone(repository.getStore());
  for (const scheduledFor of [
    '2026-01-15T10:00:00.0001Z',
    '2026-01-15T10:00:00.000001Z',
    '2026-02-30T10:00:00.000Z',
    '2025-02-29T10:00:00.000Z',
    '2026-01-15T24:00:00.000Z',
  ]) {
    assert.throws(
      () => service.submit(session, { ...transfer, idempotencyKey: scheduledFor, scheduledFor }),
      expectPaymentError('invalid_payment'),
    );
    assert.deepEqual(repository.getStore(), before);
  }
});

test('scheduled payment remains scheduled before due and becomes pending at the exact due instant', () => {
  const { repository, service, session } = setup();
  const dueAt = '2026-01-15T10:01:00.000Z';
  const payment = service.submit(session, { ...transfer, scheduledFor: dueAt });
  assert.equal(payment.status, 'scheduled');
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, startingBalance);
  repository.advanceTime(59_999);
  assert.equal(service.processDuePayments(session), 0);
  assert.equal(service.getPayment(session, payment.id).status, 'scheduled');
  repository.advanceTime(1);
  assert.equal(service.processDuePayments(session), 1);
  assert.equal(service.getPayment(session, payment.id).status, 'pending');
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, startingBalance - 2_500);
  const historyLength = service.getPayment(session, payment.id).history.length;
  assert.equal(service.processDuePayments(session), 0);
  assert.equal(service.getPayment(session, payment.id).history.length, historyLength);
});

test('processing just after the due instant also makes a scheduled payment pending', () => {
  const { repository, service, session } = setup();
  const payment = service.submit(session, {
    ...transfer,
    scheduledFor: '2026-01-15T10:01:00.000Z',
  });
  repository.advanceTime(60_001);

  assert.equal(service.processDuePayments(session), 1);
  assert.equal(service.getPayment(session, payment.id).status, 'pending');
});

test('a scheduled payment submitted at or after its due instant starts pending', () => {
  for (const elapsed of [60_000, 60_001]) {
    const { repository, service, session } = setup();
    repository.advanceTime(elapsed);
    const payment = service.submit(session, {
      ...transfer,
      idempotencyKey: `due-${elapsed}`,
      scheduledFor: '2026-01-15T10:01:00.000Z',
    });
    assert.equal(payment.status, 'pending');
  }
});

test('posting appends balanced ledger entries and reversal appends compensating entries', () => {
  const { repository, service, session } = setup();
  const payment = service.submit(session, transfer);
  const posted = service.settle(session, payment.id, 'posted');
  assert.equal(posted.status, 'posted');
  assert.equal(repository.getStore().accounts[0]?.currentBalance.minor, startingBalance - 2_500);
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, startingBalance - 2_500);
  assert.deepEqual(paymentLedgerGroups(repository, payment.id).map(({ amount }) => amount.minor), [-2_500, 2_500]);
  assert.equal(paymentLedgerGroups(repository, payment.id).reduce((sum, entry) => sum + entry.amount.minor, 0), 0);

  const reversed = service.reverse(session, payment.id);
  assert.equal(reversed.status, 'reversed');
  assert.equal(repository.getStore().accounts[0]?.currentBalance.minor, startingBalance);
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, startingBalance);
  assert.deepEqual(paymentLedgerGroups(repository, payment.id).map(({ amount }) => amount.minor), [
    -2_500,
    2_500,
    2_500,
    -2_500,
  ]);
  assert.equal(paymentLedgerGroups(repository, payment.id).reduce((sum, entry) => sum + entry.amount.minor, 0), 0);
  assert.deepEqual(reversed.history.map(({ status }) => status), ['pending', 'posted', 'reversed']);
  const reversedSnapshot = structuredClone(repository.getStore());
  assert.throws(() => service.reverse(session, payment.id), expectPaymentError('invalid_transition'));
  assert.deepEqual(repository.getStore(), reversedSnapshot);
});

test('failure releases a pending reservation and repeated settlement cannot append effects', () => {
  const { repository, service, session } = setup();
  const payment = service.submit(session, transfer);
  const failed = service.settle(session, payment.id, 'failed');
  const snapshot = structuredClone(repository.getStore());

  assert.equal(failed.status, 'failed');
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, startingBalance);
  assert.equal(paymentLedgerGroups(repository, payment.id).length, 0);
  assert.throws(() => service.settle(session, payment.id, 'failed'), expectPaymentError('invalid_transition'));
  assert.deepEqual(repository.getStore(), snapshot);
});

test('cancellation releases pending funds and cannot cancel after posting', () => {
  const { repository, service, session } = setup();
  const pending = service.submit(session, transfer);
  const cancelled = service.cancel(session, pending.id);

  assert.equal(cancelled.status, 'cancelled');
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, startingBalance);
  const afterCancel = structuredClone(repository.getStore());
  assert.throws(() => service.cancel(session, pending.id), expectPaymentError('invalid_transition'));
  assert.deepEqual(repository.getStore(), afterCancel);

  const scheduled = service.submit(session, {
    ...transfer,
    idempotencyKey: 'scheduled-to-cancel',
    scheduledFor: '2026-01-15T11:00:00.000Z',
  });
  assert.equal(service.cancel(session, scheduled.id).status, 'cancelled');
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, startingBalance);

  const posted = service.submit(session, { ...transfer, idempotencyKey: 'posted-cannot-cancel' });
  service.settle(session, posted.id, 'posted');
  const postedSnapshot = structuredClone(repository.getStore());
  assert.throws(() => service.cancel(session, posted.id), expectPaymentError('invalid_transition'));
  assert.deepEqual(repository.getStore(), postedSnapshot);
});

test('scheduled payment fails at due time when funds are no longer available', () => {
  const initialStore = createFreshStore();
  initialStore.accounts[0]!.availableBalance.minor = 1_000;
  const { repository, service, session } = setup(initialStore);
  const payment = service.submit(session, {
    ...transfer,
    scheduledFor: '2026-01-15T10:01:00.000Z',
  });
  repository.advanceTime(60_000);

  assert.equal(service.processDuePayments(session), 1);
  const failed = service.getPayment(session, payment.id);
  assert.equal(failed.status, 'failed');
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, 1_000);
  assert.deepEqual(failed.history.map(({ status }) => status), ['scheduled', 'failed']);
});

test('insufficient immediate funds and insufficient posting leave balances and ledger atomic', () => {
  const { repository, service, session } = setup();
  const before = structuredClone(repository.getStore());
  assert.throws(
    () =>
      service.submit(session, {
        ...transfer,
        amount: { minor: startingBalance + 1, currency: 'EUR' },
      }),
    expectPaymentError('insufficient_funds'),
  );
  assert.deepEqual(repository.getStore(), before);

  const lowBalanceStore = createFreshStore();
  lowBalanceStore.accounts[0]!.currentBalance.minor = 1_000;
  const lowBalanceSetup = setup(lowBalanceStore);
  const { repository: lowBalanceRepository, service: lowBalanceService, session: lowBalanceSession } = lowBalanceSetup;
  const payment = lowBalanceService.submit(lowBalanceSession, {
    ...transfer,
    idempotencyKey: 'post-insufficient',
  });
  const ledgerBefore = structuredClone(lowBalanceRepository.getStore().ledgerEntries);
  const failedAtPost = lowBalanceService.settle(lowBalanceSession, payment.id, 'posted');
  assert.equal(failedAtPost.status, 'failed');
  assert.equal(lowBalanceRepository.getStore().accounts[0]?.availableBalance.minor, startingBalance);
  assert.deepEqual(lowBalanceRepository.getStore().ledgerEntries, ledgerBefore);
});

test('owner-only reads and mutations reject other, expired and reset-cleared sessions', () => {
  const { repository, service, session } = setup();
  const payment = service.submit(session, transfer);
  const other = repository.authenticate('customer-mara-02', '135790');
  const before = structuredClone(repository.getStore());

  assert.throws(() => service.getPayment(other, payment.id), expectPaymentError('not_found'));
  assert.throws(() => service.cancel(other, payment.id), expectPaymentError('not_found'));
  assert.deepEqual(repository.getStore(), before);

  repository.advanceTime(2 * 60 * 60 * 1000);
  const expiredSnapshot = structuredClone(repository.getStore());
  assert.throws(() => service.getPayment(session, payment.id), expectPaymentError('unauthorized'));
  assert.throws(() => service.cancel(session, payment.id), expectPaymentError('unauthorized'));
  assert.deepEqual(repository.getStore(), expiredSnapshot);

  repository.reset();
  assert.equal(service.getNow(), '2026-01-15T10:00:00.000Z');
  assert.throws(() => service.listPayments(session), expectPaymentError('unauthorized'));
  assert.throws(() => service.cancel(session, payment.id), expectPaymentError('unauthorized'));
  assert.equal(repository.getStore().payments.length, 0);
});

test('session identity prevents fabricated, mutated, reset-revived and scheduler sessions', () => {
  const { repository, service, session } = setup();
  const payment = service.submit(session, transfer);
  const fabricated = { ...session };
  const before = structuredClone(repository.getStore());
  assert.throws(() => service.getPayment(fabricated, payment.id), expectPaymentError('unauthorized'));
  assert.throws(() => service.processDuePayments(fabricated), expectPaymentError('unauthorized'));
  assert.throws(() => service.processDuePayments(undefined as never), expectPaymentError('unauthorized'));
  assert.equal(service.listPayments(session).length, 1);
  assert.throws(
    () => service.listPayments({ customerId: 'user-operations-01', role: 'operations', expiresAt: session.expiresAt }),
    expectPaymentError('unauthorized'),
  );
  assert.deepEqual(repository.getStore(), before);

  repository.reset();
  const replacementSession = repository.authenticate('customer-ray-01', '246810');
  assert.throws(() => service.listPayments(session), expectPaymentError('unauthorized'));
  assert.equal(service.listPayments(replacementSession).length, 0);

  repository.revokeSession(replacementSession);
  const reissuedSession = repository.authenticate('customer-ray-01', '246810');
  assert.throws(() => service.listPayments(replacementSession), expectPaymentError('unauthorized'));
  assert.equal(service.listPayments(reissuedSession).length, 0);
});

test('authentication requires valid demo credentials and public snapshots do not expose sessions or payments', () => {
  const { repository, service } = setup();
  assert.throws(() => repository.authenticate('customer-ray-01', 'wrong-code'), /credentials are invalid/);
  const session = repository.authenticate('customer-ray-01', '246810');
  const payment = service.submit(session, transfer);
  const snapshot = repository.getStore();
  assert.deepEqual(snapshot.sessions, []);
  assert.deepEqual(snapshot.payments, []);
  snapshot.accounts[0]!.availableBalance.minor = 0;
  snapshot.payments.push(payment);
  assert.equal(service.getPayment(session, payment.id).status, 'pending');
  assert.equal(repository.getStore().accounts[0]?.availableBalance.minor, startingBalance - 2_500);
});

test('reset restores clock, fixture, sessions and stable ordered transition timestamps', () => {
  const { repository, service, session } = setup();
  const original = service.submit(session, transfer);
  service.settle(session, original.id, 'posted');
  service.reverse(session, original.id);
  const firstHistory = service.getPayment(session, original.id).history;
  assert.deepEqual(firstHistory.map(({ at }) => at), [
    '2026-01-15T10:00:00.000Z',
    '2026-01-15T10:00:00.000Z',
    '2026-01-15T10:00:00.000Z',
  ]);

  repository.reset();
  const resetSession = repository.authenticate('customer-ray-01', '246810');
  const recreated = service.submit(resetSession, transfer);
  service.settle(resetSession, recreated.id, 'posted');
  service.reverse(resetSession, recreated.id);
  assert.deepEqual(service.getPayment(resetSession, recreated.id).history, firstHistory);
  assert.equal(repository.getStore().accounts[0]?.currentBalance.minor, startingBalance);
});

test('clock rejects backwards, fractional and unsafe advances without changing time', () => {
  const { repository, service } = setup();
  const initial = service.getNow();
  for (const milliseconds of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, 8_640_000_000_000_000]) {
    assert.throws(() => repository.advanceTime(milliseconds), RangeError);
    assert.equal(service.getNow(), initial);
  }
});

test('default service does not expose clock control and reset revokes authenticated sessions', () => {
  resetStore();
  const repository = getRepository();
  const service = createPaymentService();
  const session = repository.authenticate('customer-ray-01', '246810');
  assert.equal('advanceTime' in service, false);
  assert.equal('advanceTime' in repository, false);
  resetStore();
  assert.equal(service.getNow(), '2026-01-15T10:00:00.000Z');
  assert.throws(() => service.listPayments(session), expectPaymentError('unauthorized'));
  assert.equal(repository.getStore().sessions.length, 0);
});

test('unauthenticated and customer-scoped due processing cannot disclose or process other owners payments', () => {
  const { repository, service, session: raySession } = setup();
  const maraSession = repository.authenticate('customer-mara-02', '135790');
  const rayPayment = service.submit(raySession, {
    ...transfer,
    idempotencyKey: 'ray-due',
    scheduledFor: '2026-01-15T10:01:00.000Z',
  });
  const maraPayment = service.submit(maraSession, {
    sourceAccountId: 'acct-checking-02',
    beneficiaryId: 'beneficiary-mara-01',
    amount: { minor: 2_500, currency: 'EUR' },
    idempotencyKey: 'mara-due',
    scheduledFor: '2026-01-15T10:01:00.000Z',
  });
  repository.advanceTime(60_000);
  const before = structuredClone(repository.getStore());
  assert.throws(() => service.processDuePayments(undefined as never), expectPaymentError('unauthorized'));
  assert.deepEqual(repository.getStore(), before);
  assert.equal(service.processDuePayments(raySession), 1);
  assert.equal(service.getPayment(raySession, rayPayment.id).status, 'pending');
  assert.equal(service.getPayment(maraSession, maraPayment.id).status, 'scheduled');
  assert.throws(() => service.getPayment(raySession, maraPayment.id), expectPaymentError('not_found'));
});
