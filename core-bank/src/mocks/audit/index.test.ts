import assert from 'node:assert/strict';
import test from 'node:test';
import { AuditAccessError, createAuditAdapter } from './index.ts';
import { createRepository, type AuditRecord, type DemoSession } from '../repository/index.ts';

const activeOperationsSession: DemoSession = {
  customerId: 'user-operations-01',
  role: 'operations',
  expiresAt: '2026-01-01T12:00:00.000Z',
};
const fixedNow = Date.parse('2026-01-01T11:00:00.000Z');

test('allows only a registered active operations session and returns the audit allowlist', () => {
  const repository = createRepository();
  repository.getStore().sessions.push(activeOperationsSession);
  const adapter = createAuditAdapter(repository.getStore.bind(repository), () => fixedNow);
  const returnedRecords = adapter.list(activeOperationsSession);

  assert.deepEqual(returnedRecords, repository.getStore().auditRecords);
  assert.deepEqual(Object.keys(adapter), ['list']);
  returnedRecords[0]!.actor = 'changed-copy-only';
  assert.equal(repository.getStore().auditRecords[0]?.actor, 'customer-ray-01');
});

test('denies missing, expired, and customer sessions without returning records', () => {
  const repository = createRepository();
  const expiredSession = { ...activeOperationsSession, expiresAt: '2026-01-01T10:00:00.000Z' };
  const customerSession: DemoSession = {
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: '2026-01-01T12:00:00.000Z',
  };
  repository.getStore().sessions.push(expiredSession, customerSession);
  const adapter = createAuditAdapter(repository.getStore.bind(repository), () => fixedNow);

  for (const session of [undefined, expiredSession, customerSession, activeOperationsSession]) {
    assert.throws(
      () => adapter.list(session),
      (error: unknown) => {
        assert.ok(error instanceof AuditAccessError);
        assert.equal(error.message, 'Access denied. An active operations session is required.');
        assert.equal('records' in error, false);
        return true;
      },
    );
  }
});

test('requires the supplied operations session to match an active session in the store', () => {
  const repository = createRepository();
  const adapter = createAuditAdapter(repository.getStore.bind(repository), () => fixedNow);

  assert.throws(() => adapter.list(activeOperationsSession), AuditAccessError);
  repository.getStore().sessions.push(activeOperationsSession);
  assert.equal(adapter.list(activeOperationsSession).length, 2);
});

test('drops injected codes, sensitive fields, raw payloads and uncontrolled audit values', () => {
  const repository = createRepository();
  repository.getStore().sessions.push(activeOperationsSession);
  const firstRecord = repository.getStore().auditRecords[0] as AuditRecord & {
    mockCode?: string;
    sensitiveFields?: Record<string, string>;
    rawPayload?: string;
  };
  firstRecord.mockCode = 'MOCK-CODE-928314';
  firstRecord.sensitiveFields = { accountNumber: 'DE89370400440532013000' };
  firstRecord.rawPayload = '{"password":"do-not-expose"}';
  repository.getStore().auditRecords.push({
    ...firstRecord,
    action: 'session.sign_in MOCK-CODE-928314' as typeof firstRecord.action,
  });
  repository.getStore().auditRecords.push({
    ...firstRecord,
    result: 'success MOCK-CODE-928314' as typeof firstRecord.result,
  });
  const adapter = createAuditAdapter(repository.getStore.bind(repository), () => fixedNow);
  const records = adapter.list(activeOperationsSession);
  const serialized = JSON.stringify(records);

  assert.equal(records.length, 2);
  assert.equal(serialized.includes('MOCK-CODE-928314'), false);
  assert.equal(serialized.includes('DE89370400440532013000'), false);
  assert.equal(serialized.includes('do-not-expose'), false);
  assert.deepEqual(Object.keys(records[0] ?? {}).sort(), [
    'action', 'actor', 'correlationId', 'result', 'timestamp',
  ]);
});

test('restores the exact same audit fixtures on reset and clears authorization sessions', () => {
  const repository = createRepository();
  const expectedRecords = structuredClone(repository.getStore().auditRecords);
  repository.getStore().sessions.push(activeOperationsSession);
  repository.getStore().auditRecords.splice(0);

  const resetStore = repository.reset();
  assert.deepEqual(resetStore.auditRecords, expectedRecords);
  assert.equal(resetStore.sessions.length, 0);
  resetStore.sessions.push(activeOperationsSession);
  const adapter = createAuditAdapter(repository.getStore.bind(repository), () => fixedNow);
  assert.deepEqual(adapter.list(activeOperationsSession), expectedRecords);
});
