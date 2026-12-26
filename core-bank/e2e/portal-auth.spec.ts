import { expect, test, type Page } from '@playwright/test';
import { desktop, expectNoHorizontalScroll, phone, shot } from './pages-support.ts';

const target = '/#card-controls';

async function readCode(page: Page) {
  const hint = await page.locator('#auth-hint').innerText();
  const code = hint.match(/\b\d{6}\b/);
  expect(code, 'the demo code is displayed in the sign-in hint').not.toBeNull();
  return code![0];
}

for (const [size, viewport] of [['desktop', desktop], ['mobile', phone]] as const) {
  test(`portal auth restores a protected deep link and clears it on expiry and sign-out (${size})`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.clock.install();
    // Load the deep link as a user would from the address bar.
    await page.goto(target);

    const signInHeading = page.getByRole('heading', { name: 'Sign in', exact: true });
    const input = page.getByLabel('Six-digit demo code');
    const account = page.getByRole('combobox', { name: 'Demo account' });
    const accountDescription = page.getByText('DEMO USER — synthetic identity', { exact: true });
    async function expectReadableAccount() {
      await expect(account.locator('option:checked')).toHaveText('Ray Penber');
      await expect(account).toHaveAccessibleDescription('DEMO USER — synthetic identity');
      await expect(accountDescription).toBeInViewport();
      await expectNoHorizontalScroll(page);
    }

    await expect(signInHeading).toBeFocused();
    await expect(page).toHaveURL(/\/sign-in\?returnTo=%2F%23card-controls$/);
    await expect(page.getByRole('heading', { name: 'Card controls', exact: true })).toHaveCount(0);
    await expectReadableAccount();
    await page.screenshot({ path: shot(testInfo, `portal-auth-${size}-sign-in.png`), fullPage: true });

    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Demo account')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Send demo code' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(input).toBeFocused();
    const originalCode = await readCode(page);
    await page.keyboard.type(originalCode === '000000' ? '000001' : '000000');
    await input.press('Enter');
    await expect(page.getByRole('alert')).toContainText('2 attempts remaining');
    await expect(input).toBeFocused();
    await expect(page.getByTestId('card-status')).toHaveCount(0);
    await page.screenshot({ path: shot(testInfo, `portal-auth-${size}-invalid-code.png`), fullPage: true });

    const resend = page.getByRole('button', { name: 'Resend code' });
    await expect(resend).toBeDisabled();
    await page.clock.fastForward('00:30');
    await expect(resend).toBeEnabled();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(resend).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(input).toBeFocused();
    const replacementCode = await readCode(page);
    expect(replacementCode).not.toBe(originalCode);
    await expect(page.getByText('A new code was sent.', { exact: false })).toBeVisible();
    await expectReadableAccount();
    await page.screenshot({ path: shot(testInfo, `portal-auth-${size}-resend.png`), fullPage: true });
    await page.keyboard.type(replacementCode);
    await input.press('Enter');
    await expect(page).toHaveURL(/\/#card-controls$/);
    await expect(page.getByRole('heading', { name: 'Card controls', exact: true })).toBeFocused();
    const demoCustomer = page.getByRole('button', { name: 'Sign in as Ray Penber (demo)' });
    await demoCustomer.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('card-status')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Card controls' })).toHaveAttribute('aria-current', 'page');
    await expectNoHorizontalScroll(page);
    await page.screenshot({ path: shot(testInfo, `portal-auth-${size}-restored.png`), fullPage: true });

    await page.clock.fastForward('30:00');
    await expect(page.getByRole('heading', { name: 'Your demo session has expired' })).toBeFocused();
    await expect(page.getByTestId('card-status')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await page.screenshot({ path: shot(testInfo, `portal-auth-${size}-expired.png`), fullPage: true });

    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Sign in again' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(signInHeading).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(input).toBeFocused();
    await page.keyboard.type(await readCode(page));
    await input.press('Enter');
    await expect(page).toHaveURL(/\/#card-controls$/);
    await demoCustomer.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('card-status')).toBeVisible();
    await page.screenshot({ path: shot(testInfo, `portal-auth-${size}-signed-in-again.png`), fullPage: true });

    await page.locator('.site-header').getByRole('button', { name: 'Sign out', exact: true }).press('Enter');
    await expect(signInHeading).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: 'You have signed out.' })).toBeVisible();
    await expect(page.getByTestId('card-status')).toHaveCount(0);
    await expect(page).toHaveURL(/\/sign-in$/);
    await expectReadableAccount();
    await page.screenshot({ path: shot(testInfo, `portal-auth-${size}-sign-out.png`), fullPage: true });
  });
}

test('portal sign-in enforces attempt limits and code expiry', async ({ page }, testInfo) => {
  await page.clock.install();
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Send demo code' }).click();
  const input = page.getByLabel('Six-digit demo code');
  const firstCode = await readCode(page);
  const wrongCode = firstCode === '000000' ? '000001' : '000000';
  for (const message of ['2 attempts remaining', '1 attempts remaining', 'locked']) {
    await input.fill(wrongCode);
    await input.press('Enter');
    await expect(page.getByRole('alert')).toContainText(message);
  }
  await input.fill(firstCode);
  await input.press('Enter');
  await expect(page.getByRole('alert')).toContainText('locked');

  await page.clock.fastForward('00:31');
  const resend = page.getByRole('button', { name: 'Resend code' });
  await resend.click();
  const secondCode = await readCode(page);
  await page.clock.fastForward('05:01');
  await input.fill(secondCode);
  await input.press('Enter');
  await expect(page.getByRole('alert')).toContainText('expired');
  await expect(resend).toBeEnabled();
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toHaveCount(0);
  await page.screenshot({ path: shot(testInfo, 'portal-auth-code-expired.png') });
});

test('operations cannot open customer pages and unsafe returns stay in the portal', async ({ page }, testInfo) => {
  await page.goto('/sign-in/?returnTo=%2F%2Fexample.test');
  const account = page.getByRole('combobox', { name: 'Demo account' });
  await account.selectOption('demo-operations');
  await expect(account.locator('option:checked')).toHaveText('Demo Operations');
  await expect(account).toHaveAccessibleDescription('SYNTHETIC STAFF IDENTITY');
  await page.getByRole('button', { name: 'Send demo code' }).click();
  const input = page.getByLabel('Six-digit demo code');
  await input.fill(await readCode(page));
  await input.press('Enter');
  await expect(page).toHaveURL('/');
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await nav.getByRole('link', { name: 'Operations' }).click();
  await expect(page.getByRole('heading', { name: 'Operations is a placeholder' })).toBeVisible();
  await nav.getByRole('link', { name: 'Spending' }).click();
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  await expect(page.getByText('Spending workspace')).toBeVisible();
  await page.screenshot({ path: shot(testInfo, 'portal-auth-role-denied.png') });
});
