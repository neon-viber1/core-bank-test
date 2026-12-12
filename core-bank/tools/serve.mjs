import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentTypes = { '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

createServer(async (request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end('Bad request');
    return;
  }
  let requestedPath = pathname === '/activity' || pathname.startsWith('/activity/')
    ? '/dist/features/activity/index.html'
    : pathname;
  if (pathname === '/e2e/fixture.html') requestedPath = '/dist/e2e/fixture.html';
  requestedPath = requestedPath === '/' ? '/dist/features/activity/index.html' : requestedPath;
  let filename = path.resolve(root, `.${requestedPath}`);
  const servedRoot = path.join(root, 'dist');
  if (!filename.startsWith(`${servedRoot}${path.sep}`)) {
    response.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const info = await stat(filename);
    if (info.isDirectory()) filename = path.join(filename, 'index.html');
    const body = await readFile(filename);
    response.writeHead(200, { 'content-type': contentTypes[path.extname(filename)] ?? 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(4173, '127.0.0.1');
