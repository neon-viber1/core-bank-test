import { useEffect, useRef, useState } from 'react';
import type { AccountOverviewAdapter, AccountOverviewData, AccountSummary } from '../../mocks/accounts/adapter.ts';
import type { DemoSession } from '../../mocks/repository/index.ts';
import { formatMoney, formatSignedMoney } from './format.ts';
import './account-overview.css';

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'denied' }
  | { kind: 'ready'; data: AccountOverviewData };

export type AccountOverviewProps = {
  session: DemoSession | null;
  adapter: AccountOverviewAdapter;
};

const KIND_LABEL = { checking: 'Everyday checking', savings: 'Savings' } as const;
const STATUS_LABEL = { pending: 'Pending', posted: 'Posted' } as const;

export function AccountOverview({ session, adapter }: AccountOverviewProps) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // `active` is cleared when the session, adapter or attempt changes, so a
    // late response from an earlier request can never replace newer state.
    let active = true;
    setState({ kind: 'loading' });
    adapter.fetchOverview(session).then(
      (data) => active && setState({ kind: 'ready', data }),
      (error: unknown) =>
        active &&
        setState({ kind: (error as { code?: string })?.code === 'access-denied' ? 'denied' : 'error' }),
    );
    return () => {
      active = false;
    };
  }, [session, adapter, attempt]);

  const announcement =
    state.kind === 'loading'
      ? 'Loading your accounts…'
      : state.kind === 'ready'
        ? state.data.accounts.length === 0
          ? 'No accounts to show.'
          : 'Your accounts have loaded.'
        : '';

  return (
    <section className="ao" aria-labelledby="ao-title" aria-busy={state.kind === 'loading'}>
      <header className="ao__header">
        <h1 id="ao-title" ref={titleRef} tabIndex={-1}>Your accounts</h1>
        <p className="ao__sub">Current balances and recent activity</p>
      </header>
      <p className="ao__sr" role="status" aria-live="polite">
        {announcement}
      </p>
      {state.kind === 'loading' && (
        <p className="ao__notice" aria-hidden="true">
          Loading your accounts…
        </p>
      )}
      {state.kind === 'denied' && (
        <div className="ao__notice ao__notice--error" role="alert">
          <h2>Access denied</h2>
          <p>Your session has expired or does not allow viewing these accounts. Sign in again as a customer.</p>
        </div>
      )}
      {state.kind === 'error' && (
        <div className="ao__notice ao__notice--error" role="alert">
          <h2>We could not load your accounts</h2>
          <p>Something went wrong in the simulation. Your data is unchanged.</p>
          <button type="button" className="ao__button" onClick={() => {
              // The button unmounts while retrying; keep keyboard users in place.
              titleRef.current?.focus();
              setAttempt((n) => n + 1);
            }}>
            Try again
          </button>
        </div>
      )}
      {state.kind === 'ready' &&
        (state.data.accounts.length === 0 ? (
          <p className="ao__notice">You have no accounts yet.</p>
        ) : (
          <>
            <ul className="ao__cards" aria-label="Accounts">
              {state.data.accounts.map((account) => (
                <AccountCard key={account.id} account={account} />
              ))}
            </ul>
            <section className="ao__activity" aria-labelledby="ao-activity">
              <h2 id="ao-activity">Recent activity</h2>
              {state.data.accounts.map((account) => (
                <ActivityList key={account.id} account={account} />
              ))}
            </section>
          </>
        ))}
    </section>
  );
}

function AccountCard({ account }: { account: AccountSummary }) {
  const name = KIND_LABEL[account.kind];
  return (
    <li className="ao__card">
      <h3>{name}</h3>
      <p className="ao__mask">
        <span aria-hidden="true">{account.maskedNumber}</span>
        <span className="ao__sr">Account ending {account.maskedNumber.slice(-4)}</span>
      </p>
      <dl className="ao__balances">
        <div>
          <dt>Available balance</dt>
          <dd className="ao__available">{formatMoney(account.availableBalance)}</dd>
        </div>
        <div>
          <dt>Current balance</dt>
          <dd>{formatMoney(account.currentBalance)}</dd>
        </div>
      </dl>
    </li>
  );
}

function ActivityList({ account }: { account: AccountSummary }) {
  const name = KIND_LABEL[account.kind];
  return (
    <div className="ao__group">
      <h3>{name}</h3>
      {account.activity.length === 0 ? (
        <p className="ao__empty">No recent activity for this account.</p>
      ) : (
        <ul className="ao__list" aria-label={`${name} activity`}>
          {account.activity.map((item) => (
            <li key={item.id}>
              <span className="ao__desc">{item.description}</span>
              <span className="ao__status">{STATUS_LABEL[item.status]}</span>
              <span className="ao__amount">{formatSignedMoney(item.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
