import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.tsx';
import { resetStore } from '../../mocks/repository/index.ts';
import { setSpendingSource, spendingChangedEvent } from './source.ts';

const signIn = () => screen.getByRole('button', { name: /Sign in as Ray Penber/ });

describe('spending view', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/#spending');
  });
  afterEach(() => {
    setSpendingSource();
    resetStore();
  });

  it('shows nothing until a customer signs in and hides it again after signing out', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByRole('list', { name: 'Purchases' })).not.toBeInTheDocument();

    await user.click(signIn());
    expect(await screen.findByRole('list', { name: 'Purchases' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Period' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.queryByRole('list', { name: 'Purchases' })).not.toBeInTheDocument();
    expect(signIn()).toHaveFocus();
  });

  it('shows an error with a retry when loading fails', async () => {
    const user = userEvent.setup();
    const source = vi.fn().mockRejectedValueOnce(new Error('unavailable')).mockResolvedValue([]);
    setSpendingSource(source);
    render(<App />);
    await user.click(signIn());

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your spending');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/No purchases in this period/)).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(source).toHaveBeenCalledTimes(2);
  });

  it('returns to sign-in when the session is no longer valid', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Sign in as Mara Venn/ }));
    expect(await screen.findByRole('list', { name: 'Purchases' })).toBeVisible();

    await act(async () => {
      resetStore();
      window.dispatchEvent(new Event(spendingChangedEvent));
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('Your session has ended');
    expect(screen.queryByRole('list', { name: 'Purchases' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByText('Ray Penber')).toBeVisible();
  });
});
