import { useCallback } from 'react';
import type { DemoSession } from '../../mocks/repository/index.ts';
import type { Subscription, SubscriptionsAdapter } from '../../mocks/subscriptions/index.ts';
import { formatMoney } from '../account-overview/format.ts';
import { RequestNotice } from '../demo-pages/RequestNotice.tsx';
import { useDemoRequest } from '../demo-pages/useDemoRequest.ts';
import './subscriptions.css';

const eur = (minor: number) => formatMoney({ minor, currency: 'EUR' });
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const formatDay = (day: string) => dateFormat.format(new Date(`${day}T00:00:00Z`));

export function SubscriptionsView({ session, adapter }: { session: DemoSession | null; adapter: SubscriptionsAdapter }) {
  const load = useCallback(() => adapter.fetchSubscriptions(session), [adapter, session]);
  const { state, reload } = useDemoRequest(load, adapter.repository);

  return (
    <section className="subs" aria-labelledby="subs-title" aria-busy={state.kind === 'loading'}>
      <h2 id="subs-title" className="subs__title">Your subscriptions</h2>
      <p className="subs__intro">
        Found in your transactions: the same amount paid to the same payee about once a month, for at least three months in a row.
      </p>

      {state.kind !== 'ready' ? (
        <RequestNotice kind={state.kind} subject="your subscriptions" onRetry={reload} />
      ) : state.data.subscriptions.length === 0 ? (
        <div className="dp__card" role="status">
          <h3>No subscriptions found</h3>
          <p>None of your transactions form a current monthly payment.</p>
        </div>
      ) : (
        <>
          <div className="dp__card">
            <h3>Monthly total</h3>
            <p className="subs__total" data-testid="subscriptions-total">{eur(state.data.totalMinor)}</p>
            <p role="status">
              {state.data.subscriptions.length === 1
                ? '1 subscription'
                : `${state.data.subscriptions.length} subscriptions`}
            </p>
          </div>
          <ul className="subs__list" aria-label="Subscriptions">
            {state.data.subscriptions.map((item) => <Row key={item.id} item={item} />)}
          </ul>
        </>
      )}
    </section>
  );
}

function Row({ item }: { item: Subscription }) {
  const late = item.daysOverdue > 0;
  return (
    <li className="dp__card subs__item">
      <div>
        <h3>{item.payee}</h3>
        <p>Last paid {formatDay(item.lastPaymentDate)}</p>
      </div>
      <div className="subs__figures">
        <p className="subs__amount">{eur(item.amountMinor)} <span>per month</span></p>
        <p>Next payment: <time dateTime={item.nextPaymentDate}>{formatDay(item.nextPaymentDate)}</time></p>
        {late && (
          <p className="subs__late">
            Past due by {item.daysOverdue} {item.daysOverdue === 1 ? 'day' : 'days'}; not seen yet
          </p>
        )}
      </div>
    </li>
  );
}
