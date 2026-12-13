/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createFreshStore } from '../../mocks/repository/index.ts';
import { seedStatementDemoRows } from './demo-fixtures.ts';

test('seeds statement demo rows with balanced EUR postings and matching balance', () => {
  const store = createFreshStore();
  seedStatementDemoRows(store);
  const demoRows = store.ledgerEntries.filter(({ id }) => id.startsWith('ledger-feb-'));
  const amountsByGroup = new Map<string, number>();

  for (const row of demoRows) {
    assert.equal(row.status, 'posted');
    assert.equal(row.amount.currency, 'EUR');
    assert.equal(Number.isSafeInteger(row.amount.minor), true);
    amountsByGroup.set(
      row.postingGroupId,
      (amountsByGroup.get(row.postingGroupId) ?? 0) + row.amount.minor,
    );
  }

  assert.equal(demoRows.length, 6);
  assert.deepEqual([...amountsByGroup.values()], [0, 0, 0]);
  const checkingLedgerTotal = store.ledgerEntries
    .filter(({ accountId }) => accountId === 'acct-checking-01')
    .reduce((total, { amount }) => total + amount.minor, 0);
  assert.equal(store.accounts.find(({ id }) => id === 'acct-checking-01')?.currentBalance.minor, checkingLedgerTotal);
  assert.equal(store.accounts.find(({ id }) => id === 'acct-checking-01')?.availableBalance.minor, checkingLedgerTotal);
});
