import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { getStore, resetStore, type DemoSession } from '../repository/index.ts';
import { AuditAccessError, createAuditAdapter } from './index.ts';
import * as authorityModule from './session-authority.ts';
import { signInOperationsUser } from './session-authority.ts';

const fixedNow = Date.parse('2026-01-01T11:00:00.000Z');
const activeSessionInput: DemoSession = {
  customerId: 'user-operations-01',
  role: 'operations',
  expiresAt: '2026-01-01T12:00:00.000Z',
};

beforeEach(() => resetStore());

test('allows only the registered active operations session and returns copied allowlisted records', () => {
  const session = registerSession(activeSessionInput);
  const adapter = createAuditAdapter({ now: () => fixedNow });
  const records = adapter.list(session);

  assert.deepEqual(records, [
    {
      actor: 'customer-ray-01',
      action: 'session.sign_in',
      result: 'success',
      timestamp: '2026-01-01T10:00:00Z',
      correlationId: 'corr-01',
    },
    {
      actor: 'user-operations-01',
      action: 'payment.submitted',
      result: 'denied',
      timestamp: '2026-01-01T10:05:00Z',
      correlationId: 'corr-02',
    },
  ]);
  assert.deepEqual(Object.keys(adapter), ['list']);
  assert.equal('auditRecords' in getStore(), false);
  assert.equal(Object.isFrozen(session), true);

  records[0]!.actor = 'changed-copy-only';
  assert.equal(adapter.list(session)[0]?.actor, 'customer-ray-01');
});

test('denies missing, expired, customer, cloned, and store-injected operations sessions', () => {
  const expiredSession: DemoSession = {
    ...activeSessionInput,
    expiresAt: '2026-01-01T10:00:00.000Z',
  };
  const customerSession: DemoSession = {
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: '2026-01-01T12:00:00.000Z',
  };
  const forgedOperationsSession = { ...activeSessionInput };
  getStore().sessions.push(expiredSession, customerSession, forgedOperationsSession);

  const authorizedSession = registerSession(activeSessionInput);
  const adapter = createAuditAdapter({ now: () => fixedNow });
  const clonedSession = { ...authorizedSession };

  assert.throws(() => adapter.list(undefined), AuditAccessError);
  assert.throws(() => adapter.list(expiredSession), AuditAccessError);
  assert.throws(() => adapter.list(customerSession), AuditAccessError);
  assert.throws(() => adapter.list(forgedOperationsSession), AuditAccessError);
  assert.throws(() => adapter.list(clonedSession), AuditAccessError);
  assert.equal(adapter.list(authorizedSession).length, 2);

  const accessError = captureError(() => adapter.list(forgedOperationsSession));
  assert.equal(accessError.message, 'Access denied. An active operations session is required.');
  assert.equal('records' in accessError, false);
});

test('expires registered sessions at the boundary even if their store entry remains', () => {
  getStore().sessions.push(activeSessionInput);
  const session = registerSession(activeSessionInput);
  const adapter = createAuditAdapter({ now: () => Date.parse(activeSessionInput.expiresAt) });

  assert.throws(() => adapter.list(session), AuditAccessError);
});

test('removes mock codes, sensitive fields, payloads, and uncontrolled correlation identifiers', () => {
  const session = registerSession(activeSessionInput);
  const baselineAdapter = createAuditAdapter({ now: () => fixedNow });
  const baselineRecords = baselineAdapter.list(session);
  const validWithSensitiveExtras = Object.assign({}, baselineRecords[0], {
    mockCode: 'MOCK-CODE-928314',
    accountNumber: 'DE89370400440532013000',
    rawPayload: '{"password":"do-not-expose"}',
  });
  const mockCodeInCorrelation = {
    ...baselineRecords[0],
    correlationId: 'corr-MOCK-CODE-928314',
  };
  const mockCodeInSuffixedCorrelation = {
    ...baselineRecords[0],
    correlationId: 'corr-01-MOCK-CODE-928314',
  };
  const adapter = createAuditAdapter({
    now: () => fixedNow,
    records: [baselineRecords[1], validWithSensitiveExtras, mockCodeInCorrelation, mockCodeInSuffixedCorrelation],
  });
  const records = adapter.list(session);
  const serialized = JSON.stringify(records);

  assert.equal(records.length, 2);
  assert.deepEqual(Object.keys(records[1] ?? {}).sort(), [
    'action', 'actor', 'correlationId', 'result', 'timestamp',
  ]);
  for (const sensitiveValue of [
    'MOCK-CODE-928314',
    'DE89370400440532013000',
    'do-not-expose',
  ]) {
    assert.equal(serialized.includes(sensitiveValue), false);
  }

  const error = captureError(() => adapter.list(undefined));
  assert.equal(error.message.includes('MOCK-CODE-928314'), false);
});

test('reset clears authorized sessions and preserves the same private synthetic audit fixtures', () => {
  const adapter = createAuditAdapter({ now: () => fixedNow });
  const session = registerSession(activeSessionInput);
  const expectedRecords = adapter.list(session);
  getStore().sessions.push(session);

  const reset = resetStore();
  assert.equal(reset.sessions.length, 0);
  assert.equal('auditRecords' in reset, false);
  assert.throws(() => adapter.list(session), AuditAccessError);

  const restoredSession = registerSession(activeSessionInput);
  assert.deepEqual(adapter.list(restoredSession), expectedRecords);
});

function registerSession(session: DemoSession): DemoSession {
  const registered = signInOperationsUser(session.customerId, '246810', {
    now: () => fixedNow,
    ttlMs: Date.parse(session.expiresAt) - fixedNow,
  });
  assert.ok(registered);
  return registered;
}

function captureError(callback: () => unknown): Error {
  try {
    callback();
  } catch (error) {
    assert.ok(error instanceof Error);
    return error;
  }
  assert.fail('Expected the adapter to reject the request.');
}

test('operations sign-in requires the known user and simulated code, and denies forged inputs', () => {
  const options = { now: () => fixedNow };
  const adapter = createAuditAdapter(options);
  assert.equal(signInOperationsUser('user-operations-01', 'wrong-code', options), undefined);
  assert.equal(signInOperationsUser('customer-ray-01', '246810', options), undefined);
  assert.equal(signInOperationsUser('user-operations-01', '246810', { ...options, ttlMs: -1 }), undefined);
  assert.equal('registerAuthenticatedOperationsSession' in authorityModule, false);
  assert.throws(() => adapter.list({ customerId: 'user-operations-01', role: 'operations', expiresAt: '2099-01-01T00:00:00.000Z' }), AuditAccessError);
  const session = signInOperationsUser('user-operations-01', '246810', options);
  assert.ok(session);
  assert.equal(adapter.list(session).length, 2);
});
