import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { desktop, expectNoHorizontalScroll, openFromNavigation, phone, shot, signIn } from './pages-support.ts';

const budget = (page: Page) => page.getByRole('region', { name: 'Spending budget' });
const budgetAmount = (page: Page) => budget(page).getByLabel('Budget amount (EUR)');
const saveBudget = async (page: Page, amount: string) => {
  await budgetAmount(page).fill(amount);
  await budget(page).getByRole('button', { name: 'Save budget' }).click();
};

test('manages monthly and yearly budgets and preserves a saved amount after invalid input', async ({ page }, testInfo) => {
  await page.setViewportSize({ ...desktop, height: 1000 });
  await page.goto('/#spending');
  await signIn(page);
  const panel = budget(page);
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

  await panel.getByLabel('Budget frequency', { exact: true }).selectOption('year');
  await saveBudget(page, '900');
  await expect(panel).toContainText('€638.41');
  await panel.getByLabel('Budget year', { exact: true }).fill('2025');
  await expect(panel).toContainText(/no budget/i);
  await panel.getByLabel('Budget year', { exact: true }).fill('2026');
  await expect(panel).toContainText('€900.00');
  await panel.getByRole('button', { name: 'Remove budget' }).click();
  await expect(panel).toContainText(/no budget/i);

  await panel.getByLabel('Budget frequency', { exact: true }).selectOption('month');
  await expect(panel).toContainText('€300.00');
  const month = panel.getByLabel('Budget month', { exact: true });
  await month.fill('2025-12');
  await expect(panel).toContainText('€385.89');
  await expect(panel).toContainText(/no budget/i);
  await month.fill('2026-01');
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
  await search.fill('cOrNeR');
  await expect(purchases).toHaveCount(2);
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
  await expect(page.getByTestId('money-in')).toHaveText('€2,500.00');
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
