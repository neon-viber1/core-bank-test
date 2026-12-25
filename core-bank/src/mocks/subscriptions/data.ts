import type { SpendingRecord } from '../spending/aggregate.ts';

type Row = [account: string, description: string, minor: number, dates: string[]];

const rows: Row[] = [
  // Ray Penber: current series
  ['acct-checking-01', 'FitHub Gym Membership', -2990, ['2025-10-01', '2025-11-03', '2025-12-01', '2026-01-02']],
  ['acct-checking-01', 'CloudNest Storage', -299, ['2025-10-31', '2025-11-30', '2025-12-31']],
  ['acct-checking-01', 'Daily Herald Digital', -850, ['2025-10-10', '2025-11-10', '2025-12-10']],
  // Ray Penber: near misses (ended, irregular, only two months)
  ['acct-checking-01', 'LensLoop Magazine', -600, ['2025-08-05', '2025-09-05', '2025-10-05']],
  ['acct-checking-01', 'Sparkle Car Wash', -1500, ['2025-10-02', '2025-11-25', '2025-12-05']],
  ['acct-checking-01', 'AudioShelf Books', -799, ['2025-12-08', '2026-01-08']],
  // Mara Venn: current series
  ['acct-checking-02', 'TuneWave Music', -1099, ['2025-10-18', '2025-11-18', '2025-12-18']],
  ['acct-checking-02', 'YogaLoft Studio', -4500, ['2025-10-06', '2025-11-05', '2025-12-05', '2026-01-05']],
  ['acct-checking-02', 'PixelSafe Backup', -450, ['2025-10-29', '2025-11-28', '2025-12-29']],
  // Mara Venn: near misses (ended, irregular)
  ['acct-checking-02', 'PlantBox Delivery', -1800, ['2025-07-15', '2025-08-15', '2025-09-15']],
  ['acct-checking-02', 'Glow Window Cleaning', -2000, ['2025-10-03', '2025-11-21', '2026-01-12']],
];

/** Synthetic recurring payments that supplement the spending fixtures; fresh on every call. */
export function createRecurringFixtures(): SpendingRecord[] {
  return rows.flatMap(([accountId, description, minor, dates]) =>
    dates.map((date) => ({
      id: `sub-${accountId}-${description}-${date}`,
      accountId,
      date: `${date}T07:00:00.000Z`,
      description,
      amount: { minor, currency: 'EUR' as const },
      status: 'posted',
      kind: 'purchase' as const,
    })),
  );
}
