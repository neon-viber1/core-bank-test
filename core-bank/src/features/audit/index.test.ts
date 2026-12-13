import assert from 'node:assert/strict';
import { test } from 'vitest';
import { filterAuditRecords } from './index.ts';
import type { AuditRecord } from '../../mocks/repository/index.ts';

const records: AuditRecord[] = [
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
];

test('filters actor, action, result, timestamp, and correlation ID case-insensitively', () => {
  for (const query of [
    'CUSTOMER-RAY-01',
    'SESSION.SIGN_IN',
    'SUCCESS',
    '2026-01-01T10:00:00Z',
    'CORR-01',
  ]) {
    assert.deepEqual(filterAuditRecords(records, query), [records[0]]);
  }
  assert.deepEqual(filterAuditRecords(records, 'not-present'), []);
  assert.deepEqual(filterAuditRecords(records, '   '), records);
});
