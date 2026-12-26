import { expect, test } from '@playwright/test';
import { expectNoHorizontalScroll, openFromNavigation, phone, shot, signInToPortal, startDemoSession } from './pages-support.ts';

test('the four pages open and load data in the production build', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize(phone);
  await page.goto('/');
  await signInToPortal(page);
  await openFromNavigation(page, 'Savings goals');
  await startDemoSession(page);
  for (const label of ['Savings goals', 'Subscriptions', 'Card controls', 'Monthly statement']) {
    await openFromNavigation(page, label);
    await expect(page.getByText('Signed in as Ray Penber')).toBeVisible();
    await expect(page.getByText(/^Loading /)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
  }
  await expect(page.getByText('Demo controls')).toHaveCount(0);
  expect(errors).toEqual([]);
  await page.screenshot({ path: shot(testInfo, 'pages-built-app.png'), fullPage: true });
});
