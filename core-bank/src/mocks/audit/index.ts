import {
  getStore,
  type AuditRecord,
  type DemoSession,
  type RepositoryStore,
} from '../repository/index.ts';

export class AuditAccessError extends Error {
  constructor() {
    super('Access denied. An active operations session is required.');
    this.name = 'AuditAccessError';
  }
}

export type AuditAdapter = {
  list: (session: DemoSession | undefined) => AuditRecord[];
};

export function createAuditAdapter(
  readStore: () => RepositoryStore = getStore,
  now: () => number = Date.now,
): AuditAdapter {
  return {
    list: (session) => {
      const store = readStore();
      const expiresAt = session ? Date.parse(session.expiresAt) : Number.NaN;
      const activeOperationsSession =
        session?.role === 'operations' &&
        store.operationsUsers.some(({ id }) => id === session.customerId) &&
        Number.isFinite(expiresAt) &&
        expiresAt > now() &&
        store.sessions.some(
          (storedSession) =>
            storedSession.role === session.role &&
            storedSession.customerId === session.customerId &&
            storedSession.expiresAt === session.expiresAt,
        );

      if (!activeOperationsSession) {
        throw new AuditAccessError();
      }

      const knownActors = new Set([
        ...store.customers.map(({ id }) => id),
        ...store.operationsUsers.map(({ id }) => id),
      ]);

      return store.auditRecords.flatMap((record) => {
        if (
          !knownActors.has(record.actor) ||
          !isAuditAction(record.action) ||
          !isAuditResult(record.result) ||
          !Number.isFinite(Date.parse(record.timestamp)) ||
          !/^corr-[a-z0-9-]+$/i.test(record.correlationId)
        ) {
          return [];
        }

        return [{
          actor: record.actor,
          action: record.action,
          result: record.result,
          timestamp: record.timestamp,
          correlationId: record.correlationId,
        }];
      });
    },
  };
}

function isAuditAction(value: string): value is AuditRecord['action'] {
  return value === 'session.sign_in' || value === 'payment.submitted';
}

function isAuditResult(value: string): value is AuditRecord['result'] {
  return value === 'success' || value === 'denied';
}

const defaultAdapter = createAuditAdapter();

export function listAuditRecords(session: DemoSession | undefined): AuditRecord[] {
  return defaultAdapter.list(session);
}
