import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createAccountOverviewAdapter, type AccountOverviewAdapter } from '../../mocks/accounts/adapter.ts';
import type { DemoSession } from '../../mocks/repository/index.ts';
import { AccountOverview } from './AccountOverview.tsx';

const future = new Date(Date.now() + 3600_000).toISOString();
const ray: DemoSession = { customerId: 'customer-ray-01', role: 'customer', expiresAt: future };
const mara: DemoSession = { customerId: 'customer-mara-02', role: 'customer', expiresAt: future };

describe('AccountOverview', () => {
  it('shows loading then masked accounts with distinct current and available balances', async () => {
    render(<AccountOverview session={ray} adapter={createAccountOverviewAdapter()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your accounts');
    const cards = within(await screen.findByRole('list', { name: 'Accounts' })).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    const [checking, savings] = cards as [HTMLElement, HTMLElement];
    expect(checking).toHaveTextContent('Everyday checking');
    expect(checking).toHaveTextContent('•••• 0042');
    expect(within(checking).getByText('Current balance').parentElement).toHaveTextContent('€100.00');
    expect(within(checking).getByText('Available balance').parentElement).toHaveTextContent('€75.00');
    expect(within(savings).getByText('Current balance').parentElement).toHaveTextContent('€200.00');
    expect(within(savings).getByText('Available balance').parentElement).toHaveTextContent('€200.00');
    expect(screen.getByRole('status')).toHaveTextContent('Your accounts have loaded.');
  });

  it('lists recent activity with textual status', async () => {
    render(<AccountOverview session={ray} adapter={createAccountOverviewAdapter()} />);
    const list = await screen.findByRole('list', { name: 'Everyday checking activity' });
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Metro transit');
    expect(items[0]).toHaveTextContent('Pending');
    expect(items[0]).toHaveTextContent('− €25.00');
    expect(items[2]).toHaveTextContent('Posted');
  });

  it("renders only the signed-in customer's accounts", async () => {
    render(<AccountOverview session={mara} adapter={createAccountOverviewAdapter()} />);
    await screen.findByRole('list', { name: 'Accounts' });
    expect(screen.queryByText('•••• 0042')).toBeNull();
    expect(screen.getByText('•••• 0017')).toBeInTheDocument();
    expect(screen.queryByText('Savings')).toBeNull();
  });

  it('shows empty accounts and empty activity states', async () => {
    const a = createAccountOverviewAdapter();
    a.setScenario('empty-accounts');
    const { unmount } = render(<AccountOverview session={ray} adapter={a} />);
    expect(await screen.findByText('You have no accounts yet.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('No accounts to show.');
    unmount();
    a.setScenario('empty-activity');
    render(<AccountOverview session={ray} adapter={a} />);
    expect((await screen.findAllByText('No recent activity for this account.')).length).toBe(2);
    expect(screen.getByText('€75.00')).toBeInTheDocument();
  });

  it('announces an error and recovers through keyboard-activated retry', async () => {
    const a = createAccountOverviewAdapter();
    a.failNext();
    const user = userEvent.setup();
    render(<AccountOverview session={ray} adapter={a} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your accounts');
    await user.tab();
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(retry).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { level: 1, name: 'Your accounts' })).toHaveFocus();
    expect(await screen.findByRole('list', { name: 'Accounts' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Your accounts' })).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['expired session', { ...ray, expiresAt: '2000-01-01T00:00:00.000Z' }],
    ['operations role', { ...ray, role: 'operations' as const }],
    ['no session', null],
  ])('shows an accessible access-denied state for %s', async (_n, session) => {
    render(<AccountOverview session={session} adapter={createAccountOverviewAdapter()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Access denied');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByText('•••• 0042')).toBeNull();
  });

  it('never shows a stale response after the session changes', async () => {
    const resolvers: Array<() => void> = [];
    const inner = createAccountOverviewAdapter();
    const adapter: AccountOverviewAdapter = {
      ...inner,
      fetchOverview: (s) => new Promise((resolve, reject) => {
        resolvers.push(() => inner.fetchOverview(s).then(resolve, reject));
      }),
    };
    const { rerender } = render(<AccountOverview session={ray} adapter={adapter} />);
    rerender(<AccountOverview session={mara} adapter={adapter} />);
    expect(resolvers).toHaveLength(2);
    await act(async () => { resolvers[1]!(); });
    await screen.findByText('•••• 0017');
    await act(async () => { resolvers[0]!(); await Promise.resolve(); });
    await waitFor(() => expect(screen.getByText('•••• 0017')).toBeInTheDocument());
    expect(screen.queryByText('•••• 0042')).toBeNull();
  });

  it('clears previous data when the session becomes invalid', async () => {
    const adapter = createAccountOverviewAdapter();
    const { rerender } = render(<AccountOverview session={ray} adapter={adapter} />);
    await screen.findByText('•••• 0042');
    rerender(<AccountOverview session={null} adapter={adapter} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Access denied');
    expect(screen.queryByText('•••• 0042')).toBeNull();
  });
});
