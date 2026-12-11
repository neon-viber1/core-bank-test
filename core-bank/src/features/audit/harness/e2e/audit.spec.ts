import { expect, test } from '@playwright/test';

test('operations can filter every displayed field, use the view by keyboard, and see mobile cards', async ({ page }, testInfo) => {
  const consoleOutput: string[] = [];
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    consoleOutput.push(message.text());
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleOutput.push(error.message));
  await page.setViewportSize({ width: 1440, height: 980 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Audit trail' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Operations audit records' })).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(3);
  await expect(page.getByText('Simulation')).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('link')).toHaveCount(0);

  await page.keyboard.press('Tab');
  const filter = page.getByRole('searchbox', { name: 'Filter audit records' });
  await expect(filter).toBeFocused();
  await page.keyboard.type('corr-01');
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(filter).toBeFocused();
  await filter.fill('');
  for (const query of [
    'CUSTOMER-RAY-01',
    'SESSION.SIGN_IN',
    'SUCCESS',
    '2026-01-01T10:00:00Z',
    'CORR-01',
  ]) {
    await filter.fill(query);
    await expect(page.getByRole('row')).toHaveCount(2);
  }
  await filter.fill('nothing-matches');
  await expect(page.getByText('No audit records match your filter.')).toBeVisible();
  await filter.fill('');
  await expect(page.getByRole('row')).toHaveCount(3);
  await expect(page.getByText('Sensitive request details')).toHaveCount(0);

  await page.screenshot({ path: testInfo.outputPath('audit-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('list').locator('li')).toHaveCount(2);
  await expect(page.getByRole('table', { name: 'Operations audit records' })).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('audit-mobile.png'), fullPage: true });
  expect(consoleErrors).toEqual([]);
  expect(consoleOutput.join('\n')).not.toContain('MOCK-CODE-928314');
});

test('shows accessible loading, empty, generic error, and access-denied states', async ({ page }) => {
  await page.goto('/?state=loading');
  await expect(page.getByText('Loading audit records…')).toBeVisible();
  await expect(page.locator('.audit-content')).toHaveAttribute('aria-busy', 'true');

  await page.goto('/?state=empty');
  await expect(page.getByText('No audit records are available.')).toBeVisible();

  await page.goto('/?state=error');
  await expect(page.getByRole('alert')).toHaveText('Audit records could not be loaded. Try again.');
  await expect(page.getByText('Sensitive request details')).toHaveCount(0);

  await page.goto('/?state=denied');
  await expect(page.getByRole('alert')).toContainText('active operations account');
  await expect(page.getByText('customer-ray-01')).toHaveCount(0);
});

test('does not reveal codes in correlation IDs, audit content, console output, or errors', async ({ page }) => {
  const messages: string[] = [];
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    messages.push(message.text());
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => messages.push(error.message));
  await page.goto('/?state=secrets');
  await expect(page.getByRole('row')).toHaveCount(3);
  const visibleContent = await page.locator('body').innerText();
  for (const secret of ['MOCK-CODE-928314', 'DE89370400440532013000', 'do-not-expose']) {
    expect(visibleContent).not.toContain(secret);
    expect(messages.join('\n')).not.toContain(secret);
  }
  expect(consoleErrors).toEqual([]);
});

test('clears cached records after session expiry or reset', async ({ page }) => {
  await page.goto('/?state=expiry');
  await expect(page.getByRole('row')).toHaveCount(3);
  await expect(page.getByRole('alert')).toContainText('active operations account');
  await expect(page.getByRole('row')).toHaveCount(0);

  await page.goto('/?state=reset');
  await expect(page.getByRole('row')).toHaveCount(3);
  await expect(page.getByRole('alert')).toContainText('active operations account');
  await expect(page.getByRole('row')).toHaveCount(0);
});

test('does not render a pending response after the view is disposed', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const supportModulePath: string = '/test-support.ts';
    const { getStore, listAuditRecords, mountAuditView } = await import(supportModulePath);
    const session = getStore().sessions[0];
    if (!session) throw new Error('Harness operations session missing.');

    const root = document.createElement('div');
    document.body.append(root);
    let resolveRecords: ((records: ReturnType<typeof listAuditRecords>) => void) | undefined;
    const dispose = mountAuditView(root, {
      session,
      loadRecords: () => new Promise((resolve) => { resolveRecords = resolve; }),
    });
    await Promise.resolve();
    dispose();
    root.textContent = 'Next route';
    resolveRecords?.(listAuditRecords(session));
    await new Promise((resolve) => setTimeout(resolve, 20));
    return root.textContent;
  });

  expect(result).toBe('Next route');
});
