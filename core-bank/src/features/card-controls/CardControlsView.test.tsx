import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCardControlsAdapter } from '../../mocks/card-controls/index.ts';
import { createRepository, type DemoSession } from '../../mocks/repository/index.ts';
import { getSharedState } from '../../mocks/simulation/state.ts';
import { CardControlsView } from './CardControlsView.tsx';

function setup() {
  const repository = createRepository();
  const adapter = createCardControlsAdapter({ repository });
  const ray = repository.authenticate('customer-ray-01', '246810');
  return { repository, adapter, ray, user: userEvent.setup() };
}

const status = () => screen.getByTestId('card-status');
const online = () => screen.getByTestId('card-online');
const limit = () => screen.getByTestId('card-limit');
const input = () => screen.getByLabelText('New monthly limit (EUR)');
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => sessionStorage.clear());

describe('CardControlsView', () => {
  it('freezes, unfreezes, toggles online purchases and sets, changes and removes a limit', async () => {
    const { adapter, ray, user } = setup();
    render(<CardControlsView session={ray} adapter={adapter} />);

    expect(await screen.findByText('Simulated card •••• 4821')).toBeVisible();
    expect(status()).toHaveTextContent('Active (not frozen)');
    expect(online()).toHaveTextContent('On');
    expect(limit()).toHaveTextContent('No limit');
    expect(screen.getByText('not enforced')).toBeVisible();

    await user.click(button('Freeze card'));
    expect(status()).toHaveTextContent('Frozen');
    await user.click(button('Unfreeze card'));
    expect(status()).toHaveTextContent('Active');
    await user.click(button('Turn online purchases off'));
    expect(online()).toHaveTextContent('Off');

    await user.type(input(), '500{Enter}');
    expect(limit()).toHaveTextContent('€500.00 per month');
    expect(input()).toHaveValue('');
    await user.type(input(), '750.5');
    await user.click(button('Change limit'));
    expect(limit()).toHaveTextContent('€750.50 per month');
    await user.click(button('Remove limit'));
    expect(limit()).toHaveTextContent('No limit');
    expect(input()).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Monthly limit removed.');
  });

  it('rejects invalid limits with a message, focus and no change', async () => {
    const { adapter, ray, user } = setup();
    const write = vi.spyOn(adapter, 'setMonthlyLimit');
    render(<CardControlsView session={ray} adapter={adapter} />);
    await screen.findByText('Simulated card •••• 4821');

    for (const value of ['', 'abc', '0', '-5', '12,50', '1.234', '999999999999999999']) {
      await user.clear(input());
      if (value) await user.type(input(), value);
      await user.click(button('Set limit'));
      expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount above zero');
      expect(input()).toHaveFocus();
      expect(input()).toHaveAttribute('aria-invalid', 'true');
      expect(input()).toHaveValue(value);
    }
    expect(write).not.toHaveBeenCalled();
    expect(limit()).toHaveTextContent('No limit');
  });

  it('does not reverse a double-click or repeat a click while saving', async () => {
    const { adapter, ray, user } = setup();
    const write = vi.spyOn(adapter, 'setFrozen');
    render(<CardControlsView session={ray} adapter={adapter} />);
    await screen.findByText('Simulated card •••• 4821');

    await user.dblClick(button('Freeze card'));
    expect(status()).toHaveTextContent('Frozen');
    expect(write).toHaveBeenCalledTimes(1);

    act(() => {
      button('Unfreeze card').click();
      button('Unfreeze card').click();
    });
    expect(await screen.findByRole('button', { name: 'Freeze card' })).toBeVisible();
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('shows the empty state', async () => {
    const { adapter, ray, repository } = setup();
    getSharedState(repository).scenario = 'empty-data';
    render(<CardControlsView session={ray} adapter={adapter} />);
    expect(await screen.findByRole('heading', { name: 'No card yet' })).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('denies signed-out, expired and operations sessions', async () => {
    const { adapter, ray, repository } = setup();
    const operations: DemoSession = { customerId: 'ops', role: 'operations', expiresAt: '2030-01-01T00:00:00.000Z' };
    repository.advanceTime(24 * 60 * 60 * 1000);
    for (const session of [null, ray, operations]) {
      const view = render(<CardControlsView session={session} adapter={adapter} />);
      expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeVisible();
      expect(screen.queryByTestId('card-status')).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('denies a save when the session expires while the page is open', async () => {
    const { adapter, ray, repository, user } = setup();
    render(<CardControlsView session={ray} adapter={adapter} />);
    await screen.findByText('Simulated card •••• 4821');
    repository.advanceTime(24 * 60 * 60 * 1000);
    await user.click(button('Freeze card'));
    expect(screen.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  });

  it('shows only the signed-in customer’s settings', async () => {
    const { adapter, ray, repository } = setup();
    await adapter.setFrozen(ray, true);
    const mara = repository.authenticate('customer-mara-02', '135790');
    render(<CardControlsView session={mara} adapter={adapter} />);
    expect(await screen.findByText('Simulated card •••• 7305')).toBeVisible();
    expect(status()).toHaveTextContent('Active');
  });

  it('retries a failed load', async () => {
    const { adapter, ray, user } = setup();
    adapter.failNext();
    render(<CardControlsView session={ray} adapter={adapter} />);
    expect(await screen.findByText('We could not load your card controls')).toBeVisible();
    await user.click(button('Try again'));
    expect(await screen.findByText('Simulated card •••• 4821')).toBeVisible();
  });

  it('keeps the typed limit when a save fails and saves it on retry', async () => {
    const { adapter, ray, user } = setup();
    render(<CardControlsView session={ray} adapter={adapter} />);
    await screen.findByText('Simulated card •••• 4821');
    adapter.failNext();
    await user.type(input(), '320{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('We could not save your change');
    expect(input()).toHaveValue('320');
    expect(limit()).toHaveTextContent('No limit');
    await user.click(button('Try again'));
    expect(limit()).toHaveTextContent('€320.00 per month');
    expect(input()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('returns to the starting state on reset', async () => {
    const { adapter, ray, repository, user } = setup();
    const view = render(<CardControlsView session={ray} adapter={adapter} />);
    await screen.findByText('Simulated card •••• 4821');
    await user.click(button('Freeze card'));
    view.unmount();
    repository.reset();
    render(<CardControlsView session={repository.authenticate('customer-ray-01', '246810')} adapter={adapter} />);
    expect(await screen.findByTestId('card-status')).toHaveTextContent('Active');
  });
});
