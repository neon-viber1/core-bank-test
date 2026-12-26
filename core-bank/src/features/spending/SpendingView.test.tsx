import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createRepository } from '../../mocks/repository/index.ts';
import { createSpendingAdapter, type SpendingRecord } from '../../mocks/spending/index.ts';
import { SpendingView } from './SpendingView.tsx';

function setup(records?: SpendingRecord[], customer: [string, string] = ['customer-ray-01', '246810']) {
  const repository = createRepository();
  const adapter = createSpendingAdapter({ repository, records });
  const session = repository.authenticate(...customer);
  return { repository, adapter, session, now: repository.getNow() };
}

const cafe = (over: Partial<SpendingRecord> = {}): SpendingRecord => ({
  id: 'c1', accountId: 'acct-checking-01', date: '2026-01-10T09:00:00Z', description: 'Corner Cafe',
  amount: { minor: -780, currency: 'EUR' }, status: 'posted', kind: 'purchase', ...over,
});

describe('SpendingView', () => {
  it('shows the list, total and both charts as text', async () => {
    const { adapter, session, now } = setup();
    render(<SpendingView session={session} adapter={adapter} now={now} />);

    expect(await screen.findByTestId('spending-total')).toHaveTextContent('€261.59');
    const list = screen.getByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('14 Jan 2026');
    expect(items[0]).toHaveTextContent('City Transit Ticket');
    expect(items[0]).toHaveTextContent('Pending');
    expect(items[1]).toHaveTextContent('13 Jan 2026');
    expect(items[1]).toHaveTextContent('Green Basket Supermarket');
    expect(items[1]).toHaveTextContent('Groceries');
    expect(items[1]).toHaveTextContent('€38.40');
    expect(within(list).getAllByText('Pending').length).toBeGreaterThan(0);

    const chart = screen.getByTestId('category-chart');
    expect(within(chart).getAllByRole('row')).toHaveLength(9); // header + 8 categories
    expect(within(chart).getByText('Groceries').closest('tr')).toHaveTextContent(/€38\.40.*14\.7%/);
    expect(screen.getByTestId('time-chart')).toHaveTextContent('13 Jan');
  });

  it('filters by category, keeps all categories in the category chart and marks the selection', async () => {
    const user = userEvent.setup();
    const { adapter, session, now } = setup();
    render(<SpendingView session={session} adapter={adapter} now={now} />);
    await screen.findByTestId('spending-total');

    await user.selectOptions(screen.getByLabelText('Category'), 'Dining');
    expect(await screen.findByText(/Total spent on Dining/)).toBeVisible();
    expect(screen.getByTestId('spending-total')).toHaveTextContent('€7.80');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    const chart = screen.getByTestId('category-chart');
    expect(within(chart).getAllByRole('row')).toHaveLength(9);
    const selected = within(chart).getByText(/\(selected\)/).closest('tr');
    expect(selected).toHaveTextContent('Dining');
    expect(selected).toHaveAttribute('aria-current', 'true');
  });

  it('changes period', async () => {
    const user = userEvent.setup();
    const { adapter, session, now } = setup();
    render(<SpendingView session={session} adapter={adapter} now={now} />);
    await screen.findByTestId('spending-total');
    await user.selectOptions(screen.getByLabelText('Period'), 'Last month');
    expect(await screen.findByText(/Total spent · Last month/)).toBeVisible();
    expect(screen.getByText(/1 Dec 2025 to 31 Dec 2025/)).toBeVisible();
  });

  it('combines description search with period and category while keeping the spending figures', async () => {
    const user = userEvent.setup();
    const { adapter, session, now } = setup([
      cafe({ description: 'January Cafe' }),
      cafe({ id: 'c2', date: '2025-12-10', description: 'December Cafe' }),
      cafe({ id: 'c3', date: '2025-12-11', description: 'Cafe Grocery' }),
      cafe({ id: 'c4', date: '2025-12-12', description: 'December Bistro' }),
    ]);
    render(<SpendingView session={session} adapter={adapter} now={now} />);

    await user.type(await screen.findByRole('searchbox', { name: 'Search descriptions' }), ' CaFe ');
    await user.selectOptions(screen.getByLabelText('Period'), 'Last month');
    expect(await screen.findByText('Cafe Grocery')).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Category'), 'Dining');
    expect(await screen.findByText(/Total spent on Dining/)).toBeVisible();
    const search = screen.getByRole('searchbox', { name: 'Search descriptions' });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('listitem')).toHaveTextContent('December Cafe');
    const figures = () => ['spending-total', 'category-chart', 'time-chart'].map((id) => screen.getByTestId(id).textContent);
    const selectedFigures = figures();
    expect(selectedFigures[0]).toBe('€15.60');

    await user.clear(search);
    await user.type(search, 'Dining');
    expect(screen.getByText('No purchases match your search.')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(figures()).toEqual(selectedFigures);

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(screen.getByLabelText('Category')).toHaveValue('Dining');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(figures()).toEqual(selectedFigures);
  });

  it.each([
    ['Date', ['Zulu Cafe', 'alpha Cafe', 'Bravo Cafe']],
    ['Description', ['alpha Cafe', 'Bravo Cafe', 'Zulu Cafe']],
    ['Amount', ['Bravo Cafe', 'Zulu Cafe', 'alpha Cafe']],
  ] as const)('sorts purchases by %s in both directions', async (field, ascending) => {
    const user = userEvent.setup();
    const { adapter, session, now } = setup([
      cafe({ date: '2026-01-10', description: 'Zulu Cafe' }),
      cafe({ id: 'c2', date: '2026-01-11', description: 'alpha Cafe', amount: { minor: -1_000, currency: 'EUR' } }),
      cafe({ id: 'c3', date: '2026-01-12', description: 'Bravo Cafe', amount: { minor: -98, currency: 'EUR' } }),
    ]);
    render(<SpendingView session={session} adapter={adapter} now={now} />);
    const sort = await screen.findByLabelText('Sort by');
    const list = screen.getByRole('list');
    const expectOrder = (order: readonly string[]) => {
      within(list).getAllByRole('listitem').forEach((item, index) => {
        expect(item).toHaveTextContent(order[index]!);
      });
    };

    await user.selectOptions(sort, field);
    expectOrder(ascending);
    await user.selectOptions(screen.getByLabelText('Sort direction'), 'Descending');
    expectOrder([...ascending].reverse());
    await user.selectOptions(sort, 'Default order');
    expectOrder(['Bravo Cafe', 'alpha Cafe', 'Zulu Cafe']);
  });

  it('shows a validation message and no totals for an invalid custom range', async () => {
    const user = userEvent.setup();
    const { adapter, session, now } = setup();
    render(<SpendingView session={session} adapter={adapter} now={now} />);
    await screen.findByTestId('spending-total');
    await user.selectOptions(screen.getByLabelText('Period'), 'Custom range');

    expect(screen.getByRole('alert')).toHaveTextContent('Enter both a start date and an end date');
    expect(screen.queryByTestId('spending-total')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('From'), '2026-01-10');
    await user.type(screen.getByLabelText('To'), '2026-01-09');
    expect(screen.getByRole('alert')).toHaveTextContent('end date must be on or after');
    expect(screen.queryByTestId('spending-total')).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('To'));
    await user.type(screen.getByLabelText('To'), '2026-01-12');
    expect(await screen.findByTestId('spending-total')).toHaveTextContent('€7.80');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explains an empty period and an empty category', async () => {
    const user = userEvent.setup();
    const { adapter, session, now } = setup([cafe()]);
    render(<SpendingView session={session} adapter={adapter} now={now} />);
    await screen.findByTestId('spending-total');
    await user.selectOptions(screen.getByLabelText('Category'), 'Health');
    expect(await screen.findByText(/No Health purchases in this period/)).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Period'), 'Last month');
    expect(await screen.findByRole('heading', { name: 'No purchases in this period' })).toBeVisible();
    expect(screen.getByTestId('spending-total')).toHaveTextContent('€0.00');
  });

  it('shows an error and recovers with retry', async () => {
    const user = userEvent.setup();
    const { adapter, session, now } = setup();
    adapter.failNext();
    render(<SpendingView session={session} adapter={adapter} now={now} />);
    expect(await screen.findByText('We could not load your spending')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('spending-total')).toBeVisible();
  });

  it('offers sign-in when the session is missing or not a customer', async () => {
    const { adapter, now } = setup();
    let signedIn = 0;
    render(<SpendingView session={null} adapter={adapter} now={now} onSignIn={() => { signedIn += 1; }} />);
    expect(await screen.findByText('Sign in to see your spending')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: /Sign in as Ray Penber/ }));
    expect(signedIn).toBe(1);
  });

  it('labels pending purchases', async () => {
    const { adapter, session, now } = setup([cafe({ status: 'pending' })]);
    render(<SpendingView session={session} adapter={adapter} now={now} />);
    expect(await screen.findByText('Pending')).toBeVisible();
  });
});
