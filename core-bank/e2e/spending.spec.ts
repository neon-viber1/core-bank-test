import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { signInToPortal } from './pages-support.ts';

const screenshotDir = process.env.TEST_CASE_SCREENSHOT_DIR;
const shot = (testInfo: TestInfo, name: string) =>
  screenshotDir ? `${screenshotDir}/${name}` : testInfo.outputPath(name);

async function openSpending(page: Page) {
  await page.goto('/');
  await signInToPortal(page);
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Spending' }).click();
  await expect(page.getByRole('heading', { name: 'Your spending' })).toBeVisible();
  await expect(page.getByTestId('spending-total')).toBeVisible();
}

const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('reaches Spending from the top navigation and shows list, totals and charts', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await openSpending(page);

  await expect(page.getByRole('link', { name: 'Spending' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('spending-total')).toHaveText('€261.59');
  await expect(page.getByRole('listitem').first()).toContainText('14 Jan 2026');
  await expect(page.getByRole('listitem').first()).toContainText('City Transit Ticket');
  await expect(page.getByRole('listitem').first()).toContainText('Pending');
  await expect(page.getByRole('listitem').first()).toContainText('Transport');
  await expect(page.getByTestId('category-chart')).toContainText('Groceries');
  await expect(page.getByTestId('category-chart').locator('tr', { hasText: 'Bills & utilities' })).toContainText('€84.50');
  await expect(page.getByTestId('time-chart')).toContainText('5 Jan');
  await expect(page.getByText('Simulation', { exact: true })).toBeVisible();

  await page.getByLabel('Period', { exact: true }).selectOption('last-month');
  await expect(page.getByTestId('spending-total')).toHaveText('€385.89');
  await expect(page.getByText('1 Dec 2025 to 31 Dec 2025')).toBeVisible();
  await page.getByLabel('Period', { exact: true }).selectOption('last-3-months');
  await expect(page.getByTestId('time-chart')).toContainText('Nov 2025');
  await page.screenshot({ path: shot(testInfo, '01-spending-desktop.png'), fullPage: true });
});

test('filters by category while the category chart keeps all categories', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await openSpending(page);
  await page.getByLabel('Category', { exact: true }).selectOption('Dining');

  await expect(page.getByTestId('spending-total')).toHaveText('€7.80');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('listitem').first()).toContainText('Corner Cafe');
  await expect(page.getByTestId('category-chart').locator('tbody tr')).toHaveCount(8);
  await expect(page.getByTestId('category-chart')).toContainText('Dining (selected)');
  await expect(page.getByTestId('time-chart')).toContainText('€7.80');
  await page.screenshot({ path: shot(testInfo, '02-category-filter.png'), fullPage: true });
});

test('validates the custom range and explains empty results', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await openSpending(page);
  await page.getByLabel('Period', { exact: true }).selectOption('custom');
  await expect(page.getByRole('alert')).toContainText('Enter both a start date and an end date');
  await expect(page.getByTestId('spending-total')).toHaveCount(0);

  await page.getByLabel('From', { exact: true }).fill('2026-01-10');
  await page.getByLabel('To', { exact: true }).fill('2026-01-09');
  await expect(page.getByRole('alert')).toContainText('end date must be on or after');
  await expect(page.getByTestId('spending-total')).toHaveCount(0);
  await expect(page.getByTestId('category-chart')).toHaveCount(0);

  await page.getByLabel('To', { exact: true }).fill('2026-01-12');
  await expect(page.getByTestId('spending-total')).toHaveText('€7.80');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.getByLabel('From', { exact: true }).fill('2024-03-01');
  await page.getByLabel('To', { exact: true }).fill('2024-03-31');
  await expect(page.getByRole('heading', { name: 'No purchases in this period' })).toBeVisible();
  await expect(page.getByTestId('spending-total')).toHaveText('€0.00');
  await page.screenshot({ path: shot(testInfo, '03-empty-state.png'), fullPage: true });
});

test('is operable by keyboard with visible focus', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/#spending');
  await signInToPortal(page);
  await expect(page.getByTestId('spending-total')).toBeVisible();

  const period = page.getByLabel('Period', { exact: true });
  await period.focus();
  await expect(period).toBeFocused();
  await expect(period).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('ArrowDown');
  await expect(period).toHaveValue('last-month');
  await expect(page.getByText('1 Dec 2025 to 31 Dec 2025')).toBeVisible();

  await page.keyboard.press('Tab');
  const category = page.getByLabel('Category', { exact: true });
  await expect(category).toBeFocused();
  await expect(category).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('ArrowDown'); // Groceries
  await expect(category).toHaveValue('Groceries');
  await expect(page.getByText('Total spent on Groceries')).toBeVisible();
  await page.screenshot({ path: shot(testInfo, '04-keyboard-focus.png'), fullPage: true });
});

for (const [name, width, height] of [['320px', 320, 800], ['375px', 375, 800], ['desktop', 1440, 1000]] as const) {
  test(`has no horizontal overflow or clipped controls at ${name}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await openSpending(page);
    expect(await noOverflow(page)).toBe(true);
    await page.getByLabel('Period', { exact: true }).selectOption('custom');
    expect(await noOverflow(page)).toBe(true);
    await page.getByLabel('Period', { exact: true }).selectOption('last-12-months');
    await expect(page.getByTestId('time-chart')).toContainText('Feb 2025');
    expect(await noOverflow(page)).toBe(true);
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('.sp select, .sp input, .sp button')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < 0 || r.right > document.documentElement.clientWidth;
      }).length);
    expect(clipped).toBe(0);
    await page.screenshot({ path: shot(testInfo, `05-spending-${name}.png`), fullPage: true });
  });
}
