import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { desktop, expectNoHorizontalScroll, openFromNavigation, phone, shot, signIn } from './pages-support.ts';

async function open(page: Page, viewport: { width: number; height: number }, name: 'Ray Penber' | 'Mara Venn' = 'Ray Penber') {
  await page.setViewportSize(viewport);
  await page.goto('/');
  await openFromNavigation(page, 'Monthly statement');
  await signIn(page, name);
  await expect(page.getByRole('heading', { name: 'Your monthly statement' })).toBeVisible();
  await expect(page.getByTestId('closing-balance')).toBeVisible();
}

/** "€1,234.50", "+ €5.00", "EUR -5.00" and so on as signed minor units. */
const toMinor = (text: string) => (/[-−]/.test(text) ? -1 : 1) * Number(text.replace(/\D/g, ''));

async function downloadAndCompare(page: Page, press: () => Promise<void>) {
  const figure = async (id: string) => toMinor(await page.getByTestId(id).innerText());
  const rows = [];
  for (const row of await page.locator('.ms__table tbody tr').all()) {
    const [, description, amount] = await row.locator('td').allInnerTexts();
    rows.push([await row.locator('time').getAttribute('datetime'), description, toMinor(amount!)]);
  }
  expect(rows.length).toBeGreaterThan(0);
  const moneyIn = await figure('money-in');
  const moneyOut = await figure('money-out');
  const closing = await figure('closing-balance');

  const downloadEvent = page.waitForEvent('download');
  await press();
  const download = await downloadEvent;
  const csv = await readFile(await download.path(), 'utf8');
  const lines = csv.trim().split('\r\n').map((line) => line.slice(1, -1).split('","'));
  expect(lines.slice(3, -4).map(([date, description, amount]) => [date, description, toMinor(amount!)])).toEqual(rows);
  expect(lines.slice(-4).map(([label, amount]) => [label, toMinor(amount!)])).toEqual([
    ['Credits', moneyIn], ['Debits', moneyOut], ['Net', moneyIn - moneyOut], ['Closing balance', closing],
  ]);
  return download.suggestedFilename();
}

const failNext = (page: Page) => page.evaluate(async () => {
  const path = '/src/mocks/monthly-statement/index.ts';
  const module = await import(/* @vite-ignore */ path);
  module.getMonthlyStatementAdapter().failNext();
});

for (const [device, viewport] of [['desktop', desktop], ['phone', phone]] as const) {
  test.describe(device, () => {
    test('shows the current month and downloads matching CSV files for both accounts', async ({ page }, testInfo) => {
      await open(page, viewport);
      await expect(page.getByLabel('Month', { exact: true })).toHaveValue('2026-01');
      await expect(page.getByTestId('money-in')).toHaveText('€2,500.00');
      await expect(page.getByTestId('money-out')).toHaveText('€0.00');
      await expect(page.getByTestId('closing-balance')).toHaveText('€2,500.00');
      const button = page.getByRole('button', { name: 'Download CSV' });
      expect(await downloadAndCompare(page, () => button.click())).toBe('statement-acct-checking-01-2026-01.csv');
      await page.getByLabel('Account', { exact: true }).selectOption('acct-savings-01');
      await expect(page.getByTestId('closing-balance')).toHaveText('€5,000.00');
      expect(await downloadAndCompare(page, () => button.click())).toBe('statement-acct-savings-01-2026-01.csv');
      await expect(page.locator('.dp__notice--success')).toBeVisible();
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `statement-${device}-download.png`), fullPage: true });
    });

    test('works with the keyboard, including an empty month', async ({ page }, testInfo) => {
      await open(page, viewport);
      const month = page.getByLabel('Month', { exact: true });
      const button = page.getByRole('button', { name: 'Download CSV' });
      const account = page.getByLabel('Account', { exact: true });
      const search = page.getByRole('searchbox', { name: 'Search descriptions' });
      const sort = page.getByLabel('Sort by');
      await month.focus();
      for (const control of [account, search, sort, button]) {
        await page.keyboard.press('Tab');
        await expect(control).toBeFocused();
      }
      expect(await button.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('solid');
      await downloadAndCompare(page, () => page.keyboard.press('Enter'));
      await expect(button).toBeFocused();

      for (const control of [sort, search, account, month]) {
        await page.keyboard.press('Shift+Tab');
        await expect(control).toBeFocused();
      }
      await page.keyboard.press('ArrowDown');
      await expect(month).toHaveValue('2025-12');
      await expect(page.getByText('No transactions in December 2025.')).toBeVisible();
      await expect(month).toBeFocused();
      await expect(page.getByTestId('money-in')).toHaveText('€0.00');
      await expect(page.getByTestId('money-out')).toHaveText('€0.00');
      await expect(page.getByTestId('closing-balance')).toHaveText('€0.00');
      await expect(button).toBeDisabled();
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `statement-${device}-empty-month.png`), fullPage: true });
    });

    test('recovers from failed loads and downloads', async ({ page }, testInfo) => {
      await open(page, viewport);
      await failNext(page);
      await page.getByLabel('Month', { exact: true }).selectOption('2025-12');
      await expect(page.getByRole('alert')).toContainText('We could not load your statement');
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByText('No transactions in December 2025.')).toBeVisible();
      await page.getByLabel('Month', { exact: true }).selectOption('2026-01');
      await expect(page.getByTestId('closing-balance')).toHaveText('€2,500.00');

      await failNext(page);
      await page.getByRole('button', { name: 'Download CSV' }).click();
      await expect(page.getByRole('alert')).toContainText('We could not load your CSV download');
      await expectNoHorizontalScroll(page);
      await downloadAndCompare(page, () => page.getByRole('button', { name: 'Try again' }).click());
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.locator('.dp__notice--success')).toBeVisible();
      await page.screenshot({ path: shot(testInfo, `statement-${device}-retry.png`), fullPage: true });
    });

    test('shows Mara her own account and an empty state for empty data', async ({ page }, testInfo) => {
      await open(page, viewport, 'Mara Venn');
      await expect(page.getByTestId('closing-balance')).toHaveText('€1,755.00');
      await expect(page.getByLabel('Account', { exact: true })).toHaveCount(0);
      await page.getByLabel('Active scenario').selectOption('empty-data');
      await expect(page.getByRole('heading', { name: 'No statement data' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Download CSV' })).toHaveCount(0);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `statement-${device}-empty-data.png`), fullPage: true });
    });

    test('hides the loaded statement when a download is denied', async ({ page }, testInfo) => {
      await open(page, viewport);
      await expect(page.getByRole('table')).toBeVisible();
      // Revoking directly sends no notification, like a session that runs out while the page is open.
      await page.evaluate(async () => {
        const sessions = '/src/features/demo-pages/session.ts';
        const repository = '/src/mocks/repository/index.ts';
        const { getDemoSession } = await import(/* @vite-ignore */ sessions);
        const { getRepository } = await import(/* @vite-ignore */ repository);
        getRepository().revokeSession(getDemoSession());
      });
      await page.getByRole('button', { name: 'Download CSV' }).click();
      await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
      await expect(page.getByTestId('closing-balance')).toHaveCount(0);
      await expect(page.getByRole('table')).toHaveCount(0);
      await expect(page.getByLabel('Account', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Download CSV' })).toHaveCount(0);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `statement-${device}-denied.png`), fullPage: true });
    });
  });
}
