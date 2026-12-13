import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const shotsDir = process.env.SCREENSHOT_DIR ?? 'test-results/screenshots';
mkdirSync(shotsDir, { recursive: true });
const shot = (name: string): string => `${shotsDir}/${name}`;

test('manages beneficiaries accessibly and prevents inactive payment selection', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/src/features/beneficiaries/index.html');
  await expect(page.getByRole('heading', { name: 'Beneficiaries', level: 1 })).toBeVisible();
  await expect(page.locator('.beneficiary-card .account-mask').filter({ hasText: '•••• 4821' })).toBeVisible();
  await expect(page.getByText('SIMACCT4821')).toHaveCount(0);

  await page.getByRole('button', { name: 'Add beneficiary' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('Beneficiary name')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Simulated account identifier')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByLabel('Beneficiary name')).toBeFocused();
  await page.getByRole('button', { name: 'Save beneficiary' }).click();
  await expect(page.getByLabel('Beneficiary name')).toBeFocused();
  await expect(page.getByText('Enter a beneficiary name.')).toBeVisible();
  await page.getByLabel('Beneficiary name').fill('Harbor Books');
  await page.getByRole('button', { name: 'Save beneficiary' }).click();
  await expect(page.getByLabel('Simulated account identifier')).toBeFocused();
  await expect(page.getByText('Enter an account identifier.')).toBeVisible();
  await expect(page.getByLabel('Beneficiary name')).toHaveValue('Harbor Books');
  await page.getByLabel('Simulated account identifier').fill('12!');
  await page.getByRole('button', { name: 'Save beneficiary' }).click();
  await expect(page.getByLabel('Simulated account identifier')).toBeFocused();
  await expect(page.getByText('Use 5–34 letters and numbers for the simulated account identifier.')).toBeVisible();
  await expect(page.getByLabel('Beneficiary name')).toHaveValue('Harbor Books');
  await expect(page.getByLabel('Simulated account identifier')).toHaveValue('12!');
  await page.getByLabel('Simulated account identifier').fill('demo 5830');
  await page.getByRole('button', { name: 'Save beneficiary' }).click();
  await expect(page.getByRole('heading', { name: 'Harbor Books' })).toBeVisible();
  await expect(page.locator('.beneficiary-card .account-mask').filter({ hasText: '•••• 5830' })).toBeVisible();

  const northwind = page.locator('[data-beneficiary-id="beneficiary-01"]');
  await northwind.getByRole('button', { name: 'Edit' }).click();
  await expect(page.locator('.current-account')).toContainText('•••• 4821');
  await page.getByLabel('Beneficiary name').fill('Northwind Studio Updated');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Northwind Studio Updated' })).toBeVisible();
  await expect(northwind.locator('.account-mask')).toHaveText('•••• 4821');
  await expect(page.locator('#payment-beneficiary option[value="beneficiary-01"]')).toBeAttached();

  await page.getByRole('button', { name: 'Deactivate', exact: true }).first().click();
  const confirmation = page.getByRole('dialog', { name: 'Deactivate beneficiary?' });
  await expect(confirmation).toBeVisible();
  await expect(confirmation.locator('#deactivation-recipient')).toContainText('•••• 4821');
  await expect(confirmation.getByText('SIMACCT4821')).toHaveCount(0);
  await page.screenshot({ path: shot('beneficiary-deactivation-confirmation.png'), fullPage: true });
  await page.keyboard.press('Escape');
  await expect(confirmation).not.toBeVisible();
  await expect(northwind.getByText('Active')).toBeVisible();

  await northwind.getByRole('button', { name: 'Deactivate' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Deactivate', exact: true }).click();
  await expect(northwind.getByText('Inactive')).toBeVisible();
  await expect(page.locator('#payment-beneficiary option[value="beneficiary-01"]')).toHaveCount(0);
  await expect(page.getByText('SIMACCT4821')).toHaveCount(0);
  await page.getByLabel('Pay to').selectOption('beneficiary-02');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('status')).toContainText('Payment simulated');
});

test('renders a single-column mobile layout with usable controls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/src/features/beneficiaries/index.html');
  await expect(page.getByRole('heading', { name: 'Beneficiaries', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add beneficiary' })).toBeVisible();
  const card = page.locator('.beneficiary-card').first();
  await expect(card.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Deactivate' })).toBeVisible();
  await page.screenshot({ path: shot('beneficiary-list-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Add beneficiary' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.screenshot({ path: shot('beneficiary-form-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Cancel' }).click();
  await card.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByRole('dialog', { name: 'Deactivate beneficiary?' })).toBeVisible();
  await page.screenshot({ path: shot('beneficiary-deactivation-confirmation-mobile.png'), fullPage: true });
});

test('captures beneficiary list and create form at desktop width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/src/features/beneficiaries/index.html');
  await page.screenshot({ path: shot('beneficiary-list-desktop.png'), fullPage: true });
  await page.getByRole('button', { name: 'Add beneficiary' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.screenshot({ path: shot('beneficiary-form-desktop.png'), fullPage: true });
});

test('shows a recoverable message when the demo session expires', async ({ page }) => {
  await page.clock.install();
  await page.goto('/src/features/beneficiaries/index.html');
  await page.getByRole('button', { name: 'Deactivate', exact: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'Deactivate beneficiary?' })).toBeVisible();
  await page.clock.fastForward('02:00:00');
  await page.getByRole('dialog').getByRole('button', { name: 'Deactivate', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Your demo session has expired');
  await page.getByRole('button', { name: 'Start new demo session' }).click();
  await expect(page.getByRole('heading', { name: 'Beneficiaries', level: 1 })).toBeVisible();
  await expect(page.locator('[data-beneficiary-id="beneficiary-01"]').getByText('Active')).toBeVisible();
});
