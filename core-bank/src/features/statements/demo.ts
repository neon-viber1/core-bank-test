import { mountStatementPage } from './index.ts';
import { seedStatementDemoRows } from './demo-fixtures.ts';
import { createFreshStore } from '../../mocks/repository/index.ts';
import { createStatementService, issueStatementSession } from '../../mocks/statements/index.ts';

const store = createFreshStore();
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
window.addEventListener('statement-demo-reset', () => { store.sessions.length = 0; }, { once: true });

void mountStatementPage(document.querySelector<HTMLElement>('#app')!, {
  session,
  service: createStatementService(store),
  initialMonth: query.get('month') ?? '2026-02',
});
