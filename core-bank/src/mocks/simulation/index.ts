import {
  createRepository,
  type Account,
  type Beneficiary,
  type DemoSession,
  type LedgerEntry,
  type MockRepository,
} from '../repository/index.ts';

export type DemoScenario =
  | 'normal'
  | 'empty-data'
  | 'slow-requests'
  | 'rail-timeout'
  | 'rail-failure';

export const demoScenarios: ReadonlyArray<{ id: DemoScenario; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'empty-data', label: 'Empty data' },
  { id: 'slow-requests', label: 'Slow requests' },
  { id: 'rail-timeout', label: 'Mock rail timeout' },
  { id: 'rail-failure', label: 'Mock rail failure' },
];

export type SimulationOptions = {
  development: boolean;
  repository?: MockRepository;
  now?: () => number;
  wait?: (milliseconds: number) => Promise<void>;
  slowRequestMs?: number;
  railTimeoutMs?: number;
  sessionDurationMs?: number;
};

export class DemoAuthorizationError extends Error {
  constructor(message = 'A valid customer demo session is required.') {
    super(message);
    this.name = 'DemoAuthorizationError';
  }
}

export class MockRailTimeoutError extends Error {
  constructor() {
    super('The simulated payment rail timed out. No payment was sent.');
    this.name = 'MockRailTimeoutError';
  }
}

export class MockRailFailureError extends Error {
  constructor() {
    super('The simulated payment rail failed. No payment was sent.');
    this.name = 'MockRailFailureError';
  }
}

export class MockRequestInvalidatedError extends Error {
  constructor() {
    super('The mock request was cancelled because the simulation was reset.');
    this.name = 'MockRequestInvalidatedError';
  }
}

export type DemoSimulation = {
  getScenario: () => DemoScenario;
  selectScenario: (scenario: DemoScenario) => void;
  subscribe: (listener: () => void) => () => void;
  createSession: (customerId: string) => DemoSession;
  signOut: (session: DemoSession) => void;
  readAccounts: (session: DemoSession) => Promise<Account[]>;
  readLedgerEntries: (session: DemoSession) => Promise<LedgerEntry[]>;
  readBeneficiaries: (session: DemoSession) => Promise<Beneficiary[]>;
  requestMockRail: (session: DemoSession, accountId: string) => Promise<{ status: 'accepted' }>;
  reset: () => void;
};

export function createDemoSimulation(options: SimulationOptions): DemoSimulation {
  const repository = options.repository ?? createRepository();
  const now = options.now ?? Date.now;
  const wait = options.wait ?? delay;
  const slowRequestMs = options.slowRequestMs ?? 1_500;
  const railTimeoutMs = options.railTimeoutMs ?? 1_000;
  const sessionDurationMs = options.sessionDurationMs ?? 30 * 60 * 1_000;
  const listeners = new Set<() => void>();
  const invalidators = new Set<() => void>();
  let scenario: DemoScenario = 'normal';

  function notify(): void {
    for (const listener of listeners) listener();
  }

  function requireDevelopmentControls(): void {
    if (!options.development) {
      throw new Error('Demo controls are available only in development builds.');
    }
  }

  function requireCustomerSession(session: DemoSession): void {
    const store = repository.getStore();
    if (
      session.role !== 'customer' ||
      !store.sessions.includes(session) ||
      Date.parse(session.expiresAt) <= now() ||
      !store.customers.some(({ id }) => id === session.customerId)
    ) {
      throw new DemoAuthorizationError();
    }
  }

  function runRequest<T>(
    session: DemoSession,
    operation: (activeScenario: DemoScenario) => Promise<T> | T,
  ): Promise<T> {
    try {
      requireCustomerSession(session);
    } catch (error) {
      return Promise.reject(error);
    }
    const activeScenario = scenario;
    let cancelRequest = (): void => undefined;
    const invalidated = new Promise<never>((_resolve, reject) => {
      cancelRequest = () => reject(new MockRequestInvalidatedError());
      invalidators.add(cancelRequest);
    });
    const request = (async () => {
      if (activeScenario === 'slow-requests') await wait(slowRequestMs);
      requireCustomerSession(session);
      return operation(activeScenario);
    })();

    return Promise.race([request, invalidated]).finally(() => {
      invalidators.delete(cancelRequest);
    });
  }

  return {
    getScenario: () => scenario,
    selectScenario: (nextScenario) => {
      requireDevelopmentControls();
      if (!demoScenarios.some(({ id }) => id === nextScenario)) {
        throw new Error(`Unknown demo scenario: ${nextScenario}`);
      }
      scenario = nextScenario;
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    createSession: (customerId) => {
      const customer = repository
        .getStore()
        .customers.find((candidate) => candidate.id === customerId);
      if (!customer) throw new DemoAuthorizationError('Unknown demo customer.');
      const session: DemoSession = {
        customerId: customer.id,
        role: 'customer',
        expiresAt: new Date(now() + sessionDurationMs).toISOString(),
      };
      repository.getStore().sessions.push(session);
      notify();
      return session;
    },
    signOut: (session) => {
      requireCustomerSession(session);
      const sessions = repository.getStore().sessions;
      repository.getStore().sessions = sessions.filter((candidate) => candidate !== session);
      notify();
    },
    readAccounts: (session) =>
      runRequest(session, (activeScenario) => {
        if (activeScenario === 'empty-data') return [];
        return repository
          .getStore()
          .accounts.filter(({ customerId }) => customerId === session.customerId);
      }),
    readLedgerEntries: (session) =>
      runRequest(session, (activeScenario) => {
        if (activeScenario === 'empty-data') return [];
        const accountIds = new Set(
          repository
            .getStore()
            .accounts.filter(({ customerId }) => customerId === session.customerId)
            .map(({ id }) => id),
        );
        return repository
          .getStore()
          .ledgerEntries.filter(({ accountId }) => accountIds.has(accountId));
      }),
    readBeneficiaries: (session) =>
      runRequest(session, (activeScenario) => {
        if (activeScenario === 'empty-data') return [];
        return repository
          .getStore()
          .beneficiaries.filter(({ customerId }) => customerId === session.customerId);
      }),
    requestMockRail: (session, accountId) =>
      runRequest(session, async (activeScenario) => {
        const ownsAccount = repository
          .getStore()
          .accounts.some((account) => account.id === accountId && account.customerId === session.customerId);
        if (!ownsAccount) throw new DemoAuthorizationError();
        if (activeScenario === 'rail-timeout') {
          await wait(railTimeoutMs);
          throw new MockRailTimeoutError();
        }
        if (activeScenario === 'rail-failure') throw new MockRailFailureError();
        return { status: 'accepted' };
      }),
    reset: () => {
      requireDevelopmentControls();
      for (const invalidate of invalidators) invalidate();
      invalidators.clear();
      repository.reset();
      scenario = 'normal';
      notify();
    },
  };
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
