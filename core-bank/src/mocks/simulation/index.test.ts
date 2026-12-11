import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFreshStore,
  createRepository,
  type DemoSession,
} from '../repository/index.ts';
import {
  createDemoSimulation,
  DemoAuthorizationError,
  MockRailFailureError,
  MockRailTimeoutError,
  MockRequestInvalidatedError,
} from './index.ts';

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
  const session = simulation.createSession('customer-ray-01');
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
  const ray = simulation.createSession('customer-ray-01');
  const mara = simulation.createSession('customer-mara-02');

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
  const session = simulation.createSession('customer-ray-01');
  const store = repository.getStore();
  store.accounts[0]!.currentBalance.minor = 12;
  store.ledgerEntries[0]!.amount.minor = 12;
  store.beneficiaries[0]!.name = 'Changed fixture';
  simulation.selectScenario('slow-requests');
  const pendingRead = simulation.readAccounts(session);

  simulation.reset();
  await assert.rejects(pendingRead, MockRequestInvalidatedError);
  assert.deepEqual(repository.getStore(), baseline);
  assert.equal(simulation.getScenario(), 'normal');
  await assert.rejects(simulation.readAccounts(session), DemoAuthorizationError);
  releaseSlowRequest();
  await Promise.resolve();
  assert.deepEqual(repository.getStore(), baseline);

  const nextSession = simulation.createSession('customer-ray-01');
  assert.equal((await simulation.readAccounts(nextSession)).length, 2);
});

test('scenario changes and reset are denied when development controls are disabled', () => {
  const simulation = createDemoSimulation({ development: false });

  assert.equal(simulation.getScenario(), 'normal');
  assert.throws(() => simulation.selectScenario('empty-data'), /only in development builds/);
  assert.throws(() => simulation.reset(), /only in development builds/);
  assert.equal(simulation.getScenario(), 'normal');
});

test('expired sessions cannot read customer collections', async () => {
  let currentTime = 1_000;
  const simulation = createDemoSimulation({
    development: true,
    now: () => currentTime,
    sessionDurationMs: 100,
  });
  const session = simulation.createSession('customer-ray-01');
  currentTime += 100;

  await assert.rejects(simulation.readAccounts(session), DemoAuthorizationError);
});
