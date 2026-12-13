import { beforeEach, describe, expect, test } from 'vitest';
import { AuditAccessError, createAuditAdapter } from '../audit/index.ts';
import { signInOperationsUser } from '../audit/session-authority.ts';
import { AuthError, createDemoAuthAdapter, DEMO_IDENTITIES } from '../auth.ts';
import { createAccountOverviewAdapter, OverviewError } from '../accounts/adapter.ts';
import { createPaymentService, PaymentError } from '../payments/index.ts';
import { createMockTransferRail } from '../rail/transfer-rail.ts';
import { createRepository, resetStore, type TestMockRepository } from '../repository/index.ts';
import {
  submitTransfer,
  TransferSubmissionError,
  type TransferRequest,
} from '../../features/transfers/submit-transfer.ts';

// Focused, deterministic regression coverage for failure, retry and role isolation.
// Every case builds a fresh repository (fixed clock), advances simulated time explicitly and uses
// the mock rail with a fixed outcome, so nothing depends on real time, randomness or services.

const MINUTE = 60_000;
const eur25 = { minor: 2_500, currency: 'EUR' as const };
const startingChecking01 = 250_000;

function setup() {
  const repository = createRepository() as TestMockRepository;
  const ray = repository.authenticate('customer-ray-01', '246810');
  const mara = repository.authenticate('customer-mara-02', '135790');
  const now = () => new Date(repository.getNow());
  return { repository, ray, mara, now };
}

function request(session: TransferRequest['session'], overrides: Partial<TransferRequest> = {}): TransferRequest {
  const isRay = session.customerId === 'customer-ray-01';
  return {
    session,
    idempotencyKey: 'key-eur-25',
    sourceAccountId: isRay ? 'acct-checking-01' : 'acct-checking-02',
    beneficiaryId: isRay ? 'beneficiary-ray-01' : 'beneficiary-mara-01',
    amount: eur25,
    ...overrides,
  };
}

function account(repository: TestMockRepository, id: string) {
  return repository.getStore().accounts.find((candidate) => candidate.id === id)!;
}

async function transferCode(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(() => undefined, (caught: unknown) => caught);
  expect(error).toBeInstanceOf(TransferSubmissionError);
  return (error as TransferSubmissionError).code;
}

function paymentCode(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(PaymentError);
    return (error as PaymentError).code;
  }
  throw new Error('expected the action to throw');
}

function submission(overrides: Record<string, unknown> = {}) {
  return {
    sourceAccountId: 'acct-checking-01',
    beneficiaryId: 'beneficiary-ray-01',
    amount: eur25,
    idempotencyKey: 'payment-key-eur-25',
    ...overrides,
  };
}

beforeEach(() => {
  resetStore();
});

describe('expired one-time code and session', () => {
  function authHarness() {
    let time = 1_800_000_000_000;
    const adapter = createDemoAuthAdapter({ now: () => time, generateCode: () => '120001' });
    return { adapter, advance: (ms: number) => { time += ms; } };
  }
  const rayIdentity = DEMO_IDENTITIES[0]!.id;

  test('an expired one-time code is rejected and issues no session', () => {
    const { adapter, advance } = authHarness();
    const challenge = adapter.beginLogin(rayIdentity);
    advance(5 * MINUTE);
    expect(() => adapter.verifyCode(rayIdentity, challenge.challengeId, challenge.demoCodeHint)).toThrow(
      expect.objectContaining({ name: 'AuthError', code: 'challenge_expired' }),
    );
  });

  test('an expired session no longer authorizes and cannot be used for a protected request', () => {
    const { adapter, advance } = authHarness();
    const challenge = adapter.beginLogin(rayIdentity);
    const session = adapter.verifyCode(rayIdentity, challenge.challengeId, challenge.demoCodeHint);
    expect(adapter.authorize(session.sessionId).role).toBe('customer');
    advance(30 * MINUTE);
    expect(() => adapter.authorize(session.sessionId)).toThrow(AuthError);
    expect(adapter.getSession(session.sessionId)).toBeNull();
  });

  test('an expired repository session is rejected by transfers and payments without effects', async () => {
    const { repository, ray, now } = setup();
    const rail = createMockTransferRail('success');
    const payments = createPaymentService(repository);
    repository.advanceTime(30 * MINUTE);

    expect(await transferCode(submitTransfer(repository.getStore(), rail, request(ray), { now }))).toBe('unauthorized');
    expect(paymentCode(() => payments.submit(ray, submission()))).toBe('unauthorized');
    expect(rail.getSubmissionCount()).toBe(0);
    expect(account(repository, 'acct-checking-01').availableBalance.minor).toBe(startingChecking01);
  });

  test('an expired session cannot replay an earlier idempotent submission', async () => {
    const { repository, ray, now } = setup();
    const rail = createMockTransferRail('success');
    await submitTransfer(repository.getStore(), rail, request(ray), { now });
    repository.advanceTime(30 * MINUTE);
    expect(await transferCode(submitTransfer(repository.getStore(), rail, request(ray), { now }))).toBe('unauthorized');
    expect(rail.getSubmissionCount()).toBe(1);
  });

  test('an expired operations session is denied the audit trail', () => {
    let time = 1_800_000_000_000;
    const ops = signInOperationsUser('user-operations-01', '246810', { now: () => time });
    const audit = createAuditAdapter({ now: () => time });
    expect(audit.list(ops).length).toBeGreaterThan(0);
    time += 15 * MINUTE;
    expect(() => audit.list(ops)).toThrow(AuditAccessError);
  });
});

describe('overdraft', () => {
  test('a transfer above the available balance is rejected without a transfer, reservation or balance change', async () => {
    const { repository, ray, now } = setup();
    const rail = createMockTransferRail('success');
    const tooMuch = { minor: startingChecking01 + 1, currency: 'EUR' as const };

    expect(await transferCode(submitTransfer(repository.getStore(), rail, request(ray, { amount: tooMuch }), { now })))
      .toBe('insufficient_funds');

    const store = repository.getStore();
    expect(store.transfers).toHaveLength(0);
    expect(repository.getReservations()).toHaveLength(0);
    expect(rail.getSubmissionCount()).toBe(0);
    expect(account(repository, 'acct-checking-01')).toMatchObject({
      currentBalance: { minor: startingChecking01 },
      availableBalance: { minor: startingChecking01 },
    });
  });

  test('a payment above the available balance is rejected without creating a payment', () => {
    const { repository, ray } = setup();
    const payments = createPaymentService(repository, { limits: { perPaymentMinor: 1_000_000, perCustomerDailyMinor: 1_000_000 } });
    const tooMuch = { minor: startingChecking01 + 1, currency: 'EUR' as const };

    expect(paymentCode(() => payments.submit(ray, submission({ amount: tooMuch })))).toBe('insufficient_funds');
    expect(payments.listPayments(ray)).toEqual([]);
    expect(repository.getReservations()).toHaveLength(0);
    expect(account(repository, 'acct-checking-01').availableBalance.minor).toBe(startingChecking01);
  });
});

describe('duplicate submit of EUR 25.00', () => {
  test('a repeated transfer returns the original reference and debits once', async () => {
    const { repository, ray, now } = setup();
    const rail = createMockTransferRail('success');
    const first = await submitTransfer(repository.getStore(), rail, request(ray), { now });
    const second = await submitTransfer(repository.getStore(), rail, request(ray), { now });

    expect(first.reused).toBe(false);
    expect(second.reused).toBe(true);
    expect(second.transfer.reference).toBe(first.transfer.reference);
    expect(repository.getStore().transfers).toHaveLength(1);
    expect(rail.getSubmissionCount()).toBe(1);
    expect(account(repository, 'acct-checking-01')).toMatchObject({
      currentBalance: { minor: startingChecking01 - 2_500 },
      availableBalance: { minor: startingChecking01 - 2_500 },
    });
  });

  test('concurrent identical transfers are coalesced into one debit', async () => {
    const { repository, ray, now } = setup();
    const rail = createMockTransferRail('success');
    const results = await Promise.all([
      submitTransfer(repository.getStore(), rail, request(ray), { now }),
      submitTransfer(repository.getStore(), rail, request(ray), { now }),
    ]);
    expect(results[1].transfer.reference).toBe(results[0].transfer.reference);
    expect(rail.getSubmissionCount()).toBe(1);
    expect(account(repository, 'acct-checking-01').currentBalance.minor).toBe(startingChecking01 - 2_500);
  });

  test('the same key with a changed payload conflicts without another debit', async () => {
    const { repository, ray, now } = setup();
    const rail = createMockTransferRail('success');
    await submitTransfer(repository.getStore(), rail, request(ray), { now });

    const changed = request(ray, { amount: { minor: 2_501, currency: 'EUR' } });
    expect(await transferCode(submitTransfer(repository.getStore(), rail, changed, { now }))).toBe('conflict');
    expect(repository.getStore().transfers).toHaveLength(1);
    expect(rail.getSubmissionCount()).toBe(1);
    expect(account(repository, 'acct-checking-01').currentBalance.minor).toBe(startingChecking01 - 2_500);
  });

  test('a repeated payment returns the original reference and reserves once; a changed payload conflicts', () => {
    const { repository, ray } = setup();
    const payments = createPaymentService(repository);
    const first = payments.submit(ray, submission());
    const second = payments.submit(ray, submission());

    expect(second.id).toBe(first.id);
    expect(payments.listPayments(ray)).toHaveLength(1);
    expect(account(repository, 'acct-checking-01').availableBalance.minor).toBe(startingChecking01 - 2_500);

    expect(paymentCode(() => payments.submit(ray, submission({ amount: { minor: 2_501, currency: 'EUR' } }))))
      .toBe('idempotency_conflict');
    expect(payments.listPayments(ray)).toHaveLength(1);
    expect(account(repository, 'acct-checking-01').availableBalance.minor).toBe(startingChecking01 - 2_500);
  });

  test('the same key used by two customers is independent', async () => {
    const { repository, ray, mara, now } = setup();
    const rail = createMockTransferRail('success');
    const rayResult = await submitTransfer(repository.getStore(), rail, request(ray), { now });
    const maraResult = await submitTransfer(repository.getStore(), rail, request(mara), { now });
    expect(maraResult.reused).toBe(false);
    expect(maraResult.transfer.reference).not.toBe(rayResult.transfer.reference);
    expect(rail.getSubmissionCount()).toBe(2);
  });
});

describe('mock rail timeout and retry', () => {
  test('a timeout leaves the transfer pending with one reservation, and a retry does not resubmit or debit again', async () => {
    const { repository, ray, now } = setup();
    const rail = createMockTransferRail('timeout');
    const first = await submitTransfer(repository.getStore(), rail, request(ray), { now });

    expect(first.transfer.status).toBe('pending');
    expect(first.transfer.statusHistory.at(-1)?.detail).toMatch(/timed out/);
    expect(account(repository, 'acct-checking-01')).toMatchObject({
      currentBalance: { minor: startingChecking01 },
      availableBalance: { minor: startingChecking01 - 2_500 },
    });
    expect(repository.getReservations()).toHaveLength(1);

    const retry = await submitTransfer(repository.getStore(), rail, request(ray), { now });
    expect(retry.reused).toBe(true);
    expect(retry.transfer.reference).toBe(first.transfer.reference);
    expect(rail.getSubmissionCount()).toBe(1);
    expect(repository.getReservations()).toHaveLength(1);
    expect(account(repository, 'acct-checking-01').availableBalance.minor).toBe(startingChecking01 - 2_500);
  });

  test('a rail failure releases the reservation, and the retry returns the stored failure', async () => {
    const { repository, ray, now } = setup();
    const rail = createMockTransferRail('failure');
    const first = await submitTransfer(repository.getStore(), rail, request(ray), { now });
    expect(first.transfer.status).toBe('failed');
    expect(repository.getReservations()).toHaveLength(0);
    expect(account(repository, 'acct-checking-01').availableBalance.minor).toBe(startingChecking01);

    const retry = await submitTransfer(repository.getStore(), rail, request(ray), { now });
    expect(retry.transfer.reference).toBe(first.transfer.reference);
    expect(rail.getSubmissionCount()).toBe(1);
    expect(account(repository, 'acct-checking-01').currentBalance.minor).toBe(startingChecking01);
  });
});

describe('cancellation', () => {
  test('cancelling a pending payment records the status and releases the reservation', () => {
    const { repository, ray } = setup();
    const payments = createPaymentService(repository);
    const payment = payments.submit(ray, submission());
    expect(account(repository, 'acct-checking-01').availableBalance.minor).toBe(startingChecking01 - 2_500);
    expect(repository.getReservations()).toHaveLength(1);

    repository.advanceTime(MINUTE);
    const cancelled = payments.cancel(ray, payment.id);

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.history.map(({ status }) => status)).toEqual(['pending', 'cancelled']);
    expect(Date.parse(cancelled.history[1]!.at)).toBeGreaterThan(Date.parse(cancelled.history[0]!.at));
    expect(repository.getReservations()).toHaveLength(0);
    expect(account(repository, 'acct-checking-01')).toMatchObject({
      currentBalance: { minor: startingChecking01 },
      availableBalance: { minor: startingChecking01 },
    });
  });

  test('cancelling a scheduled payment needs no reservation release', () => {
    const { repository, ray } = setup();
    const payments = createPaymentService(repository);
    const scheduled = payments.submit(ray, submission({ scheduledFor: '2026-01-20T10:00:00.000Z' }));
    expect(scheduled.status).toBe('scheduled');
    expect(payments.cancel(ray, scheduled.id).status).toBe('cancelled');
    expect(account(repository, 'acct-checking-01').availableBalance.minor).toBe(startingChecking01);
  });

  test('cancelling a posted or already cancelled payment is rejected without changing balances', () => {
    const { repository, ray } = setup();
    const payments = createPaymentService(repository);
    const posted = payments.submit(ray, submission());
    payments.settle(ray, posted.id, 'posted');
    const balance = account(repository, 'acct-checking-01').currentBalance.minor;
    expect(balance).toBe(startingChecking01 - 2_500);
    expect(paymentCode(() => payments.cancel(ray, posted.id))).toBe('invalid_transition');
    expect(payments.getPayment(ray, posted.id).status).toBe('posted');

    const other = payments.submit(ray, submission({ idempotencyKey: 'second-key' }));
    payments.cancel(ray, other.id);
    expect(paymentCode(() => payments.cancel(ray, other.id))).toBe('invalid_transition');
    expect(account(repository, 'acct-checking-01')).toMatchObject({
      currentBalance: { minor: balance },
      availableBalance: { minor: balance },
    });
  });
});

describe('cross-customer and operations isolation', () => {
  test("a customer cannot cancel, read or list another customer's payments", () => {
    const { repository, ray, mara } = setup();
    const payments = createPaymentService(repository);
    const payment = payments.submit(ray, submission());

    expect(paymentCode(() => payments.cancel(mara, payment.id))).toBe('not_found');
    expect(paymentCode(() => payments.getPayment(mara, payment.id))).toBe('not_found');
    expect(paymentCode(() => payments.settle(mara, payment.id, 'posted'))).toBe('not_found');
    expect(payments.listPayments(mara)).toEqual([]);
    expect(payments.getPayment(ray, payment.id).status).toBe('pending');
    expect(account(repository, 'acct-checking-01').availableBalance.minor).toBe(startingChecking01 - 2_500);
  });

  test("a customer cannot transfer from another customer's account or to their beneficiary", async () => {
    const { repository, ray, mara, now } = setup();
    const rail = createMockTransferRail('success');
    const payments = createPaymentService(repository);

    for (const overrides of [
      { sourceAccountId: 'acct-checking-02' },
      { beneficiaryId: 'beneficiary-mara-01' },
    ]) {
      expect(await transferCode(submitTransfer(repository.getStore(), rail, request(ray, overrides), { now }))).toBe('not_found');
      expect(paymentCode(() => payments.submit(ray, submission(overrides)))).toBe('invalid_payment');
    }
    expect(rail.getSubmissionCount()).toBe(0);
    expect(repository.getStore().transfers).toHaveLength(0);
    expect(account(repository, 'acct-checking-02').availableBalance.minor)
      .toBe(account(repository, 'acct-checking-02').currentBalance.minor);
    expect(repository.getReservations()).toHaveLength(0);
    expect(payments.listPayments(mara)).toEqual([]);
  });

  test("account overview shows only the signed-in customer's accounts and denies missing or operations sessions", async () => {
    const { ray, mara } = setup();
    const adapter = createAccountOverviewAdapter({ now: () => Date.parse('2026-01-15T10:00:00.000Z') });
    const rayIds = (await adapter.fetchOverview({ ...ray, expiresAt: '2026-01-15T10:30:00.000Z' })).accounts.map(({ id }) => id);
    const maraIds = (await adapter.fetchOverview({ ...mara, expiresAt: '2026-01-15T10:30:00.000Z' })).accounts.map(({ id }) => id);
    expect(rayIds.length).toBeGreaterThan(0);
    expect(maraIds.length).toBeGreaterThan(0);
    expect(rayIds.filter((id) => maraIds.includes(id))).toEqual([]);

    await expect(adapter.fetchOverview(null)).rejects.toBeInstanceOf(OverviewError);
    await expect(
      adapter.fetchOverview({ customerId: 'user-operations-01', role: 'operations', expiresAt: '2026-01-15T10:30:00.000Z' }),
    ).rejects.toMatchObject({ code: 'access-denied' });
  });

  test('operations sessions cannot submit transfers or payments', async () => {
    const { repository, now } = setup();
    const ops = signInOperationsUser('user-operations-01', '246810', { now: () => Date.parse(repository.getNow()) })!;
    const rail = createMockTransferRail('success');
    expect(await transferCode(submitTransfer(repository.getStore(), rail, request(ops), { now }))).toBe('unauthorized');
    expect(paymentCode(() => createPaymentService(repository).submit(ops, submission()))).toBe('unauthorized');
    expect(rail.getSubmissionCount()).toBe(0);
  });

  test('customers and forged operations sessions cannot read the audit trail', () => {
    const { ray } = setup();
    const audit = createAuditAdapter();
    expect(() => audit.list(ray)).toThrow(AuditAccessError);
    expect(() => audit.list(undefined)).toThrow(AuditAccessError);
    const forged = { customerId: 'user-operations-01', role: 'operations' as const, expiresAt: '2999-01-01T00:00:00.000Z' };
    expect(() => audit.list(forged)).toThrow(AuditAccessError);
  });

  test('the operations session reads the audit trail as read-only copies', () => {
    const ops = signInOperationsUser('user-operations-01', '246810')!;
    const audit = createAuditAdapter();
    const records = audit.list(ops);
    expect(records.length).toBeGreaterThan(0);
    expect(Object.keys(audit)).toEqual(['list']);

    const before = structuredClone(records);
    records[0]!.actor = 'tampered';
    records.pop();
    expect(audit.list(ops)).toEqual(before);
  });

  test('reset clears sessions so a previously issued session no longer authorizes', async () => {
    const { repository, ray, now } = setup();
    repository.reset();
    const rail = createMockTransferRail('success');
    expect(await transferCode(submitTransfer(repository.getStore(), rail, request(ray), { now }))).toBe('unauthorized');
    expect(account(repository, 'acct-checking-01').availableBalance.minor).toBe(startingChecking01);
  });
});
