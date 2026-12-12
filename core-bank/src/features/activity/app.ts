import {
  ActivityAccessError,
  ActivityValidationError,
  activityStatusText,
  createActivityAdapter,
  type ActivityFilters,
  type ActivityTransaction,
} from '../../mocks/activity.js';
import { getStore, type DemoSession, type RepositoryStore } from '../../mocks/repository/index.js';

type AppOptions = {
  root?: HTMLElement;
  repository?: { getStore: () => RepositoryStore };
  now?: () => number;
};

type AppState = {
  session: DemoSession | null;
  filters: ActivityFilters;
  page: number;
  loading: boolean;
  pageData: ReturnType<ReturnType<typeof createActivityAdapter>['list']> | null;
  error: string;
  validation: string;
  restoreFocus: string | null;
  draft: Record<string, string> | null;
};

const statusOrder = ['posted', 'pending', 'failed', 'reversed', 'scheduled', 'cancelled'] as const;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] as string);
}

function formatMoney(amount: ActivityTransaction['amount']): string {
  return new Intl.NumberFormat('en-IE', { style: 'currency', currency: amount.currency }).format(amount.minor / 100);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-IE', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(value));
}

function toInputDate(value: string | undefined): string {
  return value ?? '';
}

function isActivityPath(pathname: string): boolean {
  return pathname === '/activity' || pathname.startsWith('/activity/');
}

export function mountActivityApp(options: AppOptions = {}): void {
  const root = options.root ?? document.querySelector<HTMLElement>('#app');
  if (!root) throw new Error('Activity app root was not found.');
  const appRoot = root;

  const repository = options.repository ?? { getStore };
  const now = options.now ?? Date.now;
  const adapter = createActivityAdapter(repository, now);
  const state: AppState = {
    session: null,
    filters: {},
    page: 1,
    loading: false,
    pageData: null,
    error: '',
    validation: '',
    restoreFocus: null,
    draft: null,
  };

  const liveRegion = document.createElement('div');
  liveRegion.className = 'visually-hidden';
  liveRegion.setAttribute('role', 'status');
  liveRegion.setAttribute('aria-live', 'polite');
  appRoot.after(liveRegion);

  function announce(message: string): void {
    liveRegion.textContent = message;
  }

  function customerName(): string {
    return repository.getStore().customers.find(({ id }) => id === state.session?.customerId)?.name ?? 'Demo customer';
  }

  function routeId(): string | null {
    const match = window.location.pathname.match(/^\/activity\/([^/]+)\/?$/);
    if (!match?.[1]) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }

  function renderAccessDenied(): void {
    state.restoreFocus = null;
    appRoot.innerHTML = `<section class="state-panel panel" aria-labelledby="state-heading">
      <p class="eyebrow">Protected activity</p>
      <h1 id="state-heading" tabindex="-1">Access unavailable</h1>
      <p>Your demo customer session is missing or has expired. Start a new simulated session to continue.</p>
      <button type="button" data-action="start-session">Start demo session</button>
    </section>`;
    appRoot.querySelector<HTMLElement>('#state-heading')?.focus();
  }

  function statusMarkup(status: ActivityTransaction['status']): string {
    const copy = activityStatusText[status];
    return `<div class="status-cell"><span class="status-label">${copy.label}</span><p class="status-explanation">${copy.explanation}</p></div>`;
  }

  function renderList(): void {
    const store = repository.getStore();
    const accounts = store.accounts.filter(({ customerId }) => customerId === state.session?.customerId);
    const rows = state.pageData?.items.map((transaction) => {
      const account = accounts.find(({ id }) => id === transaction.accountId);
      const title = transaction.merchant ?? transaction.counterparty ?? transaction.description;
      return `<article class="activity-row">
        <div><a class="activity-title" href="/activity/${encodeURIComponent(transaction.id)}">${escapeHtml(title)}</a>
          <div class="activity-meta">${escapeHtml(formatDate(transaction.date))} · ${escapeHtml(account?.kind === 'savings' ? 'Savings' : 'Checking')} ${escapeHtml(account?.maskedNumber ?? '')}</div></div>
        <div class="amount">${escapeHtml(formatMoney(transaction.amount))}</div>
        ${statusMarkup(transaction.status)}
      </article>`;
    }).join('') ?? '';

    const draft = state.draft;
    const draftValue = (name: string, applied: string | undefined): string => draft?.[name] ?? applied ?? '';
    const selectedStatus = draftValue('status', state.filters.status);
    const selectedAccount = draftValue('accountId', state.filters.accountId);
    const activityContent = state.loading
      ? '<div class="empty-state" role="status"><p>Loading activity…</p></div>'
      : state.error
        ? `<div class="empty-state" role="alert"><p class="error">${escapeHtml(state.error)}</p><button type="button" data-action="retry">Try again</button></div>`
        : state.pageData?.total === 0
          ? '<div class="empty-state"><h2>No activity found</h2><p>Try changing or clearing your filters.</p></div>'
          : rows;

    appRoot.innerHTML = `<header class="page-header">
      <div><p class="eyebrow">Account overview</p><h1 id="activity-heading" tabindex="-1">Activity</h1>
        <p class="subheading">Review and filter your simulated account transactions.</p></div>
      <div class="identity"><strong>${escapeHtml(customerName())}</strong>Customer demo session</div>
    </header>
    <form class="filters panel" id="activity-filters" novalidate>
      <h2>Filter activity</h2>
      <div class="filter-grid">
        <label>Account<select name="accountId"><option value="">All accounts</option>${accounts.map((account) =>
          `<option value="${escapeHtml(account.id)}" ${selectedAccount === account.id ? 'selected' : ''}>${escapeHtml(account.kind === 'checking' ? 'Checking' : 'Savings')} · ${escapeHtml(account.maskedNumber)}</option>`
        ).join('')}</select></label>
        <label>From date<input type="date" name="startDate" value="${escapeHtml(draft?.startDate ?? toInputDate(state.filters.startDate))}" /></label>
        <label>To date<input type="date" name="endDate" value="${escapeHtml(draft?.endDate ?? toInputDate(state.filters.endDate))}" /></label>
        <label>Status<select name="status"><option value="">All statuses</option>${statusOrder.map((status) =>
          `<option value="${status}" ${selectedStatus === status ? 'selected' : ''}>${activityStatusText[status].label}</option>`
        ).join('')}</select></label>
        <label>Merchant, counterparty or description<input name="merchant" type="search" value="${escapeHtml(draftValue('merchant', state.filters.merchant))}" placeholder="Search activity" /></label>
      </div>
      ${state.validation ? `<p class="validation" role="alert">${escapeHtml(state.validation)}</p>` : ''}
      <div class="filter-actions"><button type="submit">Apply filters</button><button class="secondary" type="button" data-action="clear-filters">Clear filters</button></div>
    </form>
    <section class="panel" aria-labelledby="results-heading">
      <div class="list-heading"><h2 id="results-heading" tabindex="-1">Transactions</h2><span class="result-count">${state.loading ? 'Loading…' : `${state.pageData?.total ?? 0} results`}</span></div>
      <div class="activity-list">${activityContent}</div>
      ${!state.loading && !state.error && state.pageData && state.pageData.total > 0 ? `<nav class="pagination" aria-label="Activity pages">
        <button class="secondary" type="button" data-action="previous" ${state.pageData.page <= 1 ? 'disabled' : ''}>Previous</button>
        <p>Page ${state.pageData.page} of ${state.pageData.pageCount}</p>
        <button class="secondary" type="button" data-action="next" ${state.pageData.page >= state.pageData.pageCount ? 'disabled' : ''}>Next</button>
      </nav>` : ''}
    </section>`;
    if (!state.loading && !state.error && state.pageData) {
      announce(`Activity updated. ${state.pageData.total} transactions found.`);
    } else if (!state.loading && state.error) {
      announce(state.error);
    }
    if (!state.loading && state.restoreFocus) {
      const target = appRoot.querySelector<HTMLElement>(state.restoreFocus);
      const usable = target && !(target instanceof HTMLButtonElement && target.disabled);
      (usable ? target : appRoot.querySelector<HTMLElement>('#results-heading'))?.focus();
      state.restoreFocus = null;
    }
  }

  function renderReceipt(transaction: ActivityTransaction | null): void {
    if (!transaction) {
      appRoot.innerHTML = `<section class="state-panel panel" aria-labelledby="receipt-heading">
        <p class="eyebrow">Transaction details</p><h1 id="receipt-heading" tabindex="-1">Receipt not found</h1>
        <p>This receipt is unavailable or the transaction does not exist.</p><a class="button-link secondary" href="/activity">Back to activity</a>
      </section>`;
      appRoot.querySelector<HTMLElement>('#receipt-heading')?.focus();
      return;
    }

    const store = repository.getStore();
    const account = store.accounts.find(({ id, customerId }) => id === transaction.accountId && customerId === state.session?.customerId);
    const accountLabel = account ? `${account.kind === 'checking' ? 'Checking' : 'Savings'} · ${account.maskedNumber}` : 'Account';
    const counterparty = transaction.merchant ?? transaction.counterparty;
    appRoot.innerHTML = `<header class="page-header">
      <div><p class="eyebrow">Transaction details</p><h1 id="receipt-heading" tabindex="-1">Receipt</h1><p class="subheading">Review the fixture-backed details for this transaction.</p></div>
      <div class="identity"><strong>${escapeHtml(customerName())}</strong>Customer demo session</div>
    </header>
    <section class="receipt panel" aria-labelledby="receipt-summary">
      <h2 id="receipt-summary">${escapeHtml(transaction.merchant ?? transaction.counterparty ?? transaction.description)}</h2>
      <div class="receipt-status">${statusMarkup(transaction.status)}</div>
      <dl class="receipt-details">
        <div class="detail-row"><dt>Transaction ID</dt><dd>${escapeHtml(transaction.id)}</dd></div>
        <div class="detail-row"><dt>Account</dt><dd>${escapeHtml(accountLabel)}</dd></div>
        <div class="detail-row"><dt>Date</dt><dd>${escapeHtml(formatDate(transaction.date))}</dd></div>
        ${counterparty ? `<div class="detail-row"><dt>Merchant or counterparty</dt><dd>${escapeHtml(counterparty)}</dd></div>` : ''}
        ${transaction.description ? `<div class="detail-row"><dt>Description</dt><dd>${escapeHtml(transaction.description)}</dd></div>` : ''}
        <div class="detail-row"><dt>Amount</dt><dd class="amount-large">${escapeHtml(formatMoney(transaction.amount))}</dd></div>
        <div class="detail-row"><dt>Status</dt><dd>${activityStatusText[transaction.status].label}</dd></div>
      </dl>
      <a class="button-link secondary" href="/activity">Back to activity</a>
    </section>`;
    appRoot.querySelector<HTMLElement>('#receipt-heading')?.focus();
  }

  function renderReceiptError(): void {
    appRoot.innerHTML = `<section class="state-panel panel" aria-labelledby="receipt-heading">
      <p class="eyebrow">Transaction details</p><h1 id="receipt-heading" tabindex="-1">Receipt unavailable</h1>
      <p class="error" role="alert">We could not load this receipt. Try again.</p>
      <button type="button" data-action="retry-receipt">Try again</button> <a class="button-link secondary" href="/activity">Back to activity</a>
    </section>`;
    appRoot.querySelector<HTMLElement>('#receipt-heading')?.focus();
  }

  function renderRoute(): void {
    if (!state.session) {
      renderAccessDenied();
      return;
    }
    const id = routeId();
    if (id) {
      try {
        renderReceipt(adapter.getReceipt(state.session, id));
      } catch (error) {
        if (error instanceof ActivityAccessError) renderAccessDenied();
        else renderReceiptError();
      }
      return;
    }
    void refreshActivity(false);
  }

  function renderError(message: string): void {
    state.error = message;
    renderList();
  }

  async function refreshActivity(showLoading = true): Promise<void> {
    state.error = '';
    if (showLoading) {
      state.loading = true;
      renderList();
      await Promise.resolve();
    }
    try {
      state.pageData = adapter.list(state.session, state.filters, state.page);
      state.page = state.pageData.page;
      state.loading = false;
      state.error = '';
      renderList();
    } catch (error) {
      state.loading = false;
      if (error instanceof ActivityAccessError) {
        renderAccessDenied();
      } else if (error instanceof ActivityValidationError) {
        state.validation = error.message;
        state.pageData = null;
        renderList();
      } else {
        renderError('We could not load activity. Try again.');
      }
    }
  }

  function startSession(): void {
    const store = repository.getStore();
    const customer = store.customers[0];
    if (!customer) return;
    const session: DemoSession = {
      customerId: customer.id,
      role: 'customer',
      expiresAt: new Date(now() + 15 * 60 * 1000).toISOString(),
    };
    store.sessions.push(session);
    state.session = session;
    renderRoute();
  }

  function captureDraft(event: Event): void {
    const form = event.target instanceof Element ? event.target.closest('form') : null;
    if (!(form instanceof HTMLFormElement) || form.id !== 'activity-filters') return;
    const data = new FormData(form);
    state.draft = Object.fromEntries([...data.entries()].map(([key, value]) => [key, String(value)]));
  }
  appRoot.addEventListener('input', captureDraft);
  appRoot.addEventListener('change', captureDraft);

  appRoot.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.id !== 'activity-filters') return;
    event.preventDefault();
    const data = new FormData(form);
    state.filters = {
      accountId: String(data.get('accountId') || '') || undefined,
      startDate: String(data.get('startDate') || '') || undefined,
      endDate: String(data.get('endDate') || '') || undefined,
      status: (String(data.get('status') || '') || undefined) as ActivityFilters['status'],
      merchant: String(data.get('merchant') || '') || undefined,
    };
    state.draft = null;
    state.page = 1;
    state.validation = '';
    state.restoreFocus = 'button[type="submit"]';
    void refreshActivity();
  });

  appRoot.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action === 'start-session') {
      startSession();
    } else if (action === 'clear-filters') {
      state.filters = {};
      state.draft = null;
      state.page = 1;
      state.validation = '';
      state.restoreFocus = '[data-action="clear-filters"]';
      void refreshActivity();
    } else if (action === 'retry-receipt') {
      renderRoute();
    } else if (action === 'retry') {
      state.restoreFocus = '[data-action="retry"]';
      void refreshActivity();
    } else if (action === 'next' || action === 'previous') {
      const pageCount = state.pageData?.pageCount ?? 1;
      state.page = Math.min(pageCount, Math.max(1, state.page + (action === 'next' ? 1 : -1)));
      state.restoreFocus = `[data-action="${action}"]`;
      void refreshActivity();
    } else {
      const link = target.closest<HTMLAnchorElement>('a[href^="/activity"]');
      if (!link || event instanceof MouseEvent && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
      event.preventDefault();
      window.history.pushState({}, '', link.href);
      renderRoute();
    }
  });

  window.addEventListener('popstate', renderRoute);
  if (!isActivityPath(window.location.pathname)) window.history.replaceState({}, '', '/activity');
  renderRoute();
}

declare global {
  interface Window {
    __ACTIVITY_DISABLE_AUTO_MOUNT__?: boolean;
  }
}

if (typeof window !== 'undefined' && !window.__ACTIVITY_DISABLE_AUTO_MOUNT__) {
  mountActivityApp();
}
