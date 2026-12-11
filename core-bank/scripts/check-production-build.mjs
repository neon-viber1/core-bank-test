import { readFile } from 'node:fs/promises';

const productionBundle = await readFile(new URL('../dist/production.js', import.meta.url), 'utf8');
const forbiddenControls = ['Demo controls', 'demo-scenario', 'selectScenario', 'Reset demo'];
const leakedControls = forbiddenControls.filter((phrase) => productionBundle.includes(phrase));

if (!productionBundle.includes('Simulation')) {
  throw new Error('The production build is missing the visible Simulation label.');
}
if (leakedControls.length > 0) {
  throw new Error(`Development controls leaked into the production build: ${leakedControls.join(', ')}`);
}

process.stdout.write('Production bundle keeps the Simulation label and excludes development controls.\n');
