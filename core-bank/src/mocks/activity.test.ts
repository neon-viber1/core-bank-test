import { assert, test } from 'vitest';
import { createFreshStore, type DemoSession, type RepositoryStore } from './repository/index.ts';
import {
  ActivityAccessError,
  ActivityValidationError,
  activityStatusText,
  createActivityAdapter,
  type ActivityStatus,
} from './activity.ts';

const fixedNow = Date.parse('2026-01-20T12:00:00.000Z');
const cycle: ActivityStatus[] = ['posted', 'pending', 'failed', 'reversed'];

function createFixture() {
  const store = createFreshStore();
  const generated = Array.from({ length: 12 }, (_, index) => {
    const number = index + 1;
    return {
      id: `txn-${String(number).padStart(2, '0')}`,
      postingGroupId: `group-${number}`,
      accountId: 'acct-checking-01',
      amount: { minor: -100 * number, currency: 'EUR' as const },
      status: cycle[index % cycle.length]!,
      description: number % 2 === 1 ? 'Corner Market' : 'Coffee Shop',
      merchant: number % 2 === 1 ? 'Corner Market' : 'Coffee Shop',
      createdAt: `2026-01-${String(number).padStart(2, '0')}T12:00:00.000Z`,
    };
  });
  const additional = [
    {
      id: 'txn-savings-01', postingGroupId: 'group-savings', accountId: 'acct-savings-01',
      amount: { minor: -500, currency: 'EUR' as const }, status: 'posted', merchant: 'Corner Market',
      description: 'Savings purchase', createdAt: '2026-01-09T12:00:00.000Z',
    },
    {
      id: 'txn-customer-02', postingGroupId: 'group-customer-02', accountId: 'acct-checking-02',
      amount: { minor: -700, currency: 'EUR' as const }, status: 'posted', merchant: 'Coffee Shop',
      description: 'Private fixture transaction', createdAt: '2026-01-10T12:00:00.000Z',
    },
  ];
  store.ledgerEntries = [...generated, ...additional] as unknown as RepositoryStore['ledgerEntries'];
  const session: DemoSession = {
    customerId: 'customer-ray-01', role: 'customer', expiresAt: '2026-01-20T12:30:00.000Z',
  };
  store.sessions.push(session);
  return { store, session, adapter: createActivityAdapter({ getStore: () => store }, () => fixedNow) };
}

test('combines account, inclusive date, status and merchant filters in deterministic date order', () => {
  const { adapter, session } = createFixture();
  const result = adapter.list(session, {
    accountId: 'acct-checking-01',
    startDate: '2026-01-03',
    endDate: '2026-01-10',
    status: 'pending',
    merchant: 'coffee',
  });

  assert.deepEqual(result.items.map(({ id }) => id), ['txn-10', 'txn-06']);
  assert.equal(result.total, 2);
});

test('includes both UTC calendar date boundaries and matches merchant case-insensitively', () => {
  const { adapter, session } = createFixture();
  const result = adapter.list(session, {
    startDate: '2026-01-03',
    endDate: '2026-01-03',
    merchant: 'CORNER',
  });

  assert.deepEqual(result.items.map(({ id }) => id), ['txn-03']);
  assert.deepEqual(adapter.list(session, { startDate: '2026-01-12', endDate: '2026-01-12' }).items.map(({ id }) => id), ['txn-12']);
});

test('rejects invalid and inverted date ranges', () => {
  const { adapter, session } = createFixture();
  assert.throws(() => adapter.list(session, { startDate: '2026-02-30' }), ActivityValidationError);
  assert.throws(() => adapter.list(session, { startDate: '2026-01-11', endDate: '2026-01-10' }), /start date must be on or before/);
});

test('sorts equal dates by ID, pages after filtering and clamps pages to the available range', () => {
  const { adapter, session, store } = createFixture();
  const sameDate = store.ledgerEntries[11]!;
  const duplicateDate = { ...sameDate, id: 'txn-00', createdAt: '2026-01-12T12:00:00.000Z' };
  store.ledgerEntries = [...store.ledgerEntries, duplicateDate];
  const all = adapter.list(session);
  assert.equal(all.total, 14);
  assert.equal(all.items.length, 10);
  assert.deepEqual(all.items.slice(0, 2).map(({ id }) => id), ['txn-00', 'txn-12']);
  assert.equal(adapter.list(session, {}, 2).items.length, 4);
  assert.deepEqual(adapter.list(session, {
    status: 'pending', merchant: 'coffee', startDate: '2026-01-03', endDate: '2026-01-10',
  }, 2), {
    items: adapter.list(session, {
      status: 'pending', merchant: 'coffee', startDate: '2026-01-03', endDate: '2026-01-10',
    }).items,
    page: 1, pageCount: 1, total: 2,
  });
  assert.equal(adapter.list(session, {}, 99).page, 2);
});

test('filters by account while retaining scheduled and cancelled records when status is unfiltered', () => {
  const { adapter, session, store } = createFixture();
  const first = store.ledgerEntries[0]!;
  store.ledgerEntries = [
    ...store.ledgerEntries,
    { ...first, id: 'txn-scheduled', status: 'scheduled', createdAt: '2026-01-31T12:00:00.000Z' } as unknown as typeof first,
    { ...first, id: 'txn-cancelled', status: 'cancelled', createdAt: '2026-01-30T12:00:00.000Z' } as unknown as typeof first,
  ];
  const unfiltered = adapter.list(session, { accountId: 'acct-checking-01' });
  assert.equal(unfiltered.total, 14);
  const rows = unfiltered.items;
  assert.equal(rows.some(({ status }) => status === 'scheduled'), true);
  assert.equal(rows.some(({ status }) => status === 'cancelled'), true);
  assert.equal(adapter.list(session, { accountId: 'acct-savings-01' }).items[0]?.id, 'txn-savings-01');
  assert.throws(() => adapter.list(session, { accountId: 'acct-checking-02' }), ActivityAccessError);
});

test('shows plain-language status labels and explanations for all supported states', () => {
  for (const status of ['posted', 'pending', 'failed', 'reversed'] as const) {
    assert.ok(activityStatusText[status].label);
    assert.ok(activityStatusText[status].explanation.length > 15);
  }
});

test('authorizes stored, unexpired customer sessions and hides other customers on receipts', () => {
  const { adapter, session, store } = createFixture();
  assert.equal(adapter.getReceipt(session, 'txn-01')?.customerId, 'customer-ray-01');
  assert.equal(adapter.getReceipt(session, 'txn-customer-02'), null);
  assert.equal(adapter.getReceipt(session, 'missing-id'), null);
  assert.throws(() => adapter.list({ ...session }, {}), ActivityAccessError);

  const expired: DemoSession = { ...session, expiresAt: '2026-01-20T11:59:59.999Z' };
  store.sessions.push(expired);
  assert.throws(() => adapter.list(expired), ActivityAccessError);
  assert.throws(() => adapter.getReceipt(expired, 'txn-01'), ActivityAccessError);

  const operations: DemoSession = { ...session, role: 'operations' };
  store.sessions.push(operations);
  assert.throws(() => adapter.list(operations), ActivityAccessError);
});

test('excludes entries with a missing or unrecognised status instead of showing them as posted', () => {
  const { adapter, session, store } = createFixture();
  const base = { postingGroupId: 'group-odd', accountId: 'acct-checking-01', amount: { minor: -100, currency: 'EUR' as const }, merchant: 'Odd Shop', description: 'Odd', createdAt: '2026-01-15T12:00:00.000Z' };
  (store.ledgerEntries as unknown[]).push(
    { ...base, id: 'txn-odd-missing' },
    { ...base, id: 'txn-odd-typo', status: 'postd' },
  );
  assert.equal(adapter.list(session, {}).total, 13);
  assert.equal(adapter.getReceipt(session, 'txn-odd-missing'), null);
  assert.equal(adapter.getReceipt(session, 'txn-odd-typo'), null);
});

test('merchant filter ignores description text and matches counterparty only when merchant is absent', () => {
  const { store, adapter, session } = createFixture();
  const base = { postingGroupId: 'group-m', accountId: 'acct-checking-01', amount: { minor: -100, currency: 'EUR' as const }, status: 'posted' };
  store.ledgerEntries = [
    ...store.ledgerEntries,
    { ...base, id: 'txn-desc', merchant: 'Hardware Store', description: 'Bought coffee mugs', createdAt: '2026-01-15T12:00:00.000Z' },
    { ...base, id: 'txn-cp', counterparty: 'Coffee Roasters', description: 'Transfer', createdAt: '2026-01-16T12:00:00.000Z' },
  ] as unknown as RepositoryStore['ledgerEntries'];
  const ids = adapter.list(session, { merchant: 'coffee', startDate: '2026-01-15' }).items.map(({ id }) => id);
  assert.deepEqual(ids, ['txn-cp']);
});
