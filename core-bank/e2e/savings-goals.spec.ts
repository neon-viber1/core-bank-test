import { expect, test, type Page } from '@playwright/test';
import { desktop, expectNoHorizontalScroll, openFromNavigation, phone, shot, signInToPortal, startDemoSession } from './pages-support.ts';

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const card = (page: Page, name: string) => page.getByRole('listitem').filter({ has: heading(page, name) });
const fact = (page: Page, goal: string, term: string) =>
  card(page, goal).locator('dl > div').filter({ has: page.getByText(term, { exact: true }) }).locator('dd');

async function openGoals(page: Page, customer: 'Ray Penber' | 'Mara Venn' = 'Ray Penber') {
  await page.goto('/');
  await signInToPortal(page);
  await openFromNavigation(page, 'Savings goals');
  await startDemoSession(page, customer);
  await expect(heading(page, 'Your goals')).toBeVisible();
}

const failNext = (page: Page, count = 1) =>
  page.evaluate(async (times) => {
    const path = '/src/mocks/savings-goals/index.ts';
    const module = await import(/* @vite-ignore */ path);
    module.getSavingsGoalsAdapter().failNext(times);
  }, count);

for (const [device, size] of [['desktop', desktop], ['phone', phone]] as const) {
  test.describe(device, () => {
    test.use({ viewport: size });

    test('creates a goal by keyboard, records an amount, and keeps it across pages and reload', async ({ page }, testInfo) => {
      await openGoals(page, 'Mara Venn');
      await expect(heading(page, 'No savings goals yet')).toBeVisible();

      const name = page.getByLabel(/Goal name/);
      await name.focus();
      await page.keyboard.press('Enter');
      await expect(name).toBeFocused();
      await expect(name).toHaveCSS('outline-style', 'solid');
      await expect(page.getByText('Enter a name for the goal.')).toBeVisible();
      // Submitting from the button shows that focus moves to the first invalid field.
      await page.getByRole('button', { name: 'Create goal' }).click();
      await expect(name).toBeFocused();
      await expect(page.getByText(/Enter an amount above zero/)).toBeVisible();
      await expect(page.getByText('Enter a complete target date.')).toBeVisible();
      await expectNoHorizontalScroll(page);

      await page.keyboard.type('Emergency fund for unexpected household repairs');
      await page.keyboard.press('Tab');
      await page.keyboard.type('1000');
      await page.getByLabel('Target date').fill('2026-12-31');
      await page.getByRole('button', { name: 'Create goal' }).focus();
      await page.keyboard.press('Enter');
      const goal = 'Emergency fund for unexpected household repairs';
      await expect(card(page, goal)).toBeVisible();

      const amount = page.getByLabel(`Amount saved towards ${goal} (EUR)`);
      await amount.fill('250.50');
      await amount.press('Enter');
      await expect(fact(page, goal, 'Saved')).toHaveText('€250.50');
      await expect(fact(page, goal, 'Remaining')).toHaveText('€749.50');
      await expect(fact(page, goal, 'Progress')).toHaveText('25%');
      await expect(fact(page, goal, 'Target')).toHaveText('€1,000.00');
      await expect(fact(page, goal, 'Target date')).toHaveText('31 Dec 2026');

      await openFromNavigation(page, 'Spending');
      await openFromNavigation(page, 'Savings goals');
      await expect(fact(page, goal, 'Saved')).toHaveText('€250.50');

      await page.reload();
      await signInToPortal(page);
      await startDemoSession(page, 'Mara Venn');
      await expect(fact(page, goal, 'Saved')).toHaveText('€250.50');
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `savings-${device}-journey.png`), fullPage: true });
    });

    test('recovers from failures and shows a reached and passed goal', async ({ page }, testInfo) => {
      await openGoals(page);
      await expect(card(page, 'Winter bike')).toContainText('Target date has passed.');

      const amount = page.getByLabel('Amount saved towards Winter bike (EUR)');
      await amount.fill('400');
      await failNext(page);
      await amount.press('Enter');
      await expect(page.getByRole('alert')).toContainText('Nothing was saved');
      await expect(fact(page, 'Winter bike', 'Saved')).toHaveText('€200.00');
      await amount.press('Enter');
      await expect(card(page, 'Winter bike')).toContainText('Goal reached. Target date has passed.');

      await openFromNavigation(page, 'Spending');
      // The development build's StrictMode loads twice, so both of those requests must fail.
      await failNext(page, 2);
      await openFromNavigation(page, 'Savings goals');
      await expect(heading(page, 'We could not load your savings goals')).toBeVisible();
      await page.getByRole('button', { name: 'Try again' }).press('Enter');
      await expect(fact(page, 'Winter bike', 'Saved')).toHaveText('€600.00');
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `savings-${device}-retry.png`), fullPage: true });
    });

    test('offers no changes under Empty data', async ({ page }, testInfo) => {
      await openGoals(page);
      await page.getByLabel('Active scenario', { exact: true }).selectOption('empty-data');
      await expect(heading(page, 'No savings goals yet')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Create goal' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Record amount' })).toHaveCount(0);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `savings-${device}-empty.png`), fullPage: true });
    });
  });
}
