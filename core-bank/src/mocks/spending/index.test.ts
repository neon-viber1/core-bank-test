import { describe, expect, it } from 'vitest';
import { createRepository, type DemoSession } from '../repository/index.ts';
import { createSpendingAdapter, spendingCategories, type SpendingRecord } from './index.ts';
import { createSpendingFixtures } from './data.ts';

const month = { period: { id: 'last-12-months' as const }, category: 'all' as const };

function setup() {
  const repository = createRepository();
  return { repository, adapter: createSpendingAdapter({ repository }) };
}

describe('spending adapter authorization', () => {
  it('returns only the signed-in customer\'s purchases', async () => {
    const { repository, adapter } = setup();
    const ray = await adapter.fetchSpending(repository.authenticate('customer-ray-01', '246810'), month);
    const mara = await adapter.fetchSpending(repository.authenticate('customer-mara-02', '135790'), month);
    const accountsOf = (id: string) => new Set(repository.getStore().accounts.filter((a) => a.customerId === id).map((a) => a.id));
    const all = createSpendingFixtures();
    const owner = (id: string) => all.find((r) => r.id === id)!.accountId;
    expect(ray.purchases.every((p) => accountsOf('customer-ray-01').has(owner(p.id)))).toBe(true);
    expect(mara.purchases.every((p) => accountsOf('customer-mara-02').has(owner(p.id)))).toBe(true);
    expect(ray.purchases.some((p) => mara.purchases.some((m) => m.id === p.id))).toBe(false);
    expect(ray.totalMinor).not.toBe(mara.totalMinor);
  });

  it('denies signed-out, expired, operations, forged, revoked and reset sessions', async () => {
    const { repository, adapter } = setup();
    await expect(adapter.fetchSpending(null, month)).rejects.toMatchObject({ code: 'unauthenticated' });

    const future = new Date(Date.parse(repository.getNow()) + 3_600_000).toISOString();
    const ops: DemoSession = { customerId: 'user-operations-01', role: 'operations', expiresAt: future };
    await expect(adapter.fetchSpending(ops, month)).rejects.toMatchObject({ code: 'access-denied' });

    const forged: DemoSession = { customerId: 'customer-ray-01', role: 'customer', expiresAt: future };
    await expect(adapter.fetchSpending(forged, month)).rejects.toMatchObject({ code: 'unauthenticated' });

    const revoked = repository.authenticate('customer-ray-01', '246810');
    repository.revokeSession(revoked);
    await expect(adapter.fetchSpending(revoked, month)).rejects.toMatchObject({ code: 'unauthenticated' });

    const expiring = repository.authenticate('customer-ray-01', '246810');
    repository.advanceTime(31 * 60 * 1000);
    await expect(adapter.fetchSpending(expiring, month)).rejects.toMatchObject({ code: 'unauthenticated' });

    const beforeReset = repository.authenticate('customer-ray-01', '246810');
    repository.reset();
    await expect(adapter.fetchSpending(beforeReset, month)).rejects.toMatchObject({ code: 'unauthenticated' });
  });

  it('can fail on demand and recover', async () => {
    const { repository, adapter } = setup();
    const session = repository.authenticate('customer-ray-01', '246810');
    adapter.failNext();
    await expect(adapter.fetchSpending(session, month)).rejects.toMatchObject({ code: 'unavailable' });
    await expect(adapter.fetchSpending(session, month)).resolves.toBeDefined();
  });

  it('uses only the supplied records for the signed-in customer\'s accounts', async () => {
    const repository = createRepository();
    const records: SpendingRecord[] = [{
      id: 'x', accountId: 'acct-checking-02', date: '2026-01-05T00:00:00Z', description: 'Corner Cafe',
      amount: { minor: -500, currency: 'EUR' }, status: 'posted', kind: 'purchase',
    }];
    const adapter = createSpendingAdapter({ repository, records });
    const ray = await adapter.fetchSpending(repository.authenticate('customer-ray-01', '246810'), month);
    expect(ray.count).toBe(0);
  });
});

describe('spending fixtures', () => {
  it.each([['customer-ray-01', '246810'], ['customer-mara-02', '135790']])(
    '%s has purchases in three months covering every category including Other',
    async (customerId, code) => {
      const { repository, adapter } = setup();
      const result = await adapter.fetchSpending(repository.authenticate(customerId, code), month);
      expect(new Set(result.purchases.map((p) => p.category))).toEqual(new Set(spendingCategories));
      const months = new Set(result.purchases.map((p) => p.date.slice(0, 7)));
      expect(['2025-11', '2025-12', '2026-01'].every((m) => months.has(m))).toBe(true);
      expect(result.purchases.some((p) => p.status === 'pending')).toBe(true);
      expect(result.purchases.some((p) => p.category === 'Other')).toBe(true);
    },
  );

  it('reset restores identical purchase data without touching balances or the ledger', async () => {
    const { repository, adapter } = setup();
    const query = { period: { id: 'last-12-months' as const }, category: 'all' as const };
    const before = await adapter.fetchSpending(repository.authenticate('customer-ray-01', '246810'), query);
    const balancesBefore = JSON.stringify(repository.getStore().accounts);
    const entriesBefore = repository.getStore().ledgerEntries.length;

    repository.reset();
    adapter.reset();
    const after = await adapter.fetchSpending(repository.authenticate('customer-ray-01', '246810'), query);
    expect(after).toEqual(before);
    expect(JSON.stringify(repository.getStore().accounts)).toBe(balancesBefore);
    const { ledgerEntries } = repository.getStore();
    expect(ledgerEntries.length).toBe(entriesBefore);
    expect(ledgerEntries.reduce((sum, e) => sum + e.amount.minor, 0)).toBe(0);
  });

  it('keeps fixtures immutable for callers', () => {
    createSpendingFixtures()[0]!.description = 'changed';
    expect(createSpendingFixtures()[0]!.description).toBe('City Transit Ticket');
  });
});
