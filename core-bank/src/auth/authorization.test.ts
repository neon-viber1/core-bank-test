import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuthorizationContract } from './authorization.ts';
import { createRepository, type DemoSession } from '../mocks/repository/index.ts';

const now = new Date('2026-01-15T10:30:00.000Z');

function session(
  customerId: string,
  role: DemoSession['role'] = 'customer',
  expiresAt = '2026-01-15T11:00:00.000Z',
): DemoSession {
  return { customerId, role, expiresAt };
}

test('allows owned reads and mutations but denies cross-customer IDs before handling', () => {
  const repository = createRepository();
  let currentSession: unknown = session('customer-ray-01');
  const authorization = createAuthorizationContract(() => currentSession, () => now);
  const store = repository.getStore();
  const initialBalance = store.accounts.find(({ id }) => id === 'acct-checking-02')!
    .currentBalance.minor;
  let mutationCount = 0;

  const ownRead = authorization.customerResourceRequest(
    'acct-checking-01',
    (id) => store.accounts.find((account) => account.id === id),
    (account) => account.currentBalance.minor,
  );
  assert.deepEqual(ownRead, { status: 200, body: 250_000 });

  const ownMutation = authorization.customerResourceRequest(
    'acct-checking-01',
    (id) => store.accounts.find((account) => account.id === id),
    (account) => {
      mutationCount += 1;
      account.currentBalance.minor -= 100;
      return account.currentBalance.minor;
    },
  );
  assert.deepEqual(ownMutation, { status: 200, body: 249_900 });

  const deniedRead = authorization.customerResourceRequest(
    'acct-checking-02',
    (id) => store.accounts.find((account) => account.id === id),
    (account) => account.currentBalance.minor,
  );
  const deniedMutation = authorization.customerResourceRequest(
    'acct-checking-02',
    (id) => store.accounts.find((account) => account.id === id),
    (account) => {
      mutationCount += 1;
      account.currentBalance.minor = 0;
    },
  );

  assert.deepEqual(deniedRead, { status: 403, body: { error: 'access_denied' } });
  assert.deepEqual(deniedMutation, { status: 403, body: { error: 'access_denied' } });
  assert.equal(mutationCount, 1);
  assert.equal(store.accounts.find(({ id }) => id === 'acct-checking-02')!.currentBalance.minor, initialBalance);
});

test('filters customer collections using each stored resource owner', () => {
  const repository = createRepository();
  const authorization = createAuthorizationContract(
    () => session('customer-ray-01'),
    () => now,
  );
  const result = authorization.customerCollection(repository.getStore().accounts);

  assert.equal(result.status, 200);
  if (result.status === 200) {
    assert.deepEqual(result.body.map(({ id }) => id), ['acct-checking-01', 'acct-savings-01']);
    assert.equal(result.body.every(({ customerId }) => customerId === 'customer-ray-01'), true);
  }
});

test('denies customer access to operations reads and permits an operations session', () => {
  let currentSession: unknown = session('customer-ray-01');
  const authorization = createAuthorizationContract(() => currentSession, () => now);
  let auditReadCount = 0;

  const denied = authorization.operationsReadRequest(() => {
    auditReadCount += 1;
    return ['synthetic audit entry'];
  });
  assert.deepEqual(denied, { status: 403, body: { error: 'access_denied' } });
  assert.equal(auditReadCount, 0);

  currentSession = session('user-operations-01', 'operations');
  const allowed = authorization.operationsReadRequest(() => {
    auditReadCount += 1;
    return ['synthetic audit entry'] as const;
  });
  assert.deepEqual(allowed, { status: 200, body: ['synthetic audit entry'] });
  assert.equal(auditReadCount, 1);
});

test('returns unauthenticated for missing, malformed, expired, signed-out and reset sessions', () => {
  const repository = createRepository();
  const getCurrentSession = () => repository.getStore().sessions[0];
  const authorization = createAuthorizationContract(getCurrentSession, () => now);

  assert.deepEqual(authorization.requireSession(), {
    status: 401,
    body: { error: 'unauthenticated' },
  });
  let protectedHandlerCalls = 0;
  assert.deepEqual(
    authorization.operationsReadRequest(() => {
      protectedHandlerCalls += 1;
      return [];
    }),
    { status: 401, body: { error: 'unauthenticated' } },
  );
  assert.equal(protectedHandlerCalls, 0);

  repository.getStore().sessions.push({
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: 'not-a-date',
  });
  assert.equal(authorization.requireSession().status, 401);

  repository.getStore().sessions[0] = session(
    'customer-ray-01',
    'customer',
    '2026-01-15T10:30:00.000Z',
  );
  assert.equal(authorization.requireSession().status, 401);

  repository.getStore().sessions[0] = session('customer-ray-01');
  assert.equal(authorization.requireSession().status, 200);

  repository.getStore().sessions.splice(0);
  assert.equal(authorization.requireSession().status, 401);

  repository.getStore().sessions.push(session('customer-ray-01'));
  repository.reset();
  assert.deepEqual(authorization.requireSession(), {
    status: 401,
    body: { error: 'unauthenticated' },
  });
});

test('fails closed when the session source or clock cannot be resolved', () => {
  const throwingSource = createAuthorizationContract(() => {
    throw new Error('session source unavailable');
  }, () => now);
  const invalidClock = createAuthorizationContract(
    () => session('customer-ray-01'),
    () => new Date(Number.NaN),
  );

  assert.equal(throwingSource.requireSession().status, 401);
  assert.equal(invalidClock.requireSession().status, 401);
});

test('re-reads the simulated session source and evaluates expiration on every request', () => {
  let currentSession: unknown = session('customer-ray-01');
  let currentTime = now;
  const authorization = createAuthorizationContract(() => currentSession, () => currentTime);

  assert.equal(authorization.requireSession().status, 200);
  currentSession = undefined;
  assert.equal(authorization.requireSession().status, 401);
  currentSession = session('customer-ray-01');
  currentTime = new Date('2026-01-15T11:00:00.000Z');
  assert.equal(authorization.requireSession().status, 401);
});
