import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMonthlyStatementAdapter } from '../../mocks/monthly-statement/index.ts';
import { createRepository, type DemoSession } from '../../mocks/repository/index.ts';
import { getSharedState } from '../../mocks/simulation/state.ts';
import { MonthlyStatementView } from './MonthlyStatementView.tsx';

const ray = ['customer-ray-01', '246810'] as const;
const mara = ['customer-mara-02', '135790'] as const;

const move = (repository: ReturnType<typeof createRepository>, minor: number, description: string) =>
  repository.post([
    { accountId: 'acct-checking-01', amount: { minor, currency: 'EUR' } },
    { accountId: 'acct-savings-01', amount: { minor: -minor, currency: 'EUR' } },
  ], { description });

function setup(customer: readonly [string, string] = ray, prepare?: (repository: ReturnType<typeof createRepository>) => void) {
  const repository = createRepository();
  prepare?.(repository);
  const adapter = createMonthlyStatementAdapter({ repository });
  const session = repository.authenticate(...customer);
  return { repository, adapter, session, user: userEvent.setup() };
}

/** Captures the files the page hands to the browser. */
function captureDownloads() {
  const files: { name: string; blob: Blob }[] = [];
  let blob: Blob;
  URL.createObjectURL = vi.fn((value: Blob) => {
    blob = value;
    return 'blob:statement';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    files.push({ name: this.download, blob });
  });
  return files;
}

const readText = (blob: Blob) => new Promise<string>((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.readAsText(blob);
});

/** "€1,234.50", "+ €5.00", "EUR -5.00" and so on as signed minor units. */
const toMinor = (text: string) => (/[-−]/.test(text) ? -1 : 1) * Number(text.replace(/\D/g, ''));

const figure = (id: string) => toMinor(screen.getByTestId(id).textContent!);

afterEach(() => vi.restoreAllMocks());

describe('MonthlyStatementView', () => {
  it('downloads the full current statement even when search and sorting change the table', async () => {
    const files = captureDownloads();
    const { session, adapter, user } = setup(ray, (repository) => {
      move(repository, -4_250, 'Move to savings');
      move(repository, 1_005, 'Move from savings');
    });
    render(<MonthlyStatementView session={session} adapter={adapter} />);

    await screen.findByRole('table');
    expect(screen.getByLabelText('Month')).toHaveValue('2026-01');
    expect(screen.getByLabelText('Account')).toHaveValue('acct-checking-01');
    expect(screen.getByTestId('money-in')).toHaveTextContent('€2,510.05');
    expect(screen.getByTestId('money-out')).toHaveTextContent('€42.50');
    expect(screen.getByTestId('closing-balance')).toHaveTextContent('€2,467.55');
    expect(screen.getByText(/as of today, 15 Jan 2026/)).toBeVisible();

    const screenRows = within(screen.getByRole('table')).getAllByRole('row').slice(1).map((row) => {
      const [date, description, amount] = within(row).getAllByRole('cell');
      return [date!.querySelector('time')!.dateTime, description!.textContent, toMinor(amount!.textContent!)];
    });
    await user.selectOptions(screen.getByLabelText('Sort by'), 'Amount');
    await user.type(screen.getByRole('searchbox', { name: 'Search descriptions' }), 'unmatched');
    expect(screen.getByText('No transactions match your search.')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByText('Statement for January 2026 downloaded.', { selector: '[role="status"]' })).toBeInTheDocument();
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe('statement-acct-checking-01-2026-01.csv');

    const lines = (await readText(files[0]!.blob)).trim().split('\r\n').map((line) => line.slice(1, -1).split('","'));
    expect(lines.slice(3, -4).map(([date, description, amount]) => [date, description, toMinor(amount!)])).toEqual(screenRows);
    expect(Object.fromEntries(lines.slice(-4).map(([label, amount]) => [label, toMinor(amount!)]))).toEqual({
      Credits: figure('money-in'),
      Debits: figure('money-out'),
      Net: figure('money-in') - figure('money-out'),
      'Closing balance': figure('closing-balance'),
    });
  });

  it('combines case-insensitive description search with the account and month selection', async () => {
    const { session, adapter, user } = setup(ray, (repository) => move(repository, -4_250, 'Move to savings'));
    render(<MonthlyStatementView session={session} adapter={adapter} />);

    await user.type(await screen.findByRole('searchbox', { name: 'Search descriptions' }), ' TO SAVINGS ');
    expect(screen.queryByText('Opening balance')).not.toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Move to savings' }).closest('tr')).toHaveTextContent('− €42.50');

    await user.selectOptions(screen.getByLabelText('Account'), 'acct-savings-01');
    expect(await screen.findByRole('heading', { name: 'January 2026 · Savings •••• 0084' })).toBeVisible();
    expect(screen.getByRole('cell', { name: 'Move to savings' }).closest('tr')).toHaveTextContent('+ €42.50');
    await user.selectOptions(screen.getByLabelText('Month'), '2025-12');
    expect(await screen.findByText('No transactions in December 2025.')).toBeVisible();
    expect(screen.queryByText('Move to savings')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Month'), '2026-01');
    expect(await screen.findByText('Move to savings')).toBeVisible();
    expect(screen.queryByText('Opening balance')).not.toBeInTheDocument();
    const sort = screen.getByLabelText('Sort by');
    await user.selectOptions(sort, 'Amount');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByRole('searchbox', { name: 'Search descriptions' })).toHaveFocus();
    expect(sort).toHaveValue('amount');
    expect(screen.getByText('Opening balance')).toBeVisible();
    expect(screen.getByLabelText('Account')).toHaveValue('acct-savings-01');
    expect(screen.getByLabelText('Month')).toHaveValue('2026-01');
  });

  it.each([
    ['Date', ['Opening balance', 'Zulu payment', 'alpha refund']],
    ['Description', ['alpha refund', 'Opening balance', 'Zulu payment']],
    ['Amount', ['Zulu payment', 'alpha refund', 'Opening balance']],
  ] as const)('sorts statement transactions by %s in both directions', async (field, ascending) => {
    const { session, adapter, user } = setup(ray, (repository) => {
      repository.advanceTime(86_400_000);
      move(repository, -4_250, 'Zulu payment');
      repository.advanceTime(86_400_000);
      move(repository, 1_005, 'alpha refund');
    });
    render(<MonthlyStatementView session={session} adapter={adapter} />);

    const sort = await screen.findByLabelText('Sort by');
    const table = screen.getByRole('table');
    const descriptions = () => within(table).getAllByRole('row').slice(1).map((row) =>
      within(row).getAllByRole('cell')[1]!.textContent);

    await user.selectOptions(sort, field);
    expect(descriptions()).toEqual(ascending);
    await user.selectOptions(screen.getByLabelText('Sort direction'), 'Descending');
    expect(descriptions()).toEqual([...ascending].reverse());
    await user.selectOptions(sort, 'Default order');
    expect(descriptions()).toEqual(['Opening balance', 'Zulu payment', 'alpha refund']);
  });

  it('switches account', async () => {
    const { session, adapter, user } = setup();
    render(<MonthlyStatementView session={session} adapter={adapter} />);
    await screen.findByRole('table');
    await user.selectOptions(screen.getByLabelText('Account'), 'acct-savings-01');
    expect(await screen.findByRole('heading', { name: 'January 2026 · Savings •••• 0084' })).toBeVisible();
    expect(screen.getByTestId('closing-balance')).toHaveTextContent('€5,000.00');
  });

  it('shows an empty month with zero totals and no download', async () => {
    const { session, adapter, user } = setup();
    render(<MonthlyStatementView session={session} adapter={adapter} />);
    await screen.findByRole('table');
    await user.selectOptions(screen.getByLabelText('Month'), '2025-12');
    expect(await screen.findByText('No transactions in December 2025.')).toBeVisible();
    for (const id of ['money-in', 'money-out', 'closing-balance']) expect(screen.getByTestId(id)).toHaveTextContent('€0.00');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
  });

  it('separates months at the UTC boundary', async () => {
    const { session, adapter, user } = setup(ray, (repository) => {
      repository.advanceTime(Date.parse('2026-01-31T23:59:59.999Z') - Date.parse(repository.getNow()));
      move(repository, -1_000, 'Late January');
      repository.advanceTime(1);
      move(repository, 300, 'Early February');
    });
    render(<MonthlyStatementView session={session} adapter={adapter} />);
    expect(await screen.findByText('Early February')).toBeVisible();
    expect(screen.getByLabelText('Month')).toHaveValue('2026-02');
    expect(screen.queryByText('Late January')).not.toBeInTheDocument();
    expect(screen.getByTestId('closing-balance')).toHaveTextContent('€2,493.00');
    await user.selectOptions(screen.getByLabelText('Month'), '2026-01');
    expect(await screen.findByText('Late January')).toBeVisible();
    expect(screen.queryByText('Early February')).not.toBeInTheDocument();
    expect(screen.getByTestId('closing-balance')).toHaveTextContent('€2,490.00');
  });

  it('shows Mara only her own single account', async () => {
    const { session, adapter } = setup(mara);
    render(<MonthlyStatementView session={session} adapter={adapter} />);
    expect(await screen.findByRole('heading', { name: 'January 2026 · Checking •••• 0017' })).toBeVisible();
    expect(screen.getByTestId('closing-balance')).toHaveTextContent('€1,755.00');
    expect(screen.queryByLabelText('Account')).not.toBeInTheDocument();
    expect(screen.queryByText(/0042|0084/)).not.toBeInTheDocument();
  });

  it.each([
    ['signed-out', () => null],
    ['expired', (repository: ReturnType<typeof createRepository>) => {
      const session = repository.authenticate(...ray);
      repository.advanceTime(30 * 60 * 1000);
      return session;
    }],
    ['operations', (): DemoSession => ({ customerId: 'user-operations-01', role: 'operations', expiresAt: '2099-01-01T00:00:00.000Z' })],
  ])('denies a %s session', async (_name, makeSession) => {
    const repository = createRepository();
    const adapter = createMonthlyStatementAdapter({ repository });
    render(<MonthlyStatementView session={makeSession(repository)} adapter={adapter} />);
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeVisible();
    expect(screen.queryByTestId('closing-balance')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download CSV' })).not.toBeInTheDocument();
  });

  it.each([
    ['expired', (repository: ReturnType<typeof createRepository>) => repository.advanceTime(30 * 60 * 1000)],
    ['revoked', (repository: ReturnType<typeof createRepository>, session: DemoSession) => repository.revokeSession(session)],
  ] as const)('hides the loaded statement when a download is denied for an %s session', async (_kind, end) => {
    const files = captureDownloads();
    const { repository, session, adapter, user } = setup();
    render(<MonthlyStatementView session={session} adapter={adapter} />);
    await screen.findByRole('table');
    end(repository, session);
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeVisible();
    for (const id of ['money-in', 'money-out', 'closing-balance']) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText(/••••/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download CSV' })).not.toBeInTheDocument();
    expect(files).toHaveLength(0);
  });

  it('recovers from a failed load and a failed download with retry', async () => {
    const files = captureDownloads();
    const { session, adapter, user } = setup();
    adapter.failNext();
    render(<MonthlyStatementView session={session} adapter={adapter} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your statement');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('table');

    adapter.failNext();
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your CSV download');
    expect(files).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Statement for January 2026 downloaded.', { selector: '[role="status"]' })).toBeInTheDocument();
    expect(files).toHaveLength(1);
  });

  it('shows an empty state under the Empty data scenario', async () => {
    const { repository, session, adapter } = setup();
    getSharedState(repository).scenario = 'empty-data';
    render(<MonthlyStatementView session={session} adapter={adapter} />);
    expect(await screen.findByRole('heading', { name: 'No statement data' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Download CSV' })).not.toBeInTheDocument();
  });

  it('drops the old session\'s data when the demo is reset', async () => {
    const { repository, session, adapter } = setup();
    render(<MonthlyStatementView session={session} adapter={adapter} />);
    await screen.findByRole('table');
    act(() => {
      repository.reset();
      for (const listener of getSharedState(repository).listeners) listener();
    });
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeVisible();
    expect(screen.queryByTestId('closing-balance')).not.toBeInTheDocument();
  });
});
