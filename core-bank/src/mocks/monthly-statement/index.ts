import {
  createDemoGateway,
  DemoRequestError,
  type DemoGatewayOptions,
  type DemoRequestContext,
} from '../demo-pages/gateway.ts';
import type { DemoSession, MockRepository } from '../repository/index.ts';
import {
  createStatementService,
  issueStatementSession,
  NoStatementError,
  statementCsvAmountLine,
  StatementAccessDeniedError,
  type Statement,
  type StatementAccount,
  type StatementSessionCapability,
} from '../statements/index.ts';

/** How many months, including the current one, the customer can choose from. */
export const monthChoices = 12;

export type MonthlyStatement = Statement & {
  /** Sum of the account's posted ledger entries up to the end of the month. */
  closingBalanceMinor: number;
};

export type MonthlyStatementData = {
  month: string;
  /** The simulation's current instant (ISO, UTC). */
  now: string;
  accounts: StatementAccount[];
  /** Null when there is no account data to show. */
  statement: MonthlyStatement | null;
};

export type StatementSelection = {
  /** Defaults to the customer's first account. */
  accountId?: string;
  /** UTC calendar month, YYYY-MM. */
  month: string;
};

export type StatementDownload = { filename: string; csv: string };

export type MonthlyStatementAdapter = {
  repository: MockRepository;
  /** Selectable months (YYYY-MM), newest (current) first. */
  getMonths: () => string[];
  load: (session: DemoSession | null, selection: StatementSelection) => Promise<MonthlyStatementData>;
  download: (session: DemoSession | null, selection: Required<StatementSelection>) => Promise<StatementDownload>;
  /** Makes the next `count` requests fail with a recoverable error. */
  failNext: (count?: number) => void;
};

export function createMonthlyStatementAdapter(options: DemoGatewayOptions = {}): MonthlyStatementAdapter {
  const gateway = createDemoGateway(options);
  const { repository } = gateway;
  const service = createStatementService(() => repository.getStore(), () => Date.parse(repository.getNow()));
  // One statement capability per session; a reset replaces the sessions list and invalidates it.
  const capabilities = new WeakMap<DemoSession, { sessions: DemoSession[]; capability: StatementSessionCapability }>();

  function capabilityFor(session: DemoSession): StatementSessionCapability {
    const store = repository.getStore();
    let issued = capabilities.get(session);
    if (!issued || issued.sessions !== store.sessions) {
      issued = { sessions: store.sessions, capability: issueStatementSession(store, session) };
      capabilities.set(session, issued);
    }
    return issued.capability;
  }

  function run<T>(
    session: DemoSession | null,
    operation: (context: DemoRequestContext, capability: StatementSessionCapability) => T,
  ): Promise<T> {
    return gateway.run(session, (context) => {
      try {
        // The gateway has already rejected a missing session.
        return operation(context, capabilityFor(session!));
      } catch (error) {
        if (error instanceof StatementAccessDeniedError) {
          throw new DemoRequestError('access-denied', error.message);
        }
        throw error;
      }
    });
  }

  function statementFor(
    capability: StatementSessionCapability,
    accountId: string,
    month: string,
  ): MonthlyStatement {
    // The service checks that the account belongs to the session's customer.
    const statement = service.getStatement(capability, accountId, month);
    return { ...statement, closingBalanceMinor: closingBalance(repository, accountId, month) };
  }

  return {
    repository,
    getMonths() {
      const now = new Date(repository.getNow());
      return Array.from({ length: monthChoices }, (_, index) =>
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1)).toISOString().slice(0, 7));
    },
    load: (session, { accountId, month }) =>
      run(session, ({ isEmpty, now }, capability) => {
        const accounts = isEmpty ? [] : service.listAccounts(capability);
        const selected = accountId ?? accounts[0]?.id;
        return {
          month,
          now,
          accounts,
          statement: isEmpty || selected === undefined ? null : statementFor(capability, selected, month),
        };
      }),
    download: (session, { accountId, month }) =>
      run(session, ({ isEmpty }, capability) => {
        if (isEmpty) throw new NoStatementError();
        const csv = service.downloadCsv(capability, accountId, month);
        const closing = statementCsvAmountLine('Closing balance', closingBalance(repository, accountId, month));
        return { filename: `statement-${accountId}-${month}.csv`, csv: `${csv}${closing}\r\n` };
      }),
    failNext: gateway.failNext,
  };
}

/** Call only after the statement service has authorized the account and validated the month. */
function closingBalance(repository: MockRepository, accountId: string, month: string): number {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number];
  const end = Date.UTC(year, monthNumber, 1);
  return repository.getStore().ledgerEntries.reduce((total, entry) => {
    if (entry.accountId !== accountId || entry.status !== 'posted' || !(Date.parse(entry.createdAt) < end)) {
      return total;
    }
    const next = total + entry.amount.minor;
    if (!Number.isSafeInteger(next)) throw new RangeError('Balance exceeds safe integer EUR minor units.');
    return next;
  }, 0);
}

let shared: MonthlyStatementAdapter | undefined;

export function getMonthlyStatementAdapter(): MonthlyStatementAdapter {
  shared ??= createMonthlyStatementAdapter();
  return shared;
}
