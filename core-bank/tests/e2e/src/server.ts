import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { MockBank, BankError, type TransferInput } from './domain.js';

const bank = new MockBank();
const root = resolve(import.meta.dirname, '..');
const port = Number(process.env.PORT ?? 4173);
const controlPort = Number(process.env.CONTROL_PORT ?? 4174);

async function jsonBody(request: import('node:http').IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

function respond(response: import('node:http').ServerResponse, status: number, data: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function handle(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse): Promise<void> {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? '127.0.0.1'}`);
  const method = request.method ?? 'GET';
  const sessionId = request.headers['x-session-id']?.toString();
  try {
    if (method === 'GET' && url.pathname === '/api/demo') {
      respond(response, 200, { accounts: bank.customers.map(({ email, name, role }) => ({ email, name, role })), code: '246810', simulation: true });
      return;
    }
    if (method === 'POST' && url.pathname === '/api/auth/code') {
      const body = await jsonBody(request);
      respond(response, 200, bank.startLogin(String(body.email ?? '')));
      return;
    }
    if (method === 'POST' && url.pathname === '/api/login') {
      const body = await jsonBody(request);
      const session = bank.login(String(body.email ?? ''), String(body.code ?? ''));
      respond(response, 200, { sessionId: session.id, customerId: session.customerId, role: session.role });
      return;
    }
    if (method === 'POST' && url.pathname === '/api/logout') {
      bank.signOut(sessionId);
      respond(response, 200, { signedOut: true });
      return;
    }
    if (method === 'GET' && url.pathname === '/api/dashboard') {
      respond(response, 200, bank.dashboard(sessionId));
      return;
    }
    if (method === 'GET' && url.pathname === '/api/activity') {
      respond(response, 200, bank.activity(sessionId, url.searchParams.get('q') ?? ''));
      return;
    }
    if (method === 'POST' && url.pathname === '/api/beneficiaries') {
      const body = await jsonBody(request);
      respond(response, 201, bank.createBeneficiary(sessionId, String(body.name ?? ''), String(body.accountDigits ?? '')));
      return;
    }
    if (method === 'POST' && url.pathname === '/api/transfers') {
      const body = await jsonBody(request);
      const result = bank.submitTransfer(sessionId, body as unknown as TransferInput);
      if (result.timedOut) {
        respond(response, 504, { message: 'The simulated payment rail timed out. Your details are saved; retry safely.', payment: result.payment });
        return;
      }
      respond(response, 200, result);
      return;
    }
    if (method === 'POST' && url.pathname === '/api/transfers/preview-reference') {
      const body = await jsonBody(request);
      respond(response, 200, { reference: bank.previewReference(sessionId, body as unknown as TransferInput) });
      return;
    }
    const cancellation = url.pathname.match(/^\/api\/transfers\/([^/]+)\/cancel$/);
    if (method === 'POST' && cancellation) {
      respond(response, 200, bank.cancelPayment(sessionId, cancellation[1]));
      return;
    }
    if (method === 'GET' && url.pathname === '/api/operations/audit') {
      respond(response, 200, bank.operationsAudit(sessionId));
      return;
    }

    if (method === 'GET' && url.pathname === '/') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      response.end(await readFile(resolve(root, 'public/index.html')));
      return;
    }
    if (method === 'GET' && url.pathname === '/client.js') {
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
      response.end(await readFile(resolve(root, 'dist/client.js')));
      return;
    }
    if (method === 'GET' && url.pathname === '/styles.css') {
      response.writeHead(200, { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' });
      response.end(await readFile(resolve(root, 'public/styles.css')));
      return;
    }
    respond(response, 404, { message: 'Not found.' });
  } catch (error) {
    const failure = error instanceof BankError ? error : new BankError(400, error instanceof Error ? error.message : 'Invalid request.');
    respond(response, failure.statusCode, { message: failure.message });
  }
}


async function handleControl(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse): Promise<void> {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? '127.0.0.1'}`);
  const method = request.method ?? 'GET';
  const sessionId = request.headers['x-session-id']?.toString();
  try {
    {
      if (method === 'POST' && url.pathname === '/api/test/reset') {
        bank.reset();
        respond(response, 200, { reset: true });
        return;
      }
      if (method === 'POST' && url.pathname === '/api/test/advance') {
        const body = await jsonBody(request);
        bank.advanceTime(Number(body.milliseconds));
        respond(response, 200, { now: bank.currentTime() });
        return;
      }
      if (method === 'POST' && url.pathname === '/api/test/timeout-next') {
        bank.enableNextTimeout();
        respond(response, 200, { timeoutArmed: true });
        return;
      }
      if (method === 'POST' && url.pathname === '/api/test/scheduled') {
        const body = await jsonBody(request);
        const result = bank.submitTransfer(sessionId, body as unknown as TransferInput, true);
        respond(response, 201, result);
        return;
      }
      if (method === 'GET' && url.pathname === '/api/test/state') {
        respond(response, 200, bank.inspect());
        return;
      }
    }

    respond(response, 404, { message: 'Not found.' });
  } catch (error) {
    const failure = error instanceof BankError ? error : new BankError(400, error instanceof Error ? error.message : 'Invalid request.');
    respond(response, failure.statusCode, { message: failure.message });
  }
}

const server = createServer((request, response) => void handle(request, response));
// Test controls (reset, clock, fault injection, ledger inspection) are served from a
// separate loopback-only listener so the customer-facing server never exposes them.
const controlServer = createServer((request, response) => void handleControl(request, response));
controlServer.listen(controlPort, '127.0.0.1');
server.listen(port, '127.0.0.1', () => console.log(`Synthetic bank walkthrough ready on http://127.0.0.1:${port} (test controls on ${controlPort})`));

const shutdown = (): void => { controlServer.close(); server.close(() => process.exit(0)); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
