import {
  getRepository,
  type Account,
  type Beneficiary,
  type DemoSession,
  type LedgerEntry,
  type MockRepository,
} from '../repository/index.ts';
import { readSpendingRecords } from '../spending/adapter.ts';
import type { SpendingRecord } from '../spending/records.ts';

const defaultRepository: MockRepository = getRepository();

type SharedSimulationState = {
  scenario: DemoScenario;
  listeners: Set<() => void>;
  invalidators: Set<() => void>;
};

const sharedStates = new WeakMap<MockRepository, SharedSimulationState>();

function getSharedState(repository: MockRepository): SharedSimulationState {
  let state = sharedStates.get(repository);
  if (!state) {
    state = {
      scenario: 'normal',
      listeners: new Set(),
      invalidators: new Set(),
    };
    sharedStates.set(repository, state);
  }
  return state;
}

export type DemoScenario =
  | 'normal'
  | 'empty-data'
  | 'slow-requests'
  | 'spending-failure'
  | 'rail-timeout'
  | 'rail-failure';

export const demoScenarios: ReadonlyArray<{ id: DemoScenario; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'empty-data', label: 'Empty data' },
  { id: 'slow-requests', label: 'Slow requests' },
  { id: 'spending-failure', label: 'Spending load failure' },
  { id: 'rail-timeout', label: 'Mock rail timeout' },
  { id: 'rail-failure', label: 'Mock rail failure' },
];

export type SimulationOptions = {
  development: boolean;
  repository?: MockRepository;
  wait?: (milliseconds: number) => Promise<void>;
  slowRequestMs?: number;
  railTimeoutMs?: number;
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

export class MockSpendingFailureError extends Error {
  constructor() {
    super('The simulated spending request failed.');
    this.name = 'MockSpendingFailureError';
  }
}

export type DemoSimulation = {
  getScenario: () => DemoScenario;
  selectScenario: (scenario: DemoScenario) => void;
  subscribe: (listener: () => void) => () => void;
  createSession: (customerId: string, oneTimeCode: string) => DemoSession;
  signOut: (session: DemoSession) => void;
  readAccounts: (session: DemoSession) => Promise<Account[]>;
  readLedgerEntries: (session: DemoSession) => Promise<LedgerEntry[]>;
  readBeneficiaries: (session: DemoSession) => Promise<Beneficiary[]>;
  readSpending: (session: DemoSession) => Promise<SpendingRecord[]>;
  requestMockRail: (session: DemoSession, accountId: string) => Promise<{ status: 'accepted' }>;
  reset: () => void;
};

export function createDemoSimulation(options: SimulationOptions): DemoSimulation {
  const repository = options.repository ?? defaultRepository;
  const wait = options.wait ?? delay;
  const slowRequestMs = options.slowRequestMs ?? 1_500;
  const railTimeoutMs = options.railTimeoutMs ?? 1_000;
  const sharedState = getSharedState(repository);

  function notify(): void {
    for (const listener of sharedState.listeners) listener();
  }

  function requireDevelopmentControls(): void {
    if (!options.development) {
      throw new Error('Demo controls are available only in development builds.');
    }
  }

  function requireCustomerSession(session: DemoSession): DemoSession {
    const store = repository.getStore();
    if (
      !repository.isActiveSession(session) ||
      session.role !== 'customer' ||
      !store.customers.some(({ id }) => id === session.customerId)
    ) {
      throw new DemoAuthorizationError();
    }
    return session;
  }

  function runRequest<T>(
    session: DemoSession,
    operation: (activeScenario: DemoScenario, authorizedSession: DemoSession) => Promise<T> | T,
  ): Promise<T> {
    let authorizedSession: DemoSession;
    try {
      authorizedSession = requireCustomerSession(session);
    } catch (error) {
      return Promise.reject(error);
    }
    const activeScenario = sharedState.scenario;
    let cancelRequest = (): void => undefined;
    const invalidated = new Promise<never>((_resolve, reject) => {
      cancelRequest = () => reject(new MockRequestInvalidatedError());
      sharedState.invalidators.add(cancelRequest);
    });
    const request = (async () => {
      if (activeScenario === 'slow-requests') await wait(slowRequestMs);
      requireCustomerSession(session);
      return structuredClone(await operation(activeScenario, authorizedSession));
    })();

    return Promise.race([request, invalidated]).finally(() => {
      sharedState.invalidators.delete(cancelRequest);
    });
  }

  return {
    getScenario: () => sharedState.scenario,
    selectScenario: (nextScenario) => {
      requireDevelopmentControls();
      if (!demoScenarios.some(({ id }) => id === nextScenario)) {
        throw new Error(`Unknown demo scenario: ${nextScenario}`);
      }
      sharedState.scenario = nextScenario;
      notify();
    },
    subscribe: (listener) => {
      sharedState.listeners.add(listener);
      return () => sharedState.listeners.delete(listener);
    },
    createSession: (customerId, oneTimeCode) => {
      let session: DemoSession;
      try {
        session = repository.authenticate(customerId, oneTimeCode);
      } catch {
        throw new DemoAuthorizationError('Demo sign-in credentials are invalid.');
      }
      notify();
      return session;
    },
    signOut: (session) => {
      repository.revokeSession(requireCustomerSession(session));
      notify();
    },
    readAccounts: (session) =>
      runRequest(session, (activeScenario, authorizedSession) => {
        if (activeScenario === 'empty-data') return [];
        return repository
          .getStore()
          .accounts.filter(({ customerId }) => customerId === authorizedSession.customerId);
      }),
    readLedgerEntries: (session) =>
      runRequest(session, (activeScenario, authorizedSession) => {
        if (activeScenario === 'empty-data') return [];
        const accountIds = new Set(
          repository
            .getStore()
            .accounts.filter(({ customerId }) => customerId === authorizedSession.customerId)
            .map(({ id }) => id),
        );
        return repository
          .getStore()
          .ledgerEntries.filter(({ accountId }) => accountIds.has(accountId));
      }),
    readBeneficiaries: (session) =>
      runRequest(session, (activeScenario, authorizedSession) => {
        if (activeScenario === 'empty-data') return [];
        return repository
          .getStore()
          .beneficiaries.filter(({ customerId }) => customerId === authorizedSession.customerId);
      }),
    readSpending: (session) =>
      runRequest(session, (activeScenario, authorizedSession) => {
        if (activeScenario === 'spending-failure') throw new MockSpendingFailureError();
        if (activeScenario === 'empty-data') return [];
        return readSpendingRecords(repository, authorizedSession);
      }),
    requestMockRail: (session, accountId) =>
      runRequest(session, async (activeScenario, authorizedSession) => {
        const ownsAccount = repository
          .getStore()
          .accounts.some((account) => account.id === accountId && account.customerId === authorizedSession.customerId);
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
      for (const invalidate of sharedState.invalidators) invalidate();
      sharedState.invalidators.clear();
      repository.reset();
      sharedState.scenario = 'normal';
      notify();
    },
  };
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
