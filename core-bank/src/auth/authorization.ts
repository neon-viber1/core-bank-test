import type { DemoSession } from '../mocks/repository/index.ts';

export type AuthorizationFailure =
  | { status: 401; body: { error: 'unauthenticated' } }
  | { status: 403; body: { error: 'access_denied' } };

export type AuthorizationResponse<T> =
  | { status: 200; body: T }
  | AuthorizationFailure;

type SessionSource = () => unknown;
type OwnedResource = { customerId: string };

function unauthenticated(): AuthorizationFailure {
  return { status: 401, body: { error: 'unauthenticated' } };
}

function accessDenied(): AuthorizationFailure {
  return { status: 403, body: { error: 'access_denied' } };
}

function isDemoSession(value: unknown): value is DemoSession {
  if (typeof value !== 'object' || value === null) return false;

  const session = value as Record<string, unknown>;
  return (
    typeof session.customerId === 'string' &&
    session.customerId.length > 0 &&
    (session.role === 'customer' || session.role === 'operations') &&
    typeof session.expiresAt === 'string' &&
    Number.isFinite(Date.parse(session.expiresAt))
  );
}

export function createAuthorizationContract(
  getCurrentSession: SessionSource,
  now: () => Date = () => new Date(),
) {
  function resolveSession(): AuthorizationResponse<DemoSession> {
    try {
      const session = getCurrentSession();
      const currentTime = now().getTime();
      if (
        !isDemoSession(session) ||
        !Number.isFinite(currentTime) ||
        Date.parse(session.expiresAt) <= currentTime
      ) {
        return unauthenticated();
      }
      return { status: 200, body: session };
    } catch {
      return unauthenticated();
    }
  }

  function requireRole(
    role: DemoSession['role'],
  ): AuthorizationResponse<DemoSession> {
    const session = resolveSession();
    if (session.status !== 200) return session;
    return session.body.role === role ? session : accessDenied();
  }

  return {
    requireSession(): AuthorizationResponse<DemoSession> {
      return resolveSession();
    },

    requireCustomer(): AuthorizationResponse<DemoSession> {
      return requireRole('customer');
    },

    requireOperations(): AuthorizationResponse<DemoSession> {
      return requireRole('operations');
    },

    customerCollection<T extends OwnedResource>(
      resources: readonly T[],
    ): AuthorizationResponse<T[]> {
      const session = requireRole('customer');
      if (session.status !== 200) return session;
      return {
        status: 200,
        body: resources.filter(({ customerId }) => customerId === session.body.customerId),
      };
    },

    customerResourceRequest<T extends OwnedResource, Result>(
      id: string,
      findStoredResource: (id: string) => T | undefined,
      handle: (resource: T) => Result,
    ): AuthorizationResponse<Result> {
      const session = requireRole('customer');
      if (session.status !== 200) return session;

      // A missing ID and another customer's ID return the same response so IDs cannot be probed.
      const resource = findStoredResource(id);
      if (!resource || resource.customerId !== session.body.customerId) return accessDenied();

      return { status: 200, body: handle(resource) };
    },

    operationsReadRequest<T>(read: () => T): AuthorizationResponse<T> {
      const session = requireRole('operations');
      if (session.status !== 200) return session;
      return { status: 200, body: read() };
    },
  };
}
