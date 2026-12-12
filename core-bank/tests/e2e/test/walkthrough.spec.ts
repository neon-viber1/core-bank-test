import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { CONTROL_URL, DEMO_CODE, DEMO_EMAIL, RAY_EMAIL, loginByApi, loginByUi, reset, signedGet, signedPost } from './support.js';

test.beforeEach(async ({ request }) => reset(request));

test('walks from demo sign-in to a €25 receipt and safely repeats it', async ({ page, request }, testInfo) => {
  await page.goto('/');
  await expect(page.getByText('demo.customer@corebank.test')).toBeVisible();
  await expect(page.getByText('246810')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Demo account')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Simulated one-time code')).toBeFocused();
  await page.getByRole('button', { name: /sign in securely/i }).click();
  await expect(page.getByRole('heading', { name: /good afternoon/i })).toBeVisible();
  await expect(page.getByText('Simulation', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.account-card .balance').nth(0)).toHaveText('€100.00');
  await expect(page.locator('.account-card .balance').nth(1)).toHaveText('€1,250.00');

  const filter = page.getByRole('searchbox', { name: 'Filter activity' });
  await filter.fill('salary');
  await expect(page.getByText('Salary')).toBeVisible();
  await expect(page.getByText('Corner Market')).toHaveCount(0);
  await filter.fill('');

  await page.getByRole('link', { name: 'Payees' }).click();
  await page.getByLabel('Payee name').fill('Riley Chen');
  await page.getByLabel('Synthetic account · last four digits').fill('5274');
  await page.getByRole('button', { name: 'Save payee' }).click();
  await expect(page.getByText('Riley Chen')).toBeVisible();

  await page.getByRole('button', { name: 'Make a transfer' }).click();
  await page.getByLabel('To payee').selectOption({ label: 'Riley Chen · •••• 5274' });
  await page.getByLabel('Amount').fill('0');
  await page.getByRole('button', { name: 'Review transfer' }).click();
  await expect(page.getByLabel('Amount')).toBeFocused();
  await page.getByLabel('Amount').fill('25.00');
  await page.getByRole('button', { name: 'Review transfer' }).click();
  await expect(page.getByRole('heading', { name: 'Check the details' })).toBeVisible();
  await expect(page.getByText('Everyday checking · •••• 1042')).toBeVisible();
  await expect(page.getByText('Riley Chen · •••• 5274')).toBeVisible();
  await expect(page.getByText('€25.00', { exact: true })).toBeVisible();
  await expect(page.getByText('Fee', { exact: true })).toBeVisible();
  await expect(page.getByText('Today · simulated instantly')).toBeVisible();
  await expect(page.locator('#preview-reference')).toHaveText('SIM-EUR-000001');
  await page.getByRole('button', { name: /confirm transfer/i }).click();
  await expect(page.getByRole('heading', { name: 'You’re all set' })).toBeFocused();
  await expect(page.locator('.account-card .balance').nth(0)).toHaveText('€75.00');
  await expect(page.getByText('Transfer to Riley Chen')).toBeVisible();
  const reference = await page.locator('#payment-reference').textContent();
  expect(reference).toMatch(/^SIM-EUR-\d{6}$/);
  await expect(page.getByText('Simulation · this is not a real payment')).toBeVisible();

  if (testInfo.project.name === 'chromium') {
    await mkdir(testInfo.outputDir, { recursive: true });
    await page.screenshot({ path: testInfo.outputPath('core-bank-desktop.png'), fullPage: true });
  } else {
    const columns = await page.locator('.account-grid').evaluate((element) => getComputedStyle(element).gridTemplateColumns);
    expect(columns.trim().split(/\s+/)).toHaveLength(1);
    await mkdir(testInfo.outputDir, { recursive: true });
    await page.screenshot({ path: testInfo.outputPath('core-bank-mobile.png'), fullPage: true });
  }

  await page.getByRole('button', { name: 'Repeat same submission' }).click();
  await expect(page.locator('#repeat-result')).toContainText(`Original reference returned: ${reference}`);
  const state = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  const account = state.accounts.find((item: { id: string }) => item.id === 'acct-checking-01');
  expect(account.current.minor).toBe(7_500);
  expect(state.payments).toHaveLength(1);
  expect(state.payments[0].reference).toBe(reference);
  expect(state.postings).toHaveLength(2);
  expect(state.postings.filter((item: { side: string }) => item.side === 'debit')).toHaveLength(1);
  expect(state.postings.filter((item: { side: string }) => item.side === 'credit')).toHaveLength(1);
  expect(state.postings.find((item: { side: string }) => item.side === 'debit')).toMatchObject({ accountId: 'acct-checking-01', amount: { minor: -2_500, currency: 'EUR' } });
  expect(state.postings.find((item: { side: string }) => item.side === 'credit')).toMatchObject({ accountId: 'beneficiary:payee-new-001', amount: { minor: 2_500, currency: 'EUR' } });
  expect(state.postings.map((item: { amount: { minor: number } }) => item.amount.minor).reduce((sum: number, amount: number) => sum + amount, 0)).toBe(0);
  expect(state.postings.map((item: { amount: { currency: string } }) => item.amount.currency)).toEqual(['EUR', 'EUR']);
});

test('rapid identical submits share one payment; a changed payload conflicts', async ({ request }) => {
  const sessionId = await loginByApi(request);
  const input = { sourceAccountId: 'acct-checking-01', beneficiaryId: 'payee-01', amountMinor: 2_500, currency: 'EUR', idempotencyKey: 'rapid-double-click' };
  const [first, second] = await Promise.all([
    signedPost(request, sessionId, '/api/transfers', input),
    signedPost(request, sessionId, '/api/transfers', input),
  ]);
  expect(first.ok()).toBeTruthy();
  expect(second.ok()).toBeTruthy();
  expect((await first.json()).payment.reference).toBe((await second.json()).payment.reference);
  const conflict = await signedPost(request, sessionId, '/api/transfers', { ...input, amountMinor: 2_600 });
  expect(conflict.status()).toBe(409);
  const state = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  expect(state.accounts.find((item: { id: string }) => item.id === 'acct-checking-01').current.minor).toBe(7_500);
  expect(state.payments).toHaveLength(1);
  expect(state.payments[0].reference).toMatch(/^SIM-EUR-\d{6}$/);
  expect(state.postings).toHaveLength(2);
  const paymentId = state.payments[0].id;
  expect(state.postings).toEqual(expect.arrayContaining([
    expect.objectContaining({ paymentId, side: 'debit', accountId: 'acct-checking-01', amount: { minor: -2_500, currency: 'EUR' } }),
    expect.objectContaining({ paymentId, side: 'credit', accountId: 'beneficiary:payee-01', amount: { minor: 2_500, currency: 'EUR' } }),
  ]));
  expect(state.postings.reduce((sum: number, item: { amount: { minor: number } }) => sum + item.amount.minor, 0)).toBe(0);
  expect(state.postings.every((item: { amount: { currency: string } }) => item.amount.currency === 'EUR')).toBeTruthy();
});

test('rejects expired and invalid codes, then expires sessions', async ({ request }) => {
  await request.post('/api/auth/code', { data: { email: DEMO_EMAIL } });
  const invalid = await request.post('/api/login', { data: { email: DEMO_EMAIL, code: '000000' } });
  expect(invalid.status()).toBe(401);
  await request.post(`${CONTROL_URL}/api/test/advance`, { data: { milliseconds: 30_000 } });
  await request.post('/api/auth/code', { data: { email: DEMO_EMAIL } });
  await request.post(`${CONTROL_URL}/api/test/advance`, { data: { milliseconds: 5 * 60_000 } });
  const expired = await request.post('/api/login', { data: { email: DEMO_EMAIL, code: DEMO_CODE } });
  expect(expired.status()).toBe(401);
  await request.post('/api/auth/code', { data: { email: DEMO_EMAIL } });
  const login = await request.post('/api/login', { data: { email: DEMO_EMAIL, code: DEMO_CODE } });
  const sessionId = (await login.json()).sessionId as string;
  await request.post(`${CONTROL_URL}/api/test/advance`, { data: { milliseconds: 30 * 60_000 } });
  expect((await signedGet(request, sessionId, '/api/dashboard')).status()).toBe(401);
});

test('insufficient funds and changed ownership cannot mutate another customer account', async ({ request }) => {
  const sessionId = await loginByApi(request);
  const tooMuch = await signedPost(request, sessionId, '/api/transfers', {
    sourceAccountId: 'acct-checking-01', beneficiaryId: 'payee-01', amountMinor: 15_000, currency: 'EUR', idempotencyKey: 'too-large',
  });
  expect(tooMuch.status()).toBe(422);
  const otherOwner = await signedPost(request, sessionId, '/api/transfers', {
    sourceAccountId: 'acct-checking-02', beneficiaryId: 'payee-01', amountMinor: 2_500, currency: 'EUR', idempotencyKey: 'wrong-owner',
  });
  expect(otherOwner.status()).toBe(403);
  const state = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  expect(state.payments).toHaveLength(0);
  expect(state.postings).toHaveLength(0);
  expect(state.accounts.find((item: { id: string }) => item.id === 'acct-checking-01').current.minor).toBe(10_000);
});

test('simulated rail timeout keeps values and retry posts exactly once', async ({ page, request }) => {
  await loginByUi(page);
  await request.post(`${CONTROL_URL}/api/test/timeout-next`);
  await page.getByRole('button', { name: 'Make a transfer' }).click();
  await page.getByLabel('Amount').fill('25.00');
  await page.getByRole('button', { name: 'Review transfer' }).click();
  await page.getByRole('button', { name: /confirm transfer/i }).click();
  await expect(page.getByText(/simulated payment rail timed out/i)).toBeVisible();
  await expect(page.getByText('€25.00', { exact: true })).toBeVisible();
  await expect(page.locator('#preview-reference')).toHaveText('SIM-EUR-000001');
  const pendingState = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  const pendingAccount = pendingState.accounts.find((item: { id: string }) => item.id === 'acct-checking-01');
  expect(pendingAccount.current.minor).toBe(10_000);
  expect(pendingAccount.available.minor).toBe(7_500);
  expect(pendingState.postings).toHaveLength(0);
  await page.getByRole('button', { name: /confirm transfer/i }).click();
  await expect(page.getByRole('heading', { name: 'You’re all set' })).toBeFocused();
  const state = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  expect(state.payments).toHaveLength(1);
  expect(state.payments[0].history.map((item: { status: string }) => item.status)).toEqual(['pending', 'posted']);
  expect(state.postings).toHaveLength(2);
  expect(state.accounts.find((item: { id: string }) => item.id === 'acct-checking-01').current.minor).toBe(7_500);
});

test('a €60 timeout retry posts after excluding its own pending hold', async ({ request }) => {
  const sessionId = await loginByApi(request);
  const transfer = { sourceAccountId: 'acct-checking-01', beneficiaryId: 'payee-01', amountMinor: 6_000, currency: 'EUR', idempotencyKey: 'sixty-timeout-retry' };
  await request.post(`${CONTROL_URL}/api/test/timeout-next`);
  expect((await signedPost(request, sessionId, '/api/transfers', transfer)).status()).toBe(504);
  let state = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  expect(state.accounts.find((item: { id: string }) => item.id === 'acct-checking-01').available.minor).toBe(4_000);
  const retry = await signedPost(request, sessionId, '/api/transfers', transfer);
  expect(retry.ok()).toBeTruthy();
  const result = await retry.json();
  state = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  expect(result.payment.status).toBe('posted');
  expect(state.accounts.find((item: { id: string }) => item.id === 'acct-checking-01')).toMatchObject({ current: { minor: 4_000 }, available: { minor: 4_000 } });
  expect(state.payments).toHaveLength(1);
  expect(state.postings).toEqual(expect.arrayContaining([
    expect.objectContaining({ paymentId: result.payment.id, side: 'debit', accountId: 'acct-checking-01', amount: { minor: -6_000, currency: 'EUR' } }),
    expect.objectContaining({ paymentId: result.payment.id, side: 'credit', accountId: 'beneficiary:payee-01', amount: { minor: 6_000, currency: 'EUR' } }),
  ]));
});

test('reviewed references remain reserved when another transfer is submitted first', async ({ request }) => {
  const sessionId = await loginByApi(request);
  const reviewedTransfer = { sourceAccountId: 'acct-checking-01', beneficiaryId: 'payee-01', amountMinor: 2_500, currency: 'EUR', idempotencyKey: 'reviewed-first' };
  const preview = await signedPost(request, sessionId, '/api/transfers/preview-reference', reviewedTransfer);
  const reference = (await preview.json()).reference;
  const interveningTransfer = await signedPost(request, sessionId, '/api/transfers', { ...reviewedTransfer, idempotencyKey: 'submitted-first' });
  expect(interveningTransfer.ok()).toBeTruthy();
  const submitted = await signedPost(request, sessionId, '/api/transfers', reviewedTransfer);
  expect(submitted.ok()).toBeTruthy();
  expect((await submitted.json()).payment.reference).toBe(reference);
});

test('expired code entered in the login screen is rejected instead of renewed on submit', async ({ page, request }) => {
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Core Bank' })).toBeVisible();
  const resend = page.getByRole('button', { name: /Request a new code/ });
  await expect(resend).toBeDisabled();
  await page.clock.fastForward(30_000);
  await expect(resend).toBeEnabled();
  await request.post(`${CONTROL_URL}/api/test/advance`, { data: { milliseconds: 5 * 60_000 } });
  await page.getByRole('button', { name: /sign in securely/i }).click();
  await expect(page.getByRole('alert')).toContainText('That code has expired');
  await expect(page.getByRole('heading', { name: /good afternoon/i })).toHaveCount(0);
  await page.getByRole('button', { name: /Request a new code/ }).click();
  await expect(page.getByRole('status')).toContainText('A new simulated code is ready.');
  await expect(resend).toBeDisabled();
  await page.getByRole('button', { name: /sign in securely/i }).click();
  await expect(page.getByRole('heading', { name: /good afternoon/i })).toBeVisible();
});

test('editing reviewed transfer details reserves a fresh idempotency key and reference', async ({ page }) => {
  await loginByUi(page);
  await page.getByRole('button', { name: 'Make a transfer' }).click();
  await page.getByRole('button', { name: /review transfer/i }).click();
  await expect(page.locator('#preview-reference')).toHaveText('SIM-EUR-000001');
  await page.getByRole('button', { name: 'Back to details' }).click();
  await page.getByLabel('Amount').fill('30.00');
  await page.getByRole('button', { name: /review transfer/i }).click();
  await expect(page.locator('#preview-reference')).toHaveText('SIM-EUR-000002');
  await page.getByRole('button', { name: /confirm transfer/i }).click();
  await expect(page.locator('.receipt-total')).toHaveText('€30.00');
  await expect(page.locator('#payment-reference')).toHaveText('SIM-EUR-000002');
});

test('activity typing keeps its input focused and both fields show keyboard focus', async ({ page }) => {
  await loginByUi(page);
  const filter = page.getByRole('searchbox', { name: 'Filter activity' });
  await filter.focus();
  await expect.poll(() => filter.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid');
  await filter.pressSequentially('salary', { delay: 5 });
  await expect(filter).toHaveValue('salary');
  await expect(filter).toBeFocused();
  await expect(page.getByText('Salary')).toBeVisible();
  await page.getByRole('button', { name: 'Make a transfer' }).click();
  const amount = page.getByLabel('Amount');
  await amount.focus();
  await expect.poll(() => amount.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid');
});

test('operations sees a read-only dashboard without transfer controls or browser errors', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(`${error.name}: ${error.message}`));
  await loginByUi(page, 'demo.operations@corebank.test');
  await expect(page.getByRole('link', { name: 'Transfer' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Make a transfer' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Operations' })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('switching customers after a receipt clears the previous transfer state', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(`${error.name}: ${error.message}`));
  await loginByUi(page);
  await page.getByRole('button', { name: 'Make a transfer' }).click();
  await page.getByRole('button', { name: /review transfer/i }).click();
  await page.getByRole('button', { name: /confirm transfer/i }).click();
  await expect(page.getByRole('heading', { name: 'You’re all set' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Core Bank' })).toBeVisible();
  await page.getByLabel('Demo account').selectOption(RAY_EMAIL);
  await page.getByRole('button', { name: /sign in securely/i }).click();
  await expect(page.getByRole('heading', { name: 'Good afternoon, Ray' })).toBeVisible();
  await page.getByRole('link', { name: 'Transfer' }).click();
  await expect(page.getByRole('heading', { name: 'Send money' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'You’re all set' })).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('cancellation releases available balance without creating postings', async ({ request }) => {
  const sessionId = await loginByApi(request);
  const scheduled = await signedPost(request, sessionId, `${CONTROL_URL}/api/test/scheduled`, {
    sourceAccountId: 'acct-checking-01', beneficiaryId: 'payee-01', amountMinor: 2_500, currency: 'EUR', idempotencyKey: 'cancel-me',
  });
  const payment = (await scheduled.json()).payment;
  let state = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  let account = state.accounts.find((item: { id: string }) => item.id === 'acct-checking-01');
  expect(payment.status).toBe('scheduled');
  expect(account.current.minor).toBe(10_000);
  expect(account.available.minor).toBe(7_500);
  const cancelled = await signedPost(request, sessionId, `/api/transfers/${payment.id}/cancel`, {});
  expect((await cancelled.json()).status).toBe('cancelled');
  state = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  account = state.accounts.find((item: { id: string }) => item.id === 'acct-checking-01');
  expect(account.current.minor).toBe(10_000);
  expect(account.available.minor).toBe(10_000);
  expect(state.postings).toHaveLength(0);
});

test('operations audit is read-only, customers stay isolated, and reset restores fixtures', async ({ page, request }) => {
  const customerSession = await loginByApi(request);
  await signedPost(request, customerSession, '/api/transfers', {
    sourceAccountId: 'acct-checking-01', beneficiaryId: 'payee-01', amountMinor: 2_500, currency: 'EUR', idempotencyKey: 'audited-transfer',
  });
  expect((await signedGet(request, customerSession, '/api/operations/audit')).status()).toBe(403);
  const operationsSession = await loginByApi(request, 'demo.operations@corebank.test');
  const operationsDashboard = await signedGet(request, operationsSession, '/api/dashboard');
  expect((await operationsDashboard.json()).accounts).toEqual([]);
  const stateBeforeAudit = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  const audit = await signedGet(request, operationsSession, '/api/operations/audit');
  expect(audit.ok()).toBeTruthy();
  expect((await audit.json()).some((entry: { action: string }) => entry.action === 'transfer-posted')).toBeTruthy();
  expect(await (await request.get(`${CONTROL_URL}/api/test/state`)).json()).toEqual(stateBeforeAudit);
  await page.goto('/');
  await page.getByLabel('Demo account').selectOption('demo.operations@corebank.test');
  await page.getByRole('button', { name: /sign in securely/i }).click();
  await expect(page.getByRole('heading', { name: /good afternoon/i })).toBeVisible();
  await page.getByRole('link', { name: 'Operations' }).click();
  await expect(page.getByRole('heading', { name: 'Audit trail' })).toBeVisible();
  await reset(request);
  expect((await signedGet(request, customerSession, '/api/dashboard')).status()).toBe(401);
  const state = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  expect(state.activeSessions).toBe(0);
  expect(state.payments).toHaveLength(0);
  expect(state.accounts.find((item: { id: string }) => item.id === 'acct-checking-01').current.minor).toBe(10_000);
  await reset(request);
  const repeatedReset = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  expect(repeatedReset.accounts).toEqual(state.accounts);
  const nextCustomerSession = await loginByApi(request, RAY_EMAIL);
  expect(nextCustomerSession).not.toBe(customerSession);
  expect((await signedGet(request, customerSession, '/api/dashboard')).status()).toBe(401);
});

test('keeps a scheduled transfer scheduled when retried after a rail timeout', async ({ request }) => {
  const sessionId = await loginByApi(request);
  const payload = { sourceAccountId: 'acct-checking-01', beneficiaryId: 'payee-01', amountMinor: 2_500, currency: 'EUR', idempotencyKey: 'scheduled-timeout' };
  await request.post(`${CONTROL_URL}/api/test/timeout-next`);
  const first = await signedPost(request, sessionId, `${CONTROL_URL}/api/test/scheduled`, payload);
  expect((await first.json()).payment.status).toBe('pending');
  const retry = await signedPost(request, sessionId, `${CONTROL_URL}/api/test/scheduled`, payload);
  expect((await retry.json()).payment.status).toBe('scheduled');
  const delivery = await signedPost(request, sessionId, '/api/transfers', { ...payload, delivery: 'scheduled' });
  expect((await delivery.json()).payment.status).toBe('scheduled');
  const state = await (await request.get(`${CONTROL_URL}/api/test/state`)).json();
  expect(state.postings).toHaveLength(0);
  expect(state.accounts.find((item: { id: string }) => item.id === 'acct-checking-01').current.minor).toBe(10_000);
});

test('a one-time code can create only one session', async ({ request }) => {
  await request.post('/api/auth/code', { data: { email: DEMO_EMAIL } });
  expect((await request.post('/api/login', { data: { email: DEMO_EMAIL, code: DEMO_CODE } })).ok()).toBeTruthy();
  expect((await request.post('/api/login', { data: { email: DEMO_EMAIL, code: DEMO_CODE } })).status()).toBe(401);
});

test('test controls and the ledger are not served by the customer-facing server', async ({ request }) => {
  for (const path of ['/api/test/state', '/api/test/reset']) {
    const response = path.endsWith('reset') ? await request.post(path) : await request.get(path);
    expect(response.status()).toBe(404);
  }
});

test('rejects an amount that rounds to zero minor units and focuses the amount field', async ({ page }) => {
  await loginByUi(page);
  await page.getByRole('link', { name: /transfer/i }).first().click();
  await page.getByLabel('Amount').fill('0.001');
  await page.getByRole('button', { name: /review transfer/i }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'greater than €0.00' })).toBeVisible();
  await expect(page.getByLabel('Amount')).toBeFocused();
});

test('shows the available balance of the selected source account', async ({ page }) => {
  await loginByUi(page);
  await page.getByRole('link', { name: /transfer/i }).first().click();
  await expect(page.locator('#amount-hint')).toHaveText('Available balance: €100.00');
  await page.getByLabel('From account').selectOption('acct-savings-01');
  await expect(page.locator('#amount-hint')).toHaveText('Available balance: €1,250.00');
});

test('does not bypass the resend cooldown by switching accounts', async ({ page }) => {
  let codeRequests = 0;
  await page.route('**/api/auth/code', (route) => { codeRequests += 1; return route.continue(); });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /request a new code \(\d+s\)/i })).toBeDisabled();
  const afterBoot = codeRequests;
  await page.getByLabel('Demo account').selectOption(RAY_EMAIL);
  await expect.poll(() => codeRequests).toBe(afterBoot + 1);
  await page.getByLabel('Demo account').selectOption(DEMO_EMAIL);
  await expect(page.getByRole('button', { name: /request a new code \(\d+s\)/i })).toBeDisabled();
  await page.waitForTimeout(300);
  expect(codeRequests).toBe(afterBoot + 1);
});

test('the server enforces the resend cooldown against the mock clock', async ({ request }) => {
  const first = await request.post('/api/auth/code', { data: { email: DEMO_EMAIL } });
  expect(first.ok()).toBeTruthy();
  const early = await request.post('/api/auth/code', { data: { email: DEMO_EMAIL } });
  expect(early.status()).toBe(429);
  expect((await early.json()).message).toContain('30 seconds');
  await request.post(`${CONTROL_URL}/api/test/advance`, { data: { milliseconds: 29_000 } });
  expect((await request.post('/api/auth/code', { data: { email: DEMO_EMAIL } })).status()).toBe(429);
  await request.post(`${CONTROL_URL}/api/test/advance`, { data: { milliseconds: 1_000 } });
  expect((await request.post('/api/auth/code', { data: { email: DEMO_EMAIL } })).ok()).toBeTruthy();
  // A different account has its own cooldown.
  expect((await request.post('/api/auth/code', { data: { email: RAY_EMAIL } })).ok()).toBeTruthy();
});
