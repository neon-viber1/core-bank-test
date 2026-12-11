import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFreshStore,
  createRepository,
  type Money,
  resetStore,
} from './index.ts';

test('seeds two customers, three masked customer accounts, beneficiaries and operations', () => {
  const store = createFreshStore();
  const customerIds = new Set(store.customers.map(({ id }) => id));

  assert.equal(store.customers.length, 2);
  assert.equal(store.customers.some(({ name }) => name === 'Ray Penber'), true);
  assert.equal(store.accounts.length, 3);
  assert.equal(store.accounts.filter(({ kind }) => kind === 'checking').length, 2);
  assert.equal(store.accounts.filter(({ kind }) => kind === 'savings').length, 1);
  assert.equal(store.beneficiaries.length, 2);
  assert.equal(store.operationsUsers.length, 1);
  assert.equal(store.sessions.length, 0);
  assert.deepEqual(store.auditRecords, [
    {
      actor: 'customer-ray-01',
      action: 'session.sign_in',
      result: 'success',
      timestamp: '2026-01-01T10:00:00Z',
      correlationId: 'corr-01',
    },
    {
      actor: 'user-operations-01',
      action: 'payment.submitted',
      result: 'denied',
      timestamp: '2026-01-01T10:05:00Z',
      correlationId: 'corr-02',
    },
  ]);

  for (const account of store.accounts) {
    assert.equal(customerIds.has(account.customerId), true);
    assert.match(account.maskedNumber, /^•••• \d{4}$/);
    assert.equal(account.id.startsWith('acct-'), true);
  }

  for (const beneficiary of store.beneficiaries) {
    assert.equal(customerIds.has(beneficiary.customerId), true);
    assert.match(beneficiary.maskedAccountNumber, /^•••• \d{4}$/);
  }

  assert.equal(store.accounts.some(({ id }) => id === 'acct-checking-01'), true);
  assert.equal(store.operationsUsers[0]?.role, 'operations');
});

test('uses safe EUR minor units, balanced posting groups and ledger-backed balances', () => {
  const store = createFreshStore();
  const totalsByGroup = new Map<string, number>();
  const accountTotals = new Map<string, number>();

  for (const entry of store.ledgerEntries) {
    assert.equal(Number.isSafeInteger(entry.amount.minor), true);
    assert.equal(entry.amount.currency, 'EUR');
    assert.equal(entry.status, 'posted');
    assert.equal(entry.createdAt, '2026-01-15T10:00:00.000Z');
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

  assert.equal(totalsByGroup.size, 3);
  assert.deepEqual([...totalsByGroup.values()], [0, 0, 0]);

  for (const account of store.accounts) {
    assert.equal(account.currentBalance.minor, accountTotals.get(account.id));
    assert.deepEqual(account.availableBalance, account.currentBalance);
    assertSafeMoney(account.currentBalance);
    assertSafeMoney(account.availableBalance);
  }

  assert.equal(store.ledgerEntries.some(({ accountId }) => accountId === 'acct-clearing-eur'), true);
});

test('creates deterministic independent fixture graphs', () => {
  const first = createRepository();
  const second = createRepository();

  assert.deepEqual(first.getStore(), second.getStore());
  assert.notStrictEqual(first.getStore(), second.getStore());
  assert.notStrictEqual(first.getStore().accounts[0], second.getStore().accounts[0]);

  first.getStore().accounts[0]!.currentBalance.minor = 1;
  assert.equal(second.getStore().accounts[0]!.currentBalance.minor, 250_000);
});

test('reset replaces nested data, discards sessions and restores the original fixture', () => {
  const repository = createRepository();
  const baseline = createFreshStore();
  const mutated = repository.getStore();

  mutated.accounts[0]!.currentBalance.minor = 1;
  mutated.ledgerEntries[0]!.amount.minor = 1;
  mutated.beneficiaries[0]!.name = 'Changed beneficiary';
  mutated.sessions.push({
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: '2026-01-15T11:00:00.000Z',
  });

  const reset = repository.reset();
  assert.deepEqual(reset, baseline);
  assert.notStrictEqual(reset, mutated);
  assert.notStrictEqual(reset.accounts[0], mutated.accounts[0]);
  assert.equal(reset.sessions.length, 0);
  assert.deepEqual(repository.reset(), baseline);

  const firstSingletonReset = resetStore();
  firstSingletonReset.sessions.push({
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: '2026-01-15T11:00:00.000Z',
  });
  assert.deepEqual(resetStore(), baseline);
});

function assertSafeMoney(money: Money): void {
  assert.equal(Number.isSafeInteger(money.minor), true);
  assert.equal(money.currency, 'EUR');
}
