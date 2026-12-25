import { expect, test } from '@playwright/test';

async function startDemo(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/e2e/fixture.html');
  await page.getByRole('button', { name: 'Start demo session' }).click();
  await expect(page.getByRole('heading', { name: 'Activity', exact: true })).toBeVisible();
}

async function applyCombinedFilter(page: import('@playwright/test').Page): Promise<void> {
  await page.getByLabel('Account').selectOption('acct-checking-01');
  await page.getByLabel('From date').fill('2026-01-03');
  await page.getByLabel('To date').fill('2026-01-10');
  await page.getByLabel('Status').selectOption('pending');
  await page.getByLabel('Merchant').fill('coffee');
  await page.getByRole('button', { name: 'Apply filters' }).click();
}

test('combines filters, resets pagination and presents status text', async ({ page }) => {
  await startDemo(page);
  await expect(page.getByText('13 results')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();

  await applyCombinedFilter(page);
  await expect(page.getByText('2 results')).toBeVisible();
  await expect(page.getByText('Page 1 of 1')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Coffee Shop' })).toHaveCount(2);
  await expect(page.locator('.status-label').filter({ hasText: 'Pending' })).toHaveCount(2);
  await expect(page.getByText(/still processing and may affect your available balance/)).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
});

test('shows all four plain-language status labels and preserves empty results', async ({ page }) => {
  await startDemo(page);
  for (const status of ['Posted', 'Pending', 'Failed', 'Reversed']) {
    await expect(page.locator('.status-label').filter({ hasText: status }).first()).toBeVisible();
  }
  await expect(page.locator('.status-explanation').filter({ hasText: 'did not complete and no final debit was made' }).first()).toBeVisible();
  await page.getByLabel('Merchant').fill('no matching shop');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByRole('heading', { name: 'No activity found' })).toBeVisible();
});

test('offers retry after a transient fixture read error', async ({ page }) => {
  await page.goto('/e2e/fixture.html?retry=1');
  await page.getByRole('button', { name: 'Start demo session' }).click();
  await expect(page.getByRole('alert')).toContainText('We could not load activity');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('13 results')).toBeVisible();
});

test('validates date ranges and supports keyboard focus on filters and receipts', async ({ page }) => {
  await startDemo(page);
  await page.getByLabel('From date').fill('2026-01-11');
  await page.getByLabel('To date').fill('2026-01-10');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByRole('alert')).toContainText('start date must be on or before');
  await expect(page.getByRole('navigation', { name: 'Activity pages' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Coffee Shop' })).toHaveCount(0);
  await expect(page.locator('.result-count')).toHaveText('0 results');

  await page.getByLabel('From date').fill('');
  await page.getByLabel('To date').fill('');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await page.getByRole('link', { name: 'Coffee Shop' }).first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Receipt' })).toBeFocused();
  await expect(page.getByText('txn-12', { exact: true })).toBeVisible();
  await expect(page.getByText('Checking · •••• 0042', { exact: true })).toBeVisible();
});

test('handles missing receipts and expired sessions on a protected deep link', async ({ page }) => {
  await page.goto('/e2e/fixture.html?route=%2Factivity%2Fmissing-receipt');
  await page.getByRole('button', { name: 'Start demo session' }).click();
  await expect(page.getByRole('heading', { name: 'Receipt not found' })).toBeVisible();

  await page.clock.install();
  await page.goto('/e2e/fixture.html');
  await page.getByRole('button', { name: 'Start demo session' }).click();
  await page.clock.fastForward(16 * 60 * 1000);
  await page.getByRole('link', { name: 'Corner Market' }).first().click();
  await expect(page.getByRole('heading', { name: 'Access unavailable' })).toBeFocused();
});

async function expectNoHorizontalOverflow(page: import('@playwright/test').Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test('captures layout screenshots and checks layout invariants (regression baselines of the reviewed layout, compared once by hand against the supplied design frames)', async ({ page }, testInfo) => {
  const artifactDirectory = process.env.SCREENSHOT_DIR ?? testInfo.outputPath('screenshots');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await startDemo(page);
  await applyCombinedFilter(page);
  await expect(page.getByRole('link', { name: 'Coffee Shop' })).toHaveCount(2);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: `${artifactDirectory}/core-bank-activity-desktop.png`, fullPage: true });
  await expect(page).toHaveScreenshot('activity-desktop.png', { fullPage: true });
  await page.getByRole('link', { name: 'Coffee Shop' }).first().click();
  await expect(page.getByRole('heading', { name: 'Receipt' })).toBeFocused();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: `${artifactDirectory}/core-bank-receipt-desktop.png`, fullPage: true });
  await expect(page).toHaveScreenshot('receipt-desktop.png', { fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/e2e/fixture.html');
  await page.getByRole('button', { name: 'Start demo session' }).click();
  await applyCombinedFilter(page);
  await expectNoHorizontalOverflow(page);
  // Single column on mobile: the filter fields stack vertically at the same left edge.
  const from = await page.getByLabel('From date').boundingBox();
  const to = await page.getByLabel('To date').boundingBox();
  expect(from && to && Math.abs(from.x - to.x) < 2 && to.y > from.y).toBe(true);
  await page.screenshot({ path: `${artifactDirectory}/core-bank-activity-mobile.png`, fullPage: true });
  await expect(page).toHaveScreenshot('activity-mobile.png', { fullPage: true });
  await page.getByRole('link', { name: 'Coffee Shop' }).first().click();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: `${artifactDirectory}/core-bank-receipt-mobile.png`, fullPage: true });
  await expect(page).toHaveScreenshot('receipt-mobile.png', { fullPage: true });
});

test('matches the supplied frames: top navbar, row layout, receipt status chip and primary button', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await startDemo(page);
  // Top navbar replaces the frames' sidebar (recorded team decision); Activity is the current page.
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(nav.getByRole('link', { name: 'Activity' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('status').filter({ hasText: 'Simulation' }).first()).toBeVisible();
  const row = page.locator('.activity-row').first();
  const [title, status, amount, rowBox] = await Promise.all([
    row.locator('.activity-title').boundingBox(), row.locator('.status-label').boundingBox(),
    row.locator('.amount').boundingBox(), row.boundingBox(),
  ]);
  expect(title && status && amount && rowBox).toBeTruthy();
  expect(title!.x).toBeLessThan(status!.x);
  expect(status!.x).toBeLessThan(amount!.x);
  expect(Math.abs(rowBox!.x + rowBox!.width - (amount!.x + amount!.width))).toBeLessThan(2);
  await page.getByRole('link', { name: 'Coffee Shop' }).first().click();
  await expect(page.getByRole('heading', { name: 'Receipt' })).toBeFocused();
  await expect(page.locator('.receipt-status .status-label')).toHaveCSS('background-color', 'rgb(227, 245, 239)');
  await expect(page.locator('.receipt-amount')).toHaveText(/€/);
  await expect(page.locator('.detail-row').first().locator('dt')).toHaveText('Transaction ID');
  await expect(page.getByRole('link', { name: 'Back to activity' })).toHaveCSS('background-color', 'rgb(7, 107, 99)');
});

test('shows a receipt-specific error with retry instead of the activity list', async ({ page }) => {
  await page.goto('/e2e/fixture.html?route=/activity/txn-12&receiptFail=1');
  await page.getByRole('button', { name: 'Start demo session' }).click();
  await expect(page.getByRole('heading', { name: 'Receipt unavailable' })).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('We could not load this receipt');
  await expect(page.getByRole('navigation', { name: 'Activity pages' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Receipt' })).toBeFocused();
  await expect(page.getByText('txn-12', { exact: true })).toBeVisible();
});

test('harness server answers malformed URLs with 400 and stays up', async ({ request }) => {
  const bad = await request.get('/activity/%E0%A4%A');
  expect(bad.status()).toBe(400);
  const ok = await request.get('/activity');
  expect(ok.status()).toBe(200);
});

test('harness server only serves built files from dist', async ({ request }) => {
  for (const path of ['/package.json', '/src/mocks/repository/index.ts', '/tools/serve.mjs']) {
    expect((await request.get(path)).status(), path).toBe(403);
  }
  expect((await request.get('/dist/features/activity/styles.css')).status()).toBe(200);
});

test('keeps keyboard focus on a sensible control after filtering and paging', async ({ page }) => {
  await startDemo(page);
  await page.getByRole('button', { name: 'Next' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  // Next is now disabled, so focus moves to the results heading rather than the page body.
  await expect(page.getByRole('heading', { name: 'Transactions' })).toBeFocused();
  await page.getByRole('button', { name: 'Previous' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Transactions' })).toBeFocused();
  await page.getByRole('button', { name: 'Apply filters' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Apply filters' })).toBeFocused();
  await page.getByRole('button', { name: 'Clear filters' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Clear filters' })).toBeFocused();
});

test('keeps typed but unapplied filter values when paging', async ({ page }) => {
  await startDemo(page);
  await page.getByLabel('Merchant').fill('Coffee');
  await page.getByLabel('From date').fill('2026-01-03');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await expect(page.getByLabel('Merchant')).toHaveValue('Coffee');
  await expect(page.getByLabel('From date')).toHaveValue('2026-01-03');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByLabel('Merchant')).toHaveValue('');
});

test('announces results through a persistent live region outside the re-rendered page', async ({ page }) => {
  await startDemo(page);
  const live = page.locator('div.visually-hidden[role="status"]');
  await expect(live).toHaveCount(1);
  await expect(live).toContainText('13 transactions found');
  const handle = await live.elementHandle();
  await applyCombinedFilter(page);
  await expect(live).toContainText('2 transactions found');
  expect(await handle?.evaluate((node) => node.isConnected)).toBe(true);
  expect(await handle?.evaluate((node) => node.closest('main') === null)).toBe(true);
});

test('lists the four demo pages in the shared navigation', async ({ page }) => {
  await startDemo(page);
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  for (const [name, hash] of [['Savings goals', 'savings-goals'], ['Subscriptions', 'subscriptions'], ['Card controls', 'card-controls'], ['Monthly statement', 'monthly-statement']]) {
    await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute('href', `/#${hash}`);
  }
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(nav.getByRole('link', { name: 'Monthly statement' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
