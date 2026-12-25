import { getStore } from '../repository/index.ts';
import type {
  Account,
  DemoSession,
  LedgerEntry,
  RepositoryStore,
} from '../repository/index.ts';

export type StatementRow = {
  date: string;
  description: string;
  amountMinor: number;
};

export type Statement = {
  accountId: string;
  maskedAccountNumber: string;
  month: string;
  rows: StatementRow[];
  creditsMinor: number;
  debitsMinor: number;
  netMinor: number;
};

export type StatementAccount = Pick<Account, 'id' | 'kind' | 'maskedNumber'>;

declare const statementSessionBrand: unique symbol;

export type StatementSessionCapability = {
  readonly [statementSessionBrand]: true;
};

export type StatementService = {
  listAccounts: (session: StatementSessionCapability | undefined) => StatementAccount[];
  getStatement: (session: StatementSessionCapability | undefined, accountId: string, month: string) => Statement;
  downloadCsv: (session: StatementSessionCapability | undefined, accountId: string, month: string) => string;
};

type StoreSource = RepositoryStore | (() => RepositoryStore);
type SessionSnapshot = Readonly<Pick<DemoSession, 'customerId' | 'role' | 'expiresAt'>>;
type IssuedSession = {
  sessions: DemoSession[];
  record: DemoSession;
  snapshot: SessionSnapshot;
};

const issuedSessions = new WeakMap<StatementSessionCapability, IssuedSession>();

export class StatementAccessDeniedError extends Error {
  constructor() {
    super('Access denied. Sign in with an active customer session to view statements.');
    this.name = 'StatementAccessDeniedError';
  }
}

export class NoStatementError extends Error {
  constructor() {
    super('No statement is available for this account and month.');
    this.name = 'NoStatementError';
  }
}

export function issueStatementSession(
  store: RepositoryStore,
  sessionData: DemoSession,
): StatementSessionCapability {
  const snapshot = Object.freeze({ ...sessionData });
  const record = Object.freeze({ ...snapshot });
  const capability = Object.freeze({}) as StatementSessionCapability;
  store.sessions.push(record);
  issuedSessions.set(capability, { sessions: store.sessions, record, snapshot });
  return capability;
}

export function createStatementService(
  storeSource: StoreSource,
  now: () => number = Date.now,
): StatementService {
  const resolvedStoreSource = resolveStoreSource(storeSource);

  return {
    listAccounts: (session) => {
      const store = getStoreFromSource(resolvedStoreSource);
      const customerId = authorizeSession(store, session, now());
      return store.accounts
        .filter(({ customerId: ownerId }) => ownerId === customerId)
        .map(({ id, kind, maskedNumber }) => ({ id, kind, maskedNumber }));
    },
    getStatement: (session, accountId, month) =>
      buildStatement(resolvedStoreSource, session, accountId, month, now()),
    downloadCsv: (session, accountId, month) => {
      const statement = buildStatement(resolvedStoreSource, session, accountId, month, now());
      if (statement.rows.length === 0) throw new NoStatementError();
      return statementToCsv(statement);
    },
  };
}

function buildStatement(
  storeSource: StoreSource,
  session: StatementSessionCapability | undefined,
  accountId: string,
  month: string,
  currentTime: number,
): Statement {
  const store = getStoreFromSource(storeSource);
  const customerId = authorizeSession(store, session, currentTime);
  const account = findOwnedAccount(store, customerId, accountId);
  const { start, end } = monthBounds(month);
  const entries = store.ledgerEntries.filter((entry) => {
    if (entry.accountId !== account.id || entry.status !== 'posted') return false;
    const timestamp = Date.parse(entry.createdAt);
    return Number.isFinite(timestamp) && timestamp >= start && timestamp < end;
  });

  let creditsMinor = 0;
  let debitsMinor = 0;
  let netMinor = 0;
  const rows = entries.map((entry) => {
    validateMoney(entry.amount);
    netMinor = safeAdd(netMinor, entry.amount.minor);
    if (entry.amount.minor > 0) {
      creditsMinor = safeAdd(creditsMinor, entry.amount.minor);
    } else if (entry.amount.minor < 0) {
      debitsMinor = safeAdd(debitsMinor, -entry.amount.minor);
    }
    return {
      date: new Date(entry.createdAt).toISOString().slice(0, 10),
      description: entry.description,
      amountMinor: entry.amount.minor,
    };
  });

  return {
    accountId: account.id,
    maskedAccountNumber: account.maskedNumber,
    month,
    rows,
    creditsMinor,
    debitsMinor,
    netMinor,
  };
}

function statementToCsv(statement: Statement): string {
  const lines = [
    [csvCell('Simulation'), csvCell('Account'), csvCell('Month')].join(','),
    [csvCell('Simulation'), csvCell(statement.maskedAccountNumber), csvCell(statement.month)].join(','),
    [csvCell('Date'), csvCell('Description'), csvCell('Amount (EUR)')].join(','),
    ...statement.rows.map((row) => [
      csvCell(row.date),
      csvCell(row.description),
      csvCell(formatSignedEur(row.amountMinor)),
    ].join(',')),
    statementCsvAmountLine('Credits', statement.creditsMinor),
    statementCsvAmountLine('Debits', statement.debitsMinor),
    [csvCell('Net'), csvCell(formatSignedEur(statement.netMinor))].join(','),
  ];
  return `${lines.join('\r\n')}\r\n`;
}

/** One labelled, unsigned amount line in the statement CSV's quoting and money format. */
export function statementCsvAmountLine(label: string, minor: number): string {
  return [csvCell(label), csvCell(formatEur(minor))].join(',');
}

function getStoreFromSource(storeSource: StoreSource): RepositoryStore {
  return typeof storeSource === 'function' ? storeSource() : storeSource;
}

function resolveStoreSource(storeSource: StoreSource): () => RepositoryStore {
  if (typeof storeSource === 'function') return storeSource;
  if (storeSource.sessions === getStore().sessions) return getStore;
  return () => storeSource;
}

function authorizeSession(
  store: RepositoryStore,
  session: StatementSessionCapability | undefined,
  currentTime: number,
): string {
  const issued = session ? issuedSessions.get(session) : undefined;
  const validExpiry = issued ? Date.parse(issued.snapshot.expiresAt) : Number.NaN;
  if (
    !issued
    || issued.sessions !== store.sessions
    || !store.sessions.includes(issued.record)
    || issued.snapshot.role !== 'customer'
    || !Number.isFinite(validExpiry)
    || !Number.isFinite(currentTime)
    || validExpiry <= currentTime
  ) {
    throw new StatementAccessDeniedError();
  }
  return issued.snapshot.customerId;
}

function findOwnedAccount(store: RepositoryStore, customerId: string, accountId: string): Account {
  const account = store.accounts.find(({ id, customerId: ownerId }) =>
    id === accountId && ownerId === customerId,
  );
  if (!account) throw new StatementAccessDeniedError();
  return account;
}

function monthBounds(month: string): { start: number; end: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new RangeError('Month must use YYYY-MM format.');
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) throw new RangeError('Month must use YYYY-MM format.');
  const startDate = new Date(0);
  startDate.setUTCFullYear(year, monthNumber - 1, 1);
  const endDate = new Date(0);
  endDate.setUTCFullYear(year, monthNumber, 1);
  return {
    start: startDate.getTime(),
    end: endDate.getTime(),
  };
}

function validateMoney(money: LedgerEntry['amount']): void {
  if (money.currency !== 'EUR' || !Number.isSafeInteger(money.minor)) {
    throw new RangeError('Statement entries must use safe integer EUR minor units.');
  }
}

function safeAdd(total: number, amount: number): number {
  const result = total + amount;
  if (!Number.isSafeInteger(result)) {
    throw new RangeError('Statement total exceeds safe integer EUR minor units.');
  }
  return result;
}

function formatEur(minor: number): string {
  const sign = minor < 0 ? '-' : '';
  const absolute = Math.abs(minor);
  return `EUR ${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

function formatSignedEur(minor: number): string {
  if (minor > 0) return `EUR +${formatEur(minor).slice(4)}`;
  return formatEur(minor);
}

function csvCell(value: string): string {
  // eslint-disable-next-line no-control-regex
  const safeValue = /^[\u0000-\u0020\uFEFF]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}
