import { expect, type Page, type TestInfo } from '@playwright/test';

const screenshotDir = process.env.TEST_CASE_SCREENSHOT_DIR;

export const shot = (testInfo: TestInfo, name: string) =>
  screenshotDir ? `${screenshotDir}/${name}` : testInfo.outputPath(name);

export const desktop = { width: 1280, height: 900 };
export const phone = { width: 360, height: 780 };

export const navigation = (page: Page) => page.getByRole('navigation', { name: 'Primary navigation' });

export async function openFromNavigation(page: Page, label: string) {
  await navigation(page).getByRole('link', { name: label, exact: true }).click();
  await expect(navigation(page).getByRole('link', { name: label, exact: true })).toHaveAttribute('aria-current', 'page');
}

export const portalSignInHeading = (page: Page) => page.getByRole('heading', { name: 'Sign in', exact: true });

export const portalSignOutButton = (page: Page) =>
  page.locator('.site-header').getByRole('button', { name: 'Sign out', exact: true });

async function readPortalCode(page: Page) {
  const hint = page.locator('#auth-hint');
  await expect(hint).toHaveText(/\b\d{6}\b/);
  return (await hint.innerText()).match(/\b\d{6}\b/)![0];
}

export async function signInToPortal(page: Page) {
  await page.getByRole('button', { name: 'Send demo code', exact: true }).click();
  await page.getByLabel('Six-digit demo code').fill(await readPortalCode(page));
  await page.getByRole('button', { name: 'Verify and sign in', exact: true }).click();
  await expect(navigation(page)).toBeVisible();
}

export const expiredSessionHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Your demo session has expired', exact: true });

export async function signInAgain(page: Page) {
  await expect(expiredSessionHeading(page)).toBeFocused();
  await page.getByRole('button', { name: 'Sign in again', exact: true }).click();
  await signInToPortal(page);
}

export async function startDemoSession(page: Page, name: 'Ray Penber' | 'Mara Venn' = 'Ray Penber') {
  await page.getByRole('button', { name: `Sign in as ${name} (demo)`, exact: true }).click();
}

export async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}
