import { expect, test, type Page } from '@playwright/test';
import { desktop, expectNoHorizontalScroll, openFromNavigation, phone, shot, signInToPortal, startDemoSession } from './pages-support';

async function open(page: Page) {
  await page.goto('/');
  await signInToPortal(page);
  await openFromNavigation(page, 'Card controls');
  await startDemoSession(page);
  await expect(page.getByRole('heading', { name: 'Your card' })).toBeVisible();
}

const failNext = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/mocks/card-controls/index.ts';
    const module = await import(/* @vite-ignore */ path);
    module.getCardControlsAdapter().failNext();
  });

for (const [device, viewport] of [['desktop', desktop], ['phone', phone]] as const) {
  test.describe(device, () => {
    test.use({ viewport });

    test('changes the card by keyboard and keeps it across pages and a reload', async ({ page }, testInfo) => {
      await open(page);
      await expect(page.getByText('Simulated card •••• 4821')).toBeVisible();

      const freeze = page.getByRole('button', { name: 'Freeze card' });
      await freeze.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('card-status')).toHaveText('Frozen');
      await expect(page.getByRole('button', { name: 'Unfreeze card' })).toBeFocused();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Space');
      await expect(page.getByTestId('card-online')).toHaveText('Off');

      const input = page.getByLabel('New monthly limit (EUR)');
      await page.keyboard.press('Tab');
      await expect(input).toBeFocused();
      await page.keyboard.type('0');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('alert')).toContainText('Enter an amount above zero');
      await expect(input).toBeFocused();
      await input.fill('450.50');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('card-limit')).toHaveText('€450.50 per month');
      await expectNoHorizontalScroll(page);

      await openFromNavigation(page, 'Overview');
      await openFromNavigation(page, 'Card controls');
      await expect(page.getByTestId('card-limit')).toHaveText('€450.50 per month');

      await page.reload();
      await signInToPortal(page);
      await startDemoSession(page);
      await expect(page.getByTestId('card-status')).toHaveText('Frozen');
      await expect(page.getByTestId('card-online')).toHaveText('Off');
      await expect(page.getByTestId('card-limit')).toHaveText('€450.50 per month');
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `card-controls-saved-${device}.png`), fullPage: true });
    });

    test('recovers from a failed save', async ({ page }, testInfo) => {
      await open(page);
      const input = page.getByLabel('New monthly limit (EUR)');
      await input.fill('200');
      await failNext(page);
      await page.getByRole('button', { name: 'Set limit' }).click();
      await expect(page.getByRole('alert')).toContainText('We could not save your change');
      await expect(input).toHaveValue('200');
      await expect(page.getByTestId('card-limit')).toHaveText('No limit');
      await expectNoHorizontalScroll(page);
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByTestId('card-limit')).toHaveText('€200.00 per month');
      await expect(page.getByRole('alert')).toHaveCount(0);
      await page.screenshot({ path: shot(testInfo, `card-controls-retry-${device}.png`), fullPage: true });
    });

    test('shows the empty state for the Empty data scenario', async ({ page }, testInfo) => {
      await open(page);
      await page.getByLabel('Active scenario').selectOption('empty-data');
      await expect(page.getByRole('heading', { name: 'No card yet' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Freeze card' })).toHaveCount(0);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: shot(testInfo, `card-controls-empty-${device}.png`), fullPage: true });
    });
  });
}
