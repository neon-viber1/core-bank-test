import { createIdempotencyKeyManager, createMockTransferAdapter, TransferError, type TransferPayload } from '../../mocks/transfers/adapter.ts';
import { getStore, type DemoSession, type RepositoryStore } from '../../mocks/repository/index.ts';
import { createTransferPayload, formatEuro, validateTransfer, type TransferValues } from './transfer.ts';

const contentOwners = new WeakMap<HTMLElement, symbol>();

export type MountTransferJourneyOptions = {
  session: DemoSession;
  store?: RepositoryStore;
};

export function mountTransferJourney(container: HTMLElement, { session, store = getStore() }: MountTransferJourneyOptions): () => void {
  const content = container.querySelector<HTMLElement>('#journey-content');
  const progressItems = [...container.querySelectorAll<HTMLElement>('.steps li')];
  if (!content || progressItems.length !== 3) throw new Error('The transfer journey container is incomplete.');

  const owner = Symbol('transfer-journey');
  let mounted = true;
  contentOwners.set(content, owner);
  const isCurrentMount = () => mounted && contentOwners.get(content) === owner;
  const unmount = () => {
    mounted = false;
    if (contentOwners.get(content) !== owner) return;
    contentOwners.delete(content);
    content.replaceChildren();
    progressItems.forEach((item) => {
      item.classList.remove('active');
      item.removeAttribute('aria-current');
    });
  };

  const adapter = createMockTransferAdapter({ store });
  try {
    adapter.authorizeSession(session);
  } catch {
    setStep(0);
    content.innerHTML = '<section class="card"><h2>Transfer unavailable</h2><p class="alert" role="alert">Sign in with an active customer demo session to view transfer details.</p></section>';
    return unmount;
  }

  const customerId = session.customerId;
  const accounts = store.accounts
    .filter((account) => account.customerId === customerId)
    .map((account) => ({
      ...account,
      name: `${account.kind === 'checking' ? 'Everyday checking' : 'Savings account'} · ${account.maskedNumber}`,
    }));
  const beneficiaries = store.beneficiaries
    .filter((beneficiary) => beneficiary.customerId === customerId)
    .map((beneficiary) => ({ ...beneficiary, name: `${beneficiary.name} · ${beneficiary.maskedAccountNumber}` }));
  const keys = createIdempotencyKeyManager();
  const values: TransferValues = { sourceAccountId: '', beneficiaryId: '', amount: '', reference: '' };
  let activePayload: TransferPayload | undefined;
  let activeKey: string | undefined;
  let attempt = 0;
  let submitting = false;
  let lastOutcome: 'success' | 'timeout_once' | 'insufficient_funds' | 'session_expired' | 'access_denied' = 'success';
  let quote: Awaited<ReturnType<typeof adapter.quote>> = {
    fee: { minor: 0, currency: 'EUR' },
    deliveryEstimate: '1 business day',
    simulated: true,
  };

  renderForm();

  return unmount;

  function renderForm(errors: Partial<Record<keyof TransferValues, string>> = {}): void {
    if (!isCurrentMount()) return;
    setStep(0);
    content!.innerHTML = `
      <form class="card" id="transfer-form" novalidate>
        <h2>Transfer details</h2>
        <p class="card-lead">Choose where the money comes from and who should receive it.</p>
        <div class="field">
          <label for="sourceAccountId">From account</label>
          <select id="sourceAccountId" name="sourceAccountId" ${invalid(errors.sourceAccountId)} ${describedBy('sourceAccountId', errors)}>
            <option value="">Select an account</option>
            ${accounts.map((account) => {
              const availableBalance = store.accounts.find((item) => item.id === account.id)!.availableBalance;
              return `<option value="${escapeHtml(account.id)}" ${selected(values.sourceAccountId, account.id)}>${escapeHtml(account.name)} · ${formatEuro(availableBalance)} available</option>`;
            }).join('')}
          </select>${errorText('sourceAccountId', errors)}
        </div>
        <div class="field">
          <label for="beneficiaryId">To beneficiary</label>
          <select id="beneficiaryId" name="beneficiaryId" ${invalid(errors.beneficiaryId)} ${describedBy('beneficiaryId', errors)}>
            <option value="">Select a beneficiary</option>
          ${beneficiaries.map((beneficiary) => `<option value="${escapeHtml(beneficiary.id)}" ${selected(values.beneficiaryId, beneficiary.id)}>${escapeHtml(beneficiary.name)}</option>`).join('')}
          </select>${errorText('beneficiaryId', errors)}
        </div>
        <div class="row">
          <div class="field">
            <label for="amount">Amount</label>
            <div class="currency-control"><span>€</span><input id="amount" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${escapeHtml(values.amount)}" aria-describedby="amount-hint${errors.amount ? ' amount-error' : ''}" ${invalid(errors.amount)}></div>
            ${errorText('amount', errors)}
          </div>
          <div class="field">
            <label for="reference">Reference <span class="optional">(optional)</span></label>
            <input id="reference" name="reference" type="text" maxlength="80" placeholder="What is this transfer for?" value="${escapeHtml(values.reference)}" ${invalid(errors.reference)} ${describedBy('reference', errors)}>
            ${errorText('reference', errors)}
          </div>
        </div>
        <p class="hint" id="amount-hint">EUR only · Up to two decimal places</p>
        <div class="actions"><button class="button button-primary" type="submit">Review transfer <span aria-hidden="true">→</span></button></div>
      </form>
      <label class="demo-controls" for="demo-outcome">Simulated response
        <select id="demo-outcome">
          <option value="success">Normal confirmation</option>
          <option value="timeout_once">Delayed response, then retry</option>
          <option value="insufficient_funds">Insufficient funds</option>
          <option value="session_expired">Expired demo session</option>
          <option value="access_denied">Access denied</option>
        </select>
      </label>`;

    content!.querySelector<HTMLFormElement>('#transfer-form')!.addEventListener('submit', (event) => {
      event.preventDefault();
      saveValues();
      const nextErrors = validateTransfer(values);
      if (Object.keys(nextErrors).length) {
        renderForm(nextErrors);
        content!.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
        return;
      }
      lastOutcome = content!.querySelector<HTMLSelectElement>('#demo-outcome')!.value as typeof lastOutcome;
      activePayload = createTransferPayload(values);
      activeKey = keys.forTransfer(customerId, activePayload);
      void renderReview();
    });

    content!.querySelectorAll('select, input').forEach((field) => {
      field.addEventListener('input', saveValues);
      field.addEventListener('change', saveValues);
    });
  }

  async function renderReview(error = ''): Promise<void> {
    const nextQuote = await adapter.quote();
    if (!isCurrentMount()) return;
    quote = nextQuote;
    setStep(1);
    if (!activePayload) return;
    const payload = activePayload;
    const source = accounts.find(({ id }) => id === payload.sourceAccountId);
    const beneficiary = beneficiaries.find(({ id }) => id === payload.beneficiaryId);
    if (!source || !beneficiary) return;
    const message = error ? `<div class="alert" role="alert"><strong>Transfer not confirmed</strong>${escapeHtml(error)}</div>` : '';
    content!.innerHTML = `
      <section class="card" aria-labelledby="review-heading">
        <h2 id="review-heading">Review your transfer</h2>
        <p class="card-lead">Check the details before confirming.</p>
        ${message}
        <dl class="summary">
          <div class="summary-row"><dt>From</dt><dd>${escapeHtml(source.name)}</dd></div>
          <div class="summary-row"><dt>To</dt><dd>${escapeHtml(beneficiary.name)}</dd></div>
          <div class="summary-row"><dt>Reference</dt><dd>${escapeHtml(payload.reference || '—')}</dd></div>
          <div class="summary-row summary-total"><dt>Amount</dt><dd>${formatEuro(payload.amount)}</dd></div>
          <div class="summary-row"><dt>Transfer fee</dt><dd>${formatEuro(quote.fee)}</dd></div>
          <div class="summary-row"><dt>Estimated delivery</dt><dd>${escapeHtml(quote.deliveryEstimate)}</dd></div>
        </dl>
        <p class="estimate"><span class="icon" aria-hidden="true">ⓘ</span><span>${quote.simulated ? 'Fee and delivery estimate are simulated for this demo. No real payment will be made.' : 'Quote provided by the transfer simulation.'}</span></p>
        <div class="actions">
          <button class="button button-secondary" id="edit-transfer" type="button">← Edit details</button>
          <button class="button button-primary" id="confirm-transfer" type="button">Confirm transfer <span aria-hidden="true">→</span></button>
        </div>
      </section>`;
    content!.querySelector<HTMLButtonElement>('#edit-transfer')!.addEventListener('click', () => renderForm());
    content!.querySelector<HTMLButtonElement>('#confirm-transfer')!.addEventListener('click', confirmTransfer);
  }

  async function confirmTransfer(event: Event): Promise<void> {
    if (!isCurrentMount() || submitting) return;
    if (!activeKey || !activePayload) return;
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    button.textContent = 'Confirming…';
    content!.querySelector<HTMLButtonElement>('#edit-transfer')?.setAttribute('disabled', '');
    const token = ++attempt;
    submitting = true;
    const submitted = { idempotencyKey: activeKey, payload: activePayload, outcome: lastOutcome };
    const isCurrentAttempt = () => isCurrentMount() && token === attempt && activeKey === submitted.idempotencyKey && activePayload === submitted.payload;
    try {
      const receipt = await adapter.submit({ session, ...submitted });
      submitting = false;
      if (!isCurrentAttempt()) return;
      renderReceipt(receipt);
    } catch (error) {
      submitting = false;
      if (!isCurrentAttempt()) return;
      const message = error instanceof TransferError ? error.message : 'Something went wrong. Please try again.';
      void renderReview(message);
    }
  }

  function renderReceipt(receipt: Awaited<ReturnType<typeof adapter.submit>>): void {
    if (!isCurrentMount()) return;
    setStep(2);
    const source = accounts.find(({ id }) => id === receipt.sourceAccountId);
    const beneficiary = beneficiaries.find(({ id }) => id === receipt.beneficiaryId);
    if (!source || !beneficiary) return;
    content!.innerHTML = `
      <section class="card" aria-labelledby="receipt-heading">
        <div class="receipt-mark" aria-hidden="true">✓</div>
        <h2 id="receipt-heading" tabindex="-1">Transfer submitted</h2>
        <p class="card-lead">Your simulated transfer was submitted. Keep this receipt for your records.</p>
        <div class="receipt-reference"><span>Payment reference</span><strong>${escapeHtml(receipt.paymentReference)}</strong></div>
        <div class="receipt-reference"><span>Status</span><strong>${escapeHtml(receipt.status)}</strong></div>
        <dl class="summary">
          <div class="summary-row"><dt>From</dt><dd>${escapeHtml(source.name)}</dd></div>
          <div class="summary-row"><dt>To</dt><dd>${escapeHtml(beneficiary.name)}</dd></div>
          <div class="summary-row"><dt>Transfer amount</dt><dd>${formatEuro(receipt.amount)}</dd></div>
          <div class="summary-row"><dt>Reference</dt><dd>${escapeHtml(receipt.reference || '—')}</dd></div>
          <div class="summary-row"><dt>Transfer fee</dt><dd>${formatEuro(quote.fee)}</dd></div>
          <div class="summary-row"><dt>Estimated delivery</dt><dd>${escapeHtml(quote.deliveryEstimate)}</dd></div>
        </dl>
        <p class="estimate"><span class="icon" aria-hidden="true">ⓘ</span><span>This is a simulated receipt. No real payment was made.</span></p>
        <div class="actions"><button class="button button-primary" id="new-transfer" type="button">Make another transfer</button></div>
      </section>`;
    content!.querySelector<HTMLButtonElement>('#new-transfer')!.addEventListener('click', () => {
      Object.assign(values, { sourceAccountId: '', beneficiaryId: '', amount: '', reference: '' });
      activePayload = undefined;
      activeKey = undefined;
      keys.clear();
      renderForm();
    });
    content!.querySelector<HTMLElement>('#receipt-heading')!.focus();
  }

  function saveValues(): void {
    const form = content!.querySelector<HTMLFormElement>('#transfer-form');
    if (form) Object.assign(values, Object.fromEntries(new FormData(form)));
  }

  function setStep(index: number): void {
    if (!isCurrentMount()) return;
    progressItems.forEach((item, itemIndex) => {
      item.classList.toggle('active', itemIndex === index);
      if (itemIndex === index) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
  }
}

function selected(value: string, option: string): string { return value === option ? 'selected' : ''; }
function invalid(error: string | undefined): string { return error ? 'aria-invalid="true"' : ''; }
function errorText(name: keyof TransferValues, errors: Partial<Record<keyof TransferValues, string>>): string { return errors[name] ? `<p class="field-error" id="${name}-error" role="alert">${errors[name]}</p>` : ''; }
function describedBy(name: keyof TransferValues, errors: Partial<Record<keyof TransferValues, string>>): string { return errors[name] ? `aria-describedby="${name}-error"` : ''; }
function escapeHtml(value: string): string { return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character); }
