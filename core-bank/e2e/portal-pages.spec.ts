import { expect, test } from '@playwright/test';
import { desktop, expiredSessionHeading, expectNoHorizontalScroll, navigation, openFromNavigation, phone, portalSignInHeading, portalSignOutButton, shot, signInAgain, signInToPortal, startDemoSession } from './pages-support.ts';

const pages = ['Savings goals', 'Subscriptions', 'Card controls', 'Monthly statement'];

for (const [size, viewport] of [['desktop', desktop], ['360px', phone]] as const) {
  test(`one demo session covers all four pages at ${size}`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await signInToPortal(page);
    for (const [index, label] of pages.entries()) {
      await openFromNavigation(page, label);
      await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible();
      if (index === 0) await startDemoSession(page);
      await expect(page.getByText('Signed in as Ray Penber')).toBeVisible();
      await expect(page.getByRole('button', { name: /Sign in as .+ \(demo\)/ })).toHaveCount(0);
      await expect(page.getByText(/^Loading /)).toHaveCount(0);
      await expect(page.getByText('Simulation', { exact: true })).toBeVisible();
      await expectNoHorizontalScroll(page);
      if (size === 'desktop') {
        const rows = await navigation(page).getByRole('link').evaluateAll((links) => new Set(links.map((link) => link.getBoundingClientRect().top)).size);
        expect(rows).toBe(1);
      }
      await page.screenshot({ path: shot(testInfo, `pages-${size}-${index + 1}.png`), fullPage: true });
    }
  });
}

test('all navigation links are reachable by keyboard at 360px with visible focus', async ({ page }, testInfo) => {
  await page.setViewportSize(phone);
  await page.goto('/');
  await signInToPortal(page);
  await expect(page.getByRole('heading', { name: 'Good morning, Ray', exact: true })).toBeFocused();
  await page.getByRole('link', { name: 'Core Bank', exact: true }).focus();
  for (const label of pages) {
    const link = navigation(page).getByRole('link', { name: label, exact: true });
    for (let presses = 0; presses < 20 && !(await link.evaluate((node) => node === document.activeElement)); presses += 1) {
      await page.keyboard.press('Tab');
    }
    await expect(link).toBeFocused();
    await expect(link).toHaveCSS('outline-style', 'solid');
    await expect(link).toBeInViewport();
  }
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Monthly statement' })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: shot(testInfo, 'pages-keyboard-360px.png'), fullPage: true });
});

test('signing out hides data on every page and another customer gets only their own', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await page.goto('/#card-controls');
  await signInToPortal(page);
  await startDemoSession(page);
  await expect(page.getByTestId('card-status')).toBeVisible();
  await portalSignOutButton(page).click();
  await expect(portalSignInHeading(page)).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'You have signed out.' })).toBeVisible();
  await expect(page.getByTestId('card-status')).toHaveCount(0);

  for (const label of pages) {
    const target = `/#${label.toLowerCase().replaceAll(' ', '-')}`;
    await page.goto(target);
    await expect(portalSignInHeading(page)).toBeVisible();
    await expect(page).toHaveURL(`/sign-in?returnTo=${encodeURIComponent(target)}`);
    await expect(navigation(page)).toHaveCount(0);
    await expect(page.getByText(/••••|€\d/)).toHaveCount(0);
  }
  await signInToPortal(page);
  await expect(page.getByRole('heading', { name: 'Start a demo session' })).toBeVisible();
  await startDemoSession(page, 'Mara Venn');
  await expect(page.getByText('Signed in as Mara Venn')).toBeVisible();
  // Spending follows the same customer instead of showing the default customer's purchases.
  await openFromNavigation(page, 'Spending');
  await expect(page.getByTestId('spending-total')).toBeVisible();
  await expect(page.getByText('Mara Venn', { exact: true })).toBeVisible();
  await expect(page.getByText('City Transit Ticket')).toBeVisible();
  await expect(page.getByText('StreamBox Subscription')).toBeVisible();
  await expect(page.getByTestId('spending-total')).not.toHaveText('€261.59');
  await page.screenshot({ path: shot(testInfo, 'pages-second-customer.png'), fullPage: true });
});

test('a demo reset ends the session on the open page', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await page.goto('/#subscriptions');
  await signInToPortal(page);
  await startDemoSession(page);
  await expect(page.getByText('Signed in as Ray Penber')).toBeVisible();
  await expect(page.getByTestId('subscriptions-total')).toBeVisible();
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await expect(expiredSessionHeading(page)).toBeFocused();
  await expect(page.getByTestId('subscriptions-total')).toHaveCount(0);
  await expect(page).toHaveURL('/sign-in?returnTo=%2F%23subscriptions');
  await page.screenshot({ path: shot(testInfo, 'pages-after-reset.png'), fullPage: true });
});

test('saved goals and card settings survive a reload until the demo is reset', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await page.goto('/#card-controls');
  await signInToPortal(page);
  await startDemoSession(page);
  await page.getByRole('button', { name: 'Freeze card' }).click();
  await expect(page.getByTestId('card-status')).toHaveText('Frozen');
  await openFromNavigation(page, 'Savings goals');
  await page.getByLabel(/^Goal name/).fill('Reset check');
  await page.getByLabel('Target amount (EUR)').fill('100');
  await page.getByLabel('Target date').fill('2026-06-01');
  await page.getByRole('button', { name: 'Create goal' }).click();
  await expect(page.getByRole('heading', { name: 'Reset check' })).toBeVisible();

  await page.reload();
  await signInToPortal(page);
  await startDemoSession(page);
  await expect(page.getByRole('heading', { name: 'Reset check' })).toBeVisible();
  await openFromNavigation(page, 'Card controls');
  await expect(page.getByTestId('card-status')).toHaveText('Frozen');

  await page.getByRole('button', { name: 'Reset demo' }).click();
  await signInAgain(page);
  await startDemoSession(page);
  await expect(page.getByTestId('card-status')).toHaveText('Active (not frozen)');
  await openFromNavigation(page, 'Savings goals');
  await expect(page.getByRole('heading', { name: 'Summer holiday' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Reset check' })).toHaveCount(0);
  await page.screenshot({ path: shot(testInfo, 'pages-reset-restores.png'), fullPage: true });
});
