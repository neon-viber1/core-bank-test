import { type AuditRecord, type DemoSession } from '../repository/index.ts';
import { isActiveOperationsSession } from './session-authority.ts';

const auditFixtures: readonly AuditRecord[] = Object.freeze([
  Object.freeze({
    actor: 'customer-ray-01',
    action: 'session.sign_in',
    result: 'success',
    timestamp: '2026-01-01T10:00:00Z',
    correlationId: 'corr-01',
  }),
  Object.freeze({
    actor: 'user-operations-01',
    action: 'payment.submitted',
    result: 'denied',
    timestamp: '2026-01-01T10:05:00Z',
    correlationId: 'corr-02',
  }),
]);
const knownActors = new Set(['customer-ray-01', 'customer-mara-02', 'user-operations-01']);
const knownCorrelationIds = new Set(auditFixtures.map(({ correlationId }) => correlationId));

export class AuditAccessError extends Error {
  constructor() {
    super('Access denied. An active operations session is required.');
    this.name = 'AuditAccessError';
  }
}

export type AuditAdapter = {
  list: (session: DemoSession | undefined) => AuditRecord[];
};

export type AuditAdapterOptions = {
  records?: readonly unknown[];
  now?: () => number;
};

export function createAuditAdapter({ records = auditFixtures, now = Date.now }: AuditAdapterOptions = {}): AuditAdapter {
  return {
    list: (session) => {
      if (!isActiveOperationsSession(session, now)) throw new AuditAccessError();
      return sanitizeAuditRecords(records);
    },
  };
}

export function sanitizeAuditRecords(records: readonly unknown[]): AuditRecord[] {
  return records.flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object') return [];

    const record = candidate as Record<string, unknown>;
    const { actor, action, result, timestamp, correlationId } = record;
    if (
      typeof actor !== 'string' ||
      !knownActors.has(actor) ||
      !isAuditAction(action) ||
      !isAuditResult(result) ||
      !isAuditTimestamp(timestamp) ||
      typeof correlationId !== 'string' ||
      !knownCorrelationIds.has(correlationId)
    ) {
      return [];
    }

    return [{ actor, action, result, timestamp, correlationId }];
  });
}

function isAuditAction(value: unknown): value is AuditRecord['action'] {
  return value === 'session.sign_in' || value === 'payment.submitted';
}

function isAuditResult(value: unknown): value is AuditRecord['result'] {
  return value === 'success' || value === 'denied';
}

function isAuditTimestamp(value: unknown): value is string {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) &&
    Number.isFinite(Date.parse(value));
}

const defaultAdapter = createAuditAdapter();

export function listAuditRecords(session: DemoSession | undefined): AuditRecord[] {
  return defaultAdapter.list(session);
}
