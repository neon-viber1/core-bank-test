import { beforeEach, describe, expect, it } from 'vitest';
import { createRepository, type DemoSession } from '../repository/index.ts';
import { getSharedState } from '../simulation/state.ts';
import { createCardControlsAdapter, getCardControlsAdapter } from './index.ts';

const start = { maskedNumber: '•••• 4821', frozen: false, onlinePurchases: true, monthlyLimitMinor: null };

function setup() {
  const repository = createRepository();
  const adapter = createCardControlsAdapter({ repository });
  const ray = repository.authenticate('customer-ray-01', '246810');
  return { repository, adapter, ray };
}

beforeEach(() => sessionStorage.clear());

describe('card controls adapter', () => {
  it('starts unfrozen, online on, without a limit and saves each change', async () => {
    const { adapter, ray, repository } = setup();
    const balances = JSON.stringify(repository.getStore().accounts);
    expect(await adapter.getCardControls(ray)).toEqual(start);

    await adapter.setFrozen(ray, true);
    await adapter.setOnlinePurchases(ray, false);
    await adapter.setMonthlyLimit(ray, 50_000);
    expect(await adapter.getCardControls(ray)).toEqual({ ...start, frozen: true, onlinePurchases: false, monthlyLimitMinor: 50_000 });
    // A second adapter (as after a reload) reads the same stored settings.
    expect(await createCardControlsAdapter({ repository }).getCardControls(ray)).toMatchObject({ monthlyLimitMinor: 50_000 });

    await adapter.setMonthlyLimit(ray, null);
    await adapter.setFrozen(ray, false);
    expect(await adapter.getCardControls(ray)).toEqual({ ...start, onlinePurchases: false });
    expect(JSON.stringify(repository.getStore().accounts)).toBe(balances);
  });

  it('keeps repeated and concurrent desired values without losing updates', async () => {
    const { adapter, ray } = setup();
    await Promise.all([
      adapter.setFrozen(ray, true),
      adapter.setFrozen(ray, true),
      adapter.setOnlinePurchases(ray, false),
    ]);
    expect(await adapter.getCardControls(ray)).toMatchObject({ frozen: true, onlinePurchases: false });
  });

  it('rejects limits that are not positive safe integers', async () => {
    const { adapter, ray } = setup();
    for (const value of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      await expect(adapter.setMonthlyLimit(ray, value)).rejects.toThrow('above zero');
    }
    expect(await adapter.getCardControls(ray)).toEqual(start);
  });

  it('isolates Ray and Mara', async () => {
    const { adapter, ray, repository } = setup();
    const mara = repository.authenticate('customer-mara-02', '135790');
    await adapter.setFrozen(ray, true);
    await adapter.setMonthlyLimit(ray, 100);
    expect(await adapter.getCardControls(mara)).toEqual({ ...start, maskedNumber: '•••• 7305' });
    await adapter.setOnlinePurchases(mara, false);
    expect(await adapter.getCardControls(ray)).toEqual({ ...start, frozen: true, monthlyLimitMinor: 100 });
  });

  it('denies reads and writes for signed-out, expired and operations sessions', async () => {
    const { adapter, ray, repository } = setup();
    const operations: DemoSession = { customerId: 'ops', role: 'operations', expiresAt: '2030-01-01T00:00:00.000Z' };
    const attempts = async (session: DemoSession | null, code: string) => {
      for (const attempt of [
        () => adapter.getCardControls(session),
        () => adapter.setFrozen(session, true),
        () => adapter.setOnlinePurchases(session, false),
        () => adapter.setMonthlyLimit(session, 100),
      ]) {
        await expect(attempt()).rejects.toMatchObject({ code });
      }
    };
    await attempts(null, 'unauthenticated');
    await attempts(operations, 'access-denied');
    repository.advanceTime(24 * 60 * 60 * 1000);
    await attempts(ray, 'unauthenticated');
    expect(await adapter.getCardControls(repository.authenticate('customer-ray-01', '246810'))).toEqual(start);
  });

  it('changes nothing on a simulated failure and succeeds on retry', async () => {
    const { adapter, ray } = setup();
    adapter.failNext();
    await expect(adapter.setFrozen(ray, true)).rejects.toMatchObject({ code: 'unavailable' });
    expect(await adapter.getCardControls(ray)).toEqual(start);
    expect(await adapter.setFrozen(ray, true)).toMatchObject({ frozen: true });
  });

  it('has no card and writes nothing under the empty data scenario', async () => {
    const { adapter, ray, repository } = setup();
    await adapter.setFrozen(ray, true);
    getSharedState(repository).scenario = 'empty-data';
    expect(await adapter.getCardControls(ray)).toBeNull();
    expect(await adapter.setFrozen(ray, false)).toBeNull();
    getSharedState(repository).scenario = 'normal';
    expect(await adapter.getCardControls(ray)).toMatchObject({ frozen: true });
  });

  it('returns to the starting state on reset', async () => {
    const { adapter, ray, repository } = setup();
    await adapter.setFrozen(ray, true);
    await adapter.setMonthlyLimit(ray, 100);
    repository.reset();
    expect(await adapter.getCardControls(repository.authenticate('customer-ray-01', '246810'))).toEqual(start);
  });

  it('shares one adapter across the app', () => {
    expect(getCardControlsAdapter()).toBe(getCardControlsAdapter());
  });
});
