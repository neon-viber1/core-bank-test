import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFreshStore,
  type DemoSession,
  type LedgerEntry,
} from '../repository/index.ts';
import {
  createStatementService,
  NoStatementError,
  StatementAccessDeniedError,
} from './index.ts';

const currentTime = Date.parse('2026-03-01T00:00:00.000Z');

function setup() {
  const store = createFreshStore();
  const clock = { now: currentTime };
  const session: DemoSession = {
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: '2026-04-01T00:00:00.000Z',
  };
  store.sessions.push(session);
  const service = createStatementService(store, () => clock.now);
  return { store, session, service, clock };
}

function addEntry(
  store: ReturnType<typeof createFreshStore>,
  options: Partial<LedgerEntry> & Pick<LedgerEntry, 'id' | 'accountId' | 'amount' | 'createdAt'>,
): void {
  store.ledgerEntries.push({
    postingGroupId: `posting-${options.id}`,
    status: 'posted',
    description: 'Synthetic transaction',
    ...options,
  });
}

test('builds safe EUR totals for posted account rows in the selected UTC month', () => {
  const { store, session, service } = setup();
  addEntry(store, {
    id: 'ledger-feb-credit', accountId: 'acct-checking-01',
    amount: { minor: 12_345, currency: 'EUR' }, createdAt: '2026-02-01T00:00:00.000Z',
  });
  addEntry(store, {
    id: 'ledger-feb-debit', accountId: 'acct-checking-01',
    amount: { minor: -2_500, currency: 'EUR' }, createdAt: '2026-02-14T10:30:00.000Z',
  });
  addEntry(store, {
    id: 'ledger-feb-small-credit', accountId: 'acct-checking-01',
    amount: { minor: 5, currency: 'EUR' }, createdAt: '2026-02-28T23:59:59.999Z',
  });
  addEntry(store, {
    id: 'ledger-before-month', accountId: 'acct-checking-01',
    amount: { minor: 900, currency: 'EUR' }, createdAt: '2026-01-31T23:59:59.999Z',
  });
  addEntry(store, {
    id: 'ledger-after-month', accountId: 'acct-checking-01',
    amount: { minor: 900, currency: 'EUR' }, createdAt: '2026-03-01T00:00:00.000Z',
  });
  addEntry(store, {
    id: 'ledger-other-customer', accountId: 'acct-checking-02',
    amount: { minor: 90_000, currency: 'EUR' }, createdAt: '2026-02-15T00:00:00.000Z',
  });
  addEntry(store, {
    id: 'ledger-clearing-counterpart', accountId: 'acct-clearing-eur',
    amount: { minor: -12_345, currency: 'EUR' }, createdAt: '2026-02-01T00:00:00.000Z',
  });
  const statement = service.getStatement(session, 'acct-checking-01', '2026-02');

  assert.deepEqual(statement.rows.map(({ amountMinor }) => amountMinor), [12_345, -2_500, 5]);
  assert.equal(statement.maskedAccountNumber, '•••• 0042');
  assert.equal(statement.creditsMinor, 12_350);
  assert.equal(statement.debitsMinor, 2_500);
  assert.equal(statement.netMinor, 9_850);
});

test('lists only the active customer’s owned accounts and supports account/month changes', () => {
  const { store, session, service } = setup();
  addEntry(store, {
    id: 'ledger-feb', accountId: 'acct-checking-01',
    amount: { minor: 1_000, currency: 'EUR' }, createdAt: '2026-02-02T00:00:00.000Z',
  });
  addEntry(store, {
    id: 'ledger-jan', accountId: 'acct-savings-01',
    amount: { minor: 2_000, currency: 'EUR' }, createdAt: '2026-01-02T00:00:00.000Z',
  });

  assert.deepEqual(service.listAccounts(session).map(({ id }) => id), [
    'acct-checking-01', 'acct-savings-01',
  ]);
  assert.equal(service.getStatement(session, 'acct-checking-01', '2026-02').rows.length, 1);
  assert.equal(service.getStatement(session, 'acct-checking-01', '2026-01').rows.length, 1);
  assert.equal(service.getStatement(session, 'acct-savings-01', '2026-02').rows.length, 0);
  assert.equal(service.getStatement(session, 'acct-savings-01', '2026-01').rows.length, 2);
});

test('reports empty months and refuses to generate an empty download', () => {
  const { session, service } = setup();
  const statement = service.getStatement(session, 'acct-checking-01', '2026-02');

  assert.equal(statement.rows.length, 0);
  assert.equal(statement.creditsMinor, 0);
  assert.equal(statement.debitsMinor, 0);
  assert.equal(statement.netMinor, 0);
  assert.throws(
    () => service.downloadCsv(session, 'acct-checking-01', '2026-02'),
    NoStatementError,
  );
});

test('creates an escaped CSV with simulation label, masked account, month and EUR totals', () => {
  const { store, session, service } = setup();
  addEntry(store, {
    id: 'ledger-csv', accountId: 'acct-checking-01',
    amount: { minor: 12_345, currency: 'EUR' },
    description: 'Cafe, "Central"\n=SUM(A1:A2)', createdAt: '2026-02-02T00:00:00.000Z',
  });
  const csv = service.downloadCsv(session, 'acct-checking-01', '2026-02');

  assert.match(csv, /"Simulation","Account","Month"/);
  assert.match(csv, /"Simulation","•••• 0042","2026-02"/);
  assert.equal(csv.includes('"Cafe, ""Central""\n=SUM(A1:A2)"'), true);
  assert.match(csv, /"EUR \+123\.45"/);
  assert.match(csv, /"Credits","EUR 123\.45"/);
  assert.match(csv, /"Debits","EUR 0\.00"/);
  assert.match(csv, /"Net","EUR \+123\.45"/);
  assert.equal(csv.includes('acct-checking-02'), false);
  assert.equal(csv.includes('posting-clearing'), false);
});

test('neutralizes formula-like text beginning with each spreadsheet trigger', () => {
  const { store, session, service } = setup();
  for (const [index, prefix] of ['=', '+', '-', '@', '  ='].entries()) {
    addEntry(store, {
      id: `ledger-formula-${index}`, accountId: 'acct-checking-01',
      amount: { minor: 1, currency: 'EUR' },
      description: `${prefix}1+1`, createdAt: `2026-02-0${index + 1}T00:00:00.000Z`,
    });
  }
  const csv = service.downloadCsv(session, 'acct-checking-01', '2026-02');
  assert.match(csv, /"'=1\+1"/);
  assert.match(csv, /"'\+1\+1"/);
  assert.match(csv, /"'-1\+1"/);
  assert.match(csv, /"'@1\+1"/);
  assert.match(csv, /"'  =1\+1"/);
});

test('rejects invalid currencies and unsafe ledger values or totals', () => {
  const { store, session, service } = setup();
  addEntry(store, {
    id: 'ledger-wrong-currency', accountId: 'acct-checking-01',
    amount: { minor: 100, currency: 'USD' } as unknown as LedgerEntry['amount'],
    createdAt: '2026-02-02T00:00:00.000Z',
  });
  assert.throws(
    () => service.getStatement(session, 'acct-checking-01', '2026-02'),
    /safe integer EUR minor units/,
  );

  store.ledgerEntries.pop();
  addEntry(store, {
    id: 'ledger-unsafe-value', accountId: 'acct-checking-01',
    amount: { minor: Number.MAX_SAFE_INTEGER + 1, currency: 'EUR' },
    createdAt: '2026-02-02T00:00:00.000Z',
  });
  assert.throws(
    () => service.getStatement(session, 'acct-checking-01', '2026-02'),
    /safe integer EUR minor units/,
  );

  store.ledgerEntries.pop();
  addEntry(store, {
    id: 'ledger-overflow-one', accountId: 'acct-checking-01',
    amount: { minor: Number.MAX_SAFE_INTEGER, currency: 'EUR' },
    createdAt: '2026-02-02T00:00:00.000Z',
  });
  addEntry(store, {
    id: 'ledger-overflow-two', accountId: 'acct-checking-01',
    amount: { minor: 1, currency: 'EUR' },
    createdAt: '2026-02-03T00:00:00.000Z',
  });
  assert.throws(
    () => service.getStatement(session, 'acct-checking-01', '2026-02'),
    /total exceeds safe integer/,
  );
});

test('denies missing, expired, operations and cross-customer sessions on list and download', () => {
  const { store, session, service } = setup();
  const expired: DemoSession = {
    customerId: session.customerId,
    role: 'customer',
    expiresAt: '2026-02-28T23:59:59.999Z',
  };
  store.sessions.push(expired);
  const otherCustomer: DemoSession = {
    customerId: 'customer-mara-02',
    role: 'customer',
    expiresAt: '2026-04-01T00:00:00.000Z',
  };
  store.sessions.push(otherCustomer);
  const operations: DemoSession = {
    customerId: 'operations-01',
    role: 'operations',
    expiresAt: '2026-04-01T00:00:00.000Z',
  };
  store.sessions.push(operations);

  for (const deniedSession of [expired, operations]) {
    assert.throws(() => service.listAccounts(deniedSession), StatementAccessDeniedError);
    assert.throws(
      () => service.downloadCsv(deniedSession, 'acct-checking-01', '2026-02'),
      StatementAccessDeniedError,
    );
  }
  assert.deepEqual(service.listAccounts(otherCustomer).map(({ id }) => id), ['acct-checking-02']);
  assert.throws(
    () => service.getStatement(otherCustomer, 'acct-checking-01', '2026-02'),
    StatementAccessDeniedError,
  );
  assert.throws(
    () => service.downloadCsv(otherCustomer, 'acct-checking-01', '2026-02'),
    StatementAccessDeniedError,
  );
  assert.throws(
    () => service.getStatement(session, 'acct-checking-02', '2026-02'),
    StatementAccessDeniedError,
  );
  assert.throws(
    () => service.downloadCsv(session, 'acct-checking-02', '2026-02'),
    StatementAccessDeniedError,
  );
  assert.throws(
    () => service.listAccounts({ ...session, expiresAt: '2026-04-02T00:00:00.000Z' }),
    StatementAccessDeniedError,
  );
});

test('rechecks expiry at download time after a statement was available', () => {
  const { session, service, clock } = setup();
  assert.equal(service.getStatement(session, 'acct-checking-01', '2026-01').rows.length, 1);
  clock.now = Date.parse(session.expiresAt);
  assert.throws(
    () => service.downloadCsv(session, 'acct-checking-01', '2026-01'),
    StatementAccessDeniedError,
  );
});

test('rejects malformed calendar months', () => {
  const { session, service } = setup();
  for (const month of ['2026-00', '2026-13', '2026-2', 'not-a-month']) {
    assert.throws(() => service.getStatement(session, 'acct-checking-01', month), RangeError);
  }
});
