import { describe, expect, test } from 'vitest';
import { createPaymentService, defaultPaymentLimits, PaymentError, type PaymentSubmission } from './index.ts';
import { createRepository } from '../repository/index.ts';

const hour = 60 * 60 * 1000;
let nextKey = 1;

function setup(limits?: { perPaymentMinor?: number; perCustomerDailyMinor?: number }) {
  const repository = createRepository({
    openingBalances: { 'acct-checking-01': 2_000_000, 'acct-savings-01': 2_000_000, 'acct-checking-02': 2_000_000 },
  });
  const service = createPaymentService(repository, { limits });
  return {
    repository,
    service,
    ray: repository.authenticate('customer-ray-01', '246810'),
    mara: repository.authenticate('customer-mara-02', '135790'),
  };
}

function request(overrides: Partial<PaymentSubmission> = {}): PaymentSubmission {
  return {
    sourceAccountId: 'acct-checking-01',
    beneficiaryId: 'beneficiary-ray-01',
    amount: { minor: 1_000, currency: 'EUR' },
    fee: { minor: 0, currency: 'EUR' },
    idempotencyKey: `key-${nextKey++}`,
    ...overrides,
  };
}

function code(action: () => unknown): string | undefined {
  try {
    action();
  } catch (error) {
    return error instanceof PaymentError ? error.code : String(error);
  }
  return undefined;
}

function state(repository: ReturnType<typeof createRepository>) {
  return JSON.stringify({ store: repository.getStore(), reservations: repository.getReservations() });
}

function assertBalancedLedger(repository: ReturnType<typeof createRepository>) {
  const groups = new Map<string, number>();
  for (const entry of repository.getStore().ledgerEntries) {
    groups.set(entry.postingGroupId, (groups.get(entry.postingGroupId) ?? 0) + entry.amount.minor);
  }
  for (const total of groups.values()) expect(total).toBe(0);
}

describe('transfer limits', () => {
  test('exposes the documented demo defaults', () => {
    expect(defaultPaymentLimits).toEqual({ perPaymentMinor: 100_000, perCustomerDailyMinor: 500_000 });
    expect(setup().service.limits).toEqual(defaultPaymentLimits);
  });

  test('allows amount plus fee at the per-payment limit and rejects one unit over', () => {
    const { repository, service, ray } = setup();
    const exact = service.submit(ray, request({ amount: { minor: 99_900, currency: 'EUR' }, fee: { minor: 100, currency: 'EUR' } }));
    expect(exact.status).toBe('pending');
    expect(repository.getStore().accounts[0]!.availableBalance.minor).toBe(2_000_000 - 100_000);

    const before = state(repository);
    expect(code(() => service.submit(ray, request({ amount: { minor: 99_901, currency: 'EUR' }, fee: { minor: 100, currency: 'EUR' } })))).toBe('payment_limit_exceeded');
    expect(state(repository)).toBe(before);
  });

  test('configured limits replace the defaults', () => {
    const { service, ray } = setup({ perPaymentMinor: 500, perCustomerDailyMinor: 700 });
    expect(code(() => service.submit(ray, request({ amount: { minor: 501, currency: 'EUR' } })))).toBe('payment_limit_exceeded');
    service.submit(ray, request({ amount: { minor: 500, currency: 'EUR' } }));
    expect(code(() => service.submit(ray, request({ amount: { minor: 201, currency: 'EUR' } })))).toBe('daily_limit_exceeded');
    service.submit(ray, request({ amount: { minor: 200, currency: 'EUR' } }));
  });

  test('daily capacity is exact, spans accounts and is separate per customer', () => {
    const { repository, service, ray, mara } = setup();
    const full = { amount: { minor: 99_900, currency: 'EUR' as const }, fee: { minor: 100, currency: 'EUR' as const } };
    for (let index = 0; index < 4; index += 1) service.submit(ray, request(full));
    service.submit(ray, request({ ...full, sourceAccountId: 'acct-savings-01' }));
    const before = state(repository);
    expect(code(() => service.submit(ray, request({ amount: { minor: 1, currency: 'EUR' } })))).toBe('daily_limit_exceeded');
    expect(state(repository)).toBe(before);
    service.submit(mara, request({ ...full, sourceAccountId: 'acct-checking-02', beneficiaryId: 'beneficiary-mara-01' }));
  });

  test('failed, cancelled and reversed payments release capacity; posted ones keep it', () => {
    const { repository, service, ray } = setup({ perCustomerDailyMinor: 3_000 });
    const big = { amount: { minor: 1_000, currency: 'EUR' as const } };
    const a = service.submit(ray, request(big));
    const b = service.submit(ray, request(big));
    const c = service.submit(ray, request(big));
    expect(code(() => service.submit(ray, request({ amount: { minor: 1, currency: 'EUR' } })))).toBe('daily_limit_exceeded');

    service.settle(ray, a.id, 'failed');
    service.submit(ray, request(big));
    service.cancel(ray, b.id);
    service.submit(ray, request(big));
    expect(code(() => service.submit(ray, request({ amount: { minor: 1, currency: 'EUR' } })))).toBe('daily_limit_exceeded');

    service.settle(ray, c.id, 'posted');
    expect(code(() => service.submit(ray, request({ amount: { minor: 1, currency: 'EUR' } })))).toBe('daily_limit_exceeded');
    expect(service.reverse(ray, c.id).status).toBe('reversed');
    service.submit(ray, request(big));
    assertBalancedLedger(repository);
  });

  test('counts payments on their UTC submission day and scheduled payments on the scheduled day', () => {
    const { repository, service, ...sessions } = setup({ perCustomerDailyMinor: 2_000 });
    let ray = sessions.ray;
    const tenAm = '2026-01-15T10:00:00.000Z';
    expect(repository.getNow()).toBe(tenAm);
    const tomorrow = service.submit(ray, request({ amount: { minor: 2_000, currency: 'EUR' }, scheduledFor: '2026-01-16T00:00:00.000Z' }));
    expect(tomorrow.status).toBe('scheduled');
    expect(tomorrow.countedDay).toBe('2026-01-16');
    // Today's capacity is untouched by the scheduled payment.
    service.submit(ray, request({ amount: { minor: 2_000, currency: 'EUR' } }));
    expect(code(() => service.submit(ray, request({ amount: { minor: 1, currency: 'EUR' } })))).toBe('daily_limit_exceeded');
    // 23:59:59.999 on the 16th is still the 16th's bucket, which is full; the 17th is empty.
    expect(code(() => service.submit(ray, request({ amount: { minor: 1, currency: 'EUR' }, scheduledFor: '2026-01-16T23:59:59.999Z' })))).toBe('daily_limit_exceeded');
    expect(code(() => service.submit(ray, request({ amount: { minor: 1, currency: 'EUR' }, scheduledFor: '2026-01-17T00:00:00.000Z' })))).toBeUndefined();
    expect(code(() => service.submit(ray, request({ amount: { minor: 1, currency: 'EUR' }, scheduledFor: '2026-01-16T00:00:00.000Z' })))).toBe('daily_limit_exceeded');
    // After UTC midnight, today's bucket is fresh in the same repository.
    repository.advanceTime(14 * hour);
    expect(repository.getNow()).toBe('2026-01-16T00:00:00.000Z');
    // Demo sessions last 30 minutes, so sign in again after the clock moves.
    ray = repository.authenticate('customer-ray-01', '246810');
    expect(service.processDuePayments(ray)).toBe(1);
    expect(service.getPayment(ray, tomorrow.id).status).toBe('pending');
    expect(code(() => service.submit(ray, request({ amount: { minor: 1, currency: 'EUR' } })))).toBe('daily_limit_exceeded');
    repository.advanceTime(24 * hour);
    ray = repository.authenticate('customer-ray-01', '246810');
    service.submit(ray, request({ amount: { minor: 1_999, currency: 'EUR' } }));
  });

  test('a past scheduled time cannot backdate a payment into another day', () => {
    const { service, ray } = setup({ perCustomerDailyMinor: 1_000 });
    service.submit(ray, request({ amount: { minor: 1_000, currency: 'EUR' } }));
    const attempt = request({ amount: { minor: 1, currency: 'EUR' }, scheduledFor: '2026-01-10T12:00:00.000Z' });
    expect(code(() => service.submit(ray, attempt))).toBe('daily_limit_exceeded');
  });

  test('a scheduled payment cannot be posted before it is due', () => {
    const { service, ray } = setup({ perCustomerDailyMinor: 1_000 });
    service.submit(ray, request({ amount: { minor: 1_000, currency: 'EUR' } }));
    const later = service.submit(ray, request({ amount: { minor: 1_000, currency: 'EUR' }, scheduledFor: '2026-01-17T10:00:00.000Z' }));
    expect(code(() => service.settle(ray, later.id, 'posted'))).toBe('invalid_transition');
    expect(service.processDuePayments(ray)).toBe(0);
    expect(service.getPayment(ray, later.id).status).toBe('scheduled');
  });

  test('available balance check includes the fee', () => {
    const { repository, service, ray } = setup();
    const account = repository.getStore().accounts[0]!;
    // Leave exactly 600 available.
    repository.reserve('acct-checking-01', { minor: account.availableBalance.minor - 600, currency: 'EUR' });
    const before = state(repository);
    expect(code(() => service.submit(ray, request({ amount: { minor: 600, currency: 'EUR' }, fee: { minor: 1, currency: 'EUR' } })))).toBe('insufficient_funds');
    expect(state(repository)).toBe(before);
    service.submit(ray, request({ amount: { minor: 599, currency: 'EUR' }, fee: { minor: 1, currency: 'EUR' } }));
    expect(repository.getStore().accounts[0]!.availableBalance.minor).toBe(0);
  });

  test('posting debits amount plus fee and reversal restores it with balanced postings', () => {
    const { repository, service, ray } = setup();
    const payment = service.submit(ray, request({ amount: { minor: 1_000, currency: 'EUR' }, fee: { minor: 25, currency: 'EUR' } }));
    service.settle(ray, payment.id, 'posted');
    const account = () => repository.getStore().accounts[0]!;
    expect(account().currentBalance.minor).toBe(2_000_000 - 1_025);
    expect(account().availableBalance.minor).toBe(2_000_000 - 1_025);
    service.reverse(ray, payment.id);
    expect(account().currentBalance.minor).toBe(2_000_000);
    assertBalancedLedger(repository);
  });

  test('identical retries return the original payment without consuming capacity; changed fee conflicts', () => {
    const { repository, service, ray } = setup({ perCustomerDailyMinor: 1_000 });
    const input = request({ amount: { minor: 900, currency: 'EUR' }, fee: { minor: 100, currency: 'EUR' } });
    const first = service.submit(ray, input);
    const before = state(repository);
    expect(service.submit(ray, { ...input }).id).toBe(first.id);
    expect(state(repository)).toBe(before);
    service.cancel(ray, first.id);
    expect(service.submit(ray, { ...input }).id).toBe(first.id);
    expect(code(() => service.submit(ray, { ...input, fee: { minor: 99, currency: 'EUR' } }))).toBe('idempotency_conflict');
    expect(service.listPayments(ray)).toHaveLength(1);
  });

  test('rejects invalid currencies, unsafe and negative values without changing state', () => {
    const { repository, service, ray } = setup();
    const before = state(repository);
    const bad: Array<Partial<PaymentSubmission>> = [
      { amount: { minor: 100, currency: 'USD' as 'EUR' } },
      { fee: { minor: 1, currency: 'USD' as 'EUR' } },
      { fee: { minor: -1, currency: 'EUR' } },
      { fee: { minor: 0.5, currency: 'EUR' } },
      { amount: { minor: 0, currency: 'EUR' } },
      { amount: { minor: Number.MAX_SAFE_INTEGER, currency: 'EUR' }, fee: { minor: 1, currency: 'EUR' } },
      { amount: { minor: Number.NaN, currency: 'EUR' } },
    ];
    for (const overrides of bad) expect(code(() => service.submit(ray, request(overrides)))).toBe('invalid_payment');
    expect(state(repository)).toBe(before);
  });

  test('competing submissions cannot both consume the final capacity or balance', async () => {
    const { repository, service, ray } = setup({ perCustomerDailyMinor: 1_000 });
    const results = await Promise.all(
      [1, 2].map(async () => code(() => service.submit(ray, request({ amount: { minor: 600, currency: 'EUR' } })))),
    );
    expect(results.filter((result) => result === undefined)).toHaveLength(1);
    expect(results).toContain('daily_limit_exceeded');
    expect(service.listPayments(ray)).toHaveLength(1);

    const funds = setup();
    funds.repository.reserve('acct-checking-01', { minor: 2_000_000 - 1_000, currency: 'EUR' });
    const outcomes = await Promise.all(
      [1, 2].map(async () => code(() => funds.service.submit(funds.ray, request({ amount: { minor: 600, currency: 'EUR' } })))),
    );
    expect(outcomes.filter((result) => result === undefined)).toHaveLength(1);
    expect(outcomes).toContain('insufficient_funds');
    assertBalancedLedger(repository);
  });

  test('reset clears payments so capacity is restored', () => {
    const { repository, service } = setup({ perCustomerDailyMinor: 1_000 });
    const ray = repository.authenticate('customer-ray-01', '246810');
    service.submit(ray, request({ amount: { minor: 1_000, currency: 'EUR' } }));
    repository.reset();
    const fresh = repository.authenticate('customer-ray-01', '246810');
    expect(service.listPayments(fresh)).toEqual([]);
    service.submit(fresh, request({ amount: { minor: 1_000, currency: 'EUR' } }));
  });
});
