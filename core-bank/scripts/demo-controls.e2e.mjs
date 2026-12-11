import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

const projectDirectory = new URL('..', import.meta.url);
const artifactDirectory = process.env.ARTIFACT_DIR ?? '/state/artifacts';
const browserPath = process.env.CHROMIUM_PATH ?? 'chromium';
const serverPort = await findFreePort();
const browserPort = await findFreePort();
const profileDirectory = await mkdtemp(join(tmpdir(), 'core-bank-chromium-'));
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  cwd: projectDirectory,
  env: { ...process.env, PORT: String(serverPort) },
  stdio: 'ignore',
});
const browser = spawn(browserPath, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--hide-scrollbars',
  '--remote-allow-origins=*',
  `--remote-debugging-port=${browserPort}`,
  `--user-data-dir=${profileDirectory}`,
  'about:blank',
], { detached: true, stdio: 'ignore' });
let websocket;

try {
  await waitForHttp(`http://127.0.0.1:${serverPort}/`);
  const pageTarget = await waitForPageTarget(`http://127.0.0.1:${browserPort}/json/list`);
  websocket = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await waitForSocket(websocket);
  const devtools = createDevtoolsClient(websocket);
  await devtools.send('Page.enable');
  await devtools.send('Runtime.enable');
  await devtools.send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__demoNow = Date.now(); Date.now = () => window.__demoNow;',
  });
  await devtools.send('Page.navigate', { url: `http://127.0.0.1:${serverPort}/` });
  await waitForExpression(devtools, "document.querySelector('#demo-scenario') !== null");

  await devtools.evaluate("document.querySelector('#demo-scenario').focus()");
  await pressKey(devtools, 'End', 'End', 35);
  await waitForExpression(devtools, "document.querySelector('[role=status]').textContent.includes('Mock rail failure')");
  await pressKey(devtools, 'Home', 'Home', 36);
  await waitForExpression(devtools, "document.querySelector('[role=status]').textContent.includes('Normal')");
  await pressKey(devtools, 'ArrowDown', 'ArrowDown', 40);
  await waitForExpression(devtools, "document.querySelector('[role=status]').textContent.includes('Empty data')");

  await devtools.evaluate("document.querySelector('#sign-in').click()");
  await waitForExpression(devtools, "document.querySelector('.empty-state') !== null");
  await devtools.evaluate("document.querySelector('.demo-panel button').focus()");
  await pressKey(devtools, ' ', 'Space', 32);
  await waitForExpression(devtools, "document.querySelector('[role=status]').textContent.includes('Reset complete')");
  await waitForExpression(devtools, "document.querySelector('#sign-in') !== null");

  await mkdir(artifactDirectory, { recursive: true });
  const desktop = await captureScreenshot(devtools, 1440, 1000);
  await writeFile(join(artifactDirectory, 'core-bank-demo-desktop.png'), desktop);
  const mobile = await captureScreenshot(devtools, 390, 844);
  await writeFile(join(artifactDirectory, 'core-bank-demo-mobile.png'), mobile);

  await devtools.evaluate("document.querySelector('#sign-in').click()");
  await waitForExpression(devtools, "document.querySelector('#test-rail') !== null");
  await devtools.evaluate('window.__demoNow += 31 * 60 * 1000');
  await devtools.evaluate("document.querySelector('#sign-out').click()");
  await delay(50);
  const expiredSignOutState = await devtools.evaluate(`({
    signedOut: document.querySelector('#sign-in') !== null,
    signedIn: document.querySelector('#sign-out') !== null,
    accountViewVisible: document.querySelector('#test-rail') !== null,
  })`);
  assert.equal(expiredSignOutState.signedOut, true, 'expired-session sign-out returns to the signed-out view');
  assert.equal(expiredSignOutState.signedIn, false);
  assert.equal(expiredSignOutState.accountViewVisible, false);

  await devtools.send('Page.navigate', { url: `http://127.0.0.1:${serverPort}/production.html` });
  await waitForExpression(devtools, "document.querySelector('.environment-badge')?.textContent === 'Simulation'");
  const productionPanel = await devtools.evaluate("document.querySelector('.demo-panel, #demo-scenario, button') !== null");
  assert.equal(productionPanel, false, 'production page must not expose demo controls');

  process.stdout.write('Chromium verified keyboard scenario selection, empty data, reset, production gating, and desktop/mobile screenshots.\n');
} finally {
  websocket?.close();
  await stopProcess(server);
  await stopProcess(browser);
  await rm(profileDirectory, { recursive: true, force: true });
}

async function findFreePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForHttp(url) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      await delay(100);
      continue;
    }
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitForJson(url) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch {
      await delay(100);
      continue;
    }
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitForPageTarget(url) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const targets = await waitForJson(url);
    const pageTarget = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
    if (pageTarget) return pageTarget;
    await delay(100);
  }
  throw new Error('Timed out waiting for the Chromium page target.');
}

async function stopProcess(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
  await Promise.race([exited, delay(500)]);
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
  await exited;
  await delay(150);
}

async function waitForSocket(socket) {
  if (socket.readyState === WebSocket.OPEN) return;
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
}

function createDevtoolsClient(socket) {
  let nextId = 1;
  const pending = new Map();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return;
    const callbacks = pending.get(message.id);
    if (!callbacks) return;
    pending.delete(message.id);
    if (message.error) callbacks.reject(new Error(message.error.message));
    else callbacks.resolve(message.result);
  });

  function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  return {
    send,
    async evaluate(expression) {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
      return result.result.value;
    },
  };
}

async function pressKey(devtools, key, code, windowsVirtualKeyCode) {
  await devtools.send('Input.dispatchKeyEvent', {
    type: 'keyDown', key, code, windowsVirtualKeyCode,
  });
  await devtools.send('Input.dispatchKeyEvent', {
    type: 'keyUp', key, code, windowsVirtualKeyCode,
  });
}

async function waitForExpression(devtools, expression) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await devtools.evaluate(expression)) return;
    await delay(50);
  }
  throw new Error(`Timed out waiting for browser state: ${expression}`);
}

async function captureScreenshot(devtools, width, height) {
  await devtools.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  const screenshot = await devtools.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
  });
  return Buffer.from(screenshot.data, 'base64');
}
