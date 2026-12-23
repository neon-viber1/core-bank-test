import { useCallback, useId, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from 'react';
import type { CardControls, CardControlsAdapter } from '../../mocks/card-controls/index.ts';
import { parseEuroAmount } from '../../mocks/demo-pages/amount.ts';
import type { DemoSession } from '../../mocks/repository/index.ts';
import { formatMoney } from '../account-overview/format.ts';
import { RequestNotice } from '../demo-pages/RequestNotice.tsx';
import { isDeniedError, useDemoRequest } from '../demo-pages/useDemoRequest.ts';
import '../demo-pages/demo-pages.css';
import './card-controls.css';

type Target = 'freeze' | 'online' | 'limit';

type Change = {
  target: Target;
  save: () => Promise<CardControls | null>;
  done: string;
};

const eur = (minor: number) => formatMoney({ minor, currency: 'EUR' });

// Holding Enter on a button would otherwise repeat the click and flip the setting back and forth.
const ignoreKeyRepeat = (event: KeyboardEvent) => {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
};

export function CardControlsView({ session, adapter }: { session: DemoSession | null; adapter: CardControlsAdapter }) {
  const load = useCallback(() => adapter.getCardControls(session), [adapter, session]);
  const { state, reload } = useDemoRequest(load, adapter.repository);
  const loaded = state.kind === 'ready' ? state.data : null;
  // A saved result is shown until newer data is loaded.
  const [saved, setSaved] = useState<{ over: CardControls | null; value: CardControls } | null>(null);
  const card = loaded && saved?.over === loaded ? saved.value : loaded;
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;

  const [limitText, setLimitText] = useState('');
  const [limitError, setLimitError] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<Change | null>(null);
  const [message, setMessage] = useState('');
  const [denied, setDenied] = useState(false);
  // State updates are not immediate; the ref also stops a second click in the same tick.
  const busy = useRef(false);
  const freezeRef = useRef<HTMLButtonElement>(null);
  const onlineRef = useRef<HTMLButtonElement>(null);
  const limitRef = useRef<HTMLInputElement>(null);
  const ids = useId();

  const focus = (target: Target) => ({ freeze: freezeRef, online: onlineRef, limit: limitRef })[target].current?.focus();

  async function apply(change: Change) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setFailed(null);
    setMessage('');
    try {
      const value = await change.save();
      if (value) {
        setSaved({ over: loadedRef.current, value });
        setMessage(change.done);
        if (change.target === 'limit') setLimitText('');
      } else {
        reload();
      }
    } catch (error) {
      if (isDeniedError(error)) setDenied(true);
      else setFailed(change);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  // The second click of a double-click must not reverse the first one.
  const toggle = (event: MouseEvent, change: Change) => {
    if (event.detail <= 1) void apply(change);
  };

  const saveLimit = (limitMinor: number | null) => apply({
    target: 'limit',
    save: () => adapter.setMonthlyLimit(session, limitMinor),
    done: limitMinor === null ? 'Monthly limit removed.' : `Monthly limit set to ${eur(limitMinor)}.`,
  });

  function submitLimit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    const minor = parseEuroAmount(limitText);
    if (minor === null) {
      setLimitError('Enter an amount above zero in euros, for example 250 or 250.50.');
      setMessage('');
      setFailed(null);
      limitRef.current?.focus();
      return;
    }
    setLimitError('');
    void saveLimit(minor);
  }

  if (denied || state.kind === 'denied') {
    return <RequestNotice kind="denied" subject="your card controls" onRetry={reload} />;
  }
  if (state.kind !== 'ready') {
    return <RequestNotice kind={state.kind} subject="your card controls" onRetry={reload} />;
  }
  if (!card) {
    return (
      <section className="dp__card" aria-labelledby={`${ids}-empty`}>
        <h2 id={`${ids}-empty`}>No card yet</h2>
        <p>There is no simulated card for this view, so there are no card controls to change.</p>
      </section>
    );
  }

  return (
    <>
      <section className="dp__card" aria-labelledby={`${ids}-card`}>
        <h2 id={`${ids}-card`}>Your card</h2>
        <p className="cc__number">Simulated card {card.maskedNumber}</p>
        <dl className="cc__state">
          <div>
            <dt>Card status</dt>
            <dd data-testid="card-status">{card.frozen ? 'Frozen' : 'Active (not frozen)'}</dd>
          </div>
          <div>
            <dt>Online purchases</dt>
            <dd data-testid="card-online">{card.onlinePurchases ? 'On' : 'Off'}</dd>
          </div>
          <div>
            <dt>Monthly limit</dt>
            <dd data-testid="card-limit">
              {card.monthlyLimitMinor === null ? 'No limit' : `${eur(card.monthlyLimitMinor)} per month`}
            </dd>
          </div>
        </dl>
        <p>
          These settings are saved and shown only. They are <strong>not enforced</strong> on transfers or payments, do
          not change any balance, and are not connected to a card network.
        </p>
      </section>

      <p className="cc__status" role="status">{saving ? 'Saving your change…' : message}</p>

      {failed && (
        <div className="dp__notice dp__notice--error" role="alert">
          <h3>We could not save your change</h3>
          <p>The simulated request failed. Your card settings are unchanged.</p>
          <button type="button" className="dp__button" onClick={() => { focus(failed.target); void apply(failed); }}>
            Try again
          </button>
        </div>
      )}

      <section className="dp__card" aria-labelledby={`${ids}-controls`}>
        <h2 id={`${ids}-controls`}>Controls</h2>
        <div className="dp__actions">
          <button
            ref={freezeRef}
            type="button"
            className="dp__button cc__button"
            aria-disabled={saving}
            onKeyDown={ignoreKeyRepeat}
            onClick={(event) => toggle(event, {
              target: 'freeze',
              save: () => adapter.setFrozen(session, !card.frozen),
              done: card.frozen ? 'Card unfrozen.' : 'Card frozen.',
            })}
          >
            {card.frozen ? 'Unfreeze card' : 'Freeze card'}
          </button>
          <button
            ref={onlineRef}
            type="button"
            className="dp__button dp__button--secondary cc__button"
            aria-disabled={saving}
            onKeyDown={ignoreKeyRepeat}
            onClick={(event) => toggle(event, {
              target: 'online',
              save: () => adapter.setOnlinePurchases(session, !card.onlinePurchases),
              done: `Online purchases turned ${card.onlinePurchases ? 'off' : 'on'}.`,
            })}
          >
            {card.onlinePurchases ? 'Turn online purchases off' : 'Turn online purchases on'}
          </button>
        </div>
      </section>

      <section className="dp__card" aria-labelledby={`${ids}-limit-title`}>
        <h2 id={`${ids}-limit-title`}>Monthly limit</h2>
        <form className="dp__form" onSubmit={submitLimit} noValidate>
          <div className="dp__field">
            <label htmlFor={`${ids}-limit`}>New monthly limit (EUR)</label>
            <input
              ref={limitRef}
              id={`${ids}-limit`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={limitText}
              readOnly={saving}
              onChange={(event) => {
                setLimitText(event.target.value);
                setLimitError('');
                // A retry would send the earlier amount, so withdraw it once the field is edited.
                if (failed?.target === 'limit') setFailed(null);
              }}
              aria-invalid={limitError ? true : undefined}
              aria-describedby={limitError ? `${ids}-limit-error` : undefined}
            />
            {limitError && <span id={`${ids}-limit-error`} className="dp__field-error" role="alert">{limitError}</span>}
          </div>
          <div className="dp__actions cc__limit-actions">
            <button type="submit" className="dp__button cc__button" aria-disabled={saving}>
              {card.monthlyLimitMinor === null ? 'Set limit' : 'Change limit'}
            </button>
            {card.monthlyLimitMinor !== null && (
              <button
                type="button"
                className="dp__button dp__button--secondary cc__button"
                aria-disabled={saving}
                onClick={() => {
                  if (busy.current) return;
                  setLimitError('');
                  // This button goes away once the limit is removed.
                  limitRef.current?.focus();
                  void saveLimit(null);
                }}
              >
                Remove limit
              </button>
            )}
          </div>
        </form>
      </section>
    </>
  );
}
