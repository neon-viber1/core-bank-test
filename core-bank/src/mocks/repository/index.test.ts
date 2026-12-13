import { describe, expect, it, test } from 'vitest';
import {
  createFreshStore,
  createRepository,
  getRepository,
  getReservations as getSharedReservations,
  getStore as getSharedStore,
  LedgerError,
  post as postShared,
  reserve as reserveShared,
  reverse as reverseShared,
  type Money,
  resetStore,
} from './index.ts';

const assert = {
  equal: (a: unknown, b: unknown) => expect(a).toBe(b),
  notEqual: (a: unknown, b: unknown) => expect(a).not.toBe(b),
  strictEqual: (a: unknown, b: unknown) => expect(a).toBe(b),
  notStrictEqual: (a: unknown, b: unknown) => expect(a).not.toBe(b),
  deepEqual: (a: unknown, b: unknown) => expect(a).toEqual(b),
  throws: (fn: () => unknown, matcher?: unknown) => {
    if (matcher === undefined) expect(fn).toThrow();
    else if (typeof matcher === 'function') expect(fn).toThrow(matcher as new (...args: never[]) => Error);
    else expect(fn).toThrow(expect.objectContaining(matcher as object));
  },
};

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
    expect('auditRecords' in store).toBe(false);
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

  it('reset discards sessions and restores the deterministic clock', () => {
    const repository = createRepository();
    const session = repository.authenticate('customer-ray-01', '246810');
    expect(repository.isActiveSession(session)).toBe(true);
    expect(repository.getStore().sessions).toEqual([]);
    repository.advanceTime(60_000);
    expect(repository.getNow()).toBe('2026-01-15T10:01:00.000Z');

    repository.reset();
    expect(repository.isActiveSession(session)).toBe(false);
    expect(repository.getNow()).toBe('2026-01-15T10:00:00.000Z');
    repository.reserve('acct-checking-01', { minor: 2_500, currency: 'EUR' });
    expect(repository.post([
      { accountId: 'acct-checking-01', amount: { minor: -100, currency: 'EUR' } },
      { accountId: 'acct-checking-02', amount: { minor: 100, currency: 'EUR' } },
    ]).entries[0]!.createdAt).toBe('2026-01-15T10:00:00.000Z');
  });
});

test('account snapshots cannot alter balances trusted by ledger postings', () => {
  const repository = createSmallLedger();
  const before = ledgerState(repository);
  const exposed = repository.getStore();
  exposed.accounts[0]!.currentBalance.minor = 20_000;
  exposed.accounts[0]!.availableBalance.minor = 20_000;
  exposed.accounts[2]!.availableBalance.minor = -1;

  assert.throws(() => repository.post([
    { accountId: 'acct-checking-01', amount: euro(-15_000) },
    { accountId: 'acct-checking-02', amount: euro(15_000) },
  ]), { code: 'insufficient_funds' });
  assert.deepEqual(ledgerState(repository), before);
  assert.deepEqual(ledgerAccounts(repository).map(({ currentBalance, availableBalance }) => [
    currentBalance.minor,
    availableBalance.minor,
  ]), [[10_000, 10_000], [2_000, 2_000]]);
});

test('store views forward mutable collection replacements without exposing account state', () => {
  const repository = createRepository();
  const view = repository.getStore();
  const customers = [{ id: 'customer-synthetic-03', name: 'Synthetic Customer' }];
  const beneficiaries = [{
    id: 'beneficiary-synthetic-03',
    customerId: customers[0]!.id,
    name: 'Synthetic Payee',
    maskedAccountNumber: '•••• 1234',
  }];
  const operationsUsers = [{
    id: 'user-operations-02',
    role: 'operations' as const,
    displayName: 'Operations Test',
  }];

  view.customers = customers;
  view.beneficiaries = beneficiaries;
  view.operationsUsers = operationsUsers;

  assert.strictEqual(repository.getStore().customers, customers);
  assert.strictEqual(repository.getStore().beneficiaries, beneficiaries);
  assert.strictEqual(repository.getStore().operationsUsers, operationsUsers);
  assert.equal(Reflect.set(view, 'accounts', []), false);
  assert.equal(repository.getStore().accounts.length, 3);
});

test('reset replaces nested data, discards sessions and restores the original fixture', () => {
  const repository = createRepository();
  const baseline = createFreshStore();
  const mutated = repository.getStore();

  mutated.accounts[0]!.currentBalance.minor = 1;
  mutated.beneficiaries[0]!.name = 'Changed beneficiary';
  mutated.sessions.push({
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: '2026-01-15T11:00:00.000Z',
  });
  mutated.sessions = [];
  assert.equal(repository.getStore().sessions.length, 0);
  mutated.sessions = [{
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: '2026-01-15T11:00:00.000Z',
  }];

  const reset = repository.reset();
  assertFixtureRestored(reset, baseline);
  assert.notStrictEqual(reset, mutated);
  assert.notStrictEqual(reset.accounts[0], mutated.accounts[0]);
  assert.equal(reset.sessions.length, 0);
  assertFixtureRestored(repository.reset(), baseline);
  assertFixtureRestored(resetStore(), baseline);
});

test('replacing shared sessions signs out and reset does not reuse posting IDs', () => {
  resetStore();
  const sharedView = getSharedStore();
  sharedView.sessions = [{
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: '2026-01-15T11:00:00.000Z',
  }];
  assert.equal(getSharedStore().sessions.length, 1);
  sharedView.sessions = [];
  assert.equal(getSharedStore().sessions.length, 0);

  const repository = createSmallLedger();
  const original = repository.post([
    { accountId: 'acct-checking-01', amount: euro(-1_000) },
    { accountId: 'acct-checking-02', amount: euro(1_000) },
  ]);
  repository.reset();
  const current = repository.post([
    { accountId: 'acct-checking-01', amount: euro(-2_000) },
    { accountId: 'acct-checking-02', amount: euro(2_000) },
  ]);

  assert.notEqual(current.postingGroupId, original.postingGroupId);
  assert.throws(() => repository.reverse(original.postingGroupId), { code: 'unknown_posting_group' });
  assert.deepEqual(ledgerAccounts(repository).map(({ currentBalance }) => currentBalance.minor), [8_000, 4_000]);
  assert.equal(repository.getStore().ledgerEntries.some(
    ({ reversalOfPostingGroupId }) => reversalOfPostingGroupId === original.postingGroupId,
  ), false);
});

test('reserves, posts and reverses a balanced EUR transaction atomically', () => {
  const repository = createSmallLedger();
  const reservation = repository.reserve('acct-checking-01', euro(2_500));
  assert.equal(repository.getStore().accounts[0]!.currentBalance.minor, 10_000);
  assert.equal(repository.getStore().accounts[0]!.availableBalance.minor, 7_500);

  const posting = repository.post(
    [
      { accountId: 'acct-checking-01', amount: euro(-2_500) },
      { accountId: 'acct-checking-02', amount: euro(2_500) },
    ],
    { consumeReservationId: reservation.id, description: 'Synthetic transfer' },
  );
  assertPostingIsBalanced(posting);
  assert.equal(repository.getReservations().length, 0);
  assert.deepEqual(
    ledgerAccounts(repository).map(({ currentBalance, availableBalance }) => [
      currentBalance.minor,
      availableBalance.minor,
    ]),
    [[7_500, 7_500], [4_500, 4_500]],
  );

  const reversal = repository.reverse(posting.postingGroupId);
  assertPostingIsBalanced(reversal);
  assert.equal(reversal.entries.every(
    ({ reversalOfPostingGroupId }) => reversalOfPostingGroupId === posting.postingGroupId,
  ), true);
  assert.deepEqual(
    ledgerAccounts(repository).map(({ currentBalance }) => currentBalance.minor),
    [10_000, 2_000],
  );
  assert.deepEqual(repository.reverse(posting.postingGroupId), reversal);
  assert.equal(repository.getStore().ledgerEntries.filter(
    ({ reversalOfPostingGroupId }) => reversalOfPostingGroupId === posting.postingGroupId,
  ).length, 2);
});

test('reverses seeded opening postings with their clearing leg and caches retries', () => {
  const repository = createSmallLedger();
  const originalGroup = 'posting-opening-checking-01';
  const originalEntries = repository.getStore().ledgerEntries.filter(
    ({ postingGroupId }) => postingGroupId === originalGroup,
  );
  const reversal = repository.reverse(originalGroup);

  assertPostingIsBalanced(reversal);
  assert.equal(reversal.entries.length, originalEntries.length);
  assert.equal(reversal.entries.every(
    ({ reversalOfPostingGroupId }) => reversalOfPostingGroupId === originalGroup,
  ), true);
  assert.equal(ledgerAccounts(repository)[0]!.currentBalance.minor, 0);
  assert.deepEqual(repository.reverse(originalGroup), reversal);
  assert.equal(repository.getStore().ledgerEntries.filter(
    ({ reversalOfPostingGroupId }) => reversalOfPostingGroupId === originalGroup,
  ).length, 2);
});

test('rejects a stale seeded reversal after reset while allowing the restored posting', () => {
  const repository = createSmallLedger();
  const originalGroup = 'posting-opening-checking-01';
  repository.reverse(originalGroup);
  assert.equal(ledgerAccounts(repository)[0]!.currentBalance.minor, 0);

  const reset = repository.reset();
  const restoredGroup = reset.ledgerEntries.find(
    ({ accountId }) => accountId === 'acct-checking-01',
  )!.postingGroupId;
  assert.notEqual(restoredGroup, originalGroup);
  assert.equal(ledgerAccounts(repository)[0]!.currentBalance.minor, 10_000);
  assert.throws(() => repository.reverse(originalGroup), { code: 'unknown_posting_group' });
  assert.equal(ledgerAccounts(repository)[0]!.currentBalance.minor, 10_000);
  assert.equal(repository.getStore().ledgerEntries.some(
    ({ reversalOfPostingGroupId }) => reversalOfPostingGroupId === originalGroup,
  ), false);

  const restoredReversal = repository.reverse(restoredGroup);
  assert.equal(restoredReversal.entries.every(
    ({ reversalOfPostingGroupId }) => reversalOfPostingGroupId === restoredGroup,
  ), true);
  assert.equal(ledgerAccounts(repository)[0]!.currentBalance.minor, 0);
});

test('shared repository exports post and manage reservations on the default store', () => {
  resetStore();
  try {
    const reservation = reserveShared('acct-checking-01', euro(2_500));
    assert.equal(getSharedStore().accounts.find(({ id }) => id === 'acct-checking-01')!.availableBalance.minor, 247_500);
    const posting = postShared([
      { accountId: 'acct-checking-01', amount: euro(-2_500) },
      { accountId: 'acct-checking-02', amount: euro(2_500) },
    ], { consumeReservationId: reservation.id });

    assertPostingIsBalanced(posting);
    assert.equal(getSharedReservations().length, 0);
    assert.deepEqual(reverseShared(posting.postingGroupId).entries.map(({ amount }) => amount.minor), [2_500, -2_500]);
    assert.deepEqual(
      ['acct-checking-01', 'acct-checking-02'].map((id) => getSharedStore().accounts.find((account) => account.id === id)!.currentBalance.minor),
      [250_000, 175_500],
    );
  } finally {
    resetStore();
  }
});

test('aggregates multiple legs for one account before validating balances', () => {
  const repository = createSmallLedger();
  const posting = repository.post([
    { accountId: 'acct-checking-01', amount: euro(-3_000) },
    { accountId: 'acct-checking-01', amount: euro(1_000) },
    { accountId: 'acct-checking-02', amount: euro(2_000) },
  ]);

  assertPostingIsBalanced(posting);
  assert.deepEqual(
    ledgerAccounts(repository).map(({ currentBalance }) => currentBalance.minor),
    [8_000, 4_000],
  );
});

test('uses exact integer sums when safe legs have unsafe intermediate totals', () => {
  const repository = createSmallLedger();
  const largestSafeMinor = Number.MAX_SAFE_INTEGER;
  const posting = repository.post([
    { accountId: 'acct-checking-01', amount: euro(largestSafeMinor) },
    { accountId: 'acct-checking-02', amount: euro(largestSafeMinor) },
    { accountId: 'acct-checking-01', amount: euro(-largestSafeMinor) },
    { accountId: 'acct-checking-02', amount: euro(-largestSafeMinor) },
  ]);

  assertPostingIsBalanced(posting);
  assert.deepEqual(
    ledgerAccounts(repository).map(({ currentBalance }) => currentBalance.minor),
    [10_000, 2_000],
  );
});

test('rejects malformed, unbalanced and unknown-account postings without mutation', () => {
  const repository = createSmallLedger();
  const before = ledgerState(repository);
  const invalidPostings = [
    [{ accountId: 'acct-checking-01', amount: euro(-1) }, { accountId: 'acct-checking-02', amount: euro(2) }],
    [{ accountId: 'acct-checking-01', amount: { minor: 1.5, currency: 'EUR' } }, { accountId: 'acct-checking-02', amount: euro(-1.5) }],
    [{ accountId: 'acct-checking-01', amount: { minor: 1, currency: 'USD' } }, { accountId: 'acct-checking-02', amount: euro(-1) }],
    [{ accountId: 'acct-checking-01', amount: { minor: Number.MAX_SAFE_INTEGER + 1, currency: 'EUR' } }, { accountId: 'acct-checking-02', amount: euro(-(Number.MAX_SAFE_INTEGER + 1)) }],
    [{ accountId: 'missing-account', amount: euro(-1) }, { accountId: 'acct-checking-02', amount: euro(1) }],
    [null, { accountId: 'acct-checking-02', amount: euro(0) }],
  ] as unknown as Parameters<typeof repository.post>[0][];

  for (const legs of invalidPostings) {
    assert.throws(() => repository.post(legs), LedgerError);
    assert.deepEqual(ledgerState(repository), before);
  }
});

test('rejects insufficient funds, failed reservation consumption and balance overflow atomically', () => {
  const repository = createSmallLedger();
  const releasable = repository.reserve('acct-checking-01', euro(500));
  assert.equal(repository.release(releasable.id).amount.minor, 500);
  assert.equal(repository.getStore().accounts.find(({ id }) => id === 'acct-checking-01')!.availableBalance.minor, 10_000);
  const reservation = repository.reserve('acct-checking-01', euro(2_500));
  const before = ledgerState(repository);
  assert.throws(() => repository.post([
    { accountId: 'acct-checking-01', amount: euro(-8_000) },
    { accountId: 'acct-checking-02', amount: euro(8_000) },
  ]), { code: 'insufficient_funds' });
  assert.deepEqual(ledgerState(repository), before);

  assert.throws(() => repository.post([
    { accountId: 'acct-checking-01', amount: euro(-2_000) },
    { accountId: 'acct-checking-02', amount: euro(2_000) },
  ], { consumeReservationId: reservation.id }), { code: 'reservation_mismatch' });
  assert.deepEqual(ledgerState(repository), before);
  assert.throws(() => repository.post([
    { accountId: 'acct-checking-01', amount: euro(-2_500) },
    { accountId: 'acct-checking-02', amount: euro(2_500) },
  ], { consumeReservationId: 'missing-reservation' }), { code: 'unknown_reservation' });
  assert.deepEqual(ledgerState(repository), before);
  assert.throws(() => repository.post([
    { accountId: 'acct-checking-01', amount: euro(-2_500) },
    { accountId: 'acct-checking-02', amount: euro(2_500) },
  ], { consumeReservationId: '' }), { code: 'unknown_reservation' });
  assert.deepEqual(ledgerState(repository), before);

  const overflow = createSmallLedger({
    'acct-checking-01': Number.MAX_SAFE_INTEGER,
    'acct-checking-02': 2_000,
  });
  const overflowBefore = ledgerState(overflow);
  assert.throws(() => overflow.post([
    { accountId: 'acct-checking-01', amount: euro(1) },
    { accountId: 'acct-checking-02', amount: euro(-1) },
  ]), { code: 'invalid_amount' });
  assert.deepEqual(ledgerState(overflow), overflowBefore);
});

test('rejects a reversal that would overdraw and keeps its original posting intact', () => {
  const repository = createSmallLedger();
  const original = repository.post([
    { accountId: 'acct-checking-01', amount: euro(-2_500) },
    { accountId: 'acct-checking-02', amount: euro(2_500) },
  ]);
  repository.post([
    { accountId: 'acct-checking-02', amount: euro(-4_000) },
    { accountId: 'acct-savings-01', amount: euro(4_000) },
  ]);
  const before = ledgerState(repository);

  assert.throws(() => repository.reverse(original.postingGroupId), { code: 'insufficient_funds' });
  assert.deepEqual(ledgerState(repository), before);
  assert.equal(repository.getStore().ledgerEntries.some(
    ({ reversalOfPostingGroupId }) => reversalOfPostingGroupId === original.postingGroupId,
  ), false);
});

test('returns defensive history and reservation snapshots, and reset clears ledger state', () => {
  const freshStore = createFreshStore();
  assert.throws(() => Reflect.apply(
    Array.prototype.push,
    freshStore.ledgerEntries,
    [freshStore.ledgerEntries[0]],
  ));
  const freshOpeningAmount = freshStore.ledgerEntries[0]!.amount.minor;
  assert.equal(Reflect.set(freshStore.ledgerEntries[0]!.amount, 'minor', 1), false);
  assert.equal(freshStore.ledgerEntries[0]!.amount.minor, freshOpeningAmount);

  const repository = createSmallLedger();
  const reservation = repository.reserve('acct-checking-01', euro(2_500));
  reservation.amount.minor = 1;
  assert.equal(repository.getReservations()[0]!.amount.minor, 2_500);
  const posting = repository.post([
    { accountId: 'acct-checking-01', amount: euro(-1_000) },
    { accountId: 'acct-checking-02', amount: euro(1_000) },
  ]);
  posting.entries[0]!.amount.minor = 77;
  assert.throws(() => Reflect.apply(
    Array.prototype.push,
    repository.getStore().ledgerEntries,
    [posting.entries[0]!],
  ));
  assert.equal(repository.getStore().ledgerEntries.find(
    ({ postingGroupId }) => postingGroupId === posting.postingGroupId,
  )!.amount.minor, -1_000);

  const reset = repository.reset();
  assert.equal(reset.ledgerEntries.length, 6);
  assert.deepEqual(repository.getReservations(), []);
  assert.deepEqual(ledgerAccounts(repository).map(({ currentBalance }) => currentBalance.minor), [10_000, 2_000]);
});

function createSmallLedger(openingBalances?: Record<string, number>) {
  return createRepository({
    openingBalances: openingBalances ?? {
      'acct-checking-01': 10_000,
      'acct-checking-02': 2_000,
    },
  });
}

function euro(minor: number): Money {
  return { minor, currency: 'EUR' };
}

function assertPostingIsBalanced(posting: { entries: { amount: Money }[] }): void {
  assert.equal(posting.entries.reduce((sum, { amount }) => sum + BigInt(amount.minor), 0n), 0n);
}

function assertFixtureRestored(actual: ReturnType<ReturnType<typeof createRepository>['getStore']>, baseline: ReturnType<typeof createFreshStore>): void {
  assert.deepEqual(actual.customers, baseline.customers);
  assert.deepEqual(actual.accounts, baseline.accounts);
  assert.deepEqual(actual.beneficiaries, baseline.beneficiaries);
  assert.deepEqual(actual.operationsUsers, baseline.operationsUsers);
  assert.deepEqual(actual.sessions, baseline.sessions);
  assert.deepEqual(
    actual.ledgerEntries.map(({ accountId, amount, status, description, createdAt }) => [
      accountId,
      amount,
      status,
      description,
      createdAt,
    ]),
    baseline.ledgerEntries.map(({ accountId, amount, status, description, createdAt }) => [
      accountId,
      amount,
      status,
      description,
      createdAt,
    ]),
  );
  assert.notEqual(actual.ledgerEntries[0]!.id, baseline.ledgerEntries[0]!.id);
}

function ledgerState(repository: ReturnType<typeof createRepository>) {
  const store = repository.getStore();
  return {
    entries: store.ledgerEntries.map(({ id, postingGroupId, accountId, amount }) => [
      id,
      postingGroupId,
      accountId,
      amount.minor,
    ]),
    accounts: store.accounts.map(({ currentBalance, availableBalance }) => [
      currentBalance.minor,
      availableBalance.minor,
    ]),
    reservations: repository.getReservations(),
  };
}

function ledgerAccounts(repository: ReturnType<typeof createRepository>) {
  return ['acct-checking-01', 'acct-checking-02'].map(
    (id) => repository.getStore().accounts.find((account) => account.id === id)!,
  );
}

function assertSafeMoney(money: Money): void {
  expect(Number.isSafeInteger(money.minor)).toBe(true);
  expect(money.currency).toBe('EUR');
}
