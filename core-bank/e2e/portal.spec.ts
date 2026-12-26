import { expect, test } from '@playwright/test';
import { signInToPortal } from './pages-support.ts';

test('desktop portal shell shows simulation notice and keyboard focus', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await signInToPortal(page);
  await page.screenshot({ path: testInfo.outputPath('desktop.png'), fullPage: true });

  await expect(page.getByRole('status')).toContainText('Simulation');
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Good morning, Ray', exact: true })).toBeFocused();
  await page.getByRole('link', { name: 'Overview', exact: true }).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('link', { name: 'Core Bank', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Overview' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Overview' })).toHaveCSS('outline-style', 'solid');
  await page.screenshot({ path: testInfo.outputPath('keyboard-focus.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Accounts is a placeholder' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Accounts' })).toHaveAttribute('aria-current', 'page');
});

test('mobile portal remains single-column and has no horizontal overflow', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await signInToPortal(page);

  await expect(page.getByRole('status')).toContainText('Simulation');
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    navTop: document.querySelector('.primary-nav')?.getBoundingClientRect().top ?? 0,
    profileTop: document.querySelector('.profile-chip')?.getBoundingClientRect().top ?? 0,
    cards: [...document.querySelectorAll('.status-card')].map((card) => {
      const { width, top, bottom } = card.getBoundingClientRect();
      return { width, top, bottom };
    }),
  }));
  expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
  expect(dimensions.profileTop).toBeLessThan(dimensions.navTop);
  expect(dimensions.cards).toHaveLength(3);
  expect(dimensions.cards[0].width).toBeCloseTo(dimensions.cards[1].width, 0);
  expect(dimensions.cards[1].top).toBeGreaterThan(dimensions.cards[0].bottom);
  await page.screenshot({ path: testInfo.outputPath('mobile.png'), fullPage: true });
});

test('deep links and browser history stay in sync with the selected section', async ({ page }) => {
  await page.goto('/#accounts');
  await signInToPortal(page);
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Accounts' })).toHaveAttribute('aria-current', 'page');

  await page.getByRole('link', { name: 'Payments' }).click();
  await expect(page.getByRole('heading', { name: 'Payments', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#accounts$/);
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/#payments$/);
  await expect(page.getByRole('heading', { name: 'Payments', exact: true })).toBeVisible();
});
