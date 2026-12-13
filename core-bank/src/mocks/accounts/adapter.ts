import { createAuthorizationContract } from '../../auth/authorization.ts';
import { getStore, type DemoSession, type Money } from '../repository/index.ts';

export type ActivityStatus = 'pending' | 'posted';

export type ActivityItem = {
  id: string;
  description: string;
  status: ActivityStatus;
  /** Signed minor units: negative for money leaving the account. */
  amount: Money;
  occurredAt: string;
};

export type AccountSummary = {
  id: string;
  kind: 'checking' | 'savings';
  maskedNumber: string;
  currentBalance: Money;
  availableBalance: Money;
  activity: ActivityItem[];
};

export type AccountOverviewData = { accounts: AccountSummary[] };

export type OverviewErrorCode = 'access-denied' | 'unavailable';

export class OverviewError extends Error {
  readonly code: OverviewErrorCode;
  constructor(code: OverviewErrorCode, message: string) {
    super(message);
    this.name = 'OverviewError';
    this.code = code;
  }
}

export type Scenario = 'default' | 'empty-accounts' | 'empty-activity';

export type AccountOverviewAdapter = {
  fetchOverview: (session: DemoSession | null) => Promise<AccountOverviewData>;
  /** Makes the next `count` requests fail with a recoverable error. */
  failNext: (count?: number) => void;
  setScenario: (scenario: Scenario) => void;
  /** Restores the seeded fixtures, scenario and failure injection. */
  reset: () => void;
};

type Fixture = { ownerId: string; account: AccountSummary };

const eur = (minor: number): Money => ({ minor, currency: 'EUR' });

function createFixtures(): Fixture[] {
  // Ids, owners, kinds and masks come from the shared mock repository.
  // Balances are specific to this overview story.
  const balances: Record<string, { current: number; available: number; activity: ActivityItem[] }> = {
    'acct-checking-01': {
      current: 10000,
      available: 7500,
      activity: [
        { id: 'act-c01-3', description: 'Metro transit', status: 'pending', amount: eur(-2500), occurredAt: '2026-01-14T08:30:00.000Z' },
        { id: 'act-c01-2', description: 'Grocer & Co', status: 'posted', amount: eur(-3840), occurredAt: '2026-01-13T17:45:00.000Z' },
        { id: 'act-c01-1', description: 'Monthly salary', status: 'posted', amount: eur(212000), occurredAt: '2026-01-10T06:00:00.000Z' },
      ],
    },
    'acct-savings-01': {
      current: 20000,
      available: 20000,
      activity: [
        { id: 'act-s01-1', description: 'Interest credit', status: 'posted', amount: eur(1200), occurredAt: '2026-01-01T00:00:00.000Z' },
      ],
    },
    'acct-checking-02': {
      current: 5500,
      available: 5500,
      activity: [
        { id: 'act-c02-1', description: 'Synthetic other-customer payment', status: 'posted', amount: eur(-500), occurredAt: '2026-01-12T12:00:00.000Z' },
      ],
    },
  };

  return getStore().accounts.flatMap((a) => {
    const b = balances[a.id];
    if (!b) return [];
    return [
      {
        ownerId: a.customerId,
        account: {
          id: a.id,
          kind: a.kind,
          maskedNumber: a.maskedNumber,
          currentBalance: eur(b.current),
          availableBalance: eur(b.available),
          activity: b.activity,
        },
      },
    ];
  });
}

export function createAccountOverviewAdapter(
  options: { now?: () => number; latencyMs?: number } = {},
): AccountOverviewAdapter {
  const now = options.now ?? Date.now;
  const latencyMs = options.latencyMs ?? 0;
  let fixtures = createFixtures();
  let scenario: Scenario = 'default';
  let failures = 0;

  const authorize = (session: DemoSession | null): string => {
    const result = createAuthorizationContract(() => session, () => new Date(now())).requireCustomer();
    if (result.status !== 200) {
      throw new OverviewError('access-denied', 'You do not have access to these accounts.');
    }
    return result.body.customerId;
  };

  return {
    async fetchOverview(session) {
      if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));
      const customerId = authorize(session);
      if (failures > 0) {
        failures -= 1;
        throw new OverviewError('unavailable', 'Accounts are temporarily unavailable.');
      }
      if (scenario === 'empty-accounts') return { accounts: [] };
      // Deep copies keep callers from mutating the seeded fixtures.
      const accounts = fixtures
        .filter((f) => f.ownerId === customerId)
        .map(({ account }) => ({
          ...account,
          currentBalance: { ...account.currentBalance },
          availableBalance: { ...account.availableBalance },
          activity: scenario === 'empty-activity' ? [] : account.activity.map((i) => ({ ...i, amount: { ...i.amount } })),
        }));
      return { accounts };
    },
    failNext(count = 1) {
      failures = count;
    },
    setScenario(next) {
      scenario = next;
    },
    reset() {
      fixtures = createFixtures();
      scenario = 'default';
      failures = 0;
    },
  };
}
