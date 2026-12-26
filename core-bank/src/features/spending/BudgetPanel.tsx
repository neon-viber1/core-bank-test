import { useCallback, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BudgetValidationError,
  type BudgetPeriod,
  type BudgetSummary,
  type createBudgetAdapter,
} from '../../mocks/budgets/index.ts';
import { DemoRequestError } from '../../mocks/demo-pages/gateway.ts';
import type { DemoSession } from '../../mocks/repository/index.ts';
import { formatMoney } from '../account-overview/format.ts';
import { DemoSessionGate } from '../demo-pages/DemoSessionGate.tsx';
import { RequestNotice } from '../demo-pages/RequestNotice.tsx';
import { isDeniedError, useDemoRequest } from '../demo-pages/useDemoRequest.ts';
import { BudgetPeriodSelector, currentBudgetSelection, selectedBudgetPeriod } from './BudgetPeriodSelector.tsx';
import './budget.css';

type BudgetControlsProps = {
  adapter: ReturnType<typeof createBudgetAdapter>;
  session: DemoSession;
};

const eur = (minor: number) => formatMoney({ minor, currency: 'EUR' });

function amountInputValue(minor: number | null): string {
  if (minor === null) return '';
  return `${Math.trunc(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;
}

export function BudgetPanel({ adapter }: Pick<BudgetControlsProps, 'adapter'>) {
  const id = useId();
  return (
    <section className="sp__card budget" aria-labelledby={id}>
      <h3 id={id}>Spending budget</h3>
      <DemoSessionGate>
        {(session) => <BudgetControls adapter={adapter} session={session} />}
      </DemoSessionGate>
    </section>
  );
}

function BudgetControls({ adapter, session }: BudgetControlsProps) {
  const [selection, setSelection] = useState(() => currentBudgetSelection('month', adapter.repository.getNow()));
  const period = useMemo(() => selectedBudgetPeriod(selection), [selection]);
  const [changing, setChanging] = useState(false);
  const load = useCallback(async () => {
    return { period, session, summary: await adapter.load(session, period) };
  }, [adapter, period, session]);
  const { state, reload } = useDemoRequest(load, adapter.repository);
  const result = state.kind === 'ready' && state.data.period === period && state.data.session === session
    ? state.data
    : null;

  return (
    <>
      <BudgetPeriodSelector
        selection={selection}
        disabled={changing}
        onSelect={setSelection}
        onFrequency={(kind) => setSelection(currentBudgetSelection(kind, adapter.repository.getNow()))}
      />
      {!result && (
        <RequestNotice
          kind={state.kind === 'ready' ? 'loading' : state.kind}
          subject="your budget"
          onRetry={reload}
        />
      )}
      {result?.summary?.isEmptyScenario && (
        <p role="status">No budget data in the Empty data scenario. Choose Normal to view or change budgets.</p>
      )}
      {result?.summary && !result.summary.isEmptyScenario && (
        <BudgetEditor
          key={`${period.kind}:${period.value}`}
          adapter={adapter}
          session={session}
          period={period}
          summary={result.summary}
          reload={reload}
          onPending={setChanging}
        />
      )}
    </>
  );
}

function BudgetEditor({ adapter, session, period, summary, reload, onPending }: BudgetControlsProps & {
  period: BudgetPeriod;
  summary: BudgetSummary;
  reload: () => void;
  onPending: (pending: boolean) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, setPending] = useState<'save' | 'remove' | null>(null);
  const [update, setUpdate] = useState<{ source: BudgetSummary; summary: BudgetSummary } | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<{ field?: 'amount' | 'period'; message: string } | null>(null);
  const [denied, setDenied] = useState(false);
  const { budgetMinor, spendingMinor } = update?.source === summary ? update.summary : summary;
  const remaining = budgetMinor === null ? null : budgetMinor - spendingMinor;

  async function change(action: 'save' | 'remove') {
    if (busy.current) return;
    busy.current = true;
    onPending(true);
    setPending(action);
    setError(null);
    setMessage('');
    try {
      const updated = action === 'save'
        ? await adapter.save(session, period, draft ?? amountInputValue(budgetMinor))
        : await adapter.remove(session, period);
      setUpdate({ source: summary, summary: updated });
      setDraft(null);
      setMessage(action === 'save' ? 'Budget saved.' : 'Budget removed.');
      if (action === 'remove' && document.activeElement?.id === `${id}-remove`) {
        input.current?.focus();
      }
      reload();
    } catch (requestError) {
      if (requestError instanceof BudgetValidationError) {
        setError({ field: requestError.field, message: requestError.message });
        if (requestError.field === 'amount') input.current?.focus();
      } else if (isDeniedError(requestError)) {
        setDenied(true);
      } else {
        setError({
          message: requestError instanceof DemoRequestError
            ? requestError.message
            : 'We could not change your budget. Try again.',
        });
      }
    } finally {
      busy.current = false;
      onPending(false);
      setPending(null);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change('save');
  }

  if (denied) return <RequestNotice kind="denied" subject="your budget" onRetry={reload} />;

  return (
    <>
      <div className="budget__summary" aria-live="polite">
        <dl className="budget__facts">
          <div><dt>Spent this period</dt><dd>{eur(spendingMinor)}</dd></div>
          <div><dt>Budget limit</dt><dd>{budgetMinor === null ? 'No budget set' : eur(budgetMinor)}</dd></div>
        </dl>
        {budgetMinor !== null && remaining !== null && (
          <>
            <progress
              aria-label="Budget used"
              max={budgetMinor}
              value={Math.max(0, Math.min(spendingMinor, budgetMinor))}
            />
            <p className={remaining < 0 ? 'budget__error' : undefined}>
              {remaining < 0 ? `Over budget by ${eur(-remaining)}` : `${eur(remaining)} remaining`}
            </p>
          </>
        )}
      </div>

      <form className="budget__form" onSubmit={save} noValidate>
        <div className="sp__field">
          <label htmlFor={`${id}-amount`}>Budget amount (EUR)</label>
          <input
            id={`${id}-amount`}
            ref={input}
            type="text"
            inputMode="decimal"
            value={draft ?? amountInputValue(budgetMinor)}
            readOnly={pending !== null}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
              setMessage('');
            }}
            aria-invalid={error?.field === 'amount' || undefined}
            aria-describedby={error?.field === 'amount' ? `${id}-error` : undefined}
          />
        </div>
        <div className="dp__actions">
          <button type="submit" className="dp__button" aria-disabled={pending !== null || undefined}>
            {pending === 'save' ? 'Saving…' : 'Save budget'}
          </button>
          {budgetMinor !== null && (
            <button
              id={`${id}-remove`}
              type="button"
              className="dp__button dp__button--secondary"
              aria-disabled={pending !== null || undefined}
              onClick={() => void change('remove')}
            >
              {pending === 'remove' ? 'Removing…' : 'Remove budget'}
            </button>
          )}
        </div>
      </form>

      {error && <p id={`${id}-error`} className="budget__error" role="alert">{error.message}</p>}
      <p className={message ? 'budget__success' : 'sp__sr'} role="status">{message}</p>
    </>
  );
}
