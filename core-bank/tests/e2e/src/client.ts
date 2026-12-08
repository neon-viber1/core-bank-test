type Demo = { accounts: { email: string; name: string; role: string }[]; code: string };
type Account = { id: string; name: string; maskedNumber: string; current: { minor: number }; available: { minor: number } };
type Beneficiary = { id: string; name: string; maskedNumber: string };
type Dashboard = { customer: { name: string; role: string }; accounts: Account[]; beneficiaries: Beneficiary[] };
type Transfer = { sourceAccountId: string; beneficiaryId: string; amountMinor: number; currency: string; idempotencyKey: string };

const app = document.querySelector<HTMLElement>('#app')!;
let sessionId = localStorage.getItem('synthetic-session') ?? '';
let dashboard: Dashboard | undefined;
let transfer: Transfer | undefined;
let selectedPayment: { id: string; reference: string; status: string } | undefined;
let notice = '';
let transferCounter = 0;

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

function renderLogin(demo: Demo, error = ''): void {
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
            ${demo.accounts.map((item) => `<option value="${escapeHtml(item.email)}">${escapeHtml(item.name)}${item.role === 'operations' ? ' · Operations' : ''}</option>`).join('')}
          </select>
          <label for="code">Simulated one-time code</label>
          <input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" value="${escapeHtml(demo.code)}" aria-describedby="code-help">
          <span id="code-help" class="hint">This displayed code is for simulation only.</span>
          ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
          <button class="primary" type="submit">Sign in securely <span aria-hidden="true">→</span></button>
        </form>
      </section>
    </main>`;
  document.querySelector<HTMLFormElement>('#login-form')!.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = document.querySelector<HTMLSelectElement>('#email')!.value;
    const code = document.querySelector<HTMLInputElement>('#code')!;
    try {
      await api('/api/auth/code', { email });
      const result = await api<{ sessionId: string }>('/api/login', { email, code: code.value });
      sessionId = result.sessionId;
      localStorage.setItem('synthetic-session', sessionId);
      await loadDashboard();
      renderDashboard();
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Unable to sign in.';
      renderLogin(demo, message);
      document.querySelector<HTMLInputElement>('#code')?.focus();
    }
  });
}

async function loadDashboard(): Promise<void> {
  dashboard = await api<Dashboard>('/api/dashboard');
}

async function renderDashboard(): Promise<void> {
  if (!dashboard) await loadDashboard();
  const accounts = dashboard!.accounts;
  const isOperations = dashboard!.customer.role === 'operations';
  const activity = isOperations ? [] : await api<{ label: string; amount: { minor: number }; status: string; at: string }[]>(`/api/activity?q=${encodeURIComponent((document.querySelector<HTMLInputElement>('#activity-filter')?.value ?? ''))}`);
  app.innerHTML = `
    <div class="shell">
      <header class="topbar"><a class="brand" href="#overview" aria-label="Core Bank home"><span class="brand-mark">C</span> Core Bank</a>
        <nav aria-label="Main navigation"><a href="#overview" data-view="overview" class="active">Overview</a><a href="#payees" data-view="payees">Payees</a><a href="#transfer" data-view="transfer">Transfer</a>${isOperations ? '<a href="#operations" data-view="operations">Operations</a>' : ''}</nav>
        <div class="top-actions"><span class="simulation"><i></i> Simulation</span><span class="avatar" aria-label="Signed in as ${escapeHtml(dashboard!.customer.name)}">${escapeHtml(dashboard!.customer.name.split(' ').map((word) => word[0]).join(''))}</span><button id="sign-out" class="text-button">Sign out</button></div>
      </header>
      <main class="page">
        <section class="welcome"><div><div class="eyebrow">Tuesday, 8 December 2026</div><h1>Good afternoon, ${escapeHtml(dashboard!.customer.name.split(' ')[0])}</h1><p class="muted">Here’s your money at a glance.</p></div><button class="primary compact" id="start-transfer">Make a transfer <span aria-hidden="true">→</span></button></section>
        ${notice ? `<p class="notice" role="status">${escapeHtml(notice)}</p>` : ''}
        <section aria-labelledby="accounts-title"><div class="section-heading"><div><h2 id="accounts-title">Your accounts</h2><p class="muted">Current and available balances</p></div><span class="pill">${accounts.length} accounts</span></div>
          <div class="account-grid">${accounts.map((account, index) => `<article class="account-card ${index === 0 ? 'featured' : ''}"><div class="account-top"><span>${index === 0 ? '◉' : '◌'} &nbsp;${escapeHtml(account.name)}</span><span>${escapeHtml(account.maskedNumber)}</span></div><div class="balance-label">Current balance</div><div class="balance">${money(account.current.minor)}</div><div class="available">Available <strong>${money(account.available.minor)}</strong></div></article>`).join('')}</div>
        </section>
        <section class="activity-section" aria-labelledby="activity-title"><div class="section-heading"><div><h2 id="activity-title">Recent activity</h2><p class="muted">A clear view of what’s moved.</p></div><label class="search-wrap"><span class="sr-only">Filter activity</span><span aria-hidden="true">⌕</span><input id="activity-filter" type="search" placeholder="Filter activity" value="${escapeHtml(document.querySelector<HTMLInputElement>('#activity-filter')?.value ?? '')}"></label></div>
          <div class="activity-list">${activity.length ? activity.map((item) => `<article class="activity-row"><span class="activity-icon">↗</span><span class="activity-name"><strong>${escapeHtml(item.label)}</strong><small>${new Date(item.at).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })} · ${escapeHtml(item.status)}</small></span><strong class="activity-amount ${item.amount.minor > 0 ? 'positive' : ''}">${item.amount.minor > 0 ? '+' : ''}${money(item.amount.minor)}</strong></article>`).join('') : '<p class="empty">No activity matches that filter.</p>'}</div>
        </section>
        <section id="flow" class="flow-section" aria-live="polite"></section>
      </main>
      <footer>Core Bank is a fictional banking simulation. No real accounts or payment rails are connected.</footer>
    </div>`;

  document.querySelector('#sign-out')!.addEventListener('click', async () => {
    await api('/api/logout', {});
    sessionId = '';
    dashboard = undefined;
    localStorage.removeItem('synthetic-session');
    await boot();
  });
  document.querySelector<HTMLInputElement>('#activity-filter')!.addEventListener('input', () => void renderDashboard());
  document.querySelector('#start-transfer')!.addEventListener('click', () => renderTransfer());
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
  if (selectedPayment && selectedPayment.status === 'posted') { renderReceipt(selectedPayment); return; }
  const existing = transfer;
  flow.innerHTML = `<section class="flow-card" aria-labelledby="transfer-title"><div class="step-label">STEP 1 OF 2 <span>·</span> Transfer details</div><h2 id="transfer-title">Send money</h2><p class="muted">Move money to someone you trust.</p><form id="transfer-form" novalidate>
    <label for="source">From account</label><select id="source">${dashboard!.accounts.map((account) => `<option value="${account.id}" ${existing?.sourceAccountId === account.id ? 'selected' : ''}>${escapeHtml(account.name)} · ${account.maskedNumber} · ${money(account.available.minor)} available</option>`).join('')}</select>
    <label for="beneficiary">To payee</label><select id="beneficiary">${dashboard!.beneficiaries.map((payee) => `<option value="${payee.id}" ${existing?.beneficiaryId === payee.id ? 'selected' : ''}>${escapeHtml(payee.name)} · ${escapeHtml(payee.maskedNumber)}</option>`).join('')}</select>
    <label for="amount">Amount</label><div class="amount-input"><span>€</span><input id="amount" inputmode="decimal" value="${existing ? (existing.amountMinor / 100).toFixed(2) : '25.00'}" aria-describedby="amount-hint"><span>EUR</span></div><span id="amount-hint" class="hint">Available balance: ${money(dashboard!.accounts[0].available.minor)}</span>
    <div class="review-preview"><span>Transfer fee</span><strong>€0.00</strong><span>Estimated delivery</span><strong>Today · simulated instantly</strong></div>
    <p id="transfer-error" class="error" role="alert">${escapeHtml(error)}</p><button id="review-transfer" class="primary" type="submit">Review transfer <span aria-hidden="true">→</span></button></form></section>`;
  document.querySelector<HTMLFormElement>('#transfer-form')!.addEventListener('submit', (event) => {
    event.preventDefault();
    const amountInput = document.querySelector<HTMLInputElement>('#amount')!;
    const amount = Number(amountInput.value.replace(',', '.'));
    if (!Number.isFinite(amount) || !Number.isSafeInteger(Math.round(amount * 100)) || amount <= 0) { amountInput.focus(); document.querySelector('#transfer-error')!.textContent = 'Enter an amount greater than €0.00.'; return; }
    transfer = {
      sourceAccountId: document.querySelector<HTMLSelectElement>('#source')!.value,
      beneficiaryId: document.querySelector<HTMLSelectElement>('#beneficiary')!.value,
      amountMinor: Math.round(amount * 100),
      currency: 'EUR',
      idempotencyKey: existing?.idempotencyKey ?? `demo-transfer-${String(++transferCounter).padStart(3, '0')}`,
    };
    void renderReview();
  });
}

async function renderReview(error = ''): Promise<void> {
  if (!transfer) return renderTransfer();
  const source = dashboard!.accounts.find((item) => item.id === transfer!.sourceAccountId)!;
  const beneficiary = dashboard!.beneficiaries.find((item) => item.id === transfer!.beneficiaryId)!;
  const { reference } = await api<{ reference: string }>('/api/transfers/preview-reference', transfer);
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
  const beneficiary = dashboard!.beneficiaries.find((item) => item.id === transfer?.beneficiaryId)!;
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
    catch { sessionId = ''; localStorage.removeItem('synthetic-session'); }
  }
  renderLogin(demo);
}

void boot();
