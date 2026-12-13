import { expect, test } from 'vitest';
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
  const currentSession: unknown = session('customer-ray-01');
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
  expect(ownRead).toEqual({ status: 200, body: 250_000 });

  const ownMutation = authorization.customerResourceRequest(
    'acct-checking-01',
    (id) => store.accounts.find((account) => account.id === id),
    (account) => {
      mutationCount += 1;
      account.currentBalance.minor -= 100;
      return account.currentBalance.minor;
    },
  );
  expect(ownMutation).toEqual({ status: 200, body: 249_900 });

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

  expect(deniedRead).toEqual({ status: 403, body: { error: 'access_denied' } });
  expect(deniedMutation).toEqual({ status: 403, body: { error: 'access_denied' } });
  expect(mutationCount).toBe(1);
  expect(store.accounts.find(({ id }) => id === 'acct-checking-02')!.currentBalance.minor).toBe(initialBalance);
});

test('filters customer collections using each stored resource owner', () => {
  const repository = createRepository();
  const authorization = createAuthorizationContract(
    () => session('customer-ray-01'),
    () => now,
  );
  const result = authorization.customerCollection(repository.getStore().accounts);

  expect(result.status).toBe(200);
  if (result.status === 200) {
    expect(result.body.map(({ id }) => id)).toEqual(['acct-checking-01', 'acct-savings-01']);
    expect(result.body.every(({ customerId }) => customerId === 'customer-ray-01')).toBe(true);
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
  expect(denied).toEqual({ status: 403, body: { error: 'access_denied' } });
  expect(auditReadCount).toBe(0);

  currentSession = session('user-operations-01', 'operations');
  const allowed = authorization.operationsReadRequest(() => {
    auditReadCount += 1;
    return ['synthetic audit entry'] as const;
  });
  expect(allowed).toEqual({ status: 200, body: ['synthetic audit entry'] });
  expect(auditReadCount).toBe(1);
});

test('returns unauthenticated for missing, malformed, expired, signed-out and reset sessions', () => {
  const repository = createRepository();
  const getCurrentSession = () => repository.getStore().sessions[0];
  const authorization = createAuthorizationContract(getCurrentSession, () => now);

  expect(authorization.requireSession()).toEqual({
    status: 401,
    body: { error: 'unauthenticated' },
  });
  let protectedHandlerCalls = 0;
  expect(authorization.operationsReadRequest(() => {
      protectedHandlerCalls += 1;
      return [];
    })).toEqual({ status: 401, body: { error: 'unauthenticated' } });
  expect(protectedHandlerCalls).toBe(0);

  repository.getStore().sessions.push({
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: 'not-a-date',
  });
  expect(authorization.requireSession().status).toBe(401);

  repository.getStore().sessions[0] = session(
    'customer-ray-01',
    'customer',
    '2026-01-15T10:30:00.000Z',
  );
  expect(authorization.requireSession().status).toBe(401);

  repository.getStore().sessions[0] = session('customer-ray-01');
  expect(authorization.requireSession().status).toBe(200);

  repository.getStore().sessions.splice(0);
  expect(authorization.requireSession().status).toBe(401);

  repository.getStore().sessions.push(session('customer-ray-01'));
  repository.reset();
  expect(authorization.requireSession()).toEqual({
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

  expect(throwingSource.requireSession().status).toBe(401);
  expect(invalidClock.requireSession().status).toBe(401);
});

test('re-reads the simulated session source and evaluates expiration on every request', () => {
  let currentSession: unknown = session('customer-ray-01');
  let currentTime = now;
  const authorization = createAuthorizationContract(() => currentSession, () => currentTime);

  expect(authorization.requireSession().status).toBe(200);
  currentSession = undefined;
  expect(authorization.requireSession().status).toBe(401);
  currentSession = session('customer-ray-01');
  currentTime = new Date('2026-01-15T11:00:00.000Z');
  expect(authorization.requireSession().status).toBe(401);
});

test('returns the same denial for a missing ID and another customer ID so IDs cannot be probed', () => {
  const store = createRepository().getStore();
  const authorization = createAuthorizationContract(() => session('customer-ray-01'), () => now);
  const find = (id: string) => store.accounts.find((account) => account.id === id);
  let handled = 0;
  const read = (id: string) => authorization.customerResourceRequest(id, find, () => (handled += 1));

  const foreign = read('acct-checking-02');
  const missing = read('acct-does-not-exist');
  expect(missing).toEqual(foreign);
  expect(missing).toEqual({ status: 403, body: { error: 'access_denied' } });
  expect(handled).toBe(0);
});
