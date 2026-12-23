import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getRepository, type DemoSession } from '../../mocks/repository/index.ts';
import type { SpendingRecord } from '../../mocks/spending/records.ts';
import { formatMoney } from '../account-overview/format.ts';
import { categories } from './categorize.ts';
import {
  buildReport,
  earliestDate,
  formatDay,
  latestDate,
  periods,
  resolvePeriod,
  toPurchases,
  type CategoryFilter,
  type DateRange,
  type PeriodId,
  type SpendingReport,
} from './report.ts';
import { readSpending, spendingChangedEvent, type SpendingSource } from './source.ts';
import './spending.css';

const demoSignIns = [
  { customerId: 'customer-ray-01', name: 'Ray Penber', code: '246810' },
  { customerId: 'customer-mara-02', name: 'Mara Venn', code: '135790' },
];

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; records: SpendingRecord[] };

export type SpendingViewProps = {
  session: DemoSession | null;
  onSessionChange: (session: DemoSession | null) => void;
  source?: SpendingSource;
};

const euro = (minor: number) => formatMoney({ minor, currency: 'EUR' });

export function SpendingView({ session, onSessionChange, source = readSpending }: SpendingViewProps) {
  const [ended, setEnded] = useState(false);
  // Set when the customer signs in or out here, so focus follows the replaced controls.
  const moveFocus = useRef(false);

  if (!session) {
    return (
      <section className="spending-card" aria-labelledby="spending-sign-in">
        <h2 id="spending-sign-in">Sign in to see your spending</h2>
        {ended && <p role="alert">Your session has ended. Sign in again to continue.</p>}
        <p>Choose a simulated customer. The one-time demo code shown is used for you.</p>
        <div className="spending-actions">
          {demoSignIns.map(({ customerId, name, code }, index) => (
            <button
              key={customerId}
              type="button"
              className="spending-button"
              ref={(button) => {
                if (index === 0 && button && moveFocus.current) {
                  moveFocus.current = false;
                  button.focus();
                }
              }}
              onClick={() => {
                moveFocus.current = true;
                setEnded(false);
                onSessionChange(getRepository().authenticate(customerId, code));
              }}
            >
              Sign in as {name} (demo code {code})
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <SignedInSpending
      // A different session starts from fresh state, never from another customer's data.
      key={`${session.customerId}:${session.expiresAt}`}
      session={session}
      source={source}
      moveFocus={moveFocus}
      onSignOut={() => {
        moveFocus.current = true;
        getRepository().revokeSession(session);
        onSessionChange(null);
      }}
      onDenied={() => {
        setEnded(true);
        onSessionChange(null);
      }}
    />
  );
}

function SignedInSpending({ session, source, moveFocus, onSignOut, onDenied }: {
  session: DemoSession;
  source: SpendingSource;
  moveFocus: { current: boolean };
  onSignOut: () => void;
  onDenied: () => void;
}) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [period, setPeriod] = useState<PeriodId>('this-month');
  const [custom, setCustom] = useState<DateRange>({ from: '', to: '' });
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const periodRef = useRef<HTMLSelectElement>(null);
  const failed = state.kind === 'error';

  useEffect(() => {
    if (moveFocus.current) {
      moveFocus.current = false;
      periodRef.current?.focus();
    }
  }, [moveFocus]);

  useEffect(() => {
    // `active` stops a late response from an earlier request replacing newer state.
    let active = true;
    setState({ kind: 'loading' });
    source(session).then(
      (records) => active && setState({ kind: 'ready', records }),
      (error: unknown) => {
        if (!active) return;
        const name = error instanceof Error ? error.name : '';
        if (name === 'SpendingAccessError' || name === 'DemoAuthorizationError') onDenied();
        else setState({ kind: 'error' });
      },
    );
    return () => {
      active = false;
    };
    // onDenied is recreated on every render and must not restart the request.
  }, [session, source, attempt]);

  useEffect(() => {
    // A failed load waits for the customer to retry.
    if (failed) return;
    const reload = () => setAttempt((count) => count + 1);
    window.addEventListener(spendingChangedEvent, reload);
    return () => window.removeEventListener(spendingChangedEvent, reload);
  }, [failed]);

  const resolved = resolvePeriod(period, getRepository().getNow(), custom);
  const name = demoSignIns.find(({ customerId }) => customerId === session.customerId)?.name;

  return (
    <div className="spending">
      <div className="spending-session">
        <p>Signed in as <strong>{name}</strong>. Purchases from all your accounts.</p>
        <button type="button" className="spending-button spending-button-secondary" onClick={onSignOut}>
          Sign out
        </button>
      </div>

      <div className="spending-card spending-filters">
        <label>
          Period
          <select ref={periodRef} value={period} onChange={(event) => setPeriod(event.target.value as PeriodId)}>
            {periods.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label>
          Category
          <select value={filter} onChange={(event) => setFilter(event.target.value as CategoryFilter)}>
            <option value="all">All categories</option>
            {categories.map((category) => <option key={category} value={category}>{category}</option>)}
          </select>
        </label>
        {period === 'custom' && (['from', 'to'] as const).map((edge) => (
          <label key={edge}>
            {edge === 'from' ? 'From' : 'To'}
            <input
              type="date"
              min={earliestDate}
              max={latestDate}
              value={custom[edge]}
              aria-invalid={resolved.error ? true : undefined}
              aria-describedby={resolved.error ? 'spending-range-error' : undefined}
              onChange={(event) => {
                const { value } = event.target;
                setCustom((current) => ({ ...current, [edge]: value }));
              }}
            />
          </label>
        ))}
      </div>

      {resolved.error !== undefined ? (
        <p id="spending-range-error" className="spending-card spending-problem" role="alert">{resolved.error}</p>
      ) : state.kind === 'loading' ? (
        <p className="spending-card" aria-live="polite">Loading your spending…</p>
      ) : state.kind === 'error' ? (
        <div className="spending-card spending-problem" role="alert">
          <h2>We could not load your spending</h2>
          <p>Something went wrong in the simulation. Your data is unchanged.</p>
          <button
            type="button"
            className="spending-button"
            onClick={() => {
              // The button unmounts while retrying; keep keyboard users in place.
              periodRef.current?.focus();
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : (
        <Report
          report={buildReport(toPurchases(state.records), resolved.range, filter)}
          range={resolved.range}
          filter={filter}
        />
      )}
    </div>
  );
}

function Report({ report, range, filter }: { report: SpendingReport; range: DateRange; filter: CategoryFilter }) {
  const { purchases, total, periodTotal, byCategory, overTime } = report;
  const filterLabel = filter === 'all' ? 'All categories' : filter;
  const summary = (
    <div className="spending-card spending-summary" aria-live="polite" aria-atomic="true">
      <h2>Total spending</h2>
      <p className="spending-total">{euro(total)}</p>
      <p>
        {filterLabel} · {formatDay(range.from)} – {formatDay(range.to)} · {purchases.length}{' '}
        {purchases.length === 1 ? 'purchase' : 'purchases'}
      </p>
    </div>
  );

  if (periodTotal === 0) {
    return (
      <>
        {summary}
        <p className="spending-card">No purchases in this period. Choose a different period to see your spending.</p>
      </>
    );
  }

  const noneInCategory = `No ${filterLabel} purchases in this period. Choose another category or period.`;
  const largestBucket = Math.max(...overTime.map(({ minor }) => minor));
  const largestCategory = Math.max(...byCategory.map(({ minor }) => minor));

  return (
    <>
      {summary}
      <div className="spending-charts">
        <Chart id="spending-by-category" title="Spending by category" note="All categories in the period">
          {byCategory.map(({ category, minor, share }) => (
            <Bar
              key={category}
              label={category}
              value={`${euro(minor)} · ${(share * 100).toFixed(1)}%`}
              fraction={minor / largestCategory}
              selected={category === filter}
            />
          ))}
        </Chart>
        <Chart id="spending-over-time" title="Spending over time" note={filterLabel}>
          {total === 0
            ? <li>{noneInCategory}</li>
            : overTime.map(({ from, label, minor }) => (
              <Bar key={from} label={label} value={euro(minor)} fraction={minor / largestBucket} />
            ))}
        </Chart>
      </div>
      <section className="spending-card" aria-labelledby="spending-purchases">
        <h2 id="spending-purchases">Purchases</h2>
        {purchases.length === 0 ? (
          <p>{noneInCategory}</p>
        ) : (
          <ul className="spending-list" aria-labelledby="spending-purchases">
            {purchases.map(({ id, date, description, minor, pending, category }) => (
              <li key={id}>
                <time dateTime={date}>{formatDay(date)}</time>
                <span className="spending-description">
                  {description}
                  {pending && <span className="spending-badge">Pending</span>}
                </span>
                <span className="spending-category">{category}</span>
                <span className="spending-amount">{euro(minor)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Chart({ id, title, note, children }: { id: string; title: string; note: string; children: ReactNode }) {
  return (
    <section className="spending-card" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="spending-note">{note}</p>
      <ul className="spending-bars" aria-labelledby={id}>{children}</ul>
    </section>
  );
}

/** One chart row. The label and value are text; the bar only repeats them visually. */
function Bar({ label, value, fraction, selected = false }: {
  label: string;
  value: string;
  fraction: number;
  selected?: boolean;
}) {
  return (
    <li aria-current={selected ? 'true' : undefined}>
      <span className="spending-bar-label">
        {label}
        {selected && <span className="spending-badge">Selected</span>}
      </span>{' '}
      <span className="spending-bar-value">{value}</span>
      <span className="spending-track" aria-hidden="true">
        {fraction > 0 && <span style={{ width: `${fraction * 100}%` }} />}
      </span>
    </li>
  );
}
