import { expect, test } from '@playwright/test';
import { shot } from './pages-support.ts';

const PAGE = '/src/features/auth/index.html?path=/accounts/acct-checking-01';

for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 700 }]) {
  test(`keyboard sign-in, deep link, expiry and sign-out at ${viewport.width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto(PAGE);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeFocused();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(await overflow()).toBe(false);
    await page.screenshot({ path: shot(testInfo, `auth-${viewport.width}-sign-in.png`) });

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
    await page.screenshot({ path: shot(testInfo, `auth-${viewport.width}-resend-cooldown.png`) });

    await page.getByLabel('Six-digit demo code').fill(code);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Protected page' })).toBeFocused();
    await expect(page.locator('code')).toHaveText('/accounts/acct-checking-01');

    await page.evaluate(() => (window as unknown as { __advance: (ms: number) => void }).__advance(30 * 60_000));
    await page.getByRole('button', { name: 'Check session' }).click();
    await expect(page.getByRole('heading', { name: 'Your demo session has expired' })).toBeFocused();
    expect(await overflow()).toBe(false);
    await page.screenshot({ path: shot(testInfo, `auth-${viewport.width}-session-expired.png`) });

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
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeFocused();
    await page.screenshot({ path: shot(testInfo, `auth-${viewport.width}-sign-out.png`) });
  });
}

test('an expired code can be replaced, and the old code cannot sign in', async ({ page }, testInfo) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Send demo code' }).click();
  const codeInput = page.getByLabel('Six-digit demo code');
  const hint = page.locator('#auth-hint');
  const oldCode = (await hint.innerText()).match(/\d{6}/)![0];

  await page.evaluate(() => (window as unknown as { __advance: (ms: number) => void }).__advance(5 * 60_000));
  await codeInput.fill(oldCode);
  await codeInput.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('This code has expired. Use Resend code to get a new one.');
  await expect(codeInput).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Protected page' })).toHaveCount(0);
  await page.screenshot({ path: shot(testInfo, 'auth-code-expired.png') });

  const resend = page.getByRole('button', { name: 'Resend code' });
  await expect(resend).toBeEnabled();
  await resend.click();
  await expect(codeInput).toBeFocused();
  await expect(codeInput).toBeEmpty();
  await page.screenshot({ path: shot(testInfo, 'auth-code-resent.png') });
  const newCode = (await hint.innerText()).match(/\d{6}/)![0];
  expect(newCode).not.toBe(oldCode);
  await codeInput.fill(oldCode);
  await codeInput.press('Enter');
  await expect(page.getByRole('alert')).toContainText('2 attempts remaining');
  await codeInput.fill(newCode);
  await codeInput.press('Enter');
  await expect(page.getByRole('heading', { name: 'Protected page' })).toBeFocused();
  await expect(page.locator('code')).toHaveText('/accounts/acct-checking-01');
  await page.screenshot({ path: shot(testInfo, 'auth-code-recovery-signed-in.png') });
});
