import './demo-pages.css';

/** Loading, access-denied and retryable failure messages shared by the portal's pages. */
export function RequestNotice({ kind, subject, onRetry }: {
  kind: 'loading' | 'error' | 'denied';
  /** For example "your savings goals". */
  subject: string;
  onRetry: () => void;
}) {
  if (kind === 'loading') {
    return <p className="dp__notice" role="status">Loading {subject}…</p>;
  }
  if (kind === 'denied') {
    return (
      <div className="dp__notice dp__notice--error" role="alert">
        <h3>Access denied</h3>
        <p>Sign in with an active customer demo session to see {subject}.</p>
      </div>
    );
  }
  return (
    <div className="dp__notice dp__notice--error" role="alert">
      <h3>We could not load {subject}</h3>
      <p>The simulated request failed. Your data is unchanged.</p>
      <button type="button" className="dp__button" onClick={onRetry}>Try again</button>
    </div>
  );
}
