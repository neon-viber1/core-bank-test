import { expect, test } from 'vitest';
import { createAccountOverviewAdapter } from './adapter.ts';
import type { DemoSession } from '../repository/index.ts';

const now = Date.parse('2026-01-15T10:30:00.000Z');
const session = (customerId: string, role: DemoSession['role'], expiresAt: string): DemoSession => ({ customerId, role, expiresAt });

test('account overview enforces the shared session contract at the adapter boundary', async () => {
  const adapter = createAccountOverviewAdapter({ now: () => now });
  const own = await adapter.fetchOverview(session('customer-ray-01', 'customer', '2026-01-15T11:00:00.000Z'));
  expect(own.accounts.map(({ id }) => id)).toEqual(['acct-checking-01', 'acct-savings-01']);

  for (const denied of [
    null,
    session('customer-ray-01', 'customer', '2026-01-15T10:00:00.000Z'),
    session('user-operations-01', 'operations', '2026-01-15T11:00:00.000Z'),
    { customerId: 'customer-ray-01', role: 'customer', expiresAt: 'not-a-date' } as DemoSession,
  ]) {
    await expect(adapter.fetchOverview(denied)).rejects.toMatchObject({ code: 'access-denied' });
  }
});
