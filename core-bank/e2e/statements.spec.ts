import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const demo = '/src/features/statements/demo.html';
const denied = 'Access denied. Sign in with an active customer session to view statements.';
const feb = '3 posted entries for 2026-02.';

test('statement screen supports keyboard selection, CSV download, empty and denied states', async ({ page }) => {
  await page.goto(demo);
  await page.keyboard.press('Tab');
  await expect(page.locator('#statement-account')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#statement-month')).toBeFocused();

  await page.getByLabel('Statement month').fill('2026-03');
  await page.getByLabel('Statement month').dispatchEvent('change');
  await expect(page.getByRole('status').getByText('No statement is available for 2026-03.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download CSV statement' })).toBeDisabled();

  await page.getByLabel('Statement month').fill('2026-02');
  await page.getByLabel('Statement month').dispatchEvent('change');
  await expect(page.getByText(feb)).toBeVisible();
  await expect(page.getByText('€123.50')).toHaveCount(1);
  await expect(page.getByText('€25.00')).toHaveCount(1);
  await expect(page.getByText('+€98.50')).toHaveCount(1);

  await page.getByLabel('Account').selectOption('acct-savings-01');
  await expect(page.getByText('No statement is available for 2026-02.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download CSV statement' })).toBeDisabled();
  await page.getByLabel('Account').selectOption('acct-checking-01');
  await expect(page.getByText(feb)).toBeVisible();

  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV statement' }).click();
  const download = await downloadEvent;
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv).toContain('"Simulation","•••• 0042","2026-02"');
  expect(csv).toContain('"Credits","EUR 123.50"');
  expect(csv).toContain('"Debits","EUR 25.00"');
  expect(csv).toContain('"Net","EUR +98.50"');

  await page.evaluate(() => window.dispatchEvent(new Event('statement-demo-reset')));
  await page.getByRole('button', { name: 'Download CSV statement' }).click();
  await expect(page.getByText(denied)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download CSV statement' })).toBeDisabled();
});

test('statement screen fits a mobile viewport, including long descriptions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const url of [demo, `${demo}?long-description=1`]) {
    await page.goto(url);
    await expect(page.getByText(feb)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test('denied and expired sessions cannot view or download statements', async ({ page }) => {
  await page.goto(`${demo}?access=denied`);
  await expect(page.getByText(denied)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download CSV statement' })).toBeDisabled();
  await page.goto(`${demo}?access=expired`);
  await expect(page.getByText(denied)).toBeVisible();
});
