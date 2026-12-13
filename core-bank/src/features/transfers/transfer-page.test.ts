// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any -- Playwright page handle is loaded dynamically in this suite */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterAll as after, beforeAll as before, test } from 'vitest';
import { fileURLToPath } from 'node:url';

// Mount-boundary regression tests. They run the real page module in headless Chromium through a
// local Vite server, because the journey needs a DOM. Vite and Playwright are resolved from the
// project first and then from the global Node modules directory (override with GLOBAL_NODE_MODULES).
// These tests never skip: when the tools or Chromium are missing the suite fails with setup guidance.
const globalModules = process.env.GLOBAL_NODE_MODULES ?? '/usr/local/lib/node_modules/';
const projectRequire = createRequire(import.meta.url);
const globalRequire = createRequire(globalModules.endsWith('/') ? globalModules : `${globalModules}/`);
function load(name: string): any {
  try { return projectRequire(name); } catch { /* fall back to the global install */ }
  try { return globalRequire(name); } catch {
    throw new Error(`Cannot load "${name}". Install it (npm install --global vite playwright) or set GLOBAL_NODE_MODULES.`);
  }
}
const root = fileURLToPath(new URL('../../../', import.meta.url));
const skip = false;
let server: { close(): Promise<void>; listen(): Promise<unknown>; resolvedUrls?: { local: string[] } };
let browser: { close(): Promise<void>; newPage(): Promise<any> };
let page: any;

before(async () => {
  {
    const { createServer } = load('vite');
    const { chromium } = load('playwright');
    server = await createServer({ root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 } });
    await server.listen();
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', args: ['--no-sandbox'] });
    page = await browser.newPage();
    await page.goto(`${server.resolvedUrls!.local[0]}src/features/transfers/index.html`);
    await page.getByLabel('From account').waitFor();
  }
});

after(async () => {
  await browser?.close();
  await server?.close();
});

// Runs `body` inside the page with helpers for fresh containers, stores and sessions.
function inPage<T>(body: string): Promise<T> {
  return page.evaluate(`(async () => {
    const { createFreshStore } = await import('/src/mocks/repository/index.ts');
    const { mountTransferJourney } = await import('/src/features/transfers/transfer-page.ts');
    const future = new Date(Date.now() + 60000).toISOString();
    const wait = () => new Promise((resolve) => setTimeout(resolve, 0));
    const makeRoot = () => {
      const el = document.createElement('section');
      el.innerHTML = '<ol class="steps"><li></li><li></li><li></li></ol><div id="journey-content"></div>';
      document.body.append(el);
      return el;
    };
    const makeSession = (store, customerId = 'customer-ray-01') => {
      const session = { customerId, role: 'customer', expiresAt: future };
      store.sessions.push(session);
      return session;
    };
    const fill = (el, name, value) => { el.querySelector('[name=' + name + ']').value = value; };
    const toReview = async (el, extra = {}) => {
      fill(el, 'sourceAccountId', 'acct-checking-01');
      fill(el, 'beneficiaryId', extra.beneficiaryId ?? 'beneficiary-ray-01');
      fill(el, 'amount', '25.00');
      el.querySelector('#transfer-form').requestSubmit();
      await wait();
    };
    ${body}
  })()`);
}

test('escapes beneficiary names in the form, review and receipt', { skip }, async () => {
  const result = await inPage<{ form: boolean; review: boolean; receipt: boolean; injected: boolean }>(`
    const store = createFreshStore();
    store.beneficiaries.find((b) => b.id === 'beneficiary-ray-01').name = '<img src=x onerror="window.__injected=true">';
    const el = makeRoot();
    mountTransferJourney(el, { session: makeSession(store), store });
    const plain = (node) => node.querySelector('img') === null;
    const form = plain(el);
    await toReview(el);
    const review = plain(el) && el.textContent.includes('<img src=x');
    el.querySelector('#confirm-transfer').click();
    await wait(); await wait();
    const receipt = plain(el) && el.querySelector('#receipt-heading') !== null;
    el.remove();
    return { form, review, receipt, injected: Boolean(window.__injected) };
  `);
  assert.deepEqual(result, { form: true, review: true, receipt: true, injected: false });
});

test('refuses to show customer details for an unregistered or expired session', { skip }, async () => {
  const result = await inPage<{ unregistered: string; expired: string }>(`
    const store = createFreshStore();
    const a = makeRoot();
    mountTransferJourney(a, { session: { customerId: 'customer-ray-01', role: 'customer', expiresAt: future }, store });
    const b = makeRoot();
    const expired = { customerId: 'customer-ray-01', role: 'customer', expiresAt: new Date(Date.now() - 1000).toISOString() };
    store.sessions.push(expired);
    mountTransferJourney(b, { session: expired, store });
    const out = { unregistered: a.textContent, expired: b.textContent };
    a.remove(); b.remove();
    return out;
  `);
  for (const text of Object.values(result)) {
    assert.match(text, /Transfer unavailable/);
    assert.doesNotMatch(text, /Everyday checking|Ray Penber|Select an account/);
  }
});

test('ignores a pending quote after unmount, including when remounted into the same element', { skip }, async () => {
  const result = await inPage<{ afterUnmount: string; remounted: string }>(`
    const store = createFreshStore();
    const el = makeRoot();
    const unmount = mountTransferJourney(el, { session: makeSession(store), store });
    fill(el, 'sourceAccountId', 'acct-checking-01');
    fill(el, 'beneficiaryId', 'beneficiary-ray-01');
    fill(el, 'amount', '25.00');
    el.querySelector('#transfer-form').requestSubmit(); // quote continuation is now pending
    unmount();
    await wait();
    const afterUnmount = el.textContent;
    const other = createFreshStore();
    const second = mountTransferJourney(el, { session: makeSession(other, 'customer-mara-02'), store: other });
    await wait();
    const remounted = el.querySelector('#transfer-form') ? el.textContent : 'form missing';
    second(); el.remove();
    return { afterUnmount, remounted };
  `);
  assert.equal(result.afterUnmount, '');
  assert.match(result.remounted, /Transfer details/);
  assert.doesNotMatch(result.remounted, /Review your transfer|Transfer submitted/);
});

test('ignores a pending submit after unmount and remount', { skip }, async () => {
  const text = await inPage<string>(`
    const store = createFreshStore();
    const el = makeRoot();
    const unmount = mountTransferJourney(el, { session: makeSession(store), store });
    await toReview(el);
    el.querySelector('#confirm-transfer').click();
    unmount();
    const other = createFreshStore();
    mountTransferJourney(el, { session: makeSession(other, 'customer-mara-02'), store: other });
    await wait(); await wait();
    const out = el.textContent;
    el.remove();
    return out;
  `);
  assert.match(text, /Transfer details/);
  assert.doesNotMatch(text, /Transfer submitted|Review your transfer/);
});

test('disables Edit while a submit is pending so an edited review cannot be overwritten', { skip }, async () => {
  const result = await inPage<{ editDisabled: boolean; confirmDisabled: boolean; receipt: boolean }>(`
    const store = createFreshStore();
    const el = makeRoot();
    mountTransferJourney(el, { session: makeSession(store), store });
    await toReview(el);
    el.querySelector('#confirm-transfer').click();
    const editDisabled = el.querySelector('#edit-transfer').disabled;
    el.querySelector('#edit-transfer').click();
    const confirmDisabled = el.querySelector('#confirm-transfer').disabled;
    await wait(); await wait();
    const receipt = el.querySelector('#receipt-heading') === document.activeElement;
    el.remove();
    return { editDisabled, confirmDisabled, receipt };
  `);
  assert.deepEqual(result, { editDisabled: true, confirmDisabled: true, receipt: true });
});

test('drops a stale submit continuation after the review was edited and resubmitted', { skip }, async () => {
  const result = await inPage<{ receipt: boolean; review: string }>(`
    const store = createFreshStore();
    const el = makeRoot();
    mountTransferJourney(el, { session: makeSession(store), store });
    await toReview(el);
    let receiptEverRendered = false;
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (n.textContent.includes('Transfer submitted')) receiptEverRendered = true;
    })
      .observe(el, { childList: true, subtree: true });
    el.querySelector('#confirm-transfer').click(); // first attempt in flight
    const edit = el.querySelector('#edit-transfer');
    edit.removeAttribute('disabled'); // bypass the UI guard to exercise the attempt check directly
    edit.click();
    fill(el, 'amount', '30.00');
    el.querySelector('#transfer-form').requestSubmit();
    await wait(); await wait();
    await wait();
    const out = { receipt: receiptEverRendered, review: el.textContent };
    el.remove();
    return out;
  `);
  assert.equal(result.receipt, false);
  assert.match(result.review, /Review your transfer/);
  assert.match(result.review, /€30\.00/);
});

test('remounting after a timed-out submit replays the original submission without a second debit', { skip }, async () => {
  const result = await inPage<{ first: string; second: string; available: number }>(`
    const store = createFreshStore();
    const session = makeSession(store);
    const before = store.accounts.find((a) => a.id === 'acct-checking-01').availableBalance.minor;
    const el = makeRoot();
    const outcome = (root) => { root.querySelector('#demo-outcome').value = 'timeout_once'; };
    let unmount = mountTransferJourney(el, { session, store });
    fill(el, 'sourceAccountId', 'acct-checking-01');
    fill(el, 'beneficiaryId', 'beneficiary-ray-01');
    fill(el, 'amount', '25.00');
    outcome(el);
    el.querySelector('#transfer-form').requestSubmit();
    await wait();
    el.querySelector('#confirm-transfer').click();
    await wait(); await wait();
    const first = el.textContent;
    unmount();
    unmount = mountTransferJourney(el, { session, store });
    await toReview(el);
    el.querySelector('#confirm-transfer').click();
    await wait(); await wait();
    const second = el.textContent;
    const available = before - store.accounts.find((a) => a.id === 'acct-checking-01').availableBalance.minor;
    el.remove();
    return { first, second, available };
  `);
  assert.match(result.first, /delayed/);
  assert.match(result.second, /PAY-000001/);
  assert.equal(result.available, 2500);
});
