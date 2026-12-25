import { useCallback, useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import {
  goalNameMaxLength,
  SavingsGoalValidationError,
  validateNewGoal,
  validateSavedAmount,
  type GoalField,
  type GoalFieldErrors,
  type NewGoalInput,
  type SavingsGoalsAdapter,
  type SavingsGoalView,
} from '../../mocks/savings-goals/index.ts';
import { parseEuroAmount } from '../../mocks/demo-pages/amount.ts';
import type { DemoSession } from '../../mocks/repository/index.ts';
import { formatMoney } from '../account-overview/format.ts';
import { RequestNotice } from '../demo-pages/RequestNotice.tsx';
import { isDeniedError, useDemoRequest } from '../demo-pages/useDemoRequest.ts';
import '../demo-pages/demo-pages.css';
import './savings-goals.css';

export type SavingsGoalsViewProps = {
  session: DemoSession | null;
  adapter: SavingsGoalsAdapter;
};

const eur = (minor: number) => formatMoney({ minor, currency: 'EUR' });
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const formatDay = (day: string) => dateFormat.format(new Date(`${day}T00:00:00Z`));
const failureMessage = 'The simulated request failed. Nothing was saved. Submit again to retry.';

/** One id per intended change: kept across retries, replaced once the change succeeds. */
function newRequestId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Ignores further submissions while one is in flight and reports how a failed one ended. */
function useSubmission(onDenied: () => void) {
  const busy = useRef(false);
  const requestId = useRef<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(
    change: (requestId: string) => Promise<void>,
    onInvalid: (errors: GoalFieldErrors) => void,
  ) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    requestId.current ??= newRequestId();
    try {
      await change(requestId.current);
      requestId.current = null;
    } catch (error) {
      if (error instanceof SavingsGoalValidationError) onInvalid(error.errors);
      else if (isDeniedError(error)) onDenied();
      else onInvalid({ form: failureMessage });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  /** Call when the input changes, so that edited values count as a new change. */
  const restart = () => {
    if (!busy.current) requestId.current = null;
  };

  return { pending, submit, restart };
}

export function SavingsGoalsView({ session, adapter }: SavingsGoalsViewProps) {
  const load = useCallback(() => adapter.listGoals(session), [adapter, session]);
  const { state, reload } = useDemoRequest(load, adapter.repository);
  const [message, setMessage] = useState('');
  const [deniedSession, setDeniedSession] = useState<{ session: DemoSession | null } | null>(null);
  const onDenied = () => setDeniedSession({ session });
  const denied = deniedSession !== null && deniedSession.session === session;

  if (denied || state.kind !== 'ready') {
    const kind = denied || state.kind === 'ready' ? 'denied' : state.kind;
    return <RequestNotice kind={kind} subject="your savings goals" onRetry={reload} />;
  }

  const { goals, isEmptyScenario, today } = state.data;
  const saved = (text: string) => {
    setMessage(text);
    reload();
  };

  return (
    <div className="dp">
      <p className="sg__intro">Recording a saved amount is a note for your goal. No money moves and account balances do not change.</p>
      <p className={message && !isEmptyScenario ? 'dp__notice dp__notice--success' : 'dp__sr'} role="status">
        {isEmptyScenario ? '' : message}
      </p>

      <section className="dp" aria-labelledby="sg-goals-title">
        <h2 id="sg-goals-title" className="sg__title">Your goals</h2>
        {goals.length === 0 ? (
          <div className="dp__card">
            <h3>No savings goals yet</h3>
            <p>
              {isEmptyScenario
                ? 'There is nothing to show in the Empty data scenario. Choose the Normal scenario to see or change your goals.'
                : 'Create your first goal with the form below.'}
            </p>
          </div>
        ) : (
          <ul className="sg__list">
            {goals.map((goal) => (
              <GoalCard key={goal.id} goal={goal} session={session} adapter={adapter} onSaved={saved} onDenied={onDenied} />
            ))}
          </ul>
        )}
      </section>

      {!isEmptyScenario && (
        <CreateGoalForm session={session} adapter={adapter} today={today} onSaved={saved} onDenied={onDenied} />
      )}
    </div>
  );
}

type FormProps = SavingsGoalsViewProps & {
  onSaved: (message: string) => void;
  onDenied: () => void;
};

function GoalCard({ goal, session, adapter, onSaved, onDenied }: FormProps & { goal: SavingsGoalView }) {
  const [amount, setAmount] = useState('');
  const [errors, setErrors] = useState<GoalFieldErrors>({});
  const { pending, submit, restart } = useSubmission(onDenied);
  const input = useRef<HTMLInputElement>(null);
  const ids = useId();

  function invalid(next: GoalFieldErrors) {
    setErrors(next);
    if (next.amount) input.current?.focus();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const error = validateSavedAmount(amount, goal.savedMinor);
    if (error) {
      invalid({ amount: error });
      return;
    }
    setErrors({});
    onSaved('');
    void submit(async (requestId) => {
      const updated = await adapter.recordSaved(session, goal.id, amount, requestId);
      setAmount('');
      // Not the change in total: the list may still be reloading after an earlier record.
      onSaved(`Recorded ${eur(parseEuroAmount(amount)!)} towards ${updated.name}.`);
    }, invalid);
  }

  const status = [
    goal.isReached ? 'Goal reached.' : null,
    goal.dateStatus === 'passed' ? 'Target date has passed.' : null,
    goal.dateStatus === 'today' ? 'Target date is today.' : null,
  ].filter(Boolean).join(' ');

  return (
    <li className="dp__card">
      <h3>{goal.name}</h3>
      {status && <p className="sg__status">{status}</p>}
      <div className="sg__bar" aria-hidden="true"><span style={{ width: `${Math.min(100, goal.percent)}%` }} /></div>
      <dl className="sg__facts">
        <div><dt>Saved</dt><dd>{eur(goal.savedMinor)}</dd></div>
        <div><dt>Target</dt><dd>{eur(goal.targetMinor)}</dd></div>
        <div><dt>Remaining</dt><dd>{eur(goal.remainingMinor)}</dd></div>
        <div><dt>Progress</dt><dd>{goal.percent}%</dd></div>
        <div><dt>Target date</dt><dd><time dateTime={goal.targetDate}>{formatDay(goal.targetDate)}</time></dd></div>
      </dl>
      <form className="dp__form sg__record" noValidate onSubmit={onSubmit}>
        <Field
          id={`${ids}-amount`}
          label={`Amount saved towards ${goal.name} (EUR)`}
          error={errors.amount}
          inputRef={input}
          inputMode="decimal"
          value={amount}
          readOnly={pending}
          onChange={(value) => {
            restart();
            setAmount(value);
          }}
        />
        <button type="submit" className="dp__button dp__button--secondary" aria-disabled={pending || undefined}>
          {pending ? 'Recording…' : 'Record amount'}
        </button>
      </form>
      {errors.form && <p className="sg__form-error" role="alert">{errors.form}</p>}
    </li>
  );
}

const emptyInput: NewGoalInput = { name: '', target: '', targetDate: '' };
const goalFields: GoalField[] = ['name', 'target', 'targetDate'];

function CreateGoalForm({ session, adapter, today, onSaved, onDenied }: FormProps & { today: string }) {
  const [values, setValues] = useState<NewGoalInput>(emptyInput);
  const [errors, setErrors] = useState<GoalFieldErrors>({});
  const { pending, submit, restart } = useSubmission(onDenied);
  const refs = {
    name: useRef<HTMLInputElement>(null),
    target: useRef<HTMLInputElement>(null),
    targetDate: useRef<HTMLInputElement>(null),
  };
  const ids = useId();

  function invalid(next: GoalFieldErrors) {
    setErrors(next);
    const first = goalFields.find((field) => next[field]);
    if (first) refs[first].current?.focus();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const found = validateNewGoal(values, today);
    if (Object.keys(found).length > 0) {
      invalid(found);
      return;
    }
    setErrors({});
    onSaved('');
    void submit(async (requestId) => {
      const goal = await adapter.createGoal(session, values, requestId);
      setValues(emptyInput);
      onSaved(`Created the goal ${goal.name}.`);
    }, invalid);
  }

  const field = (name: GoalField) => ({
    id: `${ids}-${name}`,
    error: errors[name],
    inputRef: refs[name],
    value: values[name],
    readOnly: pending,
    onChange: (value: string) => {
      restart();
      setValues((current) => ({ ...current, [name]: value }));
    },
  });

  return (
    <section className="dp__card" aria-labelledby="sg-create-title">
      <h2 id="sg-create-title">Create a goal</h2>
      <form className="dp__form" noValidate onSubmit={onSubmit} aria-labelledby="sg-create-title">
        <Field {...field('name')} label={`Goal name (up to ${goalNameMaxLength} characters)`} />
        <Field {...field('target')} label="Target amount (EUR)" inputMode="decimal" />
        <Field {...field('targetDate')} label="Target date" type="date" />
        <div className="sg__submit">
          <button type="submit" className="dp__button" aria-disabled={pending || undefined}>
            {pending ? 'Creating…' : 'Create goal'}
          </button>
        </div>
      </form>
      {errors.form && <p className="sg__form-error" role="alert">{errors.form}</p>}
    </section>
  );
}

function Field({ id, label, error, inputRef, onChange, type = 'text', ...props }: {
  id: string;
  label: string;
  error?: string;
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
  type?: 'text' | 'date';
  inputMode?: 'decimal';
}) {
  return (
    <div className="dp__field">
      <label htmlFor={id}>{label}</label>
      <input
        {...props}
        id={id}
        ref={inputRef}
        type={type}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error && <span id={`${id}-error`} className="dp__field-error">{error}</span>}
    </div>
  );
}
