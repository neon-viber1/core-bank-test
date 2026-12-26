import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { desktop, expectNoHorizontalScroll, openFromNavigation, phone, shot, signIn } from './pages-support.ts';

const budget = (page: Page) => page.getByRole('region', { name: 'Spending budget' });
const budgetAmount = (page: Page) => budget(page).getByLabel('Budget amount (EUR)');
const budgetPeriod = (page: Page) => budget(page).getByRole('slider', { name: 'Budget period', exact: true });
const saveBudget = async (page: Page, amount: string) => {
  await budgetAmount(page).fill(amount);
  await budget(page).getByRole('button', { name: 'Save budget' }).click();
};

async function centeredBudgetDragPoints(slider: Locator, ticksBack = 1) {
  await slider.scrollIntoViewIfNeeded();
  return slider.evaluate((range, ticks) => {
    const { left, top, width, height } = range.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    // The thumb starts at the center of the twelve intervals.
    return { thumb: { x, y }, target: { x: x - width * ticks / 12, y } };
  }, ticksBack);
}

test('manages monthly and yearly budgets and preserves a saved amount after invalid input', async ({ page }, testInfo) => {
  await page.setViewportSize({ ...desktop, height: 1000 });
  await page.goto('/#spending');
  await signIn(page);
  const panel = budget(page);
  const period = budgetPeriod(page);
  const monthly = panel.getByRole('radio', { name: 'Monthly', exact: true });
  const yearly = panel.getByRole('radio', { name: 'Yearly', exact: true });
  const previousPeriod = panel.getByRole('button', { name: 'Previous period', exact: true });
  const nextPeriod = panel.getByRole('button', { name: 'Next period', exact: true });
  await expect(monthly).toBeChecked();
  await expect(period).toHaveAttribute('type', 'range');
  await expect(period).toHaveAttribute('aria-valuetext', 'January 2026');
  await expect(period).toHaveCSS('direction', 'ltr');
  await expect(panel).toContainText('€261.59');
  await saveBudget(page, '250');
  await expect(panel).toContainText('€11.59');
  await expect(panel).toContainText(/over budget/i);
  await saveBudget(page, '0');
  await expect(panel.getByRole('alert')).toContainText('above zero');
  await expect(panel).toContainText('€250.00');
  await saveBudget(page, '300');
  await expect(panel).toContainText('€38.41');
  await expect(panel).toContainText(/remaining/i);

  const { thumb, target } = await centeredBudgetDragPoints(period);
  await page.mouse.move(thumb.x, thumb.y);
  await page.mouse.down();
  await expect(period).toHaveAttribute('aria-valuetext', 'January 2026');
  await page.mouse.move(target.x, target.y, { steps: 4 });
  await expect(period).toHaveAttribute('aria-valuetext', 'December 2025');
  await page.mouse.move(thumb.x, thumb.y, { steps: 4 });
  await page.mouse.up();
  await expect(period).toHaveAttribute('aria-valuetext', 'January 2026');
  await expect(panel).toContainText('€300.00');

  await period.press('Home');
  await expect(period).toHaveAttribute('aria-valuetext', 'July 2025');
  await period.press('End');
  await expect(period).toHaveAttribute('aria-valuetext', 'July 2026');
  await nextPeriod.click();
  await expect(period).toHaveAttribute('aria-valuetext', 'August 2026');

  await yearly.check();
  await expect(period).toHaveAttribute('aria-valuetext', '2026');
  await saveBudget(page, '900');
  await expect(panel).toContainText('€638.41');
  await period.press('ArrowLeft');
  await expect(period).toHaveAttribute('aria-valuetext', '2025');
  await expect(panel).toContainText(/no budget/i);
  await period.press('ArrowRight');
  await expect(period).toHaveAttribute('aria-valuetext', '2026');
  await expect(panel).toContainText('€900.00');
  await panel.getByRole('button', { name: 'Remove budget' }).click();
  await expect(panel).toContainText(/no budget/i);

  await period.press('Home');
  await expect(period).toHaveAttribute('aria-valuetext', '2020');
  await period.press('End');
  await expect(period).toHaveAttribute('aria-valuetext', '2032');
  await monthly.check();
  await expect(period).toHaveAttribute('aria-valuetext', 'January 2026');
  await expect(panel).toContainText('€300.00');
  await previousPeriod.click();
  await expect(period).toHaveAttribute('aria-valuetext', 'December 2025');
  await expect(panel).toContainText('€385.89');
  await expect(panel).toContainText(/no budget/i);
  await nextPeriod.click();
  await expect(period).toHaveAttribute('aria-valuetext', 'January 2026');
  await expect(panel).toContainText('€300.00');
  await expectNoHorizontalScroll(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: shot(testInfo, 'budget-desktop.png') });
});

test('keeps customer budgets separate across navigation and reload and clears them on reset', async ({ page }, testInfo) => {
  await page.setViewportSize(phone);
  await page.goto('/#monthly-statement');
  await signIn(page, 'Mara Venn');
  await openFromNavigation(page, 'Spending');
  await expect(page.getByTestId('spending-total')).toHaveText('€230.74');
  const period = budgetPeriod(page);
  await expect(period).toHaveAttribute('aria-valuetext', 'January 2026');
  const touch = await page.context().newCDPSession(page);
  try {
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    // Two ticks give the phone gesture room to clear Chromium's touch threshold.
    const { thumb, target } = await centeredBudgetDragPoints(period, 2);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [target] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false }).finally(() => touch.detach());
  }
  await expect(period).toHaveAttribute('aria-valuetext', 'November 2025');
  await period.press('ArrowRight');
  await expect(period).toHaveAttribute('aria-valuetext', 'December 2025');
  await period.press('ArrowRight');
  await expect(period).toHaveAttribute('aria-valuetext', 'January 2026');
  const amount = budgetAmount(page);
  await amount.focus();
  await page.keyboard.type('410');
  await page.keyboard.press('Tab');
  const save = budget(page).getByRole('button', { name: 'Save budget' });
  await expect(save).toBeFocused();
  await expect(save).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(budget(page)).toContainText('€410.00');
  await budget(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot(testInfo, 'budget-phone.png') });
  await openFromNavigation(page, 'Monthly statement');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Start a demo session' })).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveCount(0);

  await signIn(page, 'Ray Penber');
  await openFromNavigation(page, 'Spending');
  await expect(budget(page)).toContainText(/no budget/i);
  await expect(page.getByTestId('spending-total')).toHaveText('€261.59');
  await saveBudget(page, '500');
  await expect(budget(page)).toContainText('€500.00');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Start a demo session' })).toBeVisible();
  await expect(budgetAmount(page)).toHaveCount(0);
  await openFromNavigation(page, 'Monthly statement');
  await signIn(page, 'Mara Venn');
  await openFromNavigation(page, 'Spending');
  await expect(budget(page)).toContainText('€410.00');
  await expect(budget(page)).not.toContainText('€500.00');

  await page.evaluate(async () => {
    const sessions = '/src/features/demo-pages/session.ts';
    const repository = '/src/mocks/repository/index.ts';
    const { getDemoSession } = await import(/* @vite-ignore */ sessions);
    const { getRepository } = await import(/* @vite-ignore */ repository);
    getRepository().revokeSession(getDemoSession());
  });
  await saveBudget(page, '700');
  await expect(budget(page).getByRole('heading', { name: 'Access denied' })).toBeVisible();
  await expect(budgetAmount(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await signIn(page, 'Mara Venn');
  await expect(budget(page)).toContainText('€410.00');

  await openFromNavigation(page, 'Overview');
  await page.reload();
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click();
  await openFromNavigation(page, 'Monthly statement');
  await signIn(page, 'Mara Venn');
  await openFromNavigation(page, 'Spending');
  await expect(budget(page)).toContainText(/no budget/i);
  await expectNoHorizontalScroll(page);
  await budget(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot(testInfo, 'budget-phone-reset.png') });
});

test('searches and sorts purchases within spending filters without changing charts or totals', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await page.goto('/#spending');
  await page.getByLabel('Period', { exact: true }).selectOption('last-3-months');
  await page.getByLabel('Category', { exact: true }).selectOption('Dining');
  await expect(page.getByTestId('spending-total')).toHaveText('€80.50');
  const charts = page.locator('[data-testid="category-chart"], [data-testid="time-chart"]');
  const chartTexts = await charts.allTextContents();
  expect(chartTexts).toHaveLength(2);
  const search = page.getByRole('searchbox', { name: 'Search descriptions' });
  await search.fill('cOrNeR');
  const purchases = page.getByRole('listitem');
  await expect(purchases).toHaveCount(2);
  await expect(purchases.first()).toContainText('€7.80');
  await page.getByLabel('Sort by').selectOption('amount');
  await page.getByLabel('Sort direction').selectOption('desc');
  await expect(purchases.first()).toContainText('€9.20');
  await search.fill('no matching merchant');
  await expect(page.getByText('No purchases match your search.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toBeFocused();
  await expect(purchases).toHaveCount(3);
  await expect(page.getByTestId('spending-total')).toHaveText('€80.50');
  expect(await charts.allTextContents()).toEqual(chartTexts);
  await purchases.last().evaluate((row) => row.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: shot(testInfo, 'purchase-discovery-desktop.png') });
});

async function statementCsv(page: Page) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV' }).click();
  const download = await event;
  return readFile(await download.path(), 'utf8');
}

test('uses statement search and sorting on a phone and downloads the full statement', async ({ page }, testInfo) => {
  await page.setViewportSize(phone);
  await page.clock.setFixedTime(new Date('2026-01-05T12:00:00Z'));
  await page.goto('/#monthly-statement');
  const seed = async (minor: number, description: string) => page.evaluate(async ({ minor, description }) => {
    const path = '/src/mocks/repository/index.ts';
    const { getRepository } = await import(/* @vite-ignore */ path);
    getRepository().post([
      { accountId: 'acct-checking-01', amount: { minor: -minor, currency: 'EUR' } },
      { accountId: 'acct-savings-01', amount: { minor, currency: 'EUR' } },
    ], { description });
  }, { minor, description });
  await seed(780, 'Corner Cafe');
  await page.clock.setFixedTime(new Date('2026-01-07T12:00:00Z'));
  await seed(1500, 'City Transit');
  await signIn(page);
  await expect(page.getByTestId('money-out')).toHaveText('€22.80');
  const csv = await statementCsv(page);
  const search = page.getByRole('searchbox', { name: 'Search descriptions' });
  const sortBy = page.getByLabel('Sort by');
  const direction = page.getByLabel('Sort direction');
  const rows = page.locator('tbody tr');

  await search.focus();
  await page.keyboard.type('ciTy');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('City Transit');
  await page.keyboard.press('Tab');
  await expect(sortBy).toBeFocused();
  await page.keyboard.press('End');
  await expect(sortBy).toHaveValue('amount');
  await page.keyboard.press('Tab');
  await expect(direction).toBeFocused();
  await page.keyboard.press('End');
  await expect(direction).toHaveValue('desc');
  expect(await statementCsv(page)).toBe(csv);
  expect(csv).toContain('Corner Cafe');
  expect(csv).toContain('City Transit');
  await expect(page.getByTestId('money-in')).toHaveText('€2,500.00');
  await expect(page.getByTestId('money-out')).toHaveText('€22.80');
  await expect(page.getByTestId('closing-balance')).toHaveText('€2,477.20');

  await page.getByLabel('Account', { exact: true }).selectOption('acct-savings-01');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('City Transit');
  await expect(page.getByTestId('money-in')).toHaveText('€5,022.80');
  await page.getByLabel('Month', { exact: true }).selectOption('2025-12');
  await expect(page.getByText('No transactions in December 2025.')).toBeVisible();
  await page.getByLabel('Month', { exact: true }).selectOption('2026-01');
  await search.fill('no matching merchant');
  await expect(page.getByText('No transactions match your search.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(rows).toHaveCount(3);
  await expectNoHorizontalScroll(page);
  await search.scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot(testInfo, 'statement-discovery-phone.png') });
});
