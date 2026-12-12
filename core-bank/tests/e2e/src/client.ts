type Demo = { accounts: { email: string; name: string; role: string }[]; code: string };
type Account = { id: string; name: string; maskedNumber: string; current: { minor: number }; available: { minor: number } };
type Beneficiary = { id: string; name: string; maskedNumber: string };
type Dashboard = { customer: { name: string; role: string }; accounts: Account[]; beneficiaries: Beneficiary[] };
type Activity = { label: string; amount: { minor: number }; status: string; at: string };
type Transfer = { sourceAccountId: string; beneficiaryId: string; amountMinor: number; currency: string; idempotencyKey: string };

const app = document.querySelector<HTMLElement>('#app')!;
let sessionId = localStorage.getItem('synthetic-session') ?? '';
let dashboard: Dashboard | undefined;
let transfer: Transfer | undefined;
let selectedPayment: { id: string; reference: string; status: string } | undefined;
let notice = '';
let transferCounter = 0;
let activityRequest = 0;
const resendCooldownUntil: Record<string, number> = {};
let resendCooldownTimer: ReturnType<typeof setInterval> | undefined;

const money = (minor: number) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(minor / 100);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', ...(sessionId ? { 'x-session-id': sessionId } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.message ?? 'Something went wrong.'), { status: response.status, result });
  return result as T;
}

function renderLogin(demo: Demo, error = '', selectedEmail = demo.accounts[0].email): void {
  if (resendCooldownTimer) {
    clearInterval(resendCooldownTimer);
    resendCooldownTimer = undefined;
  }
  app.innerHTML = `
    <main class="login-wrap">
      <section class="login-card" aria-labelledby="login-title">
        <div class="eyebrow">A safe space to explore</div>
        <h1 id="login-title">Welcome to Core Bank</h1>
        <p class="muted">Sign in with a synthetic demo profile. Nothing here connects to a real bank.</p>
        <div class="demo-note"><strong>Demo sign-in</strong><span>Account: <code>demo.customer@corebank.test</code></span><span>One-time code: <code>246810</code></span></div>
        <form id="login-form" novalidate>
          <label for="email">Demo account</label>
          <select id="email" name="email" aria-label="Demo account">
            ${demo.accounts.map((item) => `<option value="${escapeHtml(item.email)}" ${item.email === selectedEmail ? 'selected' : ''}>${escapeHtml(item.name)}${item.role === 'operations' ? ' · Operations' : ''}</option>`).join('')}
          </select>
          <label for="code">Simulated one-time code</label>
          <input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" value="${escapeHtml(demo.code)}" aria-describedby="code-help">
          <span id="code-help" class="hint">This displayed code is for simulation only.</span>
          <button id="resend-code" class="text-button" type="button">Request a new code</button>
          <span id="code-status" class="hint" role="status"></span>
          ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
          <button class="primary" type="submit">Sign in securely <span aria-hidden="true">→</span></button>
        </form>
      </section>
    </main>`;
  const emailInput = document.querySelector<HTMLSelectElement>('#email')!;
  const submitButton = document.querySelector<HTMLButtonElement>('#login-form button[type="submit"]')!;
  const resendButton = document.querySelector<HTMLButtonElement>('#resend-code')!;
  const remainingSeconds = (): number => Math.max(0, Math.ceil(((resendCooldownUntil[emailInput.value] ?? 0) - Date.now()) / 1_000));
  const updateResendCooldown = (): void => {
    const secondsRemaining = remainingSeconds();
    resendButton.disabled = secondsRemaining > 0;
    resendButton.textContent = secondsRemaining > 0 ? `Request a new code (${secondsRemaining}s)` : 'Request a new code';
  };
  const startResendCooldown = (): void => {
    resendCooldownUntil[emailInput.value] = Date.now() + 30_000;
    updateResendCooldown();
  };
  updateResendCooldown();
  resendCooldownTimer = setInterval(updateResendCooldown, 1_000);
  const requestCode = async (): Promise<void> => {
    if (remainingSeconds() > 0) return;
    submitButton.disabled = true;
    resendButton.disabled = true;
    try {
      await api('/api/auth/code', { email: emailInput.value });
      document.querySelector<HTMLElement>('#code-status')!.textContent = 'A new simulated code is ready.';
      document.querySelector<HTMLInputElement>('#code')!.value = demo.code;
      startResendCooldown();
    } catch (failure) {
      document.querySelector<HTMLElement>('#code-status')!.textContent = failure instanceof Error ? failure.message : 'Unable to request a new code.';
    } finally {
      submitButton.disabled = false;
      updateResendCooldown();
    }
  };
  // boot() has just requested a code for the preselected account.
  if (!(emailInput.value in resendCooldownUntil)) startResendCooldown();
  emailInput.addEventListener('change', () => {
    document.querySelector<HTMLElement>('#code-status')!.textContent = '';
    updateResendCooldown();
    void requestCode();
  });
  resendButton.addEventListener('click', () => void requestCode());
  document.querySelector<HTMLFormElement>('#login-form')!.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = emailInput.value;
    const code = document.querySelector<HTMLInputElement>('#code')!;
    try {
      const result = await api<{ sessionId: string }>('/api/login', { email, code: code.value });
      if (resendCooldownTimer) clearInterval(resendCooldownTimer);
      resendCooldownTimer = undefined;
      delete resendCooldownUntil[email];
      sessionId = result.sessionId;
      activityRequest += 1;
      transfer = undefined;
      selectedPayment = undefined;
      notice = '';
      localStorage.setItem('synthetic-session', sessionId);
      await loadDashboard();
      renderDashboard();
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Unable to sign in.';
      renderLogin(demo, message, email);
      document.querySelector<HTMLInputElement>('#code')?.focus();
    }
  });
}

async function loadDashboard(): Promise<void> {
  dashboard = await api<Dashboard>('/api/dashboard');
}

function activityMarkup(activity: Activity[]): string {
  return activity.length ? activity.map((item) => `<article class="activity-row"><span class="activity-icon">↗</span><span class="activity-name"><strong>${escapeHtml(item.label)}</strong><small>${new Date(item.at).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })} · ${escapeHtml(item.status)}</small></span><strong class="activity-amount ${item.amount.minor > 0 ? 'positive' : ''}">${item.amount.minor > 0 ? '+' : ''}${money(item.amount.minor)}</strong></article>`).join('') : '<p class="empty">No activity matches that filter.</p>';
}

async function refreshActivity(query: string): Promise<void> {
  const requestNumber = ++activityRequest;
  const requestSessionId = sessionId;
  const activity = await api<Activity[]>(`/api/activity?q=${encodeURIComponent(query)}`);
  if (requestNumber !== activityRequest || requestSessionId !== sessionId) return;
  const list = document.querySelector<HTMLElement>('.activity-list');
  if (list) list.innerHTML = activityMarkup(activity);
}

async function renderDashboard(): Promise<void> {
  if (!dashboard) await loadDashboard();
  const accounts = dashboard!.accounts;
  const isOperations = dashboard!.customer.role === 'operations';
  const activity = isOperations ? [] : await api<Activity[]>(`/api/activity?q=${encodeURIComponent((document.querySelector<HTMLInputElement>('#activity-filter')?.value ?? ''))}`);
  app.innerHTML = `
    <div class="shell">
      <header class="topbar"><a class="brand" href="#overview" aria-label="Core Bank home"><span class="brand-mark">C</span> Core Bank</a>
        <nav aria-label="Main navigation"><a href="#overview" data-view="overview" class="active">Overview</a>${isOperations ? '<a href="#operations" data-view="operations">Operations</a>' : '<a href="#payees" data-view="payees">Payees</a><a href="#transfer" data-view="transfer">Transfer</a>'}</nav>
        <div class="top-actions"><span class="simulation"><i></i> Simulation</span><span class="avatar" aria-label="Signed in as ${escapeHtml(dashboard!.customer.name)}">${escapeHtml(dashboard!.customer.name.split(' ').map((word) => word[0]).join(''))}</span><button id="sign-out" class="text-button">Sign out</button></div>
      </header>
      <main class="page">
        <section class="welcome"><div><div class="eyebrow">Tuesday, 8 December 2026</div><h1>Good afternoon, ${escapeHtml(dashboard!.customer.name.split(' ')[0])}</h1><p class="muted">Here’s your money at a glance.</p></div>${isOperations ? '' : '<button class="primary compact" id="start-transfer">Make a transfer <span aria-hidden="true">→</span></button>'}</section>
        ${notice ? `<p class="notice" role="status">${escapeHtml(notice)}</p>` : ''}
        <section aria-labelledby="accounts-title"><div class="section-heading"><div><h2 id="accounts-title">Your accounts</h2><p class="muted">Current and available balances</p></div><span class="pill">${accounts.length} accounts</span></div>
          <div class="account-grid">${accounts.map((account, index) => `<article class="account-card ${index === 0 ? 'featured' : ''}"><div class="account-top"><span>${index === 0 ? '◉' : '◌'} &nbsp;${escapeHtml(account.name)}</span><span>${escapeHtml(account.maskedNumber)}</span></div><div class="balance-label">Current balance</div><div class="balance">${money(account.current.minor)}</div><div class="available">Available <strong>${money(account.available.minor)}</strong></div></article>`).join('')}</div>
        </section>
        <section class="activity-section" aria-labelledby="activity-title"><div class="section-heading"><div><h2 id="activity-title">Recent activity</h2><p class="muted">A clear view of what’s moved.</p></div><label class="search-wrap"><span class="sr-only">Filter activity</span><span aria-hidden="true">⌕</span><input id="activity-filter" type="search" placeholder="Filter activity" value="${escapeHtml(document.querySelector<HTMLInputElement>('#activity-filter')?.value ?? '')}"></label></div>
          <div class="activity-list">${activityMarkup(activity)}</div>
        </section>
        <section id="flow" class="flow-section" aria-live="polite"></section>
      </main>
      <footer>Core Bank is a fictional banking simulation. No real accounts or payment rails are connected.</footer>
    </div>`;

  document.querySelector('#sign-out')!.addEventListener('click', async () => {
    await api('/api/logout', {});
    sessionId = '';
    activityRequest += 1;
    dashboard = undefined;
    transfer = undefined;
    selectedPayment = undefined;
    notice = '';
    if (resendCooldownTimer) clearInterval(resendCooldownTimer);
    resendCooldownTimer = undefined;
    for (const key of Object.keys(resendCooldownUntil)) delete resendCooldownUntil[key];
    localStorage.removeItem('synthetic-session');
    await boot();
  });
  document.querySelector<HTMLInputElement>('#activity-filter')?.addEventListener('input', (event) => void refreshActivity((event.currentTarget as HTMLInputElement).value));
  document.querySelector('#start-transfer')?.addEventListener('click', () => renderTransfer());
  document.querySelector<HTMLAnchorElement>('[data-view="transfer"]')?.addEventListener('click', (event) => { event.preventDefault(); renderTransfer(); });
  document.querySelector<HTMLAnchorElement>('[data-view="payees"]')?.addEventListener('click', (event) => { event.preventDefault(); renderPayees(); });
  document.querySelector<HTMLAnchorElement>('[data-view="operations"]')?.addEventListener('click', async (event) => { event.preventDefault(); await renderOperations(); });
  document.querySelector<HTMLAnchorElement>('[data-view="overview"]')?.addEventListener('click', (event) => { event.preventDefault(); void renderDashboard(); });
}

function renderPayees(): void {
  const flow = document.querySelector<HTMLElement>('#flow')!;
  flow.innerHTML = `<section class="flow-card"><div class="eyebrow">Your recipients</div><h2>Manage payees</h2><p class="muted">All details are synthetic and masked.</p><ul class="payee-list">${dashboard!.beneficiaries.map((item) => `<li><span class="payee-avatar">${escapeHtml(item.name.split(' ').map((word) => word[0]).join(''))}</span><span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.maskedNumber)}</small></span></li>`).join('')}</ul><h3>Add a payee</h3><form id="payee-form" novalidate><label for="payee-name">Payee name</label><input id="payee-name" autocomplete="off" placeholder="e.g. Riley Chen"><label for="payee-digits">Synthetic account · last four digits</label><input id="payee-digits" inputmode="numeric" maxlength="4" placeholder="0000"><p id="payee-error" class="error" role="alert"></p><button class="primary" type="submit">Save payee</button></form></section>`;
  document.querySelector<HTMLFormElement>('#payee-form')!.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = document.querySelector<HTMLInputElement>('#payee-name')!;
    const digits = document.querySelector<HTMLInputElement>('#payee-digits')!;
    const invalid = name.value.trim().length < 2 ? name : !/^\d{4}$/.test(digits.value) ? digits : undefined;
    if (invalid) { document.querySelector('#payee-error')!.textContent = 'Check the payee name and four-digit synthetic account.'; invalid.focus(); return; }
    try {
      const payee = await api<Beneficiary>('/api/beneficiaries', { name: name.value, accountDigits: digits.value });
      dashboard!.beneficiaries.push(payee);
      notice = `${payee.name} was added to your payees.`;
      renderPayees();
    } catch (failure) { document.querySelector('#payee-error')!.textContent = failure instanceof Error ? failure.message : 'Unable to add payee.'; }
  });
}

function renderTransfer(error = ''): void {
  notice = '';
  document.querySelector('.notice')?.remove();
  const flow = document.querySelector<HTMLElement>('#flow')!;
  if (dashboard!.customer.role !== 'customer' || !dashboard!.accounts.length || !dashboard!.beneficiaries.length) {
    flow.innerHTML = '<p class="error" role="alert">Transfers are available only to customer demo profiles with an account and payee.</p>';
    return;
  }
  if (selectedPayment && selectedPayment.status === 'posted') { renderReceipt(selectedPayment); return; }
  const existing = transfer;
  flow.innerHTML = `<section class="flow-card" aria-labelledby="transfer-title"><div class="step-label">STEP 1 OF 2 <span>·</span> Transfer details</div><h2 id="transfer-title">Send money</h2><p class="muted">Move money to someone you trust.</p><form id="transfer-form" novalidate>
    <label for="source">From account</label><select id="source">${dashboard!.accounts.map((account) => `<option value="${account.id}" ${existing?.sourceAccountId === account.id ? 'selected' : ''}>${escapeHtml(account.name)} · ${account.maskedNumber} · ${money(account.available.minor)} available</option>`).join('')}</select>
    <label for="beneficiary">To payee</label><select id="beneficiary">${dashboard!.beneficiaries.map((payee) => `<option value="${payee.id}" ${existing?.beneficiaryId === payee.id ? 'selected' : ''}>${escapeHtml(payee.name)} · ${escapeHtml(payee.maskedNumber)}</option>`).join('')}</select>
    <label for="amount">Amount</label><div class="amount-input"><span>€</span><input id="amount" inputmode="decimal" value="${existing ? (existing.amountMinor / 100).toFixed(2) : '25.00'}" aria-describedby="amount-hint"><span>EUR</span></div><span id="amount-hint" class="hint"></span>
    <div class="review-preview"><span>Transfer fee</span><strong>€0.00</strong><span>Estimated delivery</span><strong>Today · simulated instantly</strong></div>
    <p id="transfer-error" class="error" role="alert">${escapeHtml(error)}</p><button id="review-transfer" class="primary" type="submit">Review transfer <span aria-hidden="true">→</span></button></form></section>`;
  const sourceSelect = document.querySelector<HTMLSelectElement>('#source')!;
  const showAvailable = (): void => {
    const account = dashboard!.accounts.find((item) => item.id === sourceSelect.value);
    document.querySelector('#amount-hint')!.textContent = account ? `Available balance: ${money(account.available.minor)}` : '';
  };
  sourceSelect.addEventListener('change', showAvailable);
  showAvailable();
  document.querySelector<HTMLFormElement>('#transfer-form')!.addEventListener('submit', (event) => {
    event.preventDefault();
    const amountInput = document.querySelector<HTMLInputElement>('#amount')!;
    const amount = Number(amountInput.value.replace(',', '.'));
    if (!Number.isFinite(amount) || !Number.isSafeInteger(Math.round(amount * 100)) || Math.round(amount * 100) <= 0) { amountInput.focus(); document.querySelector('#transfer-error')!.textContent = 'Enter an amount greater than €0.00.'; return; }
    const sourceAccountId = document.querySelector<HTMLSelectElement>('#source')!.value;
    const beneficiaryId = document.querySelector<HTMLSelectElement>('#beneficiary')!.value;
    const amountMinor = Math.round(amount * 100);
    const unchanged = existing?.sourceAccountId === sourceAccountId && existing.beneficiaryId === beneficiaryId && existing.amountMinor === amountMinor;
    transfer = {
      sourceAccountId,
      beneficiaryId,
      amountMinor,
      currency: 'EUR',
      idempotencyKey: unchanged ? existing.idempotencyKey : `demo-transfer-${String(++transferCounter).padStart(3, '0')}`,
    };
    void renderReview();
  });
}

async function renderReview(error = ''): Promise<void> {
  if (!transfer) return renderTransfer();
  const source = dashboard!.accounts.find((item) => item.id === transfer!.sourceAccountId);
  const beneficiary = dashboard!.beneficiaries.find((item) => item.id === transfer!.beneficiaryId);
  if (!source || !beneficiary) {
    transfer = undefined;
    return renderTransfer('Choose an account and payee available to this demo profile.');
  }
  let reference: string;
  try {
    ({ reference } = await api<{ reference: string }>('/api/transfers/preview-reference', transfer));
  } catch (failure) {
    renderTransfer(failure instanceof Error ? failure.message : 'The transfer could not be reviewed.');
    document.querySelector<HTMLInputElement>('#amount')?.focus();
    return;
  }
  const flow = document.querySelector<HTMLElement>('#flow')!;
  flow.innerHTML = `<section class="flow-card" aria-labelledby="review-title"><div class="step-label">STEP 2 OF 2 <span>·</span> Review</div><h2 id="review-title">Check the details</h2><p class="muted">Make sure everything looks right before you send.</p><dl class="review-list"><div><dt>From</dt><dd>${escapeHtml(source.name)} · ${escapeHtml(source.maskedNumber)}</dd></div><div><dt>To</dt><dd>${escapeHtml(beneficiary.name)} · ${escapeHtml(beneficiary.maskedNumber)}</dd></div><div><dt>Amount</dt><dd>${money(transfer.amountMinor)}</dd></div><div><dt>Fee</dt><dd>€0.00</dd></div><div><dt>Delivery</dt><dd>Today · simulated instantly</dd></div><div><dt>Reference</dt><dd id="preview-reference">${escapeHtml(reference)}</dd></div></dl><p class="simulation-note"><span class="simulation-dot"></span> Simulation · no money will move</p><p id="transfer-error" class="error" role="alert">${escapeHtml(error)}</p><div class="button-row"><button id="edit-transfer" class="secondary">Back to details</button><button id="submit-transfer" class="primary">Confirm transfer <span aria-hidden="true">→</span></button></div></section>`;
  document.querySelector('#edit-transfer')!.addEventListener('click', () => void renderTransfer());
  document.querySelector<HTMLButtonElement>('#submit-transfer')!.addEventListener('click', async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    button.textContent = 'Sending…';
    try {
      const result = await api<{ payment: { id: string; reference: string; status: string } }>('/api/transfers', transfer);
      selectedPayment = result.payment;
      await loadDashboard();
      await renderDashboard();
      renderReceipt(result.payment);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'The transfer could not be completed.';
      void renderReview(message);
    }
  });
}

function renderReceipt(payment: { id: string; reference: string; status: string }): void {
  selectedPayment = payment;
  const beneficiary = dashboard?.beneficiaries.find((item) => item.id === transfer?.beneficiaryId);
  if (!dashboard || !transfer || !beneficiary) {
    selectedPayment = undefined;
    transfer = undefined;
    void renderDashboard();
    return;
  }
  const flow = document.querySelector<HTMLElement>('#flow')!;
  flow.innerHTML = `<section class="flow-card receipt" aria-labelledby="receipt-title" tabindex="-1"><div class="success-mark" aria-hidden="true">✓</div><div class="step-label">TRANSFER COMPLETE</div><h2 id="receipt-title" tabindex="-1">You’re all set</h2><p class="muted">Your simulated transfer has been sent.</p><div class="receipt-total">${money(transfer!.amountMinor)}</div><dl class="review-list"><div><dt>To</dt><dd>${escapeHtml(beneficiary.name)} · ${escapeHtml(beneficiary.maskedNumber)}</dd></div><div><dt>Fee</dt><dd>€0.00</dd></div><div><dt>Status</dt><dd><span class="status-text">${escapeHtml(payment.status)}</span></dd></div><div><dt>Reference</dt><dd id="payment-reference">${escapeHtml(payment.reference)}</dd></div></dl><p class="simulation-note"><span class="simulation-dot"></span> Simulation · this is not a real payment</p><div class="button-row"><button id="repeat-transfer" class="secondary">Repeat same submission</button><button id="done" class="primary">Back to overview</button></div><p id="repeat-result" class="hint" role="status"></p></section>`;
  document.querySelector<HTMLElement>('#receipt-title')!.focus();
  document.querySelector('#done')!.addEventListener('click', () => { selectedPayment = undefined; transfer = undefined; void renderDashboard(); });
  document.querySelector('#repeat-transfer')!.addEventListener('click', async () => {
    try {
      const result = await api<{ payment: { id: string; reference: string; status: string }; replayed: boolean }>('/api/transfers', transfer);
      document.querySelector('#repeat-result')!.textContent = `Original reference returned: ${result.payment.reference}`;
      selectedPayment = result.payment;
    } catch (failure) { document.querySelector('#repeat-result')!.textContent = failure instanceof Error ? failure.message : 'Retry failed.'; }
  });
}

async function renderOperations(): Promise<void> {
  try {
    const entries = await api<{ actorId: string; action: string; objectId: string; at: string }[]>('/api/operations/audit');
    document.querySelector<HTMLElement>('#flow')!.innerHTML = `<section class="flow-card"><div class="eyebrow">Read-only · Operations role</div><h2>Audit trail</h2><p class="muted">Synthetic account activity for review.</p><ul class="audit-list">${entries.map((entry) => `<li><strong>${escapeHtml(entry.action)}</strong><span>${escapeHtml(entry.objectId)} · ${escapeHtml(entry.actorId)}</span><small>${escapeHtml(entry.at)}</small></li>`).join('')}</ul></section>`;
  } catch (failure) { document.querySelector<HTMLElement>('#flow')!.innerHTML = `<p class="error" role="alert">${escapeHtml(failure instanceof Error ? failure.message : 'Access denied.')}</p>`; }
}

async function boot(): Promise<void> {
  const demo = await api<Demo>('/api/demo');
  if (sessionId) {
    try { await loadDashboard(); await renderDashboard(); return; }
    catch {
      sessionId = '';
      activityRequest += 1;
      dashboard = undefined;
      transfer = undefined;
      selectedPayment = undefined;
      notice = '';
      localStorage.removeItem('synthetic-session');
    }
  }
  // A 429 only means a code was issued recently; the displayed code stays valid.
  await api('/api/auth/code', { email: demo.accounts[0].email }).catch(() => undefined);
  renderLogin(demo);
}

void boot();
