import { expect, test, type Page, type TestInfo } from '@playwright/test';

const screenshotPath = (testInfo: TestInfo, name: string) =>
  process.env.TEST_CASE_SCREENSHOT_DIR
    ? `${process.env.TEST_CASE_SCREENSHOT_DIR}/${name}`
    : testInfo.outputPath(name);

// The development server adds its own tools below the portal, so capture only the portal.
const capture = (page: Page, testInfo: TestInfo, name: string) =>
  page.locator('.app-shell').screenshot({ path: screenshotPath(testInfo, name) });

const purchases = (page: Page) => page.getByRole('list', { name: 'Purchases' }).getByRole('listitem');
const byCategory = (page: Page) => page.getByRole('list', { name: 'Spending by category' }).getByRole('listitem');
const overTime = (page: Page) => page.getByRole('list', { name: 'Spending over time' }).getByRole('listitem');
const total = (page: Page) => page.locator('.spending-total');

async function openSpending(page: Page, customer = 'Ray Penber') {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Spending' }).click();
  await page.getByRole('button', { name: new RegExp(`Sign in as ${customer} \\(demo code`) }).click();
  await expect(total(page)).toBeVisible();
}

test('reaches spending from the top navigation and lists this month', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  const link = page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Spending' });
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'page');
  await expect(purchases(page)).toHaveCount(0);
  await page.getByRole('button', { name: /Sign in as Ray Penber \(demo code/ }).click();

  await expect(page.getByLabel('Period')).toHaveValue('this-month');
  await expect(total(page)).toHaveText('€346.49');
  await expect(purchases(page)).toHaveCount(10);
  await expect(purchases(page).first()).toContainText('14 Jan 2026');
  await expect(purchases(page).first()).toContainText('City Transit TicketPending');
  await expect(purchases(page).first()).toContainText('Transport');
  await expect(purchases(page).first()).toContainText('€29.00');
  await expect(purchases(page).last()).toContainText('Daily Fresh Grocery');
  const list = page.getByRole('list', { name: 'Purchases' });
  for (const excluded of ['salary', 'Transfer to', 'Harbor Books', 'Maple Bistro']) {
    await expect(list).not.toContainText(excluded);
  }
  await expect(page.getByRole('status')).toContainText('Simulation');
  await capture(page, testInfo, '01-this-month-desktop.png');
});

test('changes the period and validates a custom range', async ({ page }, testInfo) => {
  await openSpending(page);
  const period = page.getByLabel('Period');

  await period.selectOption('last-month');
  await expect(total(page)).toHaveText('€236.49');
  await expect(purchases(page)).toHaveCount(6);
  await expect(page.getByRole('list', { name: 'Purchases' })).not.toContainText('Urban Threads Clothing');
  await period.selectOption('last-3-months');
  await expect(total(page)).toHaveText('€701.23');
  await expect(overTime(page)).toHaveText([/Nov 2025 €118\.25/, /Dec 2025 €236\.49/, /Jan 2026 €346\.49/]);
  await period.selectOption('last-12-months');
  await expect(total(page)).toHaveText('€933.33');
  await expect(overTime(page)).toHaveCount(12);

  await period.selectOption('custom');
  await expect(page.getByRole('alert')).toHaveText('Choose both a start date and an end date.');
  await expect(total(page)).toHaveCount(0);
  await page.getByLabel('From').fill('2026-01-06');
  await page.getByLabel('To', { exact: true }).fill('2026-01-05');
  await expect(page.getByRole('alert')).toHaveText('The end date must be on or after the start date.');
  await expect(total(page)).toHaveCount(0);
  await expect(purchases(page)).toHaveCount(0);

  await page.getByLabel('From').fill('2026-01-05');
  await page.getByLabel('To', { exact: true }).fill('2026-01-06');
  await expect(total(page)).toHaveText('€66.75');
  await expect(purchases(page)).toHaveText([/Trattoria Luna Restaurant/, /Daily Fresh Grocery/]);
  await capture(page, testInfo, '02-custom-range.png');
});

test('filters by category and updates both charts', async ({ page }, testInfo) => {
  await openSpending(page);
  await expect(byCategory(page)).toHaveCount(8);

  await page.getByRole('combobox', { name: 'Category' }).selectOption('Dining');
  await expect(total(page)).toHaveText('€51.40');
  await expect(purchases(page)).toHaveText([/Corner Cafe/, /Trattoria Luna Restaurant/]);
  await expect(overTime(page)).toHaveText([/1 Jan 2026 – 7 Jan 2026 €43\.60/, /8 Jan 2026 – 14 Jan 2026 €7\.80/, /15 Jan 2026 €0\.00/]);
  await expect(byCategory(page)).toHaveCount(8);
  await expect(byCategory(page).filter({ hasText: 'Dining' })).toHaveText(/DiningSelected €51\.40 · 14\.8%/);
  await expect(byCategory(page).filter({ hasText: 'Dining' })).toHaveAttribute('aria-current', 'true');
  await expect(byCategory(page).filter({ hasText: 'Groceries' })).toHaveText(/Groceries €77\.95 · 22\.5%/);

  await page.getByLabel('Period').selectOption('last-month');
  await expect(byCategory(page).filter({ hasText: 'Health' })).toHaveText(/€12\.40 · 5\.2%/);
  await page.getByRole('combobox', { name: 'Category' }).selectOption('all');
  await expect(page.locator('[aria-current="true"]')).toHaveCount(0);
  await expect(total(page)).toHaveText('€236.49');
  await page.getByRole('combobox', { name: 'Category' }).selectOption('Transport');
  await expect(total(page)).toHaveText('€58.00');
  await capture(page, testInfo, '03-category-filter.png');
});

test('explains empty results and recovers from a loading failure', async ({ page }, testInfo) => {
  await openSpending(page);
  await page.getByRole('combobox', { name: 'Category' }).selectOption('Health');
  await expect(total(page)).toHaveText('€0.00');
  await expect(purchases(page)).toHaveCount(0);
  await expect(page.getByText(/No Health purchases in this period/).first()).toBeVisible();
  await expect(byCategory(page)).toHaveCount(8);

  await page.getByRole('combobox', { name: 'Category' }).selectOption('all');
  await page.getByLabel('Period').selectOption('custom');
  await page.getByLabel('From').fill('2024-01-01');
  await page.getByLabel('To', { exact: true }).fill('2024-01-31');
  await expect(page.getByText(/No purchases in this period/)).toBeVisible();
  await expect(byCategory(page)).toHaveCount(0);

  await page.getByLabel('Period').selectOption('this-month');
  const scenario = page.getByLabel('Active scenario');
  await scenario.selectOption('spending-failure');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('We could not load your spending');
  await expect(total(page)).toHaveCount(0);
  await scenario.selectOption('normal');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(total(page)).toHaveText('€346.49');
  await expect(alert).toHaveCount(0);

  await scenario.selectOption('spending-failure');
  await expect(alert).toBeVisible();
  await capture(page, testInfo, '04-load-failure.png');
});

test('works by keyboard without horizontal overflow at every width', async ({ page }, testInfo) => {
  await openSpending(page);
  const period = page.getByLabel('Period');
  await expect(period).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(period).toHaveValue('last-month');
  await expect(total(page)).toHaveText('€236.49');
  await page.keyboard.press('Tab');
  const category = page.getByRole('combobox', { name: 'Category' });
  await expect(category).toBeFocused();
  await expect(category).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('ArrowDown');
  await expect(category).toHaveValue('Groceries');
  await expect(total(page)).toHaveText('€61.30');
  await category.selectOption('all');
  await period.selectOption('custom');
  await page.getByLabel('From').fill('2026-01-01');
  await page.getByLabel('To', { exact: true }).fill('2026-01-15');

  for (const width of [320, 375, 761, 901, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      clipped: [...document.querySelectorAll<HTMLElement>('.app-shell :is(a, button, select, input)')]
        .filter((element) => {
          const { left, right } = element.getBoundingClientRect();
          return left < 0 || right > document.documentElement.clientWidth + 0.5 || element.scrollWidth > element.clientWidth + 1;
        })
        .map((element) => element.outerHTML.slice(0, 80)),
    }));
    expect(overflow, `at ${width}px`).toEqual({ page: 0, clipped: [] });

    const overlapsProfile = await page.evaluate(() => {
      const chip = document.querySelector('.profile-chip')!.getBoundingClientRect();
      return [...document.querySelectorAll('.primary-nav a')].some((link) => {
        const box = link.getBoundingClientRect();
        return box.left < chip.right && box.right > chip.left && box.top < chip.bottom && box.bottom > chip.top;
      });
    });
    expect(overlapsProfile, `navigation overlaps the profile at ${width}px`).toBe(false);
  }

  await period.selectOption('this-month');
  await page.setViewportSize({ width: 320, height: 800 });
  await capture(page, testInfo, 'spending-mobile-320.png');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: 'Sign out' }).focus();
  await page.keyboard.press('Enter');
  const signIn = page.getByRole('button', { name: /Sign in as Ray Penber \(demo code/ });
  await expect(signIn).toBeFocused();
  await expect(signIn).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(total(page)).toHaveText('€346.49');
  await capture(page, testInfo, '05-mobile-375.png');
});

test('shows each customer only their own purchases', async ({ page }, testInfo) => {
  await openSpending(page, 'Mara Venn');
  await page.getByLabel('Period').selectOption('last-12-months');
  await expect(page.getByRole('banner')).toContainText('Mara Venn');
  await expect(purchases(page)).toHaveCount(12);
  const categories = await page.locator('.spending-category').allTextContents();
  expect(new Set(categories).size).toBe(8);
  await expect(page.getByRole('list', { name: 'Purchases' })).toContainText('Riverside Taxi');
  await expect(page.getByRole('list', { name: 'Purchases' })).not.toContainText('Lantern Cinema');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(purchases(page)).toHaveCount(0);
  await page.getByRole('button', { name: /Sign in as Ray Penber \(demo code/ }).click();
  await page.getByLabel('Period').selectOption('last-12-months');
  await expect(purchases(page)).toHaveCount(24);
  expect(new Set(await page.locator('.spending-category').allTextContents()).size).toBe(8);
  await expect(page.getByRole('list', { name: 'Purchases' })).not.toContainText('Riverside Taxi');

  await page.getByRole('button', { name: /reset demo/i }).click();
  await expect(page.getByRole('alert')).toContainText('Your session has ended');
  await expect(purchases(page)).toHaveCount(0);
  await capture(page, testInfo, '06-session-ended.png');
});
