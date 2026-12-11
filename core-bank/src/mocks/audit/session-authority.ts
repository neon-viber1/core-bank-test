import type { DemoSession } from '../repository/index.ts';

const knownOperationsUserIds = new Set(['user-operations-01']);
let activeSessionReferences = new WeakSet<object>();

export function registerAuthenticatedOperationsSession(
  session: DemoSession,
  now: () => number = Date.now,
): DemoSession | undefined {
  const expiresAt = Date.parse(session.expiresAt);
  if (
    session.role !== 'operations' ||
    !knownOperationsUserIds.has(session.customerId) ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= now()
  ) {
    return undefined;
  }

  const trustedSession = Object.freeze({ ...session });
  activeSessionReferences.add(trustedSession);
  return trustedSession;
}

export function isActiveOperationsSession(
  session: DemoSession | undefined,
  now: () => number = Date.now,
): session is DemoSession {
  if (!session || !activeSessionReferences.has(session)) return false;

  const expiresAt = Date.parse(session.expiresAt);
  return (
    session.role === 'operations' &&
    knownOperationsUserIds.has(session.customerId) &&
    Number.isFinite(expiresAt) &&
    expiresAt > now()
  );
}

export function clearAuthenticatedSessions(): void {
  activeSessionReferences = new WeakSet<object>();
}
