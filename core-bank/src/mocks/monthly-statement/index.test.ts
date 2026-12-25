/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createRepository, type DemoSession } from '../repository/index.ts';
import { getSharedState, type DemoScenario } from '../simulation/state.ts';
import { NoStatementError } from '../statements/index.ts';
import { createMonthlyStatementAdapter } from './index.ts';

const day = 24 * 60 * 60 * 1000;
const ray = ['customer-ray-01', '246810'] as const;
const mara = ['customer-mara-02', '135790'] as const;

function setup() {
  const repository = createRepository();
  const adapter = createMonthlyStatementAdapter({ repository });
  return { repository, adapter };
}

const move = (repository: ReturnType<typeof createRepository>, minor: number, description: string) =>
  repository.post([
    { accountId: 'acct-checking-01', amount: { minor, currency: 'EUR' } },
    { accountId: 'acct-savings-01', amount: { minor: -minor, currency: 'EUR' } },
  ], { description });

const setScenario = (repository: ReturnType<typeof createRepository>, scenario: DemoScenario) => {
  getSharedState(repository).scenario = scenario;
};

const rejectsWith = (promise: Promise<unknown>, code: string) =>
  assert.rejects(promise, (error: Error & { code?: string }) => error.code === code);

test('offers twelve UTC months ending with the current simulated month', () => {
  const months = setup().adapter.getMonths();
  assert.equal(months.length, 12);
  assert.deepEqual(months.slice(0, 2), ['2026-01', '2025-12']);
  assert.equal(months[11], '2025-02');
});

test('splits transactions at UTC month boundaries and carries the closing balance', async () => {
  const { repository, adapter } = setup();
  // 2026-01-15T10:00Z to 2026-01-31T23:59:59.999Z, then one millisecond into February.
  repository.advanceTime(Date.parse('2026-01-31T23:59:59.999Z') - Date.parse(repository.getNow()));
  move(repository, -1_005, 'Last instant of January');
  repository.advanceTime(1);
  move(repository, 300, 'First instant of February');
  const session = repository.authenticate(...ray);

  const january = (await adapter.load(session, { month: '2026-01' })).statement!;
  assert.deepEqual(january.rows.map((row) => row.description), ['Opening balance', 'Last instant of January']);
  assert.equal(january.creditsMinor, 250_000);
  assert.equal(january.debitsMinor, 1_005);
  assert.equal(january.closingBalanceMinor, 248_995);

  const february = (await adapter.load(session, { month: '2026-02' })).statement!;
  assert.deepEqual(february.rows.map((row) => row.date), ['2026-02-01']);
  assert.equal(february.closingBalanceMinor, 249_295);

  const file = await adapter.download(session, { accountId: 'acct-checking-01', month: '2026-01' });
  assert.equal(file.filename, 'statement-acct-checking-01-2026-01.csv');
  assert.ok(file.csv.endsWith('"Net","EUR +2489.95"\r\n"Closing balance","EUR 2489.95"\r\n'));
  assert.ok(file.csv.includes('"2026-01-31","Last instant of January","EUR -10.05"'));
  assert.ok(!file.csv.includes('February'));
});

test('a month without transactions has zero totals, keeps its balance and cannot be downloaded', async () => {
  const { repository, adapter } = setup();
  const session = repository.authenticate(...ray);
  const december = (await adapter.load(session, { month: '2025-12' })).statement!;
  assert.deepEqual([december.rows.length, december.creditsMinor, december.debitsMinor, december.closingBalanceMinor], [0, 0, 0, 0]);
  await assert.rejects(adapter.download(session, { accountId: 'acct-checking-01', month: '2025-12' }), NoStatementError);

  repository.advanceTime(50 * day);
  const later = repository.authenticate(...ray);
  const march = (await adapter.load(later, { month: '2026-03' })).statement!;
  assert.deepEqual([march.rows.length, march.closingBalanceMinor], [0, 250_000]);
});

test('denies signed-out, expired and operations sessions for reading and downloading', async () => {
  const { repository, adapter } = setup();
  const revoked = repository.authenticate(...ray);
  repository.revokeSession(revoked);
  const expired = repository.authenticate(...ray);
  await adapter.load(expired, { month: '2026-01' });
  repository.advanceTime(30 * 60 * 1000);
  const operations: DemoSession = { customerId: 'user-operations-01', role: 'operations', expiresAt: '2099-01-01T00:00:00.000Z' };
  const selection = { accountId: 'acct-checking-01', month: '2026-01' };

  for (const [session, code] of [
    [null, 'unauthenticated'], [revoked, 'unauthenticated'], [expired, 'unauthenticated'], [operations, 'access-denied'],
  ] as const) {
    await rejectsWith(adapter.load(session, selection), code);
    await rejectsWith(adapter.download(session, selection), code);
  }
});

test('keeps Ray and Mara apart, including another customer\'s account id', async () => {
  const { repository, adapter } = setup();
  const rayData = await adapter.load(repository.authenticate(...ray), { month: '2026-01' });
  const maraSession = repository.authenticate(...mara);
  const maraData = await adapter.load(maraSession, { month: '2026-01' });

  assert.deepEqual(rayData.accounts.map((account) => account.id), ['acct-checking-01', 'acct-savings-01']);
  assert.deepEqual(maraData.accounts.map((account) => account.id), ['acct-checking-02']);
  assert.equal(maraData.statement!.closingBalanceMinor, 175_500);
  for (const accountId of ['acct-checking-01', 'acct-clearing-eur']) {
    await rejectsWith(adapter.load(maraSession, { accountId, month: '2026-01' }), 'access-denied');
    await rejectsWith(adapter.download(maraSession, { accountId, month: '2026-01' }), 'access-denied');
  }
});

test('issues one statement session per demo session and re-issues it after reset', async () => {
  const { repository, adapter } = setup();
  const session = repository.authenticate(...ray);
  await adapter.load(session, { month: '2026-01' });
  await adapter.load(session, { month: '2025-12' });
  await adapter.download(session, { accountId: 'acct-checking-01', month: '2026-01' });
  // Only statement records are listed here.
  assert.equal(repository.getStore().sessions.length, 1);

  move(repository, -500, 'Gone after reset');
  repository.reset();
  await rejectsWith(adapter.load(session, { month: '2026-01' }), 'unauthenticated');
  const fresh = repository.authenticate(...ray);
  const data = await adapter.load(fresh, { month: '2026-01' });
  assert.equal(data.statement!.rows.length, 1);
  assert.equal(data.statement!.closingBalanceMinor, 250_000);
});

test('fails once when asked and then succeeds', async () => {
  const { repository, adapter } = setup();
  const session = repository.authenticate(...ray);
  const selection = { accountId: 'acct-checking-01', month: '2026-01' };
  adapter.failNext();
  await rejectsWith(adapter.load(session, selection), 'unavailable');
  await adapter.load(session, selection);
  adapter.failNext();
  await rejectsWith(adapter.download(session, selection), 'unavailable');
  await adapter.download(session, selection);
});

test('returns no data under the Empty data scenario without touching stored data', async () => {
  const { repository, adapter } = setup();
  const session = repository.authenticate(...ray);
  setScenario(repository, 'empty-data');
  const data = await adapter.load(session, { month: '2026-01' });
  assert.deepEqual([data.accounts, data.statement], [[], null]);
  await assert.rejects(adapter.download(session, { accountId: 'acct-checking-01', month: '2026-01' }), NoStatementError);
  setScenario(repository, 'normal');
  assert.equal((await adapter.load(session, { month: '2026-01' })).statement!.rows.length, 1);
});
