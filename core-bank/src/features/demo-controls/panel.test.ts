import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { mountDemoControlsPanel } from './panel.ts';
import { createDemoSimulation } from '../../mocks/simulation/index.ts';

test('development panel selects scenarios and announces reset results accessibly', () => {
  const dom = new JSDOM('<main id="controls"></main>');
  const root = dom.window.document.getElementById('controls');
  const simulation = createDemoSimulation({ development: true });
  assert.ok(root);

  mountDemoControlsPanel(root, simulation, true);

  const select = root.querySelector('#demo-scenario') as HTMLSelectElement | null;
  const status = root.querySelector('[role="status"]') as HTMLElement | null;
  const reset = root.querySelector('button') as HTMLButtonElement | null;
  assert.ok(select);
  assert.ok(status);
  assert.ok(reset);
  assert.equal(select.options.length, 5);
  assert.equal(select.getAttribute('aria-label'), null);
  assert.equal(root.querySelector('label[for="demo-scenario"]')?.textContent, 'Active scenario');
  assert.equal(status.getAttribute('aria-live'), 'polite');

  select.value = 'empty-data';
  select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  assert.equal(simulation.getScenario(), 'empty-data');
  assert.equal(status.textContent, 'Active scenario: Empty data.');

  reset.click();
  assert.equal(simulation.getScenario(), 'normal');
  assert.equal(select.value, 'normal');
  assert.equal(
    status.textContent,
    'Reset complete. Fixtures restored and simulated sessions cleared.',
  );
});

test('controls are not mounted outside development', () => {
  const dom = new JSDOM('<main id="controls"></main>');
  const root = dom.window.document.getElementById('controls');
  assert.ok(root);
  root.textContent = 'stale controls';

  mountDemoControlsPanel(root, createDemoSimulation({ development: false }), false);

  assert.equal(root.childElementCount, 0);
});
