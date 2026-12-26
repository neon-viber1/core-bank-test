import { expect, test, type Page } from '@playwright/test';
import { desktop, expectNoHorizontalScroll, navigation, openFromNavigation, phone, shot, signInToPortal, startDemoSession } from './pages-support.ts';

const total = (page: Page) => page.getByTestId('subscriptions-total');
const rows = (page: Page) => page.getByRole('list', { name: 'Subscriptions' }).getByRole('listitem');

// Two failures: React strict mode starts the first load twice in the development server.
const failNextLoad = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/mocks/subscriptions/index.ts';
    const module = await import(/* @vite-ignore */ path);
    module.getSubscriptionsAdapter().failNext(2);
  });

for (const [label, viewport] of [['desktop', desktop], ['phone', phone]] as const) {
  test.describe(label, () => {
    test.use({ viewport });

    test('lists detected subscriptions with the monthly total', async ({ page }, testInfo) => {
      await page.goto('/');
      await signInToPortal(page);
      await openFromNavigation(page, 'Subscriptions');
      await startDemoSession(page);

      await expect(total(page)).toHaveText('€53.38');
      await expect(rows(page)).toHaveCount(4);
      await expect(rows(page).first()).toContainText('Daily Herald Digital');
      await expect(rows(page).first()).toContainText('Next payment: 10 Jan 2026');
      await expect(rows(page).first()).toContainText('Past due by 5 days');
      await expect(rows(page).filter({ hasText: 'StreamBox Subscription' })).toContainText('Next payment: 9 Feb 2026');
      for (const [payee, amount, next] of [
        ['Daily Herald Digital', '€8.50', '10 Jan 2026'],
        ['CloudNest Storage', '€2.99', '31 Jan 2026'],
        ['FitHub Gym Membership', '€29.90', '2 Feb 2026'],
        ['StreamBox Subscription', '€11.99', '9 Feb 2026'],
      ] as const) {
        const row = rows(page).filter({ hasText: payee });
        await expect(row).toContainText(amount);
        await expect(row).toContainText(`Next payment: ${next}`);
      }
      // Ended, irregular and two-month series in the demo data.
      for (const payee of ['LensLoop Magazine', 'Sparkle Car Wash', 'AudioShelf Books']) {
        await expect(page.getByText(payee)).toHaveCount(0);
      }
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `subscriptions-${label}-list.png`), fullPage: true });
    });

    test('works by keyboard through a failure and retry', async ({ page }, testInfo) => {
      await page.goto('/');
      await signInToPortal(page);
      await failNextLoad(page);
      await navigation(page).getByRole('link', { name: 'Subscriptions', exact: true }).focus();
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: 'Sign in as Mara Venn (demo)', exact: true }).focus();
      await page.keyboard.press('Enter');

      await expect(page.getByRole('heading', { name: 'We could not load your subscriptions' })).toBeVisible();
      const retry = page.getByRole('button', { name: 'Try again' });
      // Reach the retry button by tabbing on from the session bar, so its focus style applies.
      await page.locator('.dp__session').getByRole('button', { name: 'Sign out', exact: true }).focus();
      await page.keyboard.press('Tab');
      await expect(retry).toBeFocused();
      await expect(retry).toHaveCSS('outline-style', 'solid');
      await expectNoHorizontalScroll(page);
      await page.keyboard.press('Enter');

      await expect(total(page)).toHaveText('€60.49');
      await expect(rows(page)).toHaveCount(3);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `subscriptions-${label}-retried.png`), fullPage: true });
    });

    test('explains empty data', async ({ page }, testInfo) => {
      await page.goto('/');
      await signInToPortal(page);
      await openFromNavigation(page, 'Subscriptions');
      await startDemoSession(page);
      await expect(total(page)).toBeVisible();
      await page.getByLabel('Active scenario').selectOption('empty-data');

      await expect(page.getByRole('heading', { name: 'No subscriptions found' })).toBeVisible();
      await expect(total(page)).toHaveCount(0);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `subscriptions-${label}-empty.png`), fullPage: true });
    });
  });
}
