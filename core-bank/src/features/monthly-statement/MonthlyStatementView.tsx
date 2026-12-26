import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { DemoSession } from '../../mocks/repository/index.ts';
import type { MonthlyStatement, MonthlyStatementAdapter } from '../../mocks/monthly-statement/index.ts';
import { NoStatementError, type StatementAccount } from '../../mocks/statements/index.ts';
import { formatMoney, formatSignedMoney } from '../account-overview/format.ts';
import { RequestNotice } from '../demo-pages/RequestNotice.tsx';
import { isDeniedError, useDemoRequest } from '../demo-pages/useDemoRequest.ts';
import { DiscoveryControls } from '../transaction-discovery/DiscoveryControls.tsx';
import { defaultDiscovery, discoverTransactions, type Discovery } from '../transaction-discovery/discovery.ts';
import '../demo-pages/demo-pages.css';
import './monthly-statement.css';

const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthName = (month: string) => monthFormat.format(new Date(`${month}-01T00:00:00Z`));
const dayName = (date: string) => dayFormat.format(new Date(date));
const eur = (minor: number) => formatMoney({ minor, currency: 'EUR' });
const accountName = ({ kind, maskedNumber }: StatementAccount) =>
  `${kind === 'checking' ? 'Checking' : 'Savings'} ${maskedNumber}`;

type DownloadState = { selection: string; kind: 'done' | 'error' | 'nothing' };

export function MonthlyStatementView({ session, adapter }: {
  session: DemoSession | null;
  adapter: MonthlyStatementAdapter;
}) {
  const ids = useId();
  const months = adapter.getMonths();
  const currentMonth = months[0]!;
  const [chosenMonth, setMonth] = useState<string>();
  const [accountId, setAccountId] = useState<string>();
  const [discovery, setDiscovery] = useState(defaultDiscovery);
  const month = chosenMonth && months.includes(chosenMonth) ? chosenMonth : currentMonth;

  const load = useCallback(() => adapter.load(session, { accountId, month }), [adapter, session, accountId, month]);
  const { state, reload } = useDemoRequest(load, adapter.repository);

  // Remembered so that the account select stays mounted (and focused) while another month loads.
  const [knownAccounts, setKnownAccounts] = useState<StatementAccount[]>([]);
  useEffect(() => {
    if (state.kind === 'ready') setKnownAccounts(state.data.accounts);
  }, [state]);
  const accounts = state.kind === 'ready' ? state.data.accounts : state.kind === 'denied' ? [] : knownAccounts;

  // Data for an earlier selection is never shown or offered for download.
  const data = state.kind === 'ready'
    && state.data.month === month
    && (accountId === undefined || !state.data.statement || state.data.statement.accountId === accountId)
    ? state.data
    : null;
  const statement = data?.statement ?? null;
  const account = accounts.find(({ id }) => id === statement?.accountId);

  const selection = `${statement?.accountId ?? ''}|${month}`;
  const [download, setDownload] = useState<DownloadState>();
  const downloading = useRef(false);
  const downloadState = download?.selection === selection ? download.kind : undefined;
  // A denied download ends this session's view, whatever selection it was made for.
  const [deniedSession, setDeniedSession] = useState<{ session: DemoSession | null } | null>(null);

  async function downloadCsv() {
    if (!statement || downloading.current) return;
    downloading.current = true;
    setDownload(undefined);
    try {
      const file = await adapter.download(session, { accountId: statement.accountId, month: statement.month });
      saveCsv(file.filename, file.csv);
      setDownload({ selection, kind: 'done' });
    } catch (error) {
      if (isDeniedError(error)) setDeniedSession({ session });
      else setDownload({ selection, kind: error instanceof NoStatementError ? 'nothing' : 'error' });
    } finally {
      downloading.current = false;
    }
  }

  if (deniedSession && deniedSession.session === session) {
    return <RequestNotice kind="denied" subject="your statement" onRetry={reload} />;
  }

  return (
    <section className="dp ms" aria-labelledby={`${ids}-title`}>
      <div className="dp__card">
        <h2 id={`${ids}-title`}>Your monthly statement</h2>
        <p>Money in, money out and the closing balance for one month. Months follow UTC.</p>
        {state.kind !== 'denied' && (
          <form className="dp__form" aria-label="Statement selection" onSubmit={(event) => event.preventDefault()}>
            <div className="dp__field">
              <label htmlFor={`${ids}-month`}>Month</label>
              <select id={`${ids}-month`} value={month} onChange={(event) => setMonth(event.target.value)}>
                {months.map((value) => (
                  <option key={value} value={value}>
                    {monthName(value)}{value === currentMonth ? ' (current, to date)' : ''}
                  </option>
                ))}
              </select>
            </div>
            {accounts.length > 1 && (
              <div className="dp__field">
                <label htmlFor={`${ids}-account`}>Account</label>
                <select
                  id={`${ids}-account`}
                  value={accountId ?? accounts[0]!.id}
                  onChange={(event) => setAccountId(event.target.value)}
                >
                  {accounts.map((item) => <option key={item.id} value={item.id}>{accountName(item)}</option>)}
                </select>
              </div>
            )}
          </form>
        )}
      </div>

      {state.kind === 'denied' && <RequestNotice kind="denied" subject="your statement" onRetry={reload} />}
      {state.kind === 'error' && <RequestNotice kind="error" subject="your statement" onRetry={reload} />}
      {(state.kind === 'loading' || (state.kind === 'ready' && !data)) && (
        <RequestNotice kind="loading" subject="your statement" onRetry={reload} />
      )}

      {data && !statement && (
        <div className="dp__card" role="status">
          <h3>No statement data</h3>
          <p>There are no accounts or transactions to show, so there is nothing to download.</p>
        </div>
      )}

      {data && statement && (
        <>
          <Summary
            statement={statement}
            now={data.now}
            account={account}
            current={month === currentMonth}
            discovery={discovery}
            onDiscoveryChange={setDiscovery}
          />
          <div className="dp__card">
            <div className="dp__actions">
              <button
                type="button"
                className="dp__button"
                disabled={statement.rows.length === 0}
                aria-describedby={`${ids}-download-hint`}
                onClick={() => void downloadCsv()}
              >
                Download CSV
              </button>
              <span id={`${ids}-download-hint`}>
                {statement.rows.length === 0
                  ? 'There is nothing to download for a month with no transactions.'
                  : 'The file contains all transactions and figures for the selected account and month.'}
              </span>
            </div>
          </div>
          <p className="dp__sr" role="status">
            {downloadState === 'done' ? `Statement for ${monthName(month)} downloaded.` : ''}
          </p>
          {downloadState === 'done' && (
            <p className="dp__notice dp__notice--success" aria-hidden="true">
              Statement for {monthName(month)} downloaded.
            </p>
          )}
          {downloadState === 'nothing' && (
            <p className="dp__notice" role="status">There is no statement to download for this selection.</p>
          )}
          {downloadState === 'error' && (
            <RequestNotice kind="error" subject="your CSV download" onRetry={() => void downloadCsv()} />
          )}
        </>
      )}
    </section>
  );
}

function Summary({ statement, account, current, now, discovery, onDiscoveryChange }: {
  statement: MonthlyStatement;
  account: StatementAccount | undefined;
  current: boolean;
  now: string;
  discovery: Discovery;
  onDiscoveryChange: (discovery: Discovery) => void;
}) {
  const title = `${monthName(statement.month)}${account ? ` · ${accountName(account)}` : ''}`;
  const rows = discoverTransactions(statement.rows, discovery);
  return (
    <>
      <div className="dp__card">
        <h3>{title}</h3>
        <dl className="ms__figures">
          <div>
            <dt>Money in</dt>
            <dd data-testid="money-in">{eur(statement.creditsMinor)}</dd>
          </div>
          <div>
            <dt>Money out</dt>
            <dd data-testid="money-out">{eur(statement.debitsMinor)}</dd>
          </div>
          <div>
            <dt>Closing balance</dt>
            <dd data-testid="closing-balance">{eur(statement.closingBalanceMinor)}</dd>
          </div>
        </dl>
        <p className="ms__as-of">
          {current
            ? `Month in progress: balance as of today, ${dayName(now)}.`
            : `Balance at the end of ${monthName(statement.month)}.`}
        </p>
      </div>

      <div className="dp__card">
        <h3>Transactions</h3>
        <DiscoveryControls
          label="Transaction discovery"
          discovery={discovery}
          onChange={onDiscoveryChange}
          className="dp__form ms__discovery"
          fieldClassName="dp__field"
          buttonClassName="dp__button dp__button--secondary"
        />
        {statement.rows.length === 0 ? (
          <p role="status">No transactions in {monthName(statement.month)}.</p>
        ) : rows.length === 0 ? (
          <p role="status">No transactions match your search.</p>
        ) : (
          <table className="ms__table">
            <caption className="dp__sr">Transactions for {title}</caption>
            <thead>
              <tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col">Amount</th></tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  <td><time dateTime={row.date}>{dayName(row.date)}</time></td>
                  <td>{row.description}</td>
                  <td className="ms__amount">{formatSignedMoney({ minor: row.amountMinor, currency: 'EUR' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function saveCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
