import { createAuthorizationContract } from '../../auth/authorization.ts';
import { getRepository, type DemoSession, type MockRepository } from '../repository/index.ts';
import { getSharedState } from '../simulation/state.ts';

export type DemoRequestErrorCode = 'unauthenticated' | 'access-denied' | 'unavailable';

export class DemoRequestError extends Error {
  readonly code: DemoRequestErrorCode;

  constructor(code: DemoRequestErrorCode, message: string) {
    super(message);
    this.name = 'DemoRequestError';
    this.code = code;
  }
}

export type DemoRequestContext = {
  /** Owner of the authorized session; every read and write must be limited to this customer. */
  customerId: string;
  /** True under the Empty data scenario: return empty collections and leave stored data alone. */
  isEmpty: boolean;
  /** The simulation's current instant (ISO, UTC). */
  now: string;
  repository: MockRepository;
};

export type DemoGateway = {
  repository: MockRepository;
  /** Authorizes the session, applies the active scenario and then runs the operation. */
  run: <T>(session: DemoSession | null, operation: (context: DemoRequestContext) => T) => Promise<T>;
  /** Makes the next `count` requests fail with a recoverable error. */
  failNext: (count?: number) => void;
};

export type DemoGatewayOptions = {
  repository?: MockRepository;
  wait?: (milliseconds: number) => Promise<void>;
};

const slowRequestMs = 1_500;

export function createDemoGateway(options: DemoGatewayOptions = {}): DemoGateway {
  const repository = options.repository ?? getRepository();
  const wait = options.wait ?? ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  let failures = 0;

  function authorize(session: DemoSession | null): string {
    const result = createAuthorizationContract(() => session, () => new Date(repository.getNow())).requireCustomer();
    if (result.status === 403) {
      throw new DemoRequestError('access-denied', 'Only customers can use this page.');
    }
    // Signed-out, expired, reset and never-issued sessions are not active in the repository.
    if (result.status === 401 || !session || !repository.isActiveSession(session)) {
      throw new DemoRequestError('unauthenticated', 'Sign in with an active customer demo session.');
    }
    return result.body.customerId;
  }

  return {
    repository,
    async run<T>(session: DemoSession | null, operation: (context: DemoRequestContext) => T): Promise<T> {
      authorize(session);
      const { scenario } = getSharedState(repository);
      if (scenario === 'slow-requests') await wait(slowRequestMs);
      // Authorize again: the session may have ended while the request was waiting.
      const customerId = authorize(session);
      if (failures > 0) {
        failures -= 1;
        throw new DemoRequestError('unavailable', 'The simulated request failed. Nothing was changed.');
      }
      return operation({ customerId, isEmpty: scenario === 'empty-data', now: repository.getNow(), repository });
    },
    failNext(count = 1) {
      failures = count;
    },
  };
}

/** Notifies on scenario changes, sign-in changes made by the simulation, and demo reset. */
export function subscribeToSimulation(repository: MockRepository, listener: () => void): () => void {
  const { listeners } = getSharedState(repository);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
