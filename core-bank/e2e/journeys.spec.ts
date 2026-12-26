import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { desktop, expectNoHorizontalScroll, navigation, openFromNavigation, phone, portalSignInHeading, portalSignOutButton, shot, signInAgain, signInToPortal, startDemoSession } from './pages-support.ts';

// End-to-end journeys across the four demo pages, one test per journey.

const pages = ['Savings goals', 'Subscriptions', 'Card controls', 'Monthly statement'] as const;

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const scenario = (page: Page) => page.getByLabel('Active scenario', { exact: true });
const goalCard = (page: Page, name: string) => page.getByRole('listitem').filter({ has: heading(page, name) });
const goalFact = (page: Page, goal: string, term: string) =>
  goalCard(page, goal).locator('dl > div').filter({ has: page.getByText(term, { exact: true }) }).locator('dd');

const capture = async (page: Page, testInfo: TestInfo, name: string) => {
  await page.screenshot({ path: shot(testInfo, name), fullPage: true });
};

/** Makes the next requests of one page's simulated adapter fail (development server only). */
const failNext = (page: Page, mock: string, getter: string, count: number) =>
  page.evaluate(async ([path, name, times]) => {
    const module = await import(/* @vite-ignore */ path as string);
    module[name as string]().failNext(times);
  }, [`/src/mocks/${mock}/index.ts`, getter, count] as const);

async function start(page: Page, label: (typeof pages)[number]) {
  await page.goto('/');
  await signInToPortal(page);
  await openFromNavigation(page, label);
  await startDemoSession(page);
  await expect(page.getByText('Signed in as Ray Penber')).toBeVisible();
}

async function createGoal(page: Page, name: string) {
  await page.getByLabel(/^Goal name/).fill(name);
  await page.getByLabel('Target amount (EUR)').fill('800');
  await page.getByLabel('Target date').fill('2026-06-01');
  await page.getByRole('button', { name: 'Create goal' }).click();
  await expect(heading(page, name)).toBeVisible();
}

/** "€1,234.50", "+ €5.00", "EUR -5.00" and so on as signed minor units. */
const toMinor = (text: string) => (/[-−]/.test(text) ? -1 : 1) * Number(text.replace(/\D/g, ''));

async function downloadMatchesScreen(page: Page, accountId: string) {
  await expect(page.getByRole('table')).toBeVisible();
  const figure = async (id: string) => toMinor(await page.getByTestId(id).innerText());
  const rows = [];
  for (const row of await page.getByRole('table').locator('tbody tr').all()) {
    const [, description, amount] = await row.locator('td').allInnerTexts();
    rows.push([await row.locator('time').getAttribute('datetime'), description, toMinor(amount!)]);
  }
  const moneyIn = await figure('money-in');
  const moneyOut = await figure('money-out');
  const closing = await figure('closing-balance');

  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe(`statement-${accountId}-2026-01.csv`);
  const lines = (await readFile(await download.path(), 'utf8')).trim().split('\r\n')
    .map((line) => line.slice(1, -1).split('","'));
  expect(lines.slice(3, -4).map(([date, description, amount]) => [date, description, toMinor(amount!)])).toEqual(rows);
  expect(lines.slice(-4).map(([label, amount]) => [label, toMinor(amount!)])).toEqual([
    ['Credits', moneyIn], ['Debits', moneyOut], ['Net', moneyIn - moneyOut], ['Closing balance', closing],
  ]);
}

test('One sign-in covers all four pages from the navigation', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await page.goto('/');
  await signInToPortal(page);
  await openFromNavigation(page, 'Savings goals');
  await startDemoSession(page);
  await expect(heading(page, 'Summer holiday')).toBeVisible();
  await expect(page.getByText('Simulation', { exact: true })).toBeVisible();

  const data = {
    Subscriptions: page.getByTestId('subscriptions-total'),
    'Card controls': page.getByText('Simulated card •••• 4821'),
    'Monthly statement': page.getByTestId('closing-balance'),
  };
  for (const [label, content] of Object.entries(data)) {
    await openFromNavigation(page, label);
    await expect(content).toBeVisible();
    await expect(page.getByText('Signed in as Ray Penber')).toBeVisible();
    await expect(page.getByRole('button', { name: /Sign in as .+ \(demo\)/ })).toHaveCount(0);
  }
  await capture(page, testInfo, '01-one-sign-in.png');
});

test.describe('production build', () => {
  test.use({ baseURL: 'http://127.0.0.1:4175' });

  test('The four pages work in the built app', async ({ page }, testInfo) => {
    await page.setViewportSize(phone);
    await page.goto('/');
    await signInToPortal(page);
    await expect(navigation(page)).toBeVisible();
    await expect(page.getByText('Demo controls')).toHaveCount(0);
    await openFromNavigation(page, 'Savings goals');
    await startDemoSession(page);
    const data = {
      'Savings goals': heading(page, 'Summer holiday'),
      Subscriptions: page.getByTestId('subscriptions-total'),
      'Card controls': page.getByTestId('card-status'),
      'Monthly statement': page.getByTestId('closing-balance'),
    };
    for (const [label, content] of Object.entries(data)) {
      await openFromNavigation(page, label);
      await expect(content).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expectNoHorizontalScroll(page);
    }
    await capture(page, testInfo, '02-built-app.png');
  });
});

test('Navigation is usable by keyboard on a phone', async ({ page }, testInfo) => {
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
  await capture(page, testInfo, '03-keyboard-phone.png');
});

test('Signed-out customers see nothing and each customer sees only their own data', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await start(page, 'Card controls');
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
  await startDemoSession(page, 'Mara Venn');
  await openFromNavigation(page, 'Spending');
  await expect(page.getByTestId('spending-total')).toBeVisible();
  await expect(page.getByText('Mara Venn', { exact: true })).toBeVisible();
  await expect(page.getByText('City Transit Ticket')).toBeVisible();
  await expect(page.getByTestId('spending-total')).not.toHaveText('€261.59');
  await capture(page, testInfo, '04-own-data-only.png');
});

test('Create a savings goal and record an amount', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await start(page, 'Savings goals');
  await page.getByRole('button', { name: 'Create goal' }).click();
  await expect(page.getByText('Enter a name for the goal.')).toBeVisible();
  await expect(page.getByText(/Enter an amount above zero/)).toBeVisible();
  await expect(page.getByText('Enter a complete target date.')).toBeVisible();
  await expect(page.getByLabel(/^Goal name/)).toBeFocused();

  const goal = 'New laptop';
  await createGoal(page, goal);
  await page.getByLabel(`Amount saved towards ${goal} (EUR)`).fill('200');
  await goalCard(page, goal).getByRole('button', { name: 'Record amount' }).click();
  const expectFacts = async () => {
    for (const [term, value] of [
      ['Saved', '€200.00'], ['Target', '€800.00'], ['Remaining', '€600.00'], ['Progress', '25%'], ['Target date', '1 Jun 2026'],
    ] as const) {
      await expect(goalFact(page, goal, term)).toHaveText(value);
    }
  };
  await expectFacts();

  await openFromNavigation(page, 'Subscriptions');
  await openFromNavigation(page, 'Savings goals');
  await expectFacts();
  await page.reload();
  await signInToPortal(page);
  await startDemoSession(page);
  await expectFacts();
  await capture(page, testInfo, '05-savings-goal.png');
});

test('See detected subscriptions', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await start(page, 'Subscriptions');
  const rows = page.getByRole('list', { name: 'Subscriptions' }).getByRole('listitem');
  await expect(rows).toHaveCount(4);
  for (const [payee, amount, next] of [
    ['Daily Herald Digital', '€8.50', '10 Jan 2026'],
    ['CloudNest Storage', '€2.99', '31 Jan 2026'],
    ['FitHub Gym Membership', '€29.90', '2 Feb 2026'],
    ['StreamBox Subscription', '€11.99', '9 Feb 2026'],
  ] as const) {
    const row = rows.filter({ hasText: payee });
    await expect(row).toContainText(amount);
    await expect(row).toContainText(`Next payment: ${next}`);
  }
  await expect(page.getByTestId('subscriptions-total')).toHaveText('€53.38');
  for (const payee of ['LensLoop Magazine', 'Sparkle Car Wash', 'AudioShelf Books']) {
    await expect(page.getByText(payee)).toHaveCount(0);
  }
  await capture(page, testInfo, '06-subscriptions.png');
});

test('Change card controls', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await start(page, 'Card controls');
  await page.getByRole('button', { name: 'Freeze card' }).click();
  await expect(page.getByTestId('card-status')).toHaveText('Frozen');
  await page.getByRole('button', { name: 'Turn online purchases off' }).click();
  await expect(page.getByTestId('card-online')).toHaveText('Off');
  const limit = page.getByLabel('New monthly limit (EUR)');
  await limit.fill('-5');
  await page.getByRole('button', { name: 'Set limit' }).click();
  await expect(page.getByRole('alert')).toContainText('Enter an amount above zero');
  await expect(page.getByTestId('card-limit')).toHaveText('No limit');
  await limit.fill('300');
  await page.getByRole('button', { name: 'Set limit' }).click();
  const expectSettings = async () => {
    await expect(page.getByTestId('card-status')).toHaveText('Frozen');
    await expect(page.getByTestId('card-online')).toHaveText('Off');
    await expect(page.getByTestId('card-limit')).toHaveText('€300.00 per month');
  };
  await expectSettings();

  await openFromNavigation(page, 'Monthly statement');
  await openFromNavigation(page, 'Card controls');
  await expectSettings();
  await page.reload();
  await signInToPortal(page);
  await startDemoSession(page);
  await expectSettings();
  await capture(page, testInfo, '07-card-controls.png');
});

test('Download a statement and view an empty month', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await start(page, 'Monthly statement');
  await downloadMatchesScreen(page, 'acct-checking-01');
  await page.getByLabel('Account', { exact: true }).selectOption('acct-savings-01');
  await expect(page.getByTestId('closing-balance')).toHaveText('€5,000.00');
  await downloadMatchesScreen(page, 'acct-savings-01');

  await page.getByLabel('Month', { exact: true }).selectOption('2025-12');
  await expect(page.getByText('No transactions in December 2025.')).toBeVisible();
  await expect(page.getByTestId('money-in')).toHaveText('€0.00');
  await expect(page.getByTestId('money-out')).toHaveText('€0.00');
  await expect(page.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
  await capture(page, testInfo, '08-statement-empty-month.png');
});

test('Demo reset restores goals and card settings', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await start(page, 'Card controls');
  await page.getByRole('button', { name: 'Freeze card' }).click();
  await expect(page.getByTestId('card-status')).toHaveText('Frozen');
  await openFromNavigation(page, 'Savings goals');
  await createGoal(page, 'Reset check');

  await page.reload();
  await signInToPortal(page);
  await startDemoSession(page);
  await expect(heading(page, 'Reset check')).toBeVisible();
  await openFromNavigation(page, 'Card controls');
  await expect(page.getByTestId('card-status')).toHaveText('Frozen');

  await page.getByRole('button', { name: 'Reset demo' }).click();
  await signInAgain(page);
  await startDemoSession(page);
  await expect(page.getByTestId('card-status')).toHaveText('Active (not frozen)');
  await openFromNavigation(page, 'Savings goals');
  await expect(heading(page, 'Summer holiday')).toBeVisible();
  await expect(heading(page, 'Winter bike')).toBeVisible();
  await expect(heading(page, 'Reset check')).toHaveCount(0);
  await capture(page, testInfo, '09-reset-restores.png');
});

test('Empty data and failed requests on the four pages', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await start(page, 'Savings goals');
  const targets = [
    { label: 'Savings goals', mock: 'savings-goals', getter: 'getSavingsGoalsAdapter', subject: 'your savings goals', content: heading(page, 'Summer holiday'), empty: 'No savings goals yet' },
    { label: 'Subscriptions', mock: 'subscriptions', getter: 'getSubscriptionsAdapter', subject: 'your subscriptions', content: page.getByTestId('subscriptions-total'), empty: 'No subscriptions found' },
    { label: 'Card controls', mock: 'card-controls', getter: 'getCardControlsAdapter', subject: 'your card controls', content: page.getByTestId('card-status'), empty: 'No card yet' },
    { label: 'Monthly statement', mock: 'monthly-statement', getter: 'getMonthlyStatementAdapter', subject: 'your statement', content: page.getByTestId('closing-balance'), empty: 'No statement data' },
  ];

  for (const { label, mock, getter, subject, content } of targets) {
    await openFromNavigation(page, 'Overview');
    // The development build's StrictMode loads twice, so both of those requests must fail.
    await failNext(page, mock, getter, 2);
    await openFromNavigation(page, label);
    await expect(heading(page, `We could not load ${subject}`)).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(content).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  }

  await scenario(page).selectOption('empty-data');
  for (const { label, empty } of targets) {
    await openFromNavigation(page, label);
    await expect(heading(page, empty)).toBeVisible();
  }
  await capture(page, testInfo, '10-empty-and-failures.png');
});

test('A denied download removes the loaded statement', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await start(page, 'Monthly statement');
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download CSV' })).toBeVisible();
  // Revoking directly sends no notification, like a session that runs out while the page is open.
  await page.evaluate(async () => {
    const sessions = '/src/features/demo-pages/session.ts';
    const repository = '/src/mocks/repository/index.ts';
    const { getDemoSession } = await import(/* @vite-ignore */ sessions);
    const { getRepository } = await import(/* @vite-ignore */ repository);
    getRepository().revokeSession(getDemoSession());
  });
  await page.getByRole('button', { name: 'Download CSV' }).click();
  await expect(heading(page, 'Access denied')).toBeVisible();
  await expect(heading(page, 'Your monthly statement')).toHaveCount(0);
  for (const id of ['money-in', 'money-out', 'closing-balance']) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByLabel('Account', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download CSV' })).toHaveCount(0);
  await capture(page, testInfo, '11-denied-download.png');
});

test('A second saved amount is confirmed on its own while the list is still reloading', async ({ page }, testInfo) => {
  await page.setViewportSize(desktop);
  await start(page, 'Savings goals');
  await expect(heading(page, 'Summer holiday')).toBeVisible();
  await scenario(page).selectOption('slow-requests');
  const input = page.getByLabel('Amount saved towards Summer holiday (EUR)');
  const record = goalCard(page, 'Summer holiday').getByRole('button', { name: 'Record amount' });

  await input.fill('50');
  await record.click();
  await expect(page.getByText('Recorded €50.00 towards Summer holiday.')).toBeVisible();
  // The delayed list reload has not arrived, so the card still shows the earlier total.
  await expect(goalFact(page, 'Summer holiday', 'Saved')).toHaveText('€450.00');
  await input.fill('10');
  await record.click();
  await expect(page.getByText('Recorded €10.00 towards Summer holiday.')).toBeVisible();
  await expect(goalFact(page, 'Summer holiday', 'Saved')).toHaveText('€510.00');
  await capture(page, testInfo, '12-second-record.png');
});
