import { useEffect, useId, useState, type ReactNode } from 'react';
import { formatMoney } from '../account-overview/format.ts';
import {
  periodOptions,
  resolvePeriod,
  spendingCategories,
  SpendingValidationError,
  type PeriodId,
  type SpendingAdapter,
  type SpendingCategory,
  type SpendingSummary,
} from '../../mocks/spending/index.ts';
import type { DemoSession } from '../../mocks/repository/index.ts';
import { DiscoveryControls } from '../transaction-discovery/DiscoveryControls.tsx';
import { defaultDiscovery, discoverTransactions, type Discovery } from '../transaction-discovery/discovery.ts';
import './spending.css';

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'denied' }
  | { kind: 'ready'; data: SpendingSummary; session: DemoSession | null };

export type SpendingViewProps = {
  session: DemoSession | null;
  adapter: SpendingAdapter;
  /** Offered when there is no usable session. */
  onSignIn?: () => void;
  /** The simulation's current instant, used only to validate the custom range before requesting data. */
  now: string;
  budgetPanel?: ReactNode;
};

const eur = (minor: number) => formatMoney({ minor, currency: 'EUR' });
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const formatDay = (iso: string) => dateFormat.format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));

export function SpendingView({ session, adapter, onSignIn, now, budgetPanel }: SpendingViewProps) {
  const [periodId, setPeriodId] = useState<PeriodId>('this-month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [category, setCategory] = useState<SpendingCategory | 'all'>('all');
  const [discovery, setDiscovery] = useState(defaultDiscovery);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const ids = useId();

  let validation: string | null = null;
  if (periodId === 'custom') {
    try {
      resolvePeriod({ id: 'custom', from, to }, now);
    } catch (error) {
      if (!(error instanceof SpendingValidationError)) throw error;
      validation = error.message;
    }
  }
  const rangeKey = periodId === 'custom' ? `${from}|${to}` : '';

  useEffect(() => {
    if (validation) return;
    // `active` stops a late response from an earlier selection replacing newer state.
    let active = true;
    setState({ kind: 'loading' });
    adapter
      .fetchSpending(session, { period: { id: periodId, from: from || undefined, to: to || undefined }, category })
      .then(
        (data) => active && setState({ kind: 'ready', data, session }),
        (error: unknown) => {
          const code = (error as { code?: string })?.code;
          if (active) setState({ kind: code === 'unauthenticated' || code === 'access-denied' ? 'denied' : 'error' });
        },
      );
    return () => {
      active = false;
    };
  }, [session, adapter, periodId, rangeKey, category, attempt, validation]);

  const data = state.kind === 'ready' && state.session === session && !validation ? state.data : null;
  const periodText = data ? `${formatDay(data.period.from)} to ${formatDay(data.period.to)}` : '';
  const announcement = validation
    ? ''
    : state.kind === 'loading'
      ? 'Loading your spending…'
      : data
        ? `${data.count} purchases totalling ${eur(data.totalMinor)}.`
        : '';

  return (
    <section className="sp" aria-labelledby="sp-title" aria-busy={state.kind === 'loading' && !validation}>
      <h2 id="sp-title" className="sp__title">Your spending</h2>
      <p className="sp__sr" role="status" aria-live="polite">{announcement}</p>

      <form className="sp__filters" onSubmit={(event) => event.preventDefault()} aria-label="Spending filters">
        <div className="sp__field">
          <label htmlFor={`${ids}-period`}>Period</label>
          <select id={`${ids}-period`} value={periodId} onChange={(e) => setPeriodId(e.target.value as PeriodId)}>
            {periodOptions.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        {periodId === 'custom' && (
          <>
            <div className="sp__field">
              <label htmlFor={`${ids}-from`}>From</label>
              <input
                id={`${ids}-from`}
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                aria-describedby={validation ? `${ids}-error` : undefined}
                aria-invalid={validation ? true : undefined}
              />
            </div>
            <div className="sp__field">
              <label htmlFor={`${ids}-to`}>To</label>
              <input
                id={`${ids}-to`}
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                aria-describedby={validation ? `${ids}-error` : undefined}
                aria-invalid={validation ? true : undefined}
              />
            </div>
          </>
        )}
        <div className="sp__field">
          <label htmlFor={`${ids}-category`}>Category</label>
          <select
            id={`${ids}-category`}
            value={category}
            onChange={(e) => setCategory(e.target.value as SpendingCategory | 'all')}
          >
            <option value="all">All categories</option>
            {spendingCategories.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
      </form>

      {validation && (
        <p id={`${ids}-error`} className="sp__notice sp__notice--error" role="alert">{validation}</p>
      )}
      {!validation && state.kind === 'loading' && <p className="sp__notice" aria-hidden="true">Loading your spending…</p>}
      {!validation && state.kind === 'denied' && (
        <div className="sp__notice sp__notice--error" role="alert">
          <h3>Sign in to see your spending</h3>
          <p>Your session is missing or has expired. Sign in as a demo customer to continue.</p>
          {onSignIn && <button type="button" className="sp__button" onClick={onSignIn}>Sign in as Ray Penber (demo)</button>}
        </div>
      )}
      {!validation && state.kind === 'error' && (
        <div className="sp__notice sp__notice--error" role="alert">
          <h3>We could not load your spending</h3>
          <p>Something went wrong in the simulation. Your data is unchanged.</p>
          <button type="button" className="sp__button" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </div>
      )}

      {data && (
        <div className="sp__summary" aria-label="Spending total">
          <p className="sp__total-label">
            {data.category === 'all' ? 'Total spent' : `Total spent on ${data.category}`} · {data.period.label}
          </p>
          <p className="sp__total" data-testid="spending-total">{eur(data.totalMinor)}</p>
          <p className="sp__range">{periodText} · {data.count} {data.count === 1 ? 'purchase' : 'purchases'}</p>
        </div>
      )}
      {budgetPanel}
      {data && <Results data={data} periodText={periodText} discovery={discovery} onDiscoveryChange={setDiscovery} />}
    </section>
  );
}

function Results({ data, periodText, discovery, onDiscoveryChange }: {
  data: SpendingSummary;
  periodText: string;
  discovery: Discovery;
  onDiscoveryChange: (discovery: Discovery) => void;
}) {
  const { period, category } = data;
  const periodTotal = data.byCategory.reduce((sum, row) => sum + row.amountMinor, 0);
  const maxCategory = Math.max(1, ...data.byCategory.map((row) => row.amountMinor));
  const maxBucket = Math.max(1, ...data.overTime.buckets.map((b) => b.amountMinor));
  const purchases = discoverTransactions(data.purchases, discovery);

  return (
    <>
      {periodTotal === 0 ? (
        <div className="sp__empty" role="status">
          <h3>No purchases in this period</h3>
          <p>There is no spending between {periodText}. Try a longer period or another range.</p>
        </div>
      ) : (
        <div className="sp__charts">
          <section className="sp__card" aria-labelledby="sp-cat-title">
            <h3 id="sp-cat-title">Spending by category</h3>
            <p className="sp__hint">All categories for {period.label.toLowerCase()}
              {category !== 'all' && <>; <strong>{category}</strong> is selected</>}.</p>
            <table className="sp__table" data-testid="category-chart">
              <caption className="sp__sr">Spending by category, amount and share of the period total</caption>
              <thead className="sp__sr"><tr><th scope="col">Category</th><th scope="col">Amount</th><th scope="col">Share</th></tr></thead>
              <tbody>
                {data.byCategory.map((row) => (
                  <tr key={row.category} className={category === row.category ? 'is-selected' : undefined} aria-current={category === row.category ? 'true' : undefined}>
                    <th scope="row">
                      {row.category}
                      {category === row.category && <span className="sp__tag"> (selected)</span>}
                      <span className="sp__bar" aria-hidden="true"><span style={{ width: `${(row.amountMinor / maxCategory) * 100}%` }} /></span>
                    </th>
                    <td className="sp__amount">{eur(row.amountMinor)}</td>
                    <td className="sp__share">{row.sharePercent.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="sp__card" aria-labelledby="sp-time-title">
            <h3 id="sp-time-title">Spending over time</h3>
            <p className="sp__hint">
              {data.overTime.granularity === 'day' ? 'Per day' : 'Per month'}
              {category !== 'all' && <> · {category} only</>}
            </p>
            <div className="sp__columns" aria-hidden="true">
              {data.overTime.buckets.map((bucket) => (
                <span key={bucket.key} className="sp__column" title={`${bucket.label}: ${eur(bucket.amountMinor)}`}>
                  <span style={{ height: `${(bucket.amountMinor / maxBucket) * 100}%` }} />
                </span>
              ))}
            </div>
            <p className="sp__axis" aria-hidden="true">
              <span>{data.overTime.buckets[0]?.label}</span>
              <span>Peak {eur(Math.max(...data.overTime.buckets.map((b) => b.amountMinor)))}</span>
              <span>{data.overTime.buckets[data.overTime.buckets.length - 1]?.label}</span>
            </p>
            <table className="sp__sr" data-testid="time-chart">
              <caption>Spending over time, amount per {data.overTime.granularity}</caption>
              <thead><tr><th scope="col">{data.overTime.granularity === 'day' ? 'Day' : 'Month'}</th><th scope="col">Amount</th></tr></thead>
              <tbody>
                {data.overTime.buckets.map((bucket) => (
                  <tr key={bucket.key}><th scope="row">{bucket.label}</th><td>{eur(bucket.amountMinor)}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      <section className="sp__card" aria-labelledby="sp-list-title">
        <h3 id="sp-list-title">Purchases</h3>
        <DiscoveryControls
          label="Purchase discovery"
          discovery={discovery}
          onChange={onDiscoveryChange}
          className="sp__filters sp__discovery"
          fieldClassName="sp__field"
          buttonClassName="sp__button"
        />
        {data.count === 0 ? (
          <p className="sp__empty-inline" role="status">
            {periodTotal === 0
              ? 'No purchases to list for this period.'
              : `No ${category} purchases in this period. Choose All categories to see everything.`}
          </p>
        ) : purchases.length === 0 ? (
          <p className="sp__empty-inline" role="status">No purchases match your search.</p>
        ) : (
          <ul className="sp__list">
            {purchases.map((purchase) => (
              <li key={purchase.id} className="sp__item">
                <time dateTime={purchase.date.slice(0, 10)} className="sp__date">{formatDay(purchase.date)}</time>
                <span className="sp__desc">
                  {purchase.description}
                  {purchase.status === 'pending' && <span className="sp__pending"> Pending</span>}
                </span>
                <span className="sp__cat">{purchase.category}</span>
                <span className="sp__amount">{eur(purchase.amountMinor)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
