import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const featureDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(featureDirectory, '../../..');

test('payment history cancellation works by keyboard at desktop and mobile sizes', async () => {
  const temporaryDirectory = mkdtempSync(path.join(tmpdir(), 'core-bank-history-'));
  const outputDirectory = path.join(temporaryDirectory, 'out');
  const screenshotDirectory = process.env.PAYMENT_HISTORY_SCREENSHOT_DIR;
  let browser;
  let server;

  try {
    execFileSync(
      process.env.TSC ?? 'tsc',
      [
        '--target', 'ES2022',
        '--module', 'ES2022',
        '--moduleResolution', 'bundler',
        '--rootDir', 'src',
        '--outDir', outputDirectory,
        '--skipLibCheck',
        '--rewriteRelativeImportExtensions',
        'src/mocks/repository/index.ts',
        'src/mocks/payments/index.ts',
        'src/features/payments/history.ts',
      ],
      { cwd: projectDirectory, stdio: 'inherit' },
    );
    cpSync(path.join(featureDirectory, 'history.css'), path.join(temporaryDirectory, 'history.css'));
    writeFileSync(
      path.join(temporaryDirectory, 'index.html'),
      `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Payment history browser test</title>
    <link rel="stylesheet" href="/history.css">
  </head>
  <body>
    <main id="payment-history"></main>
    <script type="module">
      import { mountPaymentHistory } from './out/features/payments/history.js';
      import { createPaymentService } from './out/mocks/payments/index.js';
      import { createRepository } from './out/mocks/repository/index.js';

      const repository = createRepository();
      const service = createPaymentService(repository);
      const session = repository.authenticate('customer-ray-01', '246810');
      service.submit(session, {
        sourceAccountId: 'acct-checking-01',
        beneficiaryId: 'beneficiary-ray-01',
        amount: { minor: 2500, currency: 'EUR' },
        idempotencyKey: 'browser-test-payment',
      });
      mountPaymentHistory(document.querySelector('#payment-history'), {
        getPayments: () => service.listPayments(session),
        cancelPayment: (paymentId) => {
          if (location.search.includes('post-on-cancel')) service.settle(session, paymentId, 'posted');
          if (location.search.includes('expire-on-cancel')) repository.advanceTime(30 * 60 * 1000);
          return service.cancel(session, paymentId);
        },
      });
      window.appReady = true;
    </script>
  </body>
</html>`,
    );

    server = createServer((request, response) => {
      const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
      const filename = path.resolve(temporaryDirectory, `.${decodeURIComponent(pathname)}`);
      if (!filename.startsWith(`${temporaryDirectory}${path.sep}`) || !existsSync(filename)) {
        response.writeHead(404).end();
        return;
      }
      const contentType = filename.endsWith('.js')
        ? 'text/javascript'
        : filename.endsWith('.css')
          ? 'text/css'
          : 'text/html';
      response.writeHead(200, { 'content-type': contentType });
      response.end(readFileSync(filename));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const url = `http://127.0.0.1:${address.port}/index.html`;
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

    if (screenshotDirectory) mkdirSync(screenshotDirectory, { recursive: true });
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await desktop.goto(url);
    await desktop.waitForFunction(() => window.appReady === true);
    assert.equal(await desktop.getByText('Status: pending').count(), 1);
    assert.equal(await desktop.getByText('2026-01-15T10:00:00.000Z').count(), 1);
    if (screenshotDirectory) {
      await desktop.screenshot({
        path: path.join(screenshotDirectory, 'payment-history-desktop.png'),
        fullPage: true,
      });
    }
    await desktop.keyboard.press('Tab');
    assert.equal(
      await desktop.evaluate(() => document.activeElement?.getAttribute('aria-label')),
      'Cancel payment payment-0001',
    );
    await desktop.keyboard.press('Enter');
    await desktop.getByText('Status: cancelled').waitFor();
    assert.equal(await desktop.getByRole('button', { name: 'Cancel payment payment-0001' }).count(), 0);
    assert.equal(await desktop.evaluate(() => document.activeElement?.tagName), 'H1');
    assert.equal(await desktop.getByText(/cancelled: Payment cancelled/).count(), 1);
    if (screenshotDirectory) {
      await desktop.screenshot({
        path: path.join(screenshotDirectory, 'payment-cancelled-desktop.png'),
        fullPage: true,
      });
    }

    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      deviceScaleFactor: 1,
    });
    await mobile.goto(url);
    await mobile.waitForFunction(() => window.appReady === true);
    await mobile.keyboard.press('Tab');
    assert.equal(await mobile.evaluate(() => document.activeElement?.tagName), 'BUTTON');
    await mobile.keyboard.press('Enter');
    await mobile.getByText('Status: cancelled').waitFor();
    assert.equal(await mobile.getByRole('button', { name: 'Cancel payment payment-0001' }).count(), 0);
    if (screenshotDirectory) {
      await mobile.screenshot({
        path: path.join(screenshotDirectory, 'payment-cancelled-mobile.png'),
        fullPage: true,
      });
    }

    for (const scenario of ['post-on-cancel', 'expire-on-cancel']) {
      const stalePage = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      await stalePage.goto(`${url}?${scenario}`);
      await stalePage.waitForFunction(() => window.appReady === true);
      await stalePage.keyboard.press('Tab');
      await stalePage.keyboard.press('Enter');
      if (scenario === 'post-on-cancel') {
        await stalePage.getByText('Status: posted').waitFor();
        assert.equal(await stalePage.evaluate(() => document.activeElement?.getAttribute('role')), 'status');
      } else {
        await stalePage.getByRole('alert').waitFor();
        assert.equal(await stalePage.evaluate(() => document.activeElement?.getAttribute('role')), 'alert');
      }
      if (screenshotDirectory) {
        await stalePage.screenshot({
          path: path.join(screenshotDirectory, `payment-${scenario}.png`),
          fullPage: true,
        });
      }
      await stalePage.close();
    }
  } finally {
    await browser?.close();
    if (server) {
      server.close();
      await once(server, 'close');
    }
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
