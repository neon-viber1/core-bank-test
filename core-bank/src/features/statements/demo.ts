import { mountStatementPage } from './index.ts';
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

for (const [id, amount, description, createdAt] of [
  ['ledger-feb-credit', 12_345, 'Monthly salary', '2026-02-01T00:00:00.000Z'],
  ['ledger-feb-debit', -2_500, 'Card purchase', '2026-02-14T10:30:00.000Z'],
  ['ledger-feb-interest', 5, 'Savings interest', '2026-02-28T23:59:59.999Z'],
] as const) {
  store.ledgerEntries.push({
    id,
    postingGroupId: `posting-${id}`,
    accountId: 'acct-checking-01',
    amount: { minor: amount, currency: 'EUR' },
    status: 'posted',
    description,
    createdAt,
  });
}

void mountStatementPage(document.querySelector<HTMLElement>('#app')!, {
  session,
  initialMonth: query.get('month') ?? '2026-02',
});
