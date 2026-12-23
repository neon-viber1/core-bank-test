import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createRepository, type DemoSession } from '../../mocks/repository/index.ts';
import { createSubscriptionsAdapter } from '../../mocks/subscriptions/index.ts';
import { SubscriptionsView } from './SubscriptionsView.tsx';

function setup() {
  const repository = createRepository();
  const adapter = createSubscriptionsAdapter({ repository });
  const ray = repository.authenticate('customer-ray-01', '246810');
  return { repository, adapter, ray };
}

describe('SubscriptionsView', () => {
  it('lists payee, amount, next date and the monthly total, with overdue said in text', async () => {
    const { adapter, ray } = setup();
    render(<SubscriptionsView session={ray} adapter={adapter} />);
    expect(await screen.findByTestId('subscriptions-total')).toHaveTextContent('€53.38');
    const rows = within(screen.getByRole('list', { name: 'Subscriptions' })).getAllByRole('listitem');
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent('Daily Herald Digital');
    expect(rows[0]).toHaveTextContent('€8.50');
    expect(rows[0]).toHaveTextContent('Next payment: 10 Jan 2026');
    expect(rows[0]).toHaveTextContent('Past due by 5 days');
    expect(rows[1]).toHaveTextContent('Next payment: 31 Jan 2026');
    expect(rows[1]).not.toHaveTextContent('Past due');
    expect(screen.queryByText(/LensLoop|Car Wash|AudioShelf|Salary|savings|TuneWave/)).not.toBeInTheDocument();
  });

  it('shows Mara only her own subscriptions', async () => {
    const { repository, adapter } = setup();
    render(<SubscriptionsView session={repository.authenticate('customer-mara-02', '135790')} adapter={adapter} />);
    expect(await screen.findByTestId('subscriptions-total')).toHaveTextContent('€60.49');
    expect(screen.getByText('TuneWave Music')).toBeVisible();
    expect(screen.queryByText(/StreamBox|FitHub/)).not.toBeInTheDocument();
  });

  it('denies signed-out, expired and operations sessions', async () => {
    const { repository, adapter, ray } = setup();
    repository.advanceTime(31 * 60 * 1000);
    const operations: DemoSession = { customerId: 'user-operations-01', role: 'operations', expiresAt: '2026-02-01T00:00:00Z' };
    for (const session of [null, ray, operations]) {
      const view = render(<SubscriptionsView session={session} adapter={adapter} />);
      expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeVisible();
      expect(screen.queryByTestId('subscriptions-total')).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('retries after a simulated failure', async () => {
    const { adapter, ray } = setup();
    adapter.failNext();
    render(<SubscriptionsView session={ray} adapter={adapter} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('subscriptions-total')).toHaveTextContent('€53.38');
  });

  it('shows an empty state', async () => {
    const repository = createRepository();
    const adapter = createSubscriptionsAdapter({ repository, records: [] });
    render(<SubscriptionsView session={repository.authenticate('customer-ray-01', '246810')} adapter={adapter} />);
    expect(await screen.findByRole('heading', { name: 'No subscriptions found' })).toBeVisible();
  });
});
