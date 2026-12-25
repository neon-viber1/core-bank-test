import type { MockRepository } from '../repository/index.ts';

export type DemoScenario =
  | 'normal'
  | 'empty-data'
  | 'slow-requests'
  | 'rail-timeout'
  | 'rail-failure';

export type SharedSimulationState = {
  scenario: DemoScenario;
  listeners: Set<() => void>;
  invalidators: Set<() => void>;
};

const sharedStates = new WeakMap<MockRepository, SharedSimulationState>();

/**
 * Scenario and change listeners shared per repository. Kept apart from the development
 * controls so that product code can read it without bundling them.
 */
export function getSharedState(repository: MockRepository): SharedSimulationState {
  let state = sharedStates.get(repository);
  if (!state) {
    state = {
      scenario: 'normal',
      listeners: new Set(),
      invalidators: new Set(),
    };
    sharedStates.set(repository, state);
  }
  return state;
}
