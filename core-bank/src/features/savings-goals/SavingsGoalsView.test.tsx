import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signInOperationsUser } from '../../mocks/audit/session-authority.ts';
import { createRepository, type DemoSession } from '../../mocks/repository/index.ts';
import { createSavingsGoalsAdapter } from '../../mocks/savings-goals/index.ts';
import { createDemoSimulation } from '../../mocks/simulation/index.ts';
import { SavingsGoalsView } from './SavingsGoalsView.tsx';

function setup(customer: [string, string] = ['customer-ray-01', '246810']) {
  const repository = createRepository();
  const adapter = createSavingsGoalsAdapter({ repository });
  const session = repository.authenticate(...customer);
  return { repository, adapter, session, user: userEvent.setup() };
}

const mara: [string, string] = ['customer-mara-02', '135790'];
const nameInput = () => screen.getByLabelText(/Goal name/);
const targetInput = () => screen.getByLabelText('Target amount (EUR)');
const dateInput = () => screen.getByLabelText('Target date');
const goalCard = (name: string) => screen.getByRole('heading', { name }).closest('li')!;

async function fillGoal(user: ReturnType<typeof userEvent.setup>) {
  await user.type(nameInput(), 'Camera');
  await user.type(targetInput(), '200');
  fireEvent.change(dateInput(), { target: { value: '2026-06-30' } });
}

describe('SavingsGoalsView', () => {
  beforeEach(() => sessionStorage.clear());

  it('shows progress and states a passed date in text', async () => {
    const { adapter, session } = setup();
    render(<SavingsGoalsView session={session} adapter={adapter} />);
    await screen.findByRole('heading', { name: 'Summer holiday' });
    const holiday = goalCard('Summer holiday');
    for (const text of ['€450.00', '€1,500.00', '€1,050.00', '30%', '1 Jul 2026']) {
      expect(within(holiday).getByText(text)).toBeVisible();
    }
    expect(goalCard('Winter bike')).toHaveTextContent('Target date has passed.');
  });

  it('starts empty for Mara, creates a goal and records it to completion', async () => {
    const { adapter, session, user } = setup(mara);
    render(<SavingsGoalsView session={session} adapter={adapter} />);
    expect(await screen.findByRole('heading', { name: 'No savings goals yet' })).toBeVisible();
    await fillGoal(user);
    await user.click(screen.getByRole('button', { name: 'Create goal' }));
    expect(await screen.findByRole('heading', { name: 'Camera' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Created the goal Camera.');
    expect(nameInput()).toHaveValue('');
    expect(screen.queryByText('Summer holiday')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Amount saved towards Camera (EUR)'), '200{Enter}');
    expect(await screen.findByText('Goal reached.')).toBeVisible();
    expect(within(goalCard('Camera')).getByText('€0.00')).toBeVisible();
    expect(within(goalCard('Camera')).getByText('100%')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Recorded €200.00 towards Camera.');
  });

  it('validates each field and focuses the first invalid one', async () => {
    const { adapter, session, user } = setup(mara);
    render(<SavingsGoalsView session={session} adapter={adapter} />);
    await screen.findByRole('heading', { name: 'No savings goals yet' });
    const create = screen.getByRole('button', { name: 'Create goal' });

    await user.click(create);
    expect(nameInput()).toHaveFocus();
    expect(nameInput()).toHaveAccessibleDescription('Enter a name for the goal.');
    expect(targetInput()).toHaveAttribute('aria-invalid', 'true');
    expect(dateInput()).toHaveAccessibleDescription('Enter a complete target date.');

    await user.type(nameInput(), 'Camera');
    await user.type(targetInput(), '-1');
    await user.click(create);
    expect(targetInput()).toHaveFocus();
    expect(nameInput()).not.toHaveAttribute('aria-invalid');

    await user.clear(targetInput());
    await user.type(targetInput(), '10');
    fireEvent.change(dateInput(), { target: { value: '2026-01-15' } });
    await user.click(create);
    expect(dateInput()).toHaveFocus();
    expect(dateInput()).toHaveAccessibleDescription('Choose a target date after today.');
    expect((await adapter.listGoals(session)).goals).toEqual([]);
  });

  it('validates the saved amount and keeps focus on it', async () => {
    const { adapter, session, user } = setup();
    render(<SavingsGoalsView session={session} adapter={adapter} />);
    const input = await screen.findByLabelText('Amount saved towards Summer holiday (EUR)');
    await user.click(within(goalCard('Summer holiday')).getByRole('button', { name: 'Record amount' }));
    expect(input).toHaveFocus();
    expect(input).toHaveAccessibleDescription(/Enter an amount above zero/);
  });

  it('does not create duplicates when submitted twice while saving', async () => {
    const repository = createRepository();
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const adapter = createSavingsGoalsAdapter({ repository, wait: () => gate });
    const session = repository.authenticate(...mara);
    const create = vi.spyOn(adapter, 'createGoal');
    const user = userEvent.setup();
    createDemoSimulation({ repository, development: true }).selectScenario('slow-requests');
    render(<SavingsGoalsView session={session} adapter={adapter} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your savings goals');
    await act(async () => release());
    await fillGoal(user);
    await user.dblClick(screen.getByRole('button', { name: 'Create goal' }));
    expect(await screen.findByRole('heading', { name: 'Camera' })).toBeVisible();
    expect(screen.getAllByRole('heading', { name: 'Camera' })).toHaveLength(1);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('confirms only the amount just recorded while the list is still reloading', async () => {
    const repository = createRepository();
    const waiting: (() => void)[] = [];
    const adapter = createSavingsGoalsAdapter({
      repository,
      wait: () => new Promise<void>((resolve) => { waiting.push(resolve); }),
    });
    const session = repository.authenticate('customer-ray-01', '246810');
    const user = userEvent.setup();
    createDemoSimulation({ repository, development: true }).selectScenario('slow-requests');
    render(<SavingsGoalsView session={session} adapter={adapter} />);
    // Requests finish one at a time, oldest first.
    const finishNext = () => act(async () => waiting.shift()!());
    await finishNext();
    const input = screen.getByLabelText('Amount saved towards Summer holiday (EUR)');

    await user.type(input, '50{Enter}');
    await finishNext();
    expect(screen.getByRole('status')).toHaveTextContent('Recorded €50.00 towards Summer holiday.');

    // The reload that follows the first record is still waiting, so the card shows the old total.
    expect(within(goalCard('Summer holiday')).getByText('€450.00')).toBeVisible();
    const save = waiting.length; // The save is the next request made; its list reload follows.
    await user.type(input, '10{Enter}');
    await act(async () => waiting.splice(save, 1)[0]!());
    expect(screen.getByRole('status')).toHaveTextContent('Recorded €10.00 towards Summer holiday.');

    while (waiting.length > 0) await finishNext();
    expect(within(goalCard('Summer holiday')).getByText('€510.00')).toBeVisible();
  });

  it('recovers from a failed load and a failed save', async () => {
    const { adapter, session, user } = setup(mara);
    adapter.failNext();
    render(<SavingsGoalsView session={session} adapter={adapter} />);
    expect(await screen.findByText('We could not load your savings goals')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('heading', { name: 'No savings goals yet' });

    await fillGoal(user);
    adapter.failNext();
    await user.click(screen.getByRole('button', { name: 'Create goal' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was saved');
    expect(nameInput()).toHaveValue('Camera');
    await user.click(screen.getByRole('button', { name: 'Create goal' }));
    expect(await screen.findByRole('heading', { name: 'Camera' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each(['signed-out', 'expired', 'operations'] as const)('denies a %s session', async (kind) => {
    const { repository, adapter, session } = setup();
    let used: DemoSession | null = session;
    if (kind === 'signed-out') used = null;
    if (kind === 'expired') (repository as typeof repository & { advanceTime: (ms: number) => string }).advanceTime(86_400_000);
    if (kind === 'operations') {
      used = signInOperationsUser('user-operations-01', '246810', { now: () => Date.parse(repository.getNow()) })!;
    }
    render(<SavingsGoalsView session={used} adapter={adapter} />);
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeVisible();
    expect(screen.queryByText('Summer holiday')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create goal' })).not.toBeInTheDocument();
  });

  it('denies a write after the session ends', async () => {
    const { repository, adapter, session, user } = setup();
    render(<SavingsGoalsView session={session} adapter={adapter} />);
    const input = await screen.findByLabelText('Amount saved towards Summer holiday (EUR)');
    repository.revokeSession(session);
    await user.type(input, '1{Enter}');
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeVisible();
    expect(screen.queryByText('Summer holiday')).not.toBeInTheDocument();
  });

  it('follows the Empty data scenario and demo reset', async () => {
    const { repository, adapter, session, user } = setup();
    const simulation = createDemoSimulation({ repository, development: true });
    const view = render(<SavingsGoalsView session={session} adapter={adapter} />);
    await user.type(await screen.findByLabelText('Amount saved towards Summer holiday (EUR)'), '50{Enter}');
    expect(await screen.findByText('€500.00')).toBeVisible();

    act(() => simulation.selectScenario('empty-data'));
    expect(await screen.findByRole('heading', { name: 'No savings goals yet' })).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    act(() => simulation.reset());
    view.unmount();
    render(<SavingsGoalsView session={repository.authenticate('customer-ray-01', '246810')} adapter={adapter} />);
    expect(await screen.findByText('€450.00')).toBeVisible();
  });
});
