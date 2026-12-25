import { describe, expect, it } from 'vitest';
import { clearingAccountId, createRepository, type TestMockRepository } from '../repository/index.ts';
import { createPaymentService } from '../payments/index.ts';
import { getSharedState } from '../simulation/state.ts';
import { createSubscriptionsAdapter } from './index.ts';

const day = 86_400_000;
const signIn = (repository: TestMockRepository) => repository.authenticate('customer-ray-01', '246810');
const signInMara = (repository: TestMockRepository) => repository.authenticate('customer-mara-02', '135790');
const setup = () => {
  const repository = createRepository();
  return { repository, adapter: createSubscriptionsAdapter({ repository }) };
};

/** Posts the same debits in three consecutive months, ending at the repository's "now". */
function postMonthly(repository: TestMockRepository, ...debits: [description: string, to?: string][]) {
  for (const gap of [0, 31, 28]) {
    repository.advanceTime(gap * day);
    for (const [description, to = clearingAccountId] of debits) {
      repository.post(
        [
          { accountId: 'acct-checking-01', amount: { minor: -500, currency: 'EUR' } },
          { accountId: to, amount: { minor: 500, currency: 'EUR' } },
        ],
        { description, allowClearingAccount: true },
      );
    }
  }
}

describe('subscriptions adapter', () => {
  it('detects each demo customer\'s own subscriptions and totals them', async () => {
    const { repository, adapter } = setup();
    const ray = await adapter.fetchSubscriptions(signIn(repository));
    expect(ray.subscriptions.map((s) => [s.payee, s.amountMinor, s.nextPaymentDate, s.daysOverdue])).toEqual([
      ['Daily Herald Digital', 850, '2026-01-10', 5],
      ['CloudNest Storage', 299, '2026-01-31', 0],
      ['FitHub Gym Membership', 2990, '2026-02-02', 0],
      ['StreamBox Subscription', 1199, '2026-02-09', 0],
    ]);
    expect(ray.totalMinor).toBe(5338);

    const mara = await adapter.fetchSubscriptions(signInMara(repository));
    expect(mara.subscriptions.map((s) => [s.payee, s.amountMinor, s.nextPaymentDate])).toEqual([
      ['TuneWave Music', 1099, '2026-01-18'],
      ['PixelSafe Backup', 450, '2026-01-29'],
      ['YogaLoft Studio', 4500, '2026-02-05'],
    ]);
    expect(mara.totalMinor).toBe(6049);
  });

  it('includes ledger debits, but not own-account transfers, incoming money or reversals', async () => {
    const repository = createRepository();
    const adapter = createSubscriptionsAdapter({ repository, records: [] });
    postMonthly(repository, ['Box Club'], ['Savings sweep', 'acct-savings-01']);
    let result = await adapter.fetchSubscriptions(signIn(repository));
    expect(result.subscriptions.map((s) => s.payee)).toEqual(['Box Club']);
    expect(result.totalMinor).toBe(500);
    expect((await adapter.fetchSubscriptions(signInMara(repository))).subscriptions).toEqual([]);

    const latest = repository.getStore().ledgerEntries.filter((entry) => entry.description === 'Box Club').at(-1)!;
    repository.reverse(latest.postingGroupId);
    result = await adapter.fetchSubscriptions(signIn(repository));
    expect(result.subscriptions).toEqual([]);
  });

  it('names the beneficiary of transfer postings', async () => {
    const repository = createRepository();
    const adapter = createSubscriptionsAdapter({ repository, records: [] });
    postMonthly(repository, ['Transfer TR-1 to beneficiary-ray-01']);
    const result = await adapter.fetchSubscriptions(signIn(repository));
    expect(result.subscriptions.map((s) => s.payee)).toEqual(['Payment to Ari Kato']);
  });

  it('detects monthly payments settled through the payment service', async () => {
    const repository = createRepository();
    const adapter = createSubscriptionsAdapter({ repository, records: [] });
    const payments = createPaymentService(repository);
    for (const [index, gap] of [0, 31, 28].entries()) {
      repository.advanceTime(gap * day);
      const session = signIn(repository);
      const payment = payments.submit(session, {
        sourceAccountId: 'acct-checking-01',
        beneficiaryId: 'beneficiary-ray-01',
        amount: { minor: 700, currency: 'EUR' },
        idempotencyKey: `rent-${index}`,
      });
      payments.settle(session, payment.id, 'posted');
    }
    const result = await adapter.fetchSubscriptions(signIn(repository));
    expect(result.subscriptions.map((s) => [s.payee, s.amountMinor])).toEqual([['Payment to Ari Kato', 700]]);
  });

  it('denies signed-out, expired, revoked and operations sessions', async () => {
    const { repository, adapter } = setup();
    const expired = signIn(repository);
    repository.advanceTime(31 * 60 * 1000);
    const revoked = signIn(repository);
    repository.revokeSession(revoked);
    for (const session of [null, expired, revoked]) {
      await expect(adapter.fetchSubscriptions(session)).rejects.toMatchObject({ code: 'unauthenticated' });
    }
    const operations = { customerId: 'user-operations-01', role: 'operations' as const, expiresAt: '2026-02-01T00:00:00Z' };
    await expect(adapter.fetchSubscriptions(operations)).rejects.toMatchObject({ code: 'access-denied' });
  });

  it('fails when asked, recovers, and clears failures on reset', async () => {
    const { repository, adapter } = setup();
    let session = signIn(repository);
    adapter.failNext();
    await expect(adapter.fetchSubscriptions(session)).rejects.toMatchObject({ code: 'unavailable' });
    await expect(adapter.fetchSubscriptions(session)).resolves.toMatchObject({ totalMinor: 5338 });
    adapter.failNext(5);
    adapter.reset();
    await expect(adapter.fetchSubscriptions(session)).resolves.toMatchObject({ totalMinor: 5338 });

    postMonthly(repository, ['Box Club']);
    adapter.failNext(5);
    repository.reset();
    await expect(adapter.fetchSubscriptions(session)).rejects.toMatchObject({ code: 'unauthenticated' });
    session = signIn(repository);
    await expect(adapter.fetchSubscriptions(session)).resolves.toMatchObject({ totalMinor: 5338 });
  });

  it('returns nothing under the empty data scenario', async () => {
    const { repository, adapter } = setup();
    getSharedState(repository).scenario = 'empty-data';
    await expect(adapter.fetchSubscriptions(signIn(repository))).resolves.toEqual({ subscriptions: [], totalMinor: 0 });
  });
});
