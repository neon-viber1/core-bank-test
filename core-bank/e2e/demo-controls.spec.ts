import { expect, test } from '@playwright/test';

test('demo controls are keyboard operable and reset restores the simulation', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page.getByRole('status').first()).toContainText('Simulation');

  const scenario = page.getByLabel('Active scenario');
  await scenario.focus();
  await page.keyboard.press('End');
  await expect(page.locator('.demo-status')).toContainText('Mock rail failure');
  await page.keyboard.press('Home');
  await expect(page.locator('.demo-status')).toContainText('Normal');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.demo-status')).toContainText('Empty data');

  await page.getByRole('button', { name: /sign in as ray/i }).click();
  await expect(page.locator('.empty-state')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('demo-desktop.png'), fullPage: true });

  await page.getByRole('button', { name: /reset demo/i }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('.demo-status')).toContainText('Reset complete');
  await expect(page.getByRole('button', { name: /sign in as ray/i })).toBeVisible();
  await expect(scenario).toHaveValue('normal');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: testInfo.outputPath('demo-mobile.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
