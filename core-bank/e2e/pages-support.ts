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

export async function signIn(page: Page, name: 'Ray Penber' | 'Mara Venn' = 'Ray Penber') {
  await page.getByRole('button', { name: `Sign in as ${name} (demo)` }).click();
}

export async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}
