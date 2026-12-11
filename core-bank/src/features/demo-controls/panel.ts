import { demoScenarios, type DemoSimulation } from '../../mocks/simulation/index.ts';

export function mountDemoControlsPanel(
  root: HTMLElement,
  simulation: DemoSimulation,
  development: boolean,
): void {
  root.replaceChildren();
  if (!development) return;
  const document = root.ownerDocument;

  const panel = document.createElement('section');
  panel.className = 'demo-panel';
  panel.setAttribute('aria-labelledby', 'demo-panel-title');

  const heading = document.createElement('h2');
  heading.id = 'demo-panel-title';
  heading.textContent = 'Demo controls';

  const description = document.createElement('p');
  description.className = 'muted';
  description.textContent = 'Choose a mock scenario or restore the original fixtures.';

  const label = document.createElement('label');
  label.htmlFor = 'demo-scenario';
  label.textContent = 'Active scenario';

  const select = document.createElement('select');
  select.id = 'demo-scenario';
  select.name = 'scenario';
  for (const scenario of demoScenarios) {
    const option = document.createElement('option');
    option.value = scenario.id;
    option.textContent = scenario.label;
    select.append(option);
  }
  select.value = simulation.getScenario();

  const status = document.createElement('p');
  status.className = 'demo-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.textContent = `Active scenario: ${scenarioLabel(simulation.getScenario())}.`;

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'button button-secondary';
  reset.textContent = 'Reset demo';

  select.addEventListener('change', () => {
    simulation.selectScenario(select.value as (typeof demoScenarios)[number]['id']);
    status.textContent = `Active scenario: ${scenarioLabel(simulation.getScenario())}.`;
  });
  reset.addEventListener('click', () => {
    simulation.reset();
    select.value = 'normal';
    status.textContent = 'Reset complete. Fixtures restored and simulated sessions cleared.';
  });

  panel.append(heading, description, label, select, status, reset);
  root.append(panel);
}

function scenarioLabel(scenarioId: string): string {
  return demoScenarios.find(({ id }) => id === scenarioId)?.label ?? 'Unknown';
}
