import type { DemoSession } from '../repository/index.ts';

const knownOperationsUserIds = new Set(['user-operations-01']);
let activeSessionReferences = new WeakSet<object>();

// Simulated one-time code for the demo operations user. It is never logged,
// returned, or included in errors.
const demoOperationsCode = '246810';
const defaultSessionTtlMs = 15 * 60 * 1000;

export type OperationsSignInOptions = {
  now?: () => number;
  ttlMs?: number;
};

/**
 * Simulated operations sign-in. A session is issued only when the known
 * operations user presents the simulated one-time code; the caller cannot
 * supply a role or expiry. Failures return undefined and reveal nothing.
 */
export function signInOperationsUser(
  userId: string,
  oneTimeCode: string,
  { now = Date.now, ttlMs = defaultSessionTtlMs }: OperationsSignInOptions = {},
): DemoSession | undefined {
  if (
    typeof userId !== 'string' ||
    typeof oneTimeCode !== 'string' ||
    !knownOperationsUserIds.has(userId) ||
    oneTimeCode !== demoOperationsCode ||
    !Number.isFinite(ttlMs) ||
    ttlMs <= 0
  ) {
    return undefined;
  }

  const trustedSession = Object.freeze({
    customerId: userId,
    role: 'operations' as const,
    expiresAt: new Date(now() + ttlMs).toISOString(),
  });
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
