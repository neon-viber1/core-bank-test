import { beforeEach, describe, expect, it } from 'vitest';
import { signInOperationsUser } from '../audit/session-authority.ts';
import { createRepository, type DemoSession } from '../repository/index.ts';
import { createDemoSimulation } from '../simulation/index.ts';
import { createSavingsGoalsAdapter, type NewGoalInput } from './index.ts';

const valid: NewGoalInput = { name: '  Rainy day  ', target: '100.50', targetDate: '2026-03-01' };

function setup() {
  const repository = createRepository();
  const adapter = createSavingsGoalsAdapter({ repository });
  const ray = repository.authenticate('customer-ray-01', '246810');
  const mara = repository.authenticate('customer-mara-02', '135790');
  return { repository, adapter, ray, mara };
}

const names = async (adapter: ReturnType<typeof setup>['adapter'], session: DemoSession) =>
  (await adapter.listGoals(session)).goals.map((goal) => goal.name);

describe('savings goals adapter', () => {
  beforeEach(() => sessionStorage.clear());

  it('seeds Ray only and derives progress', async () => {
    const { adapter, ray, mara } = setup();
    const { goals, today } = await adapter.listGoals(ray);
    expect(today).toBe('2026-01-15');
    expect(goals[0]).toMatchObject({ name: 'Summer holiday', remainingMinor: 105_000, percent: 30, dateStatus: 'upcoming' });
    expect(goals[1]).toMatchObject({ name: 'Winter bike', dateStatus: 'passed', isReached: false });
    expect(await names(adapter, mara)).toEqual([]);
  });

  it('creates a trimmed goal and records saved amounts without touching money', async () => {
    const { repository, adapter, mara } = setup();
    const before = structuredClone(repository.getStore());
    const goal = await adapter.createGoal(mara, valid, 'a');
    expect(goal).toMatchObject({ name: 'Rainy day', targetMinor: 10_050, savedMinor: 0, percent: 0 });
    await adapter.recordSaved(mara, goal.id, '100.49', 'b');
    expect((await adapter.listGoals(mara)).goals[0]).toMatchObject({ percent: 99, remainingMinor: 1, isReached: false });
    expect(await adapter.recordSaved(mara, goal.id, '5', 'c')).toMatchObject({ percent: 104, remainingMinor: 0, isReached: true });
    expect(repository.getStore().accounts).toEqual(before.accounts);
    expect(repository.getStore().ledgerEntries).toEqual(before.ledgerEntries);
  });

  it('applies a repeated submission once', async () => {
    const { adapter, mara } = setup();
    const [first] = await Promise.all([adapter.createGoal(mara, valid, 'a'), adapter.createGoal(mara, valid, 'a')]);
    await Promise.all([adapter.recordSaved(mara, first.id, '10', 'b'), adapter.recordSaved(mara, first.id, '10', 'b')]);
    expect((await adapter.listGoals(mara)).goals).toMatchObject([{ savedMinor: 1_000 }]);
  });

  it.each([
    [{ name: '   ' }, 'name'],
    [{ name: 'x'.repeat(61) }, 'name'],
    [{ target: '0' }, 'target'],
    [{ target: '-5' }, 'target'],
    [{ target: '1,000' }, 'target'],
    [{ target: '90071992547409.92' }, 'target'],
    [{ targetDate: '' }, 'targetDate'],
    [{ targetDate: '2026-02-30' }, 'targetDate'],
    [{ targetDate: '2026-01-15' }, 'targetDate'],
    [{ targetDate: '2025-01-01' }, 'targetDate'],
  ] as const)('rejects %j', async (change, field) => {
    const { adapter, mara } = setup();
    await expect(adapter.createGoal(mara, { ...valid, ...change }, 'a')).rejects.toMatchObject({
      errors: { [field]: expect.any(String) },
    });
    expect(await names(adapter, mara)).toEqual([]);
  });

  it('accepts tomorrow and rejects bad or overflowing saved amounts', async () => {
    const { adapter, mara } = setup();
    const goal = await adapter.createGoal(mara, { ...valid, targetDate: '2026-01-16' }, 'a');
    for (const amount of ['', '0', 'ten', '1.234']) {
      await expect(adapter.recordSaved(mara, goal.id, amount, 'b')).rejects.toMatchObject({ errors: { amount: expect.any(String) } });
    }
    await adapter.recordSaved(mara, goal.id, '90071992547409.91', 'c');
    await expect(adapter.recordSaved(mara, goal.id, '0.01', 'd')).rejects.toMatchObject({
      errors: { amount: expect.stringContaining('too large') },
    });
  });

  it('keeps customers apart', async () => {
    const { adapter, ray, mara } = setup();
    await adapter.createGoal(mara, valid, 'a');
    expect(await names(adapter, ray)).not.toContain('Rainy day');
    await expect(adapter.recordSaved(mara, 'goal-ray-holiday', '1', 'b')).rejects.toMatchObject({
      errors: { form: expect.any(String) },
    });
    expect((await adapter.listGoals(ray)).goals[0]?.savedMinor).toBe(45_000);
  });

  it('denies signed-out, expired and operations sessions for reads and writes', async () => {
    const { repository, adapter, ray, mara } = setup();
    const operations = signInOperationsUser('user-operations-01', '246810', { now: () => Date.parse(repository.getNow()) })!;
    repository.revokeSession(mara);
    const denied = async (session: DemoSession | null, code: string) => {
      await expect(adapter.listGoals(session)).rejects.toMatchObject({ code });
      await expect(adapter.createGoal(session, valid, 'a')).rejects.toMatchObject({ code });
      await expect(adapter.recordSaved(session, 'goal-ray-holiday', '1', 'b')).rejects.toMatchObject({ code });
    };
    await denied(null, 'unauthenticated');
    await denied(mara, 'unauthenticated');
    await denied(operations, 'access-denied');
    (repository as typeof repository & { advanceTime: (ms: number) => string }).advanceTime(24 * 60 * 60 * 1000);
    await denied(ray, 'unauthenticated');
  });

  it('fails once without changing anything, then succeeds on retry', async () => {
    const { adapter, mara } = setup();
    adapter.failNext();
    await expect(adapter.createGoal(mara, valid, 'a')).rejects.toMatchObject({ code: 'unavailable' });
    expect(await names(adapter, mara)).toEqual([]);
    await adapter.createGoal(mara, valid, 'a');
    expect(await names(adapter, mara)).toEqual(['Rainy day']);
  });

  it('persists across adapters and returns to the seed on reset', async () => {
    const { repository, adapter, ray, mara } = setup();
    await adapter.createGoal(mara, valid, 'a');
    await adapter.recordSaved(ray, 'goal-ray-holiday', '1', 'b');
    expect(await names(createSavingsGoalsAdapter({ repository }), mara)).toEqual(['Rainy day']);
    repository.reset();
    const rayAgain = repository.authenticate('customer-ray-01', '246810');
    const maraAgain = repository.authenticate('customer-mara-02', '135790');
    expect((await adapter.listGoals(rayAgain)).goals[0]?.savedMinor).toBe(45_000);
    expect(await names(adapter, maraAgain)).toEqual([]);
  });

  it('shows nothing and refuses changes under Empty data, leaving stored goals alone', async () => {
    const { repository, adapter, ray } = setup();
    const simulation = createDemoSimulation({ repository, development: true });
    simulation.selectScenario('empty-data');
    expect(await adapter.listGoals(ray)).toMatchObject({ goals: [], isEmptyScenario: true });
    await expect(adapter.createGoal(ray, valid, 'a')).rejects.toThrow('Empty data');
    await expect(adapter.recordSaved(ray, 'goal-ray-holiday', '1', 'b')).rejects.toThrow('Empty data');
    simulation.selectScenario('normal');
    expect(await names(adapter, ray)).toHaveLength(2);
  });
});
