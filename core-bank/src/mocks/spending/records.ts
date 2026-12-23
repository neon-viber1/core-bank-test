import type { Money } from '../repository/index.ts';

export type SpendingRecordKind = 'purchase' | 'income' | 'own-transfer' | 'beneficiary-transfer';
export type SpendingRecordStatus = 'posted' | 'pending' | 'failed' | 'cancelled' | 'reversed';

export type SpendingRecord = {
  id: string;
  customerId: string;
  accountId: string;
  occurredAt: string;
  description: string;
  /** Signed EUR minor units: negative for money leaving the account. */
  amount: Money;
  kind: SpendingRecordKind;
  status: SpendingRecordStatus;
};

type Seed = [
  date: string,
  description: string,
  minor: number,
  status?: SpendingRecordStatus,
  kind?: SpendingRecordKind,
];

// Synthetic history with fictional merchants. It is separate from the ledger, so
// seeded balances and postings are unaffected.
const seeds: ReadonlyArray<{ customerId: string; accountId: string; rows: Seed[] }> = [
  {
    customerId: 'customer-ray-01',
    accountId: 'acct-checking-01',
    rows: [
      ['2026-01-14', 'City Transit Ticket', -2900, 'pending'],
      ['2026-01-13', 'Green Basket Supermarket', -5480],
      ['2026-01-12', 'Corner Cafe', -780, 'pending'],
      ['2026-01-11', 'Lantern Cinema', -2100],
      ['2026-01-10', 'Urban Threads Clothing', -6495],
      ['2026-01-09', 'XJ-4471 Services', -1500],
      ['2026-01-08', 'Electricity Bill - Brightgrid', -7420],
      ['2026-01-06', 'Trattoria Luna Restaurant', -4360],
      ['2026-01-05', 'Daily Fresh Grocery', -2315],
      ['2026-01-04', 'Monthly salary', 212000, 'posted', 'income'],
      ['2026-01-03', 'Transfer to savings', -20000, 'posted', 'own-transfer'],
      ['2026-01-03', 'Transfer to Ari Kato', -2500, 'posted', 'beneficiary-transfer'],
      ['2026-01-02', 'Harbor Books', -1890, 'failed'],
      ['2026-01-02', 'Maple Bistro', -3200, 'cancelled'],
      ['2025-12-22', 'Central Pharmacy', -1240],
      ['2025-12-20', 'Northside Fuel Station', -5800],
      ['2025-12-17', 'Green Basket Supermarket', -6130],
      ['2025-12-12', 'StreamBox Subscription', -1299],
      ['2025-12-08', 'Electricity Bill - Brightgrid', -6980],
      ['2025-12-05', 'Urban Threads Clothing', -3900, 'reversed'],
      ['2025-11-24', 'Corner Cafe', -940],
      ['2025-11-15', 'Daily Fresh Grocery', -4475],
      ['2025-11-08', 'Electricity Bill - Brightgrid', -6410],
      ['2025-09-19', 'Central Pharmacy', -860],
      ['2025-07-03', 'Trattoria Luna Restaurant', -5200],
      ['2025-04-16', 'Northside Fuel Station', -4900],
      ['2025-02-09', 'Urban Threads Clothing', -8800],
      ['2025-01-21', 'Green Basket Supermarket', -3990],
    ],
  },
  {
    customerId: 'customer-ray-01',
    accountId: 'acct-savings-01',
    rows: [
      ['2026-01-07', 'StreamBox Subscription', -1299],
      ['2025-12-02', 'Barber Studio', -2200],
      ['2025-10-14', 'Juniper Homeware', -3450],
    ],
  },
  {
    customerId: 'customer-mara-02',
    accountId: 'acct-checking-02',
    rows: [
      ['2026-01-14', 'Daily Fresh Grocery', -3120, 'pending'],
      ['2026-01-12', 'Cedar Dental Clinic', -6500],
      ['2026-01-09', 'Riverside Taxi', -1840],
      ['2026-01-07', 'Orchard Coffee House', -620],
      ['2026-01-04', 'Freelance invoice', 98000, 'posted', 'income'],
      ['2026-01-03', 'Transfer to Nia Sol', -4000, 'posted', 'beneficiary-transfer'],
      ['2025-12-21', 'Pixel Arcade', -1750],
      ['2025-12-15', 'Brightgrid Internet Bill', -3999],
      ['2025-12-09', 'Harbor Books', -2460],
      ['2025-12-01', 'Barber Studio', -1900],
      ['2025-11-18', 'Green Basket Supermarket', -5275],
      ['2025-11-11', 'City Transit Ticket', -2900],
      ['2025-10-06', 'Trattoria Luna Restaurant', -3780],
      ['2025-06-23', 'Central Pharmacy', -1430],
    ],
  },
];

/** A new copy of the seeded history each time, so callers cannot change what later reads see. */
export function createSpendingRecords(): SpendingRecord[] {
  return seeds.flatMap(({ customerId, accountId, rows }) =>
    rows.map(([date, description, minor, status = 'posted', kind = 'purchase'], index) => ({
      id: `spend-${accountId}-${String(index + 1).padStart(2, '0')}`,
      customerId,
      accountId,
      occurredAt: `${date}T09:00:00.000Z`,
      description,
      amount: { minor, currency: 'EUR' as const },
      kind,
      status,
    })));
}
