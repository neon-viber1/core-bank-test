import {
  CoreBankMock,
  maskAccountIdentifier,
  MockError,
  type Beneficiary,
} from '../../mocks/coreBankMock';
import './beneficiaries.css';

const mock = new CoreBankMock();
let session = mock.signIn();
let editorBeneficiaryId: string | null = null;
let pendingDeactivationId: string | null = null;
let paymentSequence = 1;

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('The application root is missing.');
}
const appRoot = root;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });
}

function displayBeneficiary(beneficiary: Beneficiary): string {
  return `${escapeHtml(beneficiary.name)} · ${maskAccountIdentifier(beneficiary.accountIdentifier)}`;
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof MockError && error.code === 'unauthorized';
}

function renderSessionExpired(): void {
  editorBeneficiaryId = null;
  pendingDeactivationId = null;
  appRoot.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#beneficiaries" aria-label="Core Bank home"><span class="brand-mark" aria-hidden="true">C</span>Core Bank</a>
      <span class="simulation-badge"><span aria-hidden="true">●</span> Simulation</span>
    </header>
    <main class="page-shell">
      <section class="payment-panel" role="alert" id="session-expired">
        <h1>Your demo session has expired</h1>
        <p class="intro">Nothing was changed. Start a new simulated session to continue managing beneficiaries.</p>
        <button class="button button-primary" type="button" data-action="restart-session">Start new demo session</button>
      </section>
    </main>`;
  appRoot.querySelector<HTMLButtonElement>('[data-action="restart-session"]')?.focus();
}

function render(): void {
  let beneficiaries: Beneficiary[];
  try {
    beneficiaries = mock.listBeneficiaries(session);
  } catch (error) {
    if (isUnauthorized(error)) {
      renderSessionExpired();
      return;
    }
    throw error;
  }
  const activeBeneficiaries = beneficiaries.filter((beneficiary) => beneficiary.active);
  const cards = beneficiaries
    .map(
      (beneficiary) => `
        <article class="beneficiary-card" data-beneficiary-id="${escapeHtml(beneficiary.id)}">
          <div class="beneficiary-icon" aria-hidden="true">${escapeHtml(beneficiary.name.slice(0, 1).toUpperCase())}</div>
          <div class="beneficiary-details">
            <h2>${escapeHtml(beneficiary.name)}</h2>
            <p class="account-mask" aria-label="Account ending ${escapeHtml(beneficiary.accountIdentifier.slice(-4))}">${maskAccountIdentifier(beneficiary.accountIdentifier)}</p>
          </div>
          <span class="status ${beneficiary.active ? 'status-active' : 'status-inactive'}">${beneficiary.active ? 'Active' : 'Inactive'}</span>
          <div class="card-actions">
            <button class="button button-quiet" type="button" data-action="edit" data-id="${escapeHtml(beneficiary.id)}">Edit</button>
            ${beneficiary.active ? `<button class="button button-danger-quiet" type="button" data-action="deactivate" data-id="${escapeHtml(beneficiary.id)}">Deactivate</button>` : ''}
          </div>
        </article>`,
    )
    .join('');

  appRoot.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#beneficiaries" aria-label="Core Bank home"><span class="brand-mark" aria-hidden="true">C</span>Core Bank</a>
      <nav aria-label="Main navigation"><a class="nav-current" href="#beneficiaries" aria-current="page">Beneficiaries</a></nav>
      <span class="simulation-badge"><span aria-hidden="true">●</span> Simulation</span>
    </header>
    <main class="page-shell">
      <div class="page-heading">
        <div>
          <p class="eyebrow">PAYMENTS</p>
          <h1>Beneficiaries</h1>
          <p class="intro">Manage who you can pay. Account details are shown in masked form.</p>
        </div>
        <button class="button button-primary" type="button" data-action="create"><span aria-hidden="true">＋</span> Add beneficiary</button>
      </div>

      <section class="payment-panel" aria-labelledby="payment-heading">
        <div class="section-heading">
          <div><p class="eyebrow">QUICK ACTION</p><h2 id="payment-heading">Make a simulated payment</h2></div>
          <span class="panel-icon" aria-hidden="true">↗</span>
        </div>
        <form id="payment-form" class="payment-form">
          <label class="field payment-beneficiary-field" for="payment-beneficiary">Pay to
            <select id="payment-beneficiary" name="beneficiaryId" required>
              <option value="">Choose an active beneficiary</option>
              ${activeBeneficiaries.map((beneficiary) => `<option value="${escapeHtml(beneficiary.id)}">${displayBeneficiary(beneficiary)}</option>`).join('')}
            </select>
          </label>
          <label class="field payment-amount-field" for="payment-amount">Amount
            <span class="amount-input"><span aria-hidden="true">€</span><input id="payment-amount" name="amount" inputmode="decimal" value="25.00" required aria-describedby="payment-amount-hint" /></span>
            <span class="field-hint" id="payment-amount-hint">Available balance €1,000.00</span>
          </label>
          <button class="button button-primary payment-submit" type="submit" ${activeBeneficiaries.length ? '' : 'disabled'}>Continue</button>
        </form>
        <p class="payment-result" id="payment-result" role="status" aria-live="polite"></p>
      </section>

      <section class="beneficiary-section" aria-labelledby="list-heading">
        <div class="section-heading list-heading"><div><h2 id="list-heading">Your beneficiaries</h2><p class="section-subtitle">${beneficiaries.length} saved recipient${beneficiaries.length === 1 ? '' : 's'}</p></div></div>
        <div class="beneficiary-list">${cards}</div>
        <p class="simulation-note"><span aria-hidden="true">ⓘ</span> This is a simulation. Account details are synthetic and are not verified against a bank.</p>
      </section>
    </main>
    <dialog class="dialog" id="beneficiary-dialog" aria-labelledby="dialog-title"></dialog>
    <dialog class="dialog confirm-dialog" id="deactivation-dialog" aria-labelledby="deactivation-title">
      <div class="dialog-mark dialog-mark-warning" aria-hidden="true">!</div>
      <p class="eyebrow">CONFIRM CHANGE</p>
      <h2 id="deactivation-title">Deactivate beneficiary?</h2>
      <p id="deactivation-description">This beneficiary will no longer be available for new payments.</p>
      <div class="confirm-recipient" id="deactivation-recipient"></div>
      <div class="dialog-actions">
        <button class="button button-secondary" type="button" data-action="cancel-deactivation">Keep active</button>
        <button class="button button-danger" type="button" data-action="confirm-deactivation">Deactivate</button>
      </div>
    </dialog>`;

  appRoot.querySelector<HTMLDialogElement>('#beneficiary-dialog')?.addEventListener('close', () => {
    editorBeneficiaryId = null;
  }, { once: true });
}

function openEditor(beneficiary?: Beneficiary): void {
  editorBeneficiaryId = beneficiary?.id ?? null;
  const dialog = root?.querySelector<HTMLDialogElement>('#beneficiary-dialog');
  if (!dialog) return;

  dialog.innerHTML = `
    <button class="dialog-close" type="button" aria-label="Close form" data-action="close-editor">×</button>
    <p class="eyebrow">${beneficiary ? 'BENEFICIARY DETAILS' : 'NEW RECIPIENT'}</p>
    <h2 id="dialog-title">${beneficiary ? 'Edit beneficiary' : 'Add beneficiary'}</h2>
    <p class="dialog-intro">Enter synthetic details for this simulation.</p>
    <form id="beneficiary-form" novalidate>
      <label class="field" for="beneficiary-name">Beneficiary name
        <input id="beneficiary-name" name="name" autocomplete="name" value="${escapeHtml(beneficiary?.name ?? '')}" aria-describedby="beneficiary-name-error" required />
        <span class="field-error" id="beneficiary-name-error"></span>
      </label>
      ${beneficiary ? `<p class="current-account">Current simulated account <span>${maskAccountIdentifier(beneficiary.accountIdentifier)}</span></p>` : ''}
      <label class="field" for="beneficiary-account">${beneficiary ? 'Replace account identifier (optional)' : 'Simulated account identifier'}
        <input id="beneficiary-account" name="accountIdentifier" autocomplete="off" placeholder="${beneficiary ? 'Leave blank to keep current' : 'For example, SIMACCT4821'}" aria-describedby="beneficiary-account-help beneficiary-account-error" />
        <span class="field-hint" id="beneficiary-account-help">Use 5–34 letters and numbers. Spaces are ignored; this is not a bank-account check.</span>
        <span class="field-error" id="beneficiary-account-error"></span>
      </label>
      <div class="dialog-actions">
        <button class="button button-secondary" type="button" data-action="close-editor">Cancel</button>
        <button class="button button-primary" type="submit">${beneficiary ? 'Save changes' : 'Save beneficiary'}</button>
      </div>
    </form>`;
  dialog.showModal();
  dialog.querySelector<HTMLInputElement>('#beneficiary-name')?.focus();
}

function setValidationErrors(nameMessage: string, accountMessage: string): void {
  const nameField = root?.querySelector<HTMLInputElement>('#beneficiary-name');
  const accountField = root?.querySelector<HTMLInputElement>('#beneficiary-account');
  const nameError = root?.querySelector<HTMLSpanElement>('#beneficiary-name-error');
  const accountError = root?.querySelector<HTMLSpanElement>('#beneficiary-account-error');
  if (!nameField || !accountField || !nameError || !accountError) return;

  nameError.textContent = nameMessage;
  accountError.textContent = accountMessage;
  nameField.setAttribute('aria-invalid', String(Boolean(nameMessage)));
  accountField.setAttribute('aria-invalid', String(Boolean(accountMessage)));
  if (nameMessage) nameField.focus();
  else if (accountMessage) accountField.focus();
}

function onRootClick(event: MouseEvent): void {
  try {
    handleRootClick(event);
  } catch (error) {
    if (!isUnauthorized(error)) throw error;
    renderSessionExpired();
  }
}

function handleRootClick(event: MouseEvent): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest<HTMLButtonElement>('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const beneficiaryId = button.dataset.id;

  if (action === 'restart-session') {
    session = mock.signIn();
    render();
    return;
  }
  if (action === 'create') openEditor();
  if (action === 'edit' && beneficiaryId) {
    const beneficiary = mock.listBeneficiaries(session).find((item) => item.id === beneficiaryId);
    if (beneficiary) openEditor(beneficiary);
  }
  if (action === 'close-editor') root?.querySelector<HTMLDialogElement>('#beneficiary-dialog')?.close();
  if (action === 'deactivate' && beneficiaryId) {
    const beneficiary = mock.listBeneficiaries(session).find((item) => item.id === beneficiaryId);
    const dialog = root?.querySelector<HTMLDialogElement>('#deactivation-dialog');
    if (beneficiary && dialog) {
      pendingDeactivationId = beneficiaryId;
      const recipient = dialog.querySelector<HTMLDivElement>('#deactivation-recipient');
      if (recipient) recipient.textContent = `${beneficiary.name} · ${maskAccountIdentifier(beneficiary.accountIdentifier)}`;
      dialog.showModal();
      dialog.querySelector<HTMLButtonElement>('[data-action="cancel-deactivation"]')?.focus();
    }
  }
  if (action === 'cancel-deactivation') {
    pendingDeactivationId = null;
    root?.querySelector<HTMLDialogElement>('#deactivation-dialog')?.close();
  }
  if (action === 'confirm-deactivation' && pendingDeactivationId) {
    mock.deactivateBeneficiary(session, pendingDeactivationId);
    pendingDeactivationId = null;
    render();
  }
}

function onRootSubmit(event: SubmitEvent): void {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();

  if (form.id === 'beneficiary-form') {
    const values = new FormData(form);
    const name = String(values.get('name') ?? '');
    const accountIdentifier = String(values.get('accountIdentifier') ?? '');
    try {
      if (editorBeneficiaryId) {
        mock.editBeneficiary(session, editorBeneficiaryId, { name, accountIdentifier });
      } else {
        mock.createBeneficiary(session, { name, accountIdentifier });
      }
      root?.querySelector<HTMLDialogElement>('#beneficiary-dialog')?.close();
      render();
    } catch (error) {
      if (isUnauthorized(error)) {
        renderSessionExpired();
        return;
      }
      if (error instanceof MockError && error.code === 'validation') {
        const accountError = error.message.includes('account identifier') || error.message.includes('Use 5')
          ? error.message
          : '';
        setValidationErrors(accountError ? '' : error.message, accountError);
      }
    }
    return;
  }

  if (form.id === 'payment-form') {
    const values = new FormData(form);
    const beneficiaryId = String(values.get('beneficiaryId') ?? '');
    const amountText = String(values.get('amount') ?? '').trim();
    const amount = Number(amountText.replace(',', '.'));
    const result = root?.querySelector<HTMLParagraphElement>('#payment-result');
    try {
      const pending = mock.submitPayment(
        session,
        beneficiaryId,
        Math.round(amount * 100),
        `browser-payment-${paymentSequence++}`,
      );
      const completed = mock.executePayment(session, pending.id);
      if (result) {
        result.textContent = completed.status === 'posted'
          ? `Payment simulated. Reference ${completed.id}. No real payment was sent.`
          : 'Payment could not be completed.';
        result.className = 'payment-result is-visible';
      }
    } catch (error) {
      if (isUnauthorized(error)) {
        renderSessionExpired();
        return;
      }
      if (result) {
        result.textContent = error instanceof Error ? error.message : 'Payment could not be completed.';
        result.className = 'payment-result is-visible is-error';
      }
    }
  }
}

root.addEventListener('click', onRootClick);
root.addEventListener('submit', onRootSubmit);
root.addEventListener('close', (event) => {
  if (event.target instanceof HTMLDialogElement && event.target.id === 'deactivation-dialog') {
    pendingDeactivationId = null;
  }
}, true);
render();
