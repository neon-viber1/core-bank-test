import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  createFreshStore,
  createRepository,
  getRepository,
  getStore,
  resetStore,
  type DemoSession,
} from '../repository/index.ts';
import {
  createDemoSimulation,
  DemoAuthorizationError,
  MockRailFailureError,
  MockRailTimeoutError,
  MockRequestInvalidatedError,
} from './index.ts';

function fixtureView(store: ReturnType<typeof getStore>) {
  return {
    customers: store.customers,
    accounts: store.accounts,
    beneficiaries: store.beneficiaries,
    operationsUsers: store.operationsUsers,
    sessions: store.sessions,
    openingBalances: store.ledgerEntries.map(({ accountId, amount }) => ({ accountId, amount })),
  };
}

test('normal, empty-data, slow, rail-timeout, rail-failure and normal scenarios behave as selected', async () => {
  const gates: Array<{ milliseconds: number; release: () => void }> = [];
  const repository = createRepository();
  const simulation = createDemoSimulation({
    development: true,
    repository,
    slowRequestMs: 400,
    railTimeoutMs: 900,
    wait: (milliseconds) =>
      new Promise<void>((resolve) => gates.push({ milliseconds, release: resolve })),
  });
  const session = simulation.createSession('customer-ray-01', '246810');
  const fixtureSnapshot = structuredClone(repository.getStore());

  assert.equal((await simulation.readAccounts(session)).length, 2);
  assert.equal((await simulation.readBeneficiaries(session)).length, 1);

  simulation.selectScenario('empty-data');
  assert.deepEqual(await simulation.readAccounts(session), []);
  assert.deepEqual(await simulation.readLedgerEntries(session), []);
  assert.deepEqual(await simulation.readBeneficiaries(session), []);
  assert.deepEqual(repository.getStore(), fixtureSnapshot);

  simulation.selectScenario('slow-requests');
  const slowRead = simulation.readAccounts(session);
  assert.equal(gates[0]?.milliseconds, 400);
  gates[0]?.release();
  assert.equal((await slowRead).length, 2);

  simulation.selectScenario('rail-timeout');
  const timeoutRequest = simulation.requestMockRail(session, 'acct-checking-01');
  assert.equal(gates[1]?.milliseconds, 900);
  gates[1]?.release();
  await assert.rejects(timeoutRequest, MockRailTimeoutError);

  simulation.selectScenario('rail-failure');
  await assert.rejects(
    simulation.requestMockRail(session, 'acct-checking-01'),
    MockRailFailureError,
  );

  simulation.selectScenario('normal');
  assert.deepEqual(await simulation.requestMockRail(session, 'acct-checking-01'), {
    status: 'accepted',
  });
  assert.equal(simulation.getScenario(), 'normal');
});

test('customer collection reads and mock rail requests preserve session and ownership checks', async () => {
  const repository = createRepository();
  const simulation = createDemoSimulation({ development: true, repository });
  const ray = simulation.createSession('customer-ray-01', '246810');
  const mara = simulation.createSession('customer-mara-02', '135790');

  assert.deepEqual(
    (await simulation.readAccounts(ray)).map(({ id }) => id),
    ['acct-checking-01', 'acct-savings-01'],
  );
  assert.deepEqual(
    (await simulation.readAccounts(mara)).map(({ id }) => id),
    ['acct-checking-02'],
  );
  assert.deepEqual(
    (await simulation.readLedgerEntries(ray)).map(({ accountId }) => accountId),
    ['acct-checking-01', 'acct-savings-01'],
  );
  await assert.rejects(
    simulation.requestMockRail(ray, 'acct-checking-02'),
    DemoAuthorizationError,
  );

  const copiedSession: DemoSession = { ...ray };
  await assert.rejects(simulation.readAccounts(copiedSession), DemoAuthorizationError);
  const operationsSession: DemoSession = {
    customerId: 'user-operations-01',
    role: 'operations',
    expiresAt: '2027-01-01T00:00:00.000Z',
  };
  await assert.rejects(simulation.readAccounts(operationsSession), DemoAuthorizationError);

  simulation.signOut(ray);
  await assert.rejects(simulation.readAccounts(ray), DemoAuthorizationError);
});

test('sessions are frozen so callers cannot change the authorized customer or expiry', async () => {
  const repository = createRepository();
  const simulation = createDemoSimulation({ development: true, repository });
  const ray = simulation.createSession('customer-ray-01', '246810');

  assert.equal(Object.isFrozen(ray), true);
  assert.throws(() => {
    (ray as { customerId: string }).customerId = 'customer-mara-02';
  }, TypeError);
  assert.deepEqual(
    (await simulation.readAccounts(ray)).map(({ id }) => id),
    ['acct-checking-01', 'acct-savings-01'],
  );
  assert.throws(
    () => simulation.createSession('customer-ray-01', '000000'),
    DemoAuthorizationError,
  );
});

test('collection reads return detached account, ledger and beneficiary data', async () => {
  const repository = createRepository();
  const simulation = createDemoSimulation({ development: true, repository });
  const session = simulation.createSession('customer-ray-01', '246810');
  const baseline = structuredClone(repository.getStore());
  const accounts = await simulation.readAccounts(session);
  const entries = await simulation.readLedgerEntries(session);
  const beneficiaries = await simulation.readBeneficiaries(session);

  assert.notStrictEqual(accounts[0], repository.getStore().accounts[0]);
  assert.notStrictEqual(accounts[0]?.currentBalance, repository.getStore().accounts[0]?.currentBalance);
  assert.notStrictEqual(entries[0], repository.getStore().ledgerEntries[0]);
  assert.notStrictEqual(beneficiaries[0], repository.getStore().beneficiaries[0]);
  accounts[0]!.currentBalance.minor = 1;
  entries[0]!.amount.minor = 2;
  beneficiaries[0]!.name = 'Changed by caller';

  assert.deepEqual(fixtureView(repository.getStore()), fixtureView(baseline));
});

test('reset restores fixtures and sessions, returns to normal and invalidates in-flight work', async () => {
  const repository = createRepository();
  let releaseSlowRequest = (): void => undefined;
  const simulation = createDemoSimulation({
    development: true,
    repository,
    slowRequestMs: 300,
    wait: () =>
      new Promise<void>((resolve) => {
        releaseSlowRequest = resolve;
      }),
  });
  const baseline = createFreshStore();
  const session = simulation.createSession('customer-ray-01', '246810');
  repository.post([
    { accountId: 'acct-checking-01', amount: { minor: -12, currency: 'EUR' } },
    { accountId: 'acct-checking-02', amount: { minor: 12, currency: 'EUR' } },
  ]);
  assert.notDeepEqual(fixtureView(repository.getStore()), fixtureView(baseline));
  simulation.selectScenario('slow-requests');
  const pendingRead = simulation.readAccounts(session);

  simulation.reset();
  await assert.rejects(pendingRead, MockRequestInvalidatedError);
  assert.deepEqual(fixtureView(repository.getStore()), fixtureView(baseline));
  assert.equal(simulation.getScenario(), 'normal');
  await assert.rejects(simulation.readAccounts(session), DemoAuthorizationError);
  releaseSlowRequest();
  await Promise.resolve();
  assert.deepEqual(fixtureView(repository.getStore()), fixtureView(baseline));

  const nextSession = simulation.createSession('customer-ray-01', '246810');
  assert.equal((await simulation.readAccounts(nextSession)).length, 2);
});

test('reset from another simulation instance clears shared scenarios and invalidates pending rail work', async () => {
  resetStore();
  let releaseRailTimeout = (): void => undefined;
  const first = createDemoSimulation({
    development: true,
    wait: () => new Promise<void>((resolve) => {
      releaseRailTimeout = resolve;
    }),
  });
  const second = createDemoSimulation({ development: true });
  const session = first.createSession('customer-ray-01', '246810');
  const firstListenerCalls: number[] = [];
  const secondListenerCalls: number[] = [];
  first.subscribe(() => firstListenerCalls.push(firstListenerCalls.length + 1));
  second.subscribe(() => secondListenerCalls.push(secondListenerCalls.length + 1));

  first.selectScenario('rail-timeout');
  assert.equal(first.getScenario(), 'rail-timeout');
  assert.equal(second.getScenario(), 'rail-timeout');
  assert.equal(firstListenerCalls.length, 1);
  assert.equal(secondListenerCalls.length, 1);

  const pendingRailRequest = first.requestMockRail(session, 'acct-checking-01');
  second.reset();

  assert.equal(first.getScenario(), 'normal');
  assert.equal(second.getScenario(), 'normal');
  assert.equal(firstListenerCalls.length, 2);
  assert.equal(secondListenerCalls.length, 2);
  await assert.rejects(pendingRailRequest, MockRequestInvalidatedError);

  releaseRailTimeout();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(getStore().sessions, []);
  assert.deepEqual(getStore().accounts.map(({ id }) => id), [
    'acct-checking-01',
    'acct-savings-01',
    'acct-checking-02',
  ]);
});

test('scenario changes and reset are denied when development controls are disabled', () => {
  const simulation = createDemoSimulation({ development: false });

  assert.equal(simulation.getScenario(), 'normal');
  assert.throws(() => simulation.selectScenario('empty-data'), /only in development builds/);
  assert.throws(() => simulation.reset(), /only in development builds/);
  assert.equal(simulation.getScenario(), 'normal');
});

test('default simulation shares and resets the repository singleton', async () => {
  resetStore();
  const baseline = createFreshStore();
  const simulation = createDemoSimulation({ development: true });
  const session = simulation.createSession('customer-ray-01', '246810');

  assert.equal(getRepository().isActiveSession(session), true);
  assert.equal((await simulation.readAccounts(session)).length, 2);

  simulation.reset();

  assert.deepEqual(fixtureView(getStore()), fixtureView(baseline));
  await assert.rejects(simulation.readAccounts(session), DemoAuthorizationError);
});

test('expired sessions cannot read customer collections', async () => {
  const repository = createRepository();
  const simulation = createDemoSimulation({ development: true, repository });
  const session = simulation.createSession('customer-ray-01', '246810');
  repository.advanceTime(30 * 60 * 1_000);

  await assert.rejects(simulation.readAccounts(session), DemoAuthorizationError);
});
