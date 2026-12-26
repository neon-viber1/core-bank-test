import { mountDemoControlsPanel } from '../features/demo-controls/panel.ts';
import { createDemoSimulation } from '../mocks/simulation/index.ts';
import { signOutAndClearSession } from './session-actions.ts';
import type { DemoSession } from '../mocks/repository/index.ts';

import './development.css';

const simulation = createDemoSimulation({ development: true });
const root = document.createElement('div');
root.className = 'dev-tools';
document.body.append(root);

root.innerHTML = `
  <section id="customer-view" class="customer-view" aria-live="polite" aria-label="Development customer view"></section>
  <aside id="demo-controls" aria-label="Development tools"></aside>
`;

const customerView = requireElement(root.querySelector<HTMLElement>('#customer-view'), 'customer view');
const controls = root.querySelector<HTMLElement>('#demo-controls');
if (!controls) throw new Error('The development controls are missing.');

mountDemoControlsPanel(controls, simulation, true);

let session: DemoSession | null = null;
let renderVersion = 0;

function renderSignedOut(): void {
  if (document.documentElement.dataset.portalRole !== 'customer') {
    customerView.replaceChildren();
    return;
  }
  customerView.innerHTML = `
    <div class="eyebrow">DEMO BANKING</div>
    <h1>Welcome to Core Bank</h1>
    <p class="intro">Explore a safe, simulated banking experience with synthetic customer data.</p>
    <button id="sign-in" class="button button-primary" type="button">Sign in as Ray Penber</button>
    <p class="hint">This development demo never connects to a real bank or payment rail.</p>
  `;
  customerView.querySelector<HTMLButtonElement>('#sign-in')?.addEventListener('click', () => {
    session = simulation.createSession('customer-ray-01', '246810');
    void renderCustomerData();
  });
}

async function renderCustomerData(): Promise<void> {
  const currentSession = session;
  const currentVersion = ++renderVersion;
  if (!currentSession) {
    renderSignedOut();
    return;
  }

  customerView.innerHTML = '<p class="muted">Loading simulated account data…</p>';
  try {
    const [accounts, entries, beneficiaries] = await Promise.all([
      simulation.readAccounts(currentSession),
      simulation.readLedgerEntries(currentSession),
      simulation.readBeneficiaries(currentSession),
    ]);
    if (currentVersion !== renderVersion) return;
    if (simulation.getScenario() === 'empty-data') {
      customerView.innerHTML = `
        <div class="eyebrow">CUSTOMER OVERVIEW</div>
        <h1>Your accounts</h1>
        <p class="empty-state">No account data is available for this simulated request.</p>
        <p class="hint">Your fixtures are unchanged. Choose Normal or reset the demo to restore the regular view.</p>
        <button id="sign-out" class="button button-secondary" type="button">Sign out</button>
      `;
    } else {
      customerView.innerHTML = `
        <div class="eyebrow">CUSTOMER OVERVIEW</div>
        <h1>Good morning, Ray</h1>
        <p class="intro">Your simulated accounts and recent activity.</p>
        <div class="account-grid">${accounts.map((account) => `
          <article class="account-card">
            <p class="account-kind">${escapeText(account.kind)} account</p>
            <p class="account-number">${escapeText(account.maskedNumber)}</p>
            <p class="balance-label">Current balance</p>
            <p class="balance">€${(account.currentBalance.minor / 100).toLocaleString('en-IE', { minimumFractionDigits: 2 })}</p>
          </article>`).join('')}
        </div>
        <section class="activity-card">
          <h2>Recent activity</h2>
          <p>${entries.length} synthetic ledger entries</p>
          <p>${beneficiaries.length} saved beneficiaries</p>
          <button id="test-rail" class="button button-primary" type="button">Test mock rail</button>
          <p id="rail-result" class="demo-status" aria-live="polite"></p>
        </section>
        <button id="sign-out" class="text-button" type="button">Sign out</button>
      `;
    }
    customerView.querySelector<HTMLButtonElement>('#sign-out')?.addEventListener('click', () => {
      signOutAndClearSession(simulation, session, () => {
        session = null;
        void renderCustomerData();
      });
    });
    customerView.querySelector<HTMLButtonElement>('#test-rail')?.addEventListener('click', async () => {
      const result = customerView.querySelector<HTMLElement>('#rail-result');
      if (!result || !session) return;
      try {
        await simulation.requestMockRail(session, 'acct-checking-01');
        result.textContent = 'Mock rail accepted the simulated request. No payment was sent.';
      } catch (error) {
        result.textContent = error instanceof Error ? error.message : 'The simulated rail request failed.';
      }
    });
  } catch (error) {
    if (currentVersion !== renderVersion) return;
    if (error instanceof Error && error.name === 'DemoAuthorizationError') {
      session = null;
      renderSignedOut();
      return;
    }
    customerView.innerHTML = `<p class="error-state">${escapeText(error instanceof Error ? error.message : 'The simulated request failed.')}</p>`;
  }
}

simulation.subscribe(() => {
  void renderCustomerData();
});

window.addEventListener('portal-auth-change', () => {
  if (document.documentElement.dataset.portalRole !== 'customer') {
    if (session) simulation.signOut(session);
    session = null;
    renderVersion += 1;
  }
  renderSignedOut();
});

renderSignedOut();

function escapeText(value: string): string {
  const element = document.createElement('span');
  element.textContent = value;
  return element.innerHTML;
}

function requireElement<T extends Element>(element: T | null, name: string): T {
  if (!element) throw new Error(`The ${name} is missing.`);
  return element;
}
