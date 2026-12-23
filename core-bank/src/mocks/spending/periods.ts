export type PeriodId = 'this-month' | 'last-month' | 'last-3-months' | 'last-12-months' | 'custom';

export const periodOptions: ReadonlyArray<{ id: PeriodId; label: string }> = [
  { id: 'this-month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
  { id: 'last-3-months', label: 'Last 3 months' },
  { id: 'last-12-months', label: 'Last 12 months' },
  { id: 'custom', label: 'Custom range' },
];

export type PeriodSelection = { id: PeriodId; from?: string; to?: string };

/** Inclusive UTC calendar days, formatted YYYY-MM-DD. */
export type ResolvedPeriod = { id: PeriodId; label: string; from: string; to: string };

export class SpendingValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpendingValidationError';
  }
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDay(value: string | undefined): value is string {
  if (!value || !dayPattern.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function day(year: number, monthIndex: number, dayOfMonth: number): string {
  return new Date(Date.UTC(year, monthIndex, dayOfMonth)).toISOString().slice(0, 10);
}

/**
 * Resolves a selection against the simulation's current instant. Periods that include
 * the current month end today, because later days have no spending yet.
 */
export function resolvePeriod(selection: PeriodSelection, nowIso: string): ResolvedPeriod {
  const now = new Date(nowIso);
  if (!Number.isFinite(now.getTime())) throw new RangeError('The simulation clock is invalid.');
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const today = day(year, month, now.getUTCDate());
  const label = periodOptions.find(({ id }) => id === selection.id)?.label;
  if (!label) throw new SpendingValidationError('Choose a valid period.');

  switch (selection.id) {
    case 'this-month':
      return { id: selection.id, label, from: day(year, month, 1), to: today };
    case 'last-month':
      return { id: selection.id, label, from: day(year, month - 1, 1), to: day(year, month, 0) };
    case 'last-3-months':
      return { id: selection.id, label, from: day(year, month - 2, 1), to: today };
    case 'last-12-months':
      return { id: selection.id, label, from: day(year, month - 11, 1), to: today };
    case 'custom': {
      const { from, to } = selection;
      if (!from || !to) {
        throw new SpendingValidationError('Enter both a start date and an end date for the custom range.');
      }
      if (!isValidDay(from) || !isValidDay(to)) {
        throw new SpendingValidationError('Enter valid dates for the custom range.');
      }
      if (to < from) {
        throw new SpendingValidationError('The end date must be on or after the start date.');
      }
      return { id: selection.id, label, from, to };
    }
  }
}
