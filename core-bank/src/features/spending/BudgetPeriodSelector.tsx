import { useId } from 'react';
import type { BudgetPeriod } from '../../mocks/budgets/index.ts';

type Frequency = BudgetPeriod['kind'];

type Selection = {
  kind: Frequency;
  selected: number;
  start: number;
};

const radius = 6;
const span = radius * 2;
const periodLimit = { month: 9999 * 12 - 1, year: 9999 - 1 };
const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortMonthFormat = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

function centeredSelection(kind: Frequency, selected: number): Selection {
  const start = Math.min(Math.max(0, selected - radius), periodLimit[kind] - span);
  return { kind, selected, start };
}

export function currentBudgetSelection(kind: Frequency, now: string): Selection {
  const year = Number(now.slice(0, 4)) - 1;
  const selected = kind === 'month' ? year * 12 + Number(now.slice(5, 7)) - 1 : year;
  return centeredSelection(kind, selected);
}

function periodValue(kind: Frequency, index: number): string {
  const year = kind === 'month' ? Math.floor(index / 12) : index;
  const yearText = String(year + 1).padStart(4, '0');
  if (kind === 'year') return yearText;
  return `${yearText}-${String(index % 12 + 1).padStart(2, '0')}`;
}

export function selectedBudgetPeriod({ kind, selected }: Selection): BudgetPeriod {
  return { kind, value: periodValue(kind, selected) };
}

function periodLabel(kind: Frequency, index: number, format: Intl.DateTimeFormat): string {
  const value = periodValue(kind, index);
  return kind === 'year' ? value : format.format(new Date(`${value}-01T00:00:00Z`));
}

export function BudgetPeriodSelector({ selection, disabled, onSelect, onFrequency }: {
  selection: Selection;
  disabled: boolean;
  onSelect: (selection: Selection) => void;
  onFrequency: (kind: Frequency) => void;
}) {
  const id = useId();
  const { kind, start, selected } = selection;
  const end = start + span;
  const label = periodLabel(kind, selected, monthFormat);

  function select(index: number) {
    if (index < 0 || index > periodLimit[kind]) return;
    onSelect(index >= start && index <= end
      ? { ...selection, selected: index }
      : centeredSelection(kind, index));
  }

  return (
    <div className="budget__fields">
      <fieldset className="budget__frequency" disabled={disabled}>
        <legend>Budget frequency</legend>
        <div>
          <label>
            <input type="radio" name={id} checked={kind === 'month'} onChange={() => onFrequency('month')} />
            Monthly
          </label>
          <label>
            <input type="radio" name={id} checked={kind === 'year'} onChange={() => onFrequency('year')} />
            Yearly
          </label>
        </div>
      </fieldset>
      <div className="budget__timeline">
        <div className="budget__period-heading">
          <label htmlFor={`${id}-period`}>Budget period</label>
          <strong>{label}</strong>
        </div>
        <div className="budget__slider">
          <button
            type="button"
            className="sp__button"
            aria-label="Previous period"
            disabled={disabled || selected === 0}
            onClick={() => select(selected - 1)}
          >‹</button>
          <input
            id={`${id}-period`}
            type="range"
            min={start}
            max={end}
            value={selected}
            aria-valuetext={label}
            disabled={disabled}
            onChange={(event) => select(event.target.valueAsNumber)}
          />
          <button
            type="button"
            className="sp__button"
            aria-label="Next period"
            disabled={disabled || selected === periodLimit[kind]}
            onClick={() => select(selected + 1)}
          >›</button>
          <div className="budget__slider-bounds" aria-hidden="true">
            <span>{periodLabel(kind, start, shortMonthFormat)}</span>
            <span>{periodLabel(kind, end, shortMonthFormat)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
