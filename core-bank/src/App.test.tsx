import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import App from './App';

describe('portal shell', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('keeps the Simulation label visible and clearly identifies the demo', () => {
    render(<App />);

    expect(screen.getByRole('status')).toHaveTextContent('Simulation');
    expect(screen.getByRole('status')).toHaveTextContent('No real accounts or transactions');
  });

  it('supports keyboard navigation and marks unfinished destinations as placeholders', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.tab();
    expect(screen.getByRole('link', { name: /core bank/i })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveFocus();
    await user.tab();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('heading', { name: 'Accounts is a placeholder' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Accounts' })).toHaveAttribute('aria-current', 'page');
  });

  it('renders an accessible primary navigation with all preview destinations', () => {
    render(<App />);

    const navigation = screen.getByRole('navigation', { name: 'Primary navigation' });
    expect(within(navigation).getAllByRole('link')).toHaveLength(11);
    expect(within(navigation).getByRole('link', { name: 'Spending' })).toHaveAttribute('href', '#spending');
    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it('opens the section in a valid deep link and falls back for unknown hashes', () => {
    window.history.replaceState(null, '', '/#accounts');
    const { unmount } = render(<App />);

    expect(screen.getByRole('heading', { name: 'Accounts is a placeholder' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Accounts' })).toHaveAttribute('aria-current', 'page');

    unmount();
    window.history.replaceState(null, '', '/#unknown');
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Good morning, Ray' })).toBeVisible();
  });
});

describe('spending destination', () => {
  it('opens the spending view from the primary navigation and marks it current', async () => {
    window.history.replaceState(null, '', '/');
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('link', { name: 'Spending' }));
    expect(screen.getByRole('link', { name: 'Spending' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByTestId('spending-total')).toBeVisible();
  });
});
