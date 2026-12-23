import type { SpendingRecord, SpendingRecordKind } from './aggregate.ts';

type Row = [id: string, account: string, date: string, description: string, minor: number, status?: string, kind?: SpendingRecordKind];

const rows: Row[] = [
  // Ray Penber: everyday checking
  ['sp-r-01', 'acct-checking-01', '2026-01-14T08:30:00Z', 'City Transit Ticket', -2500, 'pending'],
  ['sp-r-02', 'acct-checking-01', '2026-01-13T17:45:00Z', 'Green Basket Supermarket', -3840],
  ['sp-r-03', 'acct-checking-01', '2026-01-12T12:10:00Z', 'Corner Cafe', -780],
  ['sp-r-04', 'acct-checking-01', '2026-01-10T06:00:00Z', 'Monthly Salary', 212000, 'posted', 'income'],
  ['sp-r-05', 'acct-checking-01', '2026-01-09T19:00:00Z', 'StreamBox Subscription', -1199],
  ['sp-r-06', 'acct-checking-01', '2026-01-08T10:00:00Z', 'Central Pharmacy', -1240],
  ['sp-r-07', 'acct-checking-01', '2026-01-06T15:20:00Z', 'Urban Threads Clothing', -5900, 'pending'],
  ['sp-r-08', 'acct-checking-01', '2026-01-05T09:00:00Z', 'Electricity Bill - Brightgrid', -8450],
  ['sp-r-09', 'acct-checking-01', '2026-01-03T11:30:00Z', 'XJ-4471 Services', -2250],
  ['sp-r-10', 'acct-checking-01', '2026-01-02T08:00:00Z', 'Transfer to savings', -20000, 'posted', 'own-transfer'],
  ['sp-r-11', 'acct-checking-01', '2026-01-04T14:00:00Z', 'Payment to Ari Kato', -2500, 'posted', 'beneficiary-transfer'],
  ['sp-r-12', 'acct-checking-01', '2026-01-07T13:00:00Z', 'Trattoria Luna Restaurant', -4600, 'failed'],
  ['sp-r-13', 'acct-checking-01', '2026-01-11T13:00:00Z', 'Northside Fuel Station', -5200, 'cancelled'],
  ['sp-r-14', 'acct-checking-01', '2026-01-11T16:00:00Z', 'Urban Threads Clothing', -3100, 'reversed'],
  ['sp-r-15', 'acct-checking-01', '2025-12-28T18:30:00Z', 'Trattoria Luna Restaurant', -6350],
  ['sp-r-16', 'acct-checking-01', '2025-12-24T10:15:00Z', 'Daily Fresh Grocery', -5420],
  ['sp-r-17', 'acct-checking-01', '2025-12-20T07:45:00Z', 'City Transit Ticket', -2900],
  ['sp-r-18', 'acct-checking-01', '2025-12-18T16:00:00Z', 'Urban Threads Clothing', -7900],
  ['sp-r-19', 'acct-checking-01', '2025-12-15T09:00:00Z', 'Electricity Bill - Brightgrid', -7980],
  ['sp-r-20', 'acct-checking-01', '2025-12-12T20:00:00Z', 'StreamBox Subscription', -1199],
  ['sp-r-21', 'acct-checking-01', '2025-12-10T06:00:00Z', 'Monthly Salary', 212000, 'posted', 'income'],
  ['sp-r-22', 'acct-checking-01', '2025-12-05T12:00:00Z', 'Central Pharmacy', -1890],
  ['sp-r-23', 'acct-checking-01', '2025-12-02T14:30:00Z', 'Barber Studio', -2800],
  ['sp-r-24', 'acct-checking-01', '2025-11-29T11:00:00Z', 'Northside Fuel Station', -4875],
  ['sp-r-25', 'acct-checking-01', '2025-11-22T12:30:00Z', 'Corner Cafe', -920],
  ['sp-r-26', 'acct-checking-01', '2025-11-17T17:00:00Z', 'Green Basket Supermarket', -6110],
  ['sp-r-27', 'acct-checking-01', '2025-11-15T09:00:00Z', 'Electricity Bill - Brightgrid', -8120],
  ['sp-r-28', 'acct-checking-01', '2025-11-08T19:30:00Z', 'StreamBox Subscription', -1199],
  ['sp-r-29', 'acct-checking-01', '2025-11-03T10:00:00Z', 'Central Pharmacy', -1240],
  ['sp-r-30', 'acct-checking-01', '2025-11-01T00:00:00Z', 'Urban Threads Clothing', -4500],
  ['sp-r-31', 'acct-checking-01', '2025-09-19T12:00:00Z', 'Daily Fresh Grocery', -4980],
  ['sp-r-32', 'acct-checking-01', '2025-08-14T12:00:00Z', 'City Transit Ticket', -2900],
  // Ray Penber: savings account
  ['sp-r-33', 'acct-savings-01', '2026-01-02T09:00:00Z', 'Interest credit', 1200, 'posted', 'income'],
  ['sp-r-34', 'acct-savings-01', '2025-12-22T09:00:00Z', 'Daily Fresh Grocery', -2150],
  // Mara Venn: checking
  ['sp-m-01', 'acct-checking-02', '2026-01-13T18:00:00Z', 'Daily Fresh Grocery', -3275],
  ['sp-m-02', 'acct-checking-02', '2026-01-11T12:40:00Z', 'Corner Cafe', -640],
  ['sp-m-03', 'acct-checking-02', '2026-01-09T08:10:00Z', 'City Transit Ticket', -2900, 'pending'],
  ['sp-m-04', 'acct-checking-02', '2026-01-07T15:00:00Z', 'Urban Threads Clothing', -4800],
  ['sp-m-05', 'acct-checking-02', '2026-01-05T10:00:00Z', 'Electricity Bill - Brightgrid', -6900],
  ['sp-m-06', 'acct-checking-02', '2026-01-04T20:00:00Z', 'StreamBox Subscription', -1199],
  ['sp-m-07', 'acct-checking-02', '2026-01-03T09:30:00Z', 'Central Pharmacy', -1560],
  ['sp-m-08', 'acct-checking-02', '2026-01-02T07:00:00Z', 'XJ-4471 Services', -1800],
  ['sp-m-09', 'acct-checking-02', '2026-01-01T06:00:00Z', 'Monthly Salary', 175000, 'posted', 'income'],
  ['sp-m-10', 'acct-checking-02', '2025-12-21T18:30:00Z', 'Trattoria Luna Restaurant', -5400],
  ['sp-m-11', 'acct-checking-02', '2025-12-17T08:00:00Z', 'Northside Fuel Station', -5600],
  ['sp-m-12', 'acct-checking-02', '2025-12-09T16:00:00Z', 'Green Basket Supermarket', -4410],
  ['sp-m-13', 'acct-checking-02', '2025-12-04T10:00:00Z', 'Payment to Nia Sol', -3000, 'posted', 'beneficiary-transfer'],
  ['sp-m-14', 'acct-checking-02', '2025-11-26T10:00:00Z', 'Electricity Bill - Brightgrid', -7100],
  ['sp-m-15', 'acct-checking-02', '2025-11-19T19:00:00Z', 'Corner Cafe', -1150],
  ['sp-m-16', 'acct-checking-02', '2025-11-12T11:00:00Z', 'Central Pharmacy', -2230],
  ['sp-m-17', 'acct-checking-02', '2025-11-06T09:00:00Z', 'StreamBox Subscription', -1199],
  ['sp-m-18', 'acct-checking-02', '2025-11-03T13:00:00Z', 'Urban Threads Clothing', -3900],
  ['sp-m-19', 'acct-checking-02', '2025-11-02T09:00:00Z', 'City Transit Ticket', -2900],
  ['sp-m-20', 'acct-checking-02', '2025-11-01T09:00:00Z', 'Daily Fresh Grocery', -5200],
];

/** Fresh synthetic records on every call, so callers can never mutate the seeded data. */
export function createSpendingFixtures(): SpendingRecord[] {
  return rows.map(([id, accountId, date, description, minor, status = 'posted', kind = 'purchase']) => ({
    id,
    accountId,
    date: new Date(date).toISOString(),
    description,
    amount: { minor, currency: 'EUR' },
    status,
    kind,
  }));
}
