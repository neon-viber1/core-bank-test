import { expect, test } from '@playwright/test';
import { signInAgain, signInToPortal } from './pages-support.ts';

test('demo controls are keyboard operable and reset restores the simulation', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await signInToPortal(page);
  await expect(page.getByRole('status').first()).toContainText('Simulation');

  const scenario = page.getByLabel('Active scenario');
  await scenario.focus();
  await page.keyboard.press('End');
  await expect(page.locator('.demo-status')).toContainText('Mock rail failure');
  await page.keyboard.press('Home');
  await expect(page.locator('.demo-status')).toContainText('Normal');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.demo-status')).toContainText('Empty data');

  const customerView = page.getByRole('region', { name: 'Development customer view' });
  const customerSignIn = customerView.getByRole('button', { name: 'Sign in as Ray Penber', exact: true });
  await customerSignIn.click();
  await expect(customerView.locator('.empty-state')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('demo-desktop.png'), fullPage: true });

  await page.getByRole('button', { name: /reset demo/i }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('region', { name: 'Demo controls' }).locator('.demo-status')).toContainText('Reset complete');
  await expect(customerView.locator('.empty-state')).toHaveCount(0);
  await expect(scenario).toHaveValue('normal');
  await signInAgain(page);
  await expect(customerSignIn).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: testInfo.outputPath('demo-mobile.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
