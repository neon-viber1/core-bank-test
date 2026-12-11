const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createServer } = require('node:http');
const { mkdir, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { dirname, join, resolve } = require('node:path');
const { createRequire } = require('node:module');
const { test } = require('node:test');

const projectRoot = resolve(__dirname, '../../..');
const requireFromProject = createRequire(join(projectRoot, 'package.json'));
const { chromium } = requireFromProject('playwright');
const bundlePath = join(tmpdir(), `core-bank-statements-${process.pid}.js`);

test('statement screen supports keyboard selection, CSV download, empty and denied states', async () => {
  const build = spawnSync('esbuild', [
    'src/features/statements/demo.ts', '--bundle', '--format=esm', `--outfile=${bundlePath}`,
  ], { cwd: projectRoot, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr || build.stdout);

  const server = createServer(async (request, response) => {
    if (request.url === '/statements.js') {
      response.setHeader('content-type', 'text/javascript');
      response.end(await readFile(bundlePath));
    } else if (request.url === '/statements.css') {
      response.setHeader('content-type', 'text/css');
      response.end(await readFile(join(__dirname, 'statements.css')));
    } else {
      response.setHeader('content-type', 'text/html');
      response.end(await readFile(join(__dirname, 'demo.html')));
    }
  });
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));

  const browser = await chromium.launch({ headless: true });
  try {
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
    await page.goto(baseUrl);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'statement-account');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'statement-month');
    await page.getByLabel('Statement month').fill('2026-03');
    await page.getByLabel('Statement month').dispatchEvent('change');
    await assert.doesNotReject(() => page.getByRole('status').getByText('No statement is available for 2026-03.').waitFor());
    assert.equal(await page.getByRole('button', { name: 'Download CSV statement' }).isDisabled(), true);

    await page.getByLabel('Statement month').fill('2026-02');
    await page.getByLabel('Statement month').dispatchEvent('change');
    await page.getByText('3 posted entries for 2026-02.').waitFor();
    assert.equal(await page.getByText('€123.50').count(), 1);
    assert.equal(await page.getByText('€25.00').count(), 1);
    assert.equal(await page.getByText('+€98.50').count(), 1);
    await page.getByLabel('Account').selectOption('acct-savings-01');
    await page.getByText('No statement is available for 2026-02.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Download CSV statement' }).isDisabled(), true);
    await page.getByLabel('Account').selectOption('acct-checking-01');
    await page.getByText('3 posted entries for 2026-02.').waitFor();
    await page.evaluate(() => document.activeElement.blur());
    const desktopPath = process.env.STATEMENT_DESKTOP_SCREENSHOT || join(tmpdir(), 'statement-desktop.png');
    await mkdir(dirname(desktopPath), { recursive: true });
    await page.screenshot({ path: desktopPath, fullPage: true });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download CSV statement' }).click();
    const downloaded = await download;
    const downloadPath = join(tmpdir(), downloaded.suggestedFilename());
    await downloaded.saveAs(downloadPath);
    const csv = await readFile(downloadPath, 'utf8');
    assert.match(csv, /"Simulation","•••• 0042","2026-02"/);
    assert.match(csv, /"Credits","EUR 123\.50"/);
    assert.match(csv, /"Debits","EUR 25\.00"/);
    assert.match(csv, /"Net","EUR \+98\.50"/);
    await page.evaluate(() => window.dispatchEvent(new Event('statement-demo-reset')));
    await page.getByRole('button', { name: 'Download CSV statement' }).click();
    await page.getByText('Access denied. Sign in with an active customer session to view statements.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Download CSV statement' }).isDisabled(), true);

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mobile.goto(baseUrl);
    await mobile.getByText('3 posted entries for 2026-02.').waitFor();
    const mobilePath = process.env.STATEMENT_MOBILE_SCREENSHOT || join(tmpdir(), 'statement-mobile.png');
    await mkdir(dirname(mobilePath), { recursive: true });
    await mobile.screenshot({ path: mobilePath, fullPage: true });
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

    const longDescription = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await longDescription.goto(`${baseUrl}/?long-description=1`);
    await longDescription.getByText('3 posted entries for 2026-02.').waitFor();
    assert.equal(await longDescription.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    const longDescriptionPath = process.env.STATEMENT_MOBILE_LONG_DESCRIPTION_SCREENSHOT
      || join(tmpdir(), 'statement-mobile-long-description.png');
    await mkdir(dirname(longDescriptionPath), { recursive: true });
    await longDescription.screenshot({ path: longDescriptionPath, fullPage: true });

    const denied = await browser.newPage();
    await denied.goto(`${baseUrl}/?access=denied`);
    await denied.getByText('Access denied. Sign in with an active customer session to view statements.').waitFor();
    assert.equal(await denied.getByRole('button', { name: 'Download CSV statement' }).isDisabled(), true);

    const expired = await browser.newPage();
    await expired.goto(`${baseUrl}/?access=expired`);
    await expired.getByText('Access denied. Sign in with an active customer session to view statements.').waitFor();
  } finally {
    await browser.close();
    await new Promise((resolveClose, rejectClose) => server.close((error) => error ? rejectClose(error) : resolveClose()));
    await rm(bundlePath, { force: true });
  }
});
