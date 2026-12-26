// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { createRepository, type DemoSession } from '../repository/index.ts';
import { createDemoSimulation } from '../simulation/index.ts';
import { createSpendingAdapter, type SpendingRecord } from '../spending/index.ts';
import { createBudgetAdapter, type BudgetPeriod } from './index.ts';

const january = { kind: 'month', value: '2026-01' } as const;
const year = { kind: 'year', value: '2026' } as const;
const ray = ['customer-ray-01', '246810'] as const;
const mara = ['customer-mara-02', '135790'] as const;

beforeEach(() => sessionStorage.clear());

function setup(records?: SpendingRecord[]) {
  const repository = createRepository();
  const adapter = createBudgetAdapter({ repository, records });
  return { repository, adapter, session: repository.authenticate(...ray) };
}

it('uses inclusive UTC month and year boundaries and counts all of the current simulation day', async () => {
  const dates = [
    '2024-02-29T23:59:59.999Z',
    '2025-12-31T23:59:59.999Z',
    '2025-12-31T19:00:00-05:00',
    '2026-01-15T23:59:59.999Z',
    '2026-01-16T00:00:00Z',
    '2026-02-01T00:00:00Z',
    '2026-12-31T23:59:59.999Z',
    '2027-01-01T00:00:00Z',
  ];
  const { adapter, repository, session } = setup(dates.map((date, index) => ({
    id: String(index),
    accountId: 'acct-checking-01',
    date,
    description: 'Corner Cafe',
    amount: { minor: -(2 ** index), currency: 'EUR' },
    status: 'posted',
    kind: 'purchase',
  })));
  const spending = async (period: BudgetPeriod, activeSession = session) =>
    (await adapter.load(activeSession, period)).spendingMinor;

  expect(await spending({ kind: 'month', value: '2024-02' })).toBe(1);
  expect(await spending({ kind: 'month', value: '2025-12' })).toBe(2);
  expect(await spending({ kind: 'year', value: '2025' })).toBe(2);
  expect(await spending(january)).toBe(4 + 8);
  expect(await spending(year)).toBe(4 + 8);
  expect(await spending({ kind: 'month', value: '2026-02' })).toBe(0);
  expect(await spending({ kind: 'year', value: '2027' })).toBe(0);

  repository.advanceTime(Date.parse('2027-01-01T00:00:00Z') - Date.parse(repository.getNow()));
  const later = repository.authenticate(...ray);
  expect(await spending(january, later)).toBe(4 + 8 + 16);
  expect(await spending(year, later)).toBe(4 + 8 + 16 + 32 + 64);
  expect(await spending({ kind: 'year', value: '2027' }, later)).toBe(128);
});

it('counts posted Corner Cafe and pending purchases while excluding other movements and ineligible amounts', async () => {
  const cafe: SpendingRecord = {
    id: 'cafe', accountId: 'acct-checking-01', date: '2026-01-12T12:10:00Z',
    description: 'Corner Cafe', amount: { minor: -780, currency: 'EUR' }, status: 'posted', kind: 'purchase',
  };
  const records: SpendingRecord[] = [
    cafe,
    { ...cafe, id: 'pending', accountId: 'acct-savings-01', status: 'pending', amount: { minor: -220, currency: 'EUR' } },
    { ...cafe, id: 'income', kind: 'income' },
    { ...cafe, id: 'own', kind: 'own-transfer' },
    { ...cafe, id: 'beneficiary', kind: 'beneficiary-transfer' },
    { ...cafe, id: 'failed', status: 'failed' },
    { ...cafe, id: 'other', accountId: 'acct-checking-02' },
    { ...cafe, id: 'usd', amount: { minor: -780, currency: 'USD' } },
    { ...cafe, id: 'invalid', amount: { minor: -7.8, currency: 'EUR' } },
    { ...cafe, id: 'incoming', amount: { minor: 780, currency: 'EUR' } },
  ];
  const { repository, adapter, session } = setup(records);
  const purchases = await createSpendingAdapter({ repository, records })
    .fetchSpending(session, { period: { id: 'this-month' }, category: 'all' });
  expect(purchases.purchases).toContainEqual(expect.objectContaining({ description: 'Corner Cafe', amountMinor: 780, status: 'posted' }));
  expect(purchases.totalMinor).toBe(1000);
  expect(await adapter.save(session, january, '15')).toMatchObject({ budgetMinor: 1500, spendingMinor: 1000 });
});

it('creates, edits, reloads and removes budgets independently per customer and calendar period', async () => {
  const { repository, adapter, session } = setup();
  const other = repository.authenticate(...mara);
  expect(await adapter.load(session, january)).toMatchObject({ budgetMinor: null, spendingMinor: 26159 });
  await adapter.save(session, january, '100');
  await adapter.save(session, year, '200');
  await adapter.save(session, january, '300.25');
  const reload = createBudgetAdapter({ repository });
  expect(await reload.load(repository.authenticate(...ray), january)).toMatchObject({ budgetMinor: 30025 });
  expect(await reload.load(session, year)).toMatchObject({ budgetMinor: 20000 });
  expect(await reload.load(session, { kind: 'month', value: '2026-02' })).toMatchObject({ budgetMinor: null });
  expect(await reload.load(other, january)).toMatchObject({ budgetMinor: null });
  await reload.save(other, january, '42');
  expect(await adapter.remove(session, january)).toMatchObject({ budgetMinor: null });
  expect(await adapter.load(other, january)).toMatchObject({ budgetMinor: 4200 });
  expect(await adapter.load(session, year)).toMatchObject({ budgetMinor: 20000 });

  createDemoSimulation({ repository, development: true }).reset();
  await expect(reload.load(other, january)).rejects.toMatchObject({ code: 'unauthenticated' });
  expect(await reload.load(repository.authenticate(...mara), january)).toMatchObject({ budgetMinor: null });
  expect(await reload.load(repository.authenticate(...ray), year)).toMatchObject({ budgetMinor: null });
});

it('rejects invalid amounts and periods without overwriting the saved budget', async () => {
  const { adapter, session } = setup();
  await adapter.save(session, january, '300');
  for (const amount of ['', '0', '-10', '1.001', '5e2', 'Infinity', '90071992547409.92']) {
    await expect(adapter.save(session, january, amount)).rejects.toMatchObject({
      field: 'amount', message: expect.stringContaining('above zero'),
    });
  }
  await expect(adapter.save(session, { kind: 'month', value: '2026-13' }, '12')).rejects.toMatchObject({ field: 'period' });
  await expect(adapter.load(session, { kind: 'year', value: '0000' })).rejects.toMatchObject({ field: 'period' });
  expect(await adapter.load(session, january)).toMatchObject({ budgetMinor: 30000 });
});

it('denies access and mutation with missing, expired, revoked, forged and operations sessions', async () => {
  const { repository, adapter, session } = setup();
  await adapter.save(session, january, '300');
  const revoked = repository.authenticate(...ray);
  repository.revokeSession(revoked);
  repository.advanceTime(30 * 60 * 1000);
  const fresh = repository.authenticate(...ray);
  const forged = { ...fresh };
  const operations: DemoSession = { ...fresh, role: 'operations' };
  for (const [denied, code] of [
    [null, 'unauthenticated'], [session, 'unauthenticated'], [revoked, 'unauthenticated'],
    [forged, 'unauthenticated'], [operations, 'access-denied'],
  ] as const) {
    await expect(adapter.load(denied, january)).rejects.toMatchObject({ code });
    await expect(adapter.save(denied, january, '500')).rejects.toMatchObject({ code });
    await expect(adapter.remove(denied, january)).rejects.toMatchObject({ code });
  }
  expect(await adapter.load(fresh, january)).toMatchObject({ budgetMinor: 30000 });
});

it('does not save a delayed budget change after the session is revoked', async () => {
  const repository = createRepository();
  const simulation = createDemoSimulation({ repository, development: true });
  let release = () => {};
  const wait = () => new Promise<void>((resolve) => { release = resolve; });
  const adapter = createBudgetAdapter({ repository, wait });
  const session = repository.authenticate(...ray);
  await adapter.save(session, january, '300');

  simulation.selectScenario('slow-requests');
  const pending = adapter.save(session, january, '500');
  const rejected = expect(pending).rejects.toMatchObject({ code: 'unauthenticated' });
  simulation.signOut(session);
  release();
  await rejected;

  simulation.selectScenario('normal');
  expect(await adapter.load(repository.authenticate(...ray), january)).toMatchObject({ budgetMinor: 30000 });
});
