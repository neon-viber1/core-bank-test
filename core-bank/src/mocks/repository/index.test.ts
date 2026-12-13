import { describe, expect, it } from 'vitest';
import {
  createFreshStore,
  createRepository,
  getRepository,
  type Money,
  resetStore,
} from './index.ts';

describe('mock fixture repository', () => {
  it('seeds two customers, three masked customer accounts, beneficiaries and operations', () => {
    const store = createFreshStore();
    const customerIds = new Set(store.customers.map(({ id }) => id));

    expect(store.customers).toHaveLength(2);
    expect(store.customers.some(({ name }) => name === 'Ray Penber')).toBe(true);
    expect(store.accounts).toHaveLength(3);
    expect(store.accounts.filter(({ kind }) => kind === 'checking')).toHaveLength(2);
    expect(store.accounts.filter(({ kind }) => kind === 'savings')).toHaveLength(1);
    expect(store.beneficiaries).toHaveLength(2);
    expect(store.operationsUsers).toHaveLength(1);
    expect(store.sessions).toHaveLength(0);
    expect(store.payments).toHaveLength(0);

    for (const account of store.accounts) {
      expect(customerIds.has(account.customerId)).toBe(true);
      expect(account.maskedNumber).toMatch(/^•••• \d{4}$/);
      expect(account.id.startsWith('acct-')).toBe(true);
    }

    for (const beneficiary of store.beneficiaries) {
      expect(customerIds.has(beneficiary.customerId)).toBe(true);
      expect(beneficiary.maskedAccountNumber).toMatch(/^•••• \d{4}$/);
    }

    expect(store.accounts.some(({ id }) => id === 'acct-checking-01')).toBe(true);
    expect(store.operationsUsers[0]?.role).toBe('operations');
  });

  it('uses safe EUR minor units, balanced posting groups and ledger-backed balances', () => {
    const store = createFreshStore();
    const totalsByGroup = new Map<string, number>();
    const accountTotals = new Map<string, number>();

    for (const entry of store.ledgerEntries) {
      expect(Number.isSafeInteger(entry.amount.minor)).toBe(true);
      expect(entry.amount.currency).toBe('EUR');
      expect(entry.status).toBe('posted');
      expect(entry.createdAt).toBe('2026-01-15T10:00:00.000Z');
      totalsByGroup.set(
        entry.postingGroupId,
        (totalsByGroup.get(entry.postingGroupId) ?? 0) + entry.amount.minor,
      );
      if (entry.accountId !== 'acct-clearing-eur') {
        accountTotals.set(
          entry.accountId,
          (accountTotals.get(entry.accountId) ?? 0) + entry.amount.minor,
        );
      }
    }

    expect(totalsByGroup.size).toBe(3);
    expect([...totalsByGroup.values()]).toEqual([0, 0, 0]);

    for (const account of store.accounts) {
      expect(account.currentBalance.minor).toBe(accountTotals.get(account.id));
      expect(account.availableBalance).toEqual(account.currentBalance);
      assertSafeMoney(account.currentBalance);
      assertSafeMoney(account.availableBalance);
    }

    expect(store.ledgerEntries.some(({ accountId }) => accountId === 'acct-clearing-eur')).toBe(true);
  });

  it('creates deterministic independent fixture graphs', () => {
    const first = createRepository();
    const second = createRepository();

    expect(first.getStore()).toEqual(second.getStore());
    expect(first.getStore()).not.toBe(second.getStore());
    expect(first.getStore().accounts[0]).not.toBe(second.getStore().accounts[0]);

    first.getStore().accounts[0]!.currentBalance.minor = 1;
    expect(first.getStore().accounts[0]!.currentBalance.minor).toBe(250_000);
    expect(second.getStore().accounts[0]!.currentBalance.minor).toBe(250_000);
    expect('createSession' in first).toBe(false);
    expect('advanceTime' in getRepository()).toBe(false);
    expect(Object.isFrozen(getRepository())).toBe(true);
  });

  it('reset replaces nested data, discards sessions and restores the original fixture', () => {
    const repository = createRepository();
    const baseline = createFreshStore();
    const session = repository.authenticate('customer-ray-01', '246810');
    const mutated = repository.getStore();

    mutated.accounts[0]!.currentBalance.minor = 1;
    mutated.ledgerEntries[0]!.amount.minor = 1;
    mutated.beneficiaries[0]!.name = 'Changed beneficiary';
    expect(mutated.sessions).toEqual([]);
    expect(repository.isActiveSession(session)).toBe(true);

    const reset = repository.reset();
    expect(reset).toEqual(baseline);
    expect(reset).not.toBe(mutated);
    expect(reset.accounts[0]).not.toBe(mutated.accounts[0]);
    expect(reset.sessions).toHaveLength(0);
    expect(repository.isActiveSession(session)).toBe(false);
    expect(repository.reset()).toEqual(baseline);

    const firstSingletonReset = resetStore();
    firstSingletonReset.sessions.push(session);
    expect(resetStore()).toEqual(baseline);
  });
});

function assertSafeMoney(money: Money): void {
  expect(Number.isSafeInteger(money.minor)).toBe(true);
  expect(money.currency).toBe('EUR');
}
