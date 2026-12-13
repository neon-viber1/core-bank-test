import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const shotsDir = process.env.SCREENSHOT_DIR ?? 'test-results/screenshots';
mkdirSync(shotsDir, { recursive: true });

const sizes = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
];

for (const size of sizes) {
  test(`authorization states by keyboard at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto('/tests/authorization-harness.html');
    const result = page.locator('#result');
    const cases = [
      ['own', '200', 'Allowed'],
      ['cross', '403', 'Access denied'],
      ['ops', '403', 'Access denied'],
      ['anon', '401', 'Sign in required'],
    ] as const;
    for (const [id, status, text] of cases) {
      await page.keyboard.press('Tab');
      await expect(page.locator(`#${id}`)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(result).toHaveAttribute('data-status', status);
      await expect(result).toContainText(text);
      await expect(result).not.toContainText('customer-mara');
      await page.screenshot({ path: `${shotsDir}/authorization-${size.name}-${id}.png` });
    }
  });
}
