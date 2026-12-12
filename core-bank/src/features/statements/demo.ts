import { mountStatementPage } from './index.ts';
import { seedStatementDemoRows } from './demo-fixtures.ts';
import { getStore, resetStore } from '../../mocks/repository/index.ts';
import { issueStatementSession } from '../../mocks/statements/index.ts';

resetStore();
const store = getStore();
const query = new URLSearchParams(window.location.search);
const session = query.get('access') === 'denied'
  ? undefined
  : issueStatementSession(store, {
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: query.get('access') === 'expired'
      ? '2026-02-28T23:59:59.999Z'
      : '2099-01-01T00:00:00.000Z',
  });
seedStatementDemoRows(store, query.has('long-description'));
window.addEventListener('statement-demo-reset', () => resetStore(), { once: true });

void mountStatementPage(document.querySelector<HTMLElement>('#app')!, {
  session,
  initialMonth: query.get('month') ?? '2026-02',
});
