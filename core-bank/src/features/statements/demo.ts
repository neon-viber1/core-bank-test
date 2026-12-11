import { mountStatementPage } from './index.ts';
import { seedStatementDemoRows } from './demo-fixtures.ts';
import { getStore, resetStore, type DemoSession } from '../../mocks/repository/index.ts';

resetStore();
const store = getStore();
const query = new URLSearchParams(window.location.search);
const session: DemoSession = {
  customerId: 'customer-ray-01',
  role: 'customer',
  expiresAt: query.get('access') === 'expired'
    ? '2026-02-28T23:59:59.999Z'
    : '2099-01-01T00:00:00.000Z',
};

if (query.get('access') !== 'denied') store.sessions.push(session);
seedStatementDemoRows(store, query.has('long-description'));
window.addEventListener('statement-demo-reset', () => resetStore(), { once: true });

void mountStatementPage(document.querySelector<HTMLElement>('#app')!, {
  session,
  initialMonth: query.get('month') ?? '2026-02',
});
