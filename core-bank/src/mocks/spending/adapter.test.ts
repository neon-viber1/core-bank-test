import { describe, expect, it } from 'vitest';
import { createRepository, type DemoSession } from '../repository/index.ts';
import { createDemoSimulation, MockSpendingFailureError } from '../simulation/index.ts';
import { readSpendingRecords, SpendingAccessError } from './adapter.ts';
import { createSpendingRecords } from './records.ts';

const ids = (records: { id: string }[]) => records.map(({ id }) => id);

describe('spending access', () => {
  it('returns only the signed-in customer’s records from all of their accounts', () => {
    const repository = createRepository();
    const ray = readSpendingRecords(repository, repository.authenticate('customer-ray-01', '246810'));
    const mara = readSpendingRecords(repository, repository.authenticate('customer-mara-02', '135790'));

    expect(new Set(ray.map(({ accountId }) => accountId))).toEqual(new Set(['acct-checking-01', 'acct-savings-01']));
    expect(new Set(mara.map(({ customerId }) => customerId))).toEqual(new Set(['customer-mara-02']));
    expect(ids(ray).filter((id) => ids(mara).includes(id))).toEqual([]);
  });

  it('drops a record that names the customer but sits on another customer’s account', () => {
    const repository = createRepository();
    const session = repository.authenticate('customer-ray-01', '246810');
    const [first] = createSpendingRecords();
    expect(readSpendingRecords(repository, session, [{ ...first!, accountId: 'acct-checking-02' }])).toEqual([]);
  });

  it('denies signed-out, expired, forged and revoked sessions', () => {
    const repository = createRepository();
    const expired = repository.authenticate('customer-ray-01', '246810');
    repository.advanceTime(30 * 60 * 1000);
    const revoked = repository.authenticate('customer-ray-01', '246810');
    repository.revokeSession(revoked);
    const forged: DemoSession = { customerId: 'customer-mara-02', role: 'customer', expiresAt: '2027-01-01T00:00:00.000Z' };

    for (const session of [null, undefined, expired, revoked, forged]) {
      expect(() => readSpendingRecords(repository, session)).toThrow(SpendingAccessError);
    }
  });

  it('denies an operations session even when the repository reports it as active', () => {
    const repository = createRepository();
    const operations: DemoSession = { customerId: 'customer-ray-01', role: 'operations', expiresAt: '2027-01-01T00:00:00.000Z' };
    expect(() => readSpendingRecords(
      { getStore: repository.getStore, getNow: repository.getNow, isActiveSession: () => true },
      operations,
    )).toThrow(SpendingAccessError);
  });

  it('restores the same purchase data after a reset', () => {
    const repository = createRepository();
    const read = () => readSpendingRecords(repository, repository.authenticate('customer-ray-01', '246810'));
    const before = read();
    before[0]!.amount.minor = 1;
    before.pop();
    const unchanged = read();
    repository.reset();
    expect(read()).toEqual(unchanged);
    expect(unchanged).toEqual(createSpendingRecords().filter(({ customerId }) => customerId === 'customer-ray-01'));
  });

  it('follows the development scenarios without skipping authorization', async () => {
    const repository = createRepository();
    const simulation = createDemoSimulation({ development: true, repository });
    const session = simulation.createSession('customer-ray-01', '246810');

    await expect(simulation.readSpending(session)).resolves.toEqual(readSpendingRecords(repository, session));
    simulation.selectScenario('empty-data');
    await expect(simulation.readSpending(session)).resolves.toEqual([]);
    simulation.selectScenario('spending-failure');
    await expect(simulation.readSpending(session)).rejects.toThrow(MockSpendingFailureError);
    await expect(simulation.readAccounts(session)).resolves.toHaveLength(2);
    simulation.signOut(session);
    await expect(simulation.readSpending(session)).rejects.toMatchObject({ name: 'DemoAuthorizationError' });
  });
});
