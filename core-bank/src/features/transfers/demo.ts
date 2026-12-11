import { getStore, type DemoSession } from '../../mocks/repository/index.ts';
import { mountTransferJourney } from './transfer-page.ts';

const store = getStore();
const requestedCustomer = new URLSearchParams(window.location.search).get('customer');
const customerId = store.customers.some((customer) => customer.id === requestedCustomer)
  ? requestedCustomer!
  : store.customers[0]!.id;
const session: DemoSession = {
  customerId,
  role: 'customer',
  expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
};
store.sessions.push(session);

const container = document.querySelector<HTMLElement>('#transfer-journey');
if (container) mountTransferJourney(container, { session, store });
