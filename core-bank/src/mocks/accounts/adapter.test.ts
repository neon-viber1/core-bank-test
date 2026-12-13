import { describe, expect, it } from 'vitest';
import { getStore, type DemoSession } from '../repository/index.ts';
import { createAccountOverviewAdapter, OverviewError } from './adapter.ts';

const NOW = Date.parse('2026-01-15T10:00:00.000Z');
const session = (over: Partial<DemoSession> = {}): DemoSession => ({
  customerId: 'customer-ray-01',
  role: 'customer',
  expiresAt: '2026-01-15T11:00:00.000Z',
  ...over,
});
const make = () => createAccountOverviewAdapter({ now: () => NOW });

describe('account overview adapter', () => {
  it('returns the customer checking and savings accounts with distinct balances', async () => {
    const { accounts } = await make().fetchOverview(session());
    expect(accounts.map((a) => a.kind)).toEqual(['checking', 'savings']);
    const [checking, savings] = accounts;
    expect(checking?.currentBalance).toEqual({ minor: 10000, currency: 'EUR' });
    expect(checking?.availableBalance).toEqual({ minor: 7500, currency: 'EUR' });
    expect(checking?.activity.find((i) => i.status === 'pending')?.amount.minor).toBe(-2500);
    expect(savings?.currentBalance.minor).toBe(20000);
    expect(savings?.availableBalance.minor).toBe(20000);
  });

  it('returns only masked identifiers and never another customer’s data', async () => {
    const { accounts } = await make().fetchOverview(session());
    expect(JSON.stringify(accounts)).not.toContain('acct-checking-02');
    expect(JSON.stringify(accounts)).not.toContain('other-customer');
    for (const a of accounts) expect(a.maskedNumber).toMatch(/^•••• \d{4}$/);
    const other = await make().fetchOverview(session({ customerId: 'customer-mara-02' }));
    expect(other.accounts.map((a) => a.id)).toEqual(['acct-checking-02']);
  });

  it('uses ids and masks from the shared repository and safe integers', async () => {
    const { accounts } = await make().fetchOverview(session());
    for (const a of accounts) {
      const shared = getStore().accounts.find((s) => s.id === a.id);
      expect(shared?.maskedNumber).toBe(a.maskedNumber);
      expect(Number.isSafeInteger(a.currentBalance.minor)).toBe(true);
      for (const i of a.activity) expect(Number.isSafeInteger(i.amount.minor)).toBe(true);
    }
  });

  it.each([
    ['expired session', session({ expiresAt: '2026-01-15T09:59:59.000Z' })],
    ['operations role', session({ role: 'operations' })],
    ['missing session', null],
    ['invalid expiry', session({ expiresAt: 'not-a-date' })],
  ])('denies access for %s', async (_n, s) => {
    await expect(make().fetchOverview(s)).rejects.toMatchObject({ code: 'access-denied' });
    await expect(make().fetchOverview(s)).rejects.toBeInstanceOf(OverviewError);
  });

  it('supports empty scenarios and recoverable failures', async () => {
    const adapter = make();
    adapter.setScenario('empty-accounts');
    expect((await adapter.fetchOverview(session())).accounts).toEqual([]);
    adapter.setScenario('empty-activity');
    expect((await adapter.fetchOverview(session())).accounts.every((a) => a.activity.length === 0)).toBe(true);
    adapter.setScenario('default');
    adapter.failNext();
    await expect(adapter.fetchOverview(session())).rejects.toMatchObject({ code: 'unavailable' });
    expect((await adapter.fetchOverview(session())).accounts).toHaveLength(2);
  });

  it('resets deterministically and isolates returned copies', async () => {
    const adapter = make();
    const first = await adapter.fetchOverview(session());
    first.accounts[0]!.currentBalance.minor = 1;
    adapter.setScenario('empty-accounts');
    adapter.failNext(3);
    adapter.reset();
    expect(await adapter.fetchOverview(session())).toEqual(await make().fetchOverview(session()));
    expect((await adapter.fetchOverview(session())).accounts[0]?.currentBalance.minor).toBe(10000);
  });
});
