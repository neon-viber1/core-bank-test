import { getRepository, type DemoSession } from '../../mocks/repository/index.ts';
import { subscribeToSimulation } from '../../mocks/demo-pages/gateway.ts';

export const demoCustomers = [
  { id: 'customer-ray-01', name: 'Ray Penber', oneTimeCode: '246810' },
  { id: 'customer-mara-02', name: 'Mara Venn', oneTimeCode: '135790' },
] as const;

export type DemoCustomerId = (typeof demoCustomers)[number]['id'];

const listeners = new Set<() => void>();
let current: DemoSession | null = null;

/** The one session shared by the portal's pages, or null when signed out, expired or reset. */
export function getDemoSession(): DemoSession | null {
  return current && getRepository().isActiveSession(current) ? current : null;
}

export function signInDemoCustomer(customerId: DemoCustomerId): DemoSession {
  const customer = demoCustomers.find(({ id }) => id === customerId)!;
  if (current) getRepository().revokeSession(current);
  current = getRepository().authenticate(customer.id, customer.oneTimeCode);
  for (const listener of listeners) listener();
  return current;
}

export function signOutDemoCustomer(): void {
  if (current) getRepository().revokeSession(current);
  current = null;
  for (const listener of listeners) listener();
}

export function subscribeToDemoSession(listener: () => void): () => void {
  listeners.add(listener);
  const unsubscribe = subscribeToSimulation(getRepository(), listener);
  return () => {
    listeners.delete(listener);
    unsubscribe();
  };
}

export function getDemoCustomerName(session: DemoSession | null): string | null {
  return demoCustomers.find(({ id }) => id === session?.customerId)?.name ?? null;
}
