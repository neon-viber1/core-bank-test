/* global setTimeout, Buffer, fetch, WebSocket */
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const featureDirectory = path.dirname(fileURLToPath(import.meta.url));
const coreBankDirectory = path.resolve(featureDirectory, '../../..');
const artifactDirectory = process.env.CORE_BANK_ARTIFACT_DIR ?? os.tmpdir();
const sourceFile = path.join(featureDirectory, 'accessible-journey.ts');

function compileFeature(outputDirectory) {
  execFileSync('tsc', [
    '--target', 'ES2022',
    '--module', 'ES2022',
    '--moduleResolution', 'bundler',
    '--lib', 'ES2022,DOM,DOM.Iterable',
    '--strict',
    '--outDir', outputDirectory,
    sourceFile,
  ], { cwd: coreBankDirectory, stdio: 'inherit' });
}

async function startServer(compiledDirectory) {
  const server = http.createServer(async (request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    const assets = {
      '/': ['index.html', 'text/html; charset=utf-8'],
      '/index.html': ['index.html', 'text/html; charset=utf-8'],
      '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
      '/accessible-journey.js': [path.join(compiledDirectory, 'accessible-journey.js'), 'text/javascript; charset=utf-8'],
    };
    const asset = assets[pathname];
    if (!asset) {
      response.writeHead(404).end('Not found');
      return;
    }
    const [file, contentType] = asset;
    const root = pathname === '/accessible-journey.js' ? compiledDirectory : featureDirectory;
    const fullPath = path.isAbsolute(file) ? file : path.join(root, file);
    response.writeHead(200, { 'content-type': contentType });
    response.end(await readFile(fullPath));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return { server, url: `http://127.0.0.1:${address.port}/` };
}

class DevToolsClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
  }

  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const response = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    }
    return response.result.value;
  }

  async key(key, code, keyCode, modifiers = 0) {
    const payload = { key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers };
    await this.send('Input.dispatchKeyEvent', { ...payload, type: 'keyDown' });
    await this.send('Input.dispatchKeyEvent', { ...payload, type: 'keyUp' });
    await new Promise((resolve) => setTimeout(resolve, 40));
  }

  async type(text) {
    await this.send('Input.insertText', { text });
  }

  async screenshot(filePath, width, height) {
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
      fromSurface: true,
      clip: { x: 0, y: 0, width, height, scale: 1 },
    });
    await writeFile(filePath, Buffer.from(data, 'base64'));
  }
}

async function waitForFile(filePath, child) {
  const endAt = Date.now() + 10_000;
  while (Date.now() < endAt) {
    if (child.exitCode !== null) throw new Error(`Chromium exited with status ${child.exitCode}`);
    try {
      return await readFile(filePath, 'utf8');
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw new Error('Chromium did not publish its debugging port.');
}

async function openBrowser(url, width, reducedMotion) {
  const profileDirectory = await mkdtemp(path.join(os.tmpdir(), 'core-bank-chromium-'));
  const browser = spawn(process.env.CHROMIUM_BIN ?? 'chromium', [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--remote-allow-origins=*',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDirectory}`,
    'about:blank',
  ], { detached: true, stdio: 'ignore' });
  const activePort = path.join(profileDirectory, 'DevToolsActivePort');
  const [portText] = (await waitForFile(activePort, browser)).trim().split('\n');
  const endpoint = `http://127.0.0.1:${portText}/json/list`;
  let targets;
  const targetDeadline = Date.now() + 5_000;
  while (Date.now() < targetDeadline) {
    try {
      const response = await fetch(endpoint);
      targets = await response.json();
      if (targets.some(({ type }) => type === 'page')) break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  const page = targets?.find(({ type }) => type === 'page');
  assert.ok(page, 'Chromium exposes a page target');

  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const client = new DevToolsClient(socket);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: 1200,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await client.send('Emulation.setEmulatedMedia', {
    media: 'screen',
    features: [{ name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }],
  });
  const loaded = new Promise((resolve) => {
    const handler = ({ data }) => {
      if (JSON.parse(data).method !== 'Page.loadEventFired') return;
      socket.removeEventListener('message', handler);
      resolve();
    };
    socket.addEventListener('message', handler);
  });
  await client.send('Page.navigate', { url });
  await loaded;
  return {
    client,
    close: async () => {
      socket.close();
      try {
        process.kill(-browser.pid, 'SIGTERM');
      } catch { // process already exited
      }
      if (browser.exitCode === null && browser.signalCode === null) {
        await Promise.race([
          new Promise((resolve) => browser.once('exit', resolve)),
          new Promise((resolve) => setTimeout(resolve, 1_500)),
        ]);
      }
      try {
        process.kill(-browser.pid, 'SIGKILL');
      } catch { // process already exited
      }
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          await rm(profileDirectory, { recursive: true, force: true });
          break;
        } catch (error) {
          if (attempt === 4 || !['ENOTEMPTY', 'EBUSY'].includes(error.code)) throw error;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
    },
  };
}

async function tab(client, backwards = false) {
  await client.key('Tab', 'Tab', 9, backwards ? 8 : 0);
}

async function enter(client) {
  await client.key('Enter', 'Enter', 13);
}

async function activateButton(client) {
  await client.key(' ', 'Space', 32);
}

async function waitFor(client, expression, timeout = 3_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await client.evaluate(expression)) return;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  assert.fail(`Timed out waiting for browser condition: ${expression}`);
}

async function assertNoClipping(client, width) {
  const result = await client.evaluate(`(() => {
    const elements = [...document.querySelectorAll('a,button,input,select')]
      .filter((element) => !element.classList.contains('skip-link'))
      .filter((element) => !element.hidden && !element.closest('[hidden]') && !element.disabled);
    return {
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      clipped: elements.filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && (rect.left < -1 || rect.right > window.innerWidth + 1);
      }).map((element) => element.id || element.textContent.trim()),
    };
  })()`);
  assert.equal(result.viewportWidth, width);
  assert.ok(result.documentWidth <= width, `page overflowed at ${width}px: ${result.documentWidth}px`);
  assert.deepEqual(result.clipped, [], `controls are clipped at ${width}px`);
}

async function runKeyboardJourney(width, reducedMotion, captureScreenshots) {
  await mkdir(artifactDirectory, { recursive: true });
  const compiledDirectory = await mkdtemp(path.join(os.tmpdir(), 'core-bank-compiled-'));
  compileFeature(compiledDirectory);
  const { server, url } = await startServer(compiledDirectory);
  const browser = await openBrowser(url, width, reducedMotion);

  try {
    const { client } = browser;
    assert.equal(await client.evaluate("window.matchMedia('(prefers-reduced-motion: reduce)').matches"), reducedMotion);
    assert.equal(await client.evaluate("getComputedStyle(document.documentElement).scrollBehavior"), reducedMotion ? 'auto' : 'smooth');

    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.className'), 'skip-link');
    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.className'), 'brand');
    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.id'), 'one-time-code');
    assert.equal(await client.evaluate('document.activeElement.matches(\':focus-visible\')'), true);
    const focusStyle = await client.evaluate('getComputedStyle(document.activeElement).outlineStyle');
    assert.equal(focusStyle, 'solid');
    if (captureScreenshots) {
      await browser.client.screenshot(path.join(artifactDirectory, 'core-bank-sign-in-320.png'), width, 820);
    }

    await client.type('123456');
    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.type'), 'submit');
    await activateButton(client);
    const invalidSignInState = await client.evaluate(`({
      active: document.activeElement.outerHTML,
      value: document.getElementById('one-time-code').value,
      error: document.getElementById('code-error').textContent,
      status: document.getElementById('status-message').textContent,
    })`);
    assert.equal(await client.evaluate('document.activeElement.id'), 'one-time-code', JSON.stringify(invalidSignInState));
    assert.equal(await client.evaluate("document.getElementById('one-time-code').getAttribute('aria-invalid')"), 'true');
    assert.match(await client.evaluate("document.getElementById('code-error').textContent"), /not correct/i);
    assert.equal(await client.evaluate("document.getElementById('code-error').getAttribute('role')"), 'alert');
    assert.match(await client.evaluate("document.getElementById('one-time-code').getAttribute('aria-describedby')"), /code-error/);

    await client.key('a', 'KeyA', 65, 2);
    await client.type('000000');
    await tab(client);
    await activateButton(client);
    assert.equal(await client.evaluate('document.activeElement.id'), 'one-time-code');
    assert.match(await client.evaluate("document.getElementById('code-error').textContent"), /expired/i);

    await client.key('a', 'KeyA', 65, 2);
    await client.type('246810');
    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.type'), 'submit');
    await activateButton(client);
    assert.match(await client.evaluate("document.getElementById('status-message').textContent"), /checking demo code/i);
    assert.equal(await client.evaluate("document.getElementById('status-message').getAttribute('aria-live')"), 'polite');
    assert.equal(await client.evaluate("document.getElementById('status-message').getAttribute('role')"), 'status');
    assert.equal(await client.evaluate("document.getElementById('sign-in-submit').disabled"), true);
    await waitFor(client, "!document.getElementById('account-panel').hidden");
    assert.equal(await client.evaluate('document.activeElement.id'), 'accounts-title');
    assert.match(await client.evaluate("document.getElementById('status-message').textContent"), /signed in/i);
    assert.equal(await client.evaluate("document.querySelector('[data-page=accounts]').getAttribute('aria-current')"), 'page');
    assert.deepEqual(await client.evaluate("[...document.getElementById('beneficiary').options].map((option) => option.textContent)"), ['Ari Kato · •••• 3321']);
    await assertNoClipping(client, width);

    if (width <= 640) {
      await tab(client, true);
      assert.equal(await client.evaluate('document.activeElement.id'), 'menu-toggle');
      await activateButton(client);
      assert.equal(await client.evaluate("document.getElementById('menu-toggle').getAttribute('aria-expanded')"), 'true');
      assert.equal(await client.evaluate("document.getElementById('primary-navigation').hidden"), false);
      assert.match(await client.evaluate("document.getElementById('status-message').textContent"), /navigation opened/i);
      if (captureScreenshots) {
        await client.screenshot(path.join(artifactDirectory, 'core-bank-navigation-open-320.png'), width, 540);
      }

      await client.key('Escape', 'Escape', 27);
      assert.equal(await client.evaluate('document.activeElement.id'), 'menu-toggle');
      assert.equal(await client.evaluate("document.getElementById('menu-toggle').getAttribute('aria-expanded')"), 'false');
      await activateButton(client);
      await tab(client);
      assert.equal(await client.evaluate('document.activeElement.dataset.page'), 'accounts');
      await tab(client);
      assert.equal(await client.evaluate('document.activeElement.dataset.page'), 'transfer');
    } else {
      assert.equal(await client.evaluate("document.getElementById('menu-toggle').hidden"), true);
      assert.equal(await client.evaluate("document.getElementById('primary-navigation').hidden"), false);
      await tab(client, true);
      assert.equal(await client.evaluate('document.activeElement.dataset.page'), 'transfer');
    }
    await enter(client);
    assert.equal(await client.evaluate('document.activeElement.id'), 'transfer-title');
    assert.equal(await client.evaluate("document.querySelector('[data-page=transfer]').getAttribute('aria-current')"), 'page');

    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.id'), 'transfer-amount');
    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.id'), 'beneficiary');
    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.textContent'), 'Continue to review');
    await activateButton(client);
    assert.equal(await client.evaluate('document.activeElement.id'), 'transfer-amount');
    assert.equal(await client.evaluate("document.getElementById('transfer-amount').getAttribute('aria-invalid')"), 'true');
    assert.match(await client.evaluate("document.getElementById('amount-error').textContent"), /greater than/i);
    assert.equal(await client.evaluate("document.getElementById('amount-error').getAttribute('role')"), 'alert');
    assert.match(await client.evaluate("document.getElementById('transfer-amount').getAttribute('aria-describedby')"), /amount-error/);

    for (const [typed, pattern] of [['2500', /insufficient funds/i], ['1.005', /two decimal/i], ['2499.51', /insufficient funds/i]]) {
      await client.evaluate("document.getElementById('transfer-amount').value = ''");
      await client.type(typed);
      await tab(client);
      await tab(client);
      await activateButton(client);
      assert.equal(await client.evaluate('document.activeElement.id'), 'transfer-amount');
      assert.match(await client.evaluate("document.getElementById('amount-error').textContent"), pattern);
      assert.equal(await client.evaluate("document.getElementById('review-panel').hidden"), true);
    }
    await client.evaluate("document.getElementById('transfer-amount').value = ''");
    await client.type('25');
    await tab(client);
    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.textContent'), 'Continue to review');
    await activateButton(client);
    assert.equal(await client.evaluate('document.activeElement.id'), 'review-title');
    assert.deepEqual(await client.evaluate(`[
      document.getElementById('review-source').textContent,
      document.getElementById('review-beneficiary').textContent,
      document.getElementById('review-amount').textContent,
      document.getElementById('review-fee').textContent,
      document.getElementById('review-delivery').textContent,
      document.getElementById('review-reference').textContent,
    ]`), ['Checking · •••• 0042', 'Ari Kato', '€25.00', '€0.50', 'Today · simulated instantly', 'CB-TRF-0001']);
    assert.match(await client.evaluate("document.getElementById('status-message').textContent"), /ready for review/i);
    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.id'), 'confirm-transfer');
    assert.equal(await client.evaluate('document.activeElement.matches(\':focus-visible\')'), true);
    const transitionDurations = await client.evaluate('getComputedStyle(document.querySelector(".button-primary")).transitionDuration');
    assert.ok(transitionDurations.split(', ').every((duration) => duration === (reducedMotion ? '1e-05s' : '0.16s')));
    await assertNoClipping(client, width);
    if (captureScreenshots) {
      await client.screenshot(path.join(artifactDirectory, 'core-bank-transfer-review-320.png'), width, 1200);
    }

    await tab(client);
    assert.equal(await client.evaluate('document.activeElement.id'), 'simulate-failure');
    await activateButton(client);
    assert.equal(await client.evaluate('document.activeElement.id'), 'retry-transfer');
    assert.match(await client.evaluate("document.getElementById('status-message').textContent"), /connection issue.*details are saved/i);
    assert.equal(await client.evaluate("document.getElementById('transfer-amount').value"), '25');
    assert.equal(await client.evaluate("document.getElementById('review-amount').textContent"), '€25.00');
    await activateButton(client);
    assert.match(await client.evaluate("document.getElementById('status-message').textContent"), /submitting simulated transfer/i);
    assert.equal(await client.evaluate("document.getElementById('confirm-transfer').disabled"), true);
    await waitFor(client, "!document.getElementById('receipt-panel').hidden");
    assert.equal(await client.evaluate('document.activeElement.id'), 'receipt-title');
    assert.match(await client.evaluate("document.getElementById('status-message').textContent"), /transfer complete/i);
    await assertNoClipping(client, width);
  } finally {
    try {
      await browser.close();
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      await rm(compiledDirectory, { recursive: true, force: true });
    }
  }
}

test('keyboard sign-in, compact navigation, and transfer review work at 320px', async () => {
  await runKeyboardJourney(320, false, true);
});

test('keyboard journey remains accessible at 375px with reduced motion', async () => {
  await runKeyboardJourney(375, true, false);
});

test('wide-screen navigation remains keyboard reachable without a compact menu', async () => {
  await runKeyboardJourney(1280, false, false);
});
