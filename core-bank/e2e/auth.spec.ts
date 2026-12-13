import { expect, test } from '@playwright/test';

const PAGE = '/src/features/auth/index.html?path=/accounts/acct-checking-01';
const shots = process.env.AUTH_SHOTS_DIR;

for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 700 }]) {
  test(`keyboard sign-in, deep link, expiry and sign-out at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(PAGE);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeFocused();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(await overflow()).toBe(false);
    if (shots) await page.screenshot({ path: `${shots}/login-${viewport.width}.png` });

    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Demo account')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Send demo code' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Six-digit demo code')).toBeFocused();
    const hint = await page.locator('#auth-hint').innerText();
    const code = hint.match(/\d{6}/)![0];

    await page.keyboard.type('000000');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('2 attempts remaining');
    await expect(page.getByLabel('Six-digit demo code')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Resend code' })).toBeDisabled();
    await expect(page.locator('#auth-cooldown')).toContainText('seconds');
    expect(await overflow()).toBe(false);
    if (shots) await page.screenshot({ path: `${shots}/resend-cooldown-${viewport.width}.png` });

    await page.getByLabel('Six-digit demo code').fill(code);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Protected page' })).toBeFocused();
    await expect(page.locator('code')).toHaveText('/accounts/acct-checking-01');

    await page.evaluate(() => (window as unknown as { __advance: (ms: number) => void }).__advance(30 * 60_000));
    await page.getByRole('button', { name: 'Check session' }).click();
    await expect(page.getByRole('heading', { name: 'Your demo session has expired' })).toBeFocused();
    expect(await overflow()).toBe(false);
    if (shots) await page.screenshot({ path: `${shots}/expired-${viewport.width}.png` });

    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Sign in again' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Send demo code' }).click();
    const code2 = (await page.locator('#auth-hint').innerText()).match(/\d{6}/)![0];
    await page.getByLabel('Six-digit demo code').fill(code2);
    await page.keyboard.press('Enter');
    await expect(page.locator('code')).toHaveText('/accounts/acct-checking-01');

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('status').first()).toHaveText('You have signed out.');
    await expect(page.getByText('Protected page')).toHaveCount(0);
  });
}
