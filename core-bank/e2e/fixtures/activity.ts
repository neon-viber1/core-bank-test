import { createFreshStore, type RepositoryStore } from '../../src/mocks/repository/index.ts';
import { mountActivityApp } from '../../src/features/activity/app.js';

const store = createFreshStore();
const statusCycle = ['posted', 'pending', 'failed', 'reversed'] as const;
const transactions = Array.from({ length: 12 }, (_, index) => {
  const number = index + 1;
  const merchant = number % 2 ? 'Corner Market' : 'Coffee Shop';
  return {
    id: `txn-${String(number).padStart(2, '0')}`,
    postingGroupId: `e2e-group-${number}`,
    accountId: 'acct-checking-01',
    amount: { minor: -100 * number, currency: 'EUR' as const },
    status: statusCycle[index % statusCycle.length]!,
    merchant,
    description: merchant,
    createdAt: `2026-01-${String(number).padStart(2, '0')}T12:00:00.000Z`,
  };
});
transactions.push({
  id: 'txn-savings-01', postingGroupId: 'e2e-savings', accountId: 'acct-savings-01',
  amount: { minor: -500, currency: 'EUR' }, status: 'posted', merchant: 'Corner Market',
  description: 'Savings purchase', createdAt: '2026-01-09T12:00:00.000Z',
});
transactions.push({
  id: 'txn-customer-02', postingGroupId: 'e2e-private', accountId: 'acct-checking-02',
  amount: { minor: -700, currency: 'EUR' }, status: 'posted', merchant: 'Coffee Shop',
  description: 'Private fixture transaction', createdAt: '2026-01-10T12:00:00.000Z',
});
store.ledgerEntries = transactions as unknown as RepositoryStore['ledgerEntries'];

const receiptFailureRequested = new URLSearchParams(window.location.search).has('receiptFail');
const requestedRoute = new URLSearchParams(window.location.search).get('route');
if (requestedRoute?.startsWith('/activity')) window.history.replaceState({}, '', requestedRoute);
const retryRequested = new URLSearchParams(window.location.search).has('retry');
let repositoryCalls = 0;
let retryThrown = false;
let receiptFailureThrown = false;
mountActivityApp({ repository: { getStore: () => {
  repositoryCalls += 1;
  if (retryRequested && !retryThrown && repositoryCalls === 2) {
    retryThrown = true;
    throw new Error('Simulated one-time fixture read failure.');
  }
  if (receiptFailureRequested && !receiptFailureThrown && new Error().stack?.includes('getReceipt')) {
    receiptFailureThrown = true;
    throw new Error('Simulated one-time receipt read failure.');
  }
  return store;
} } });
