import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';

const assetsDirectory = new URL('../dist/assets/', import.meta.url);
const files = (await readdir(assetsDirectory)).filter((name) => /\.(js|css)$/.test(name));
const bundle = (await Promise.all(files.map((name) => readFile(join(assetsDirectory.pathname, name), 'utf8')))).join('\n');
const forbiddenControls = ['Demo controls', 'demo-scenario', 'selectScenario', 'Reset demo', 'demo-panel'];
const leakedControls = forbiddenControls.filter((phrase) => bundle.includes(phrase));

if (!bundle.includes('Simulation')) {
  throw new Error('The production build is missing the visible Simulation label.');
}
if (leakedControls.length > 0) {
  throw new Error(`Development controls leaked into the production build: ${leakedControls.join(', ')}`);
}

process.stdout.write('Production bundle keeps the Simulation label and excludes development controls.\n');
