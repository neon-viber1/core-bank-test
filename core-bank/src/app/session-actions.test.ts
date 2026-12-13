import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createRepository } from '../mocks/repository/index.ts';
import { createDemoSimulation, DemoAuthorizationError } from '../mocks/simulation/index.ts';
import type { DemoSession } from '../mocks/repository/index.ts';
import { signOutAndClearSession } from './session-actions.ts';

test('expired session sign-out clears local state and returns to the signed-out view', () => {
  const repository = createRepository();
  const simulation = createDemoSimulation({ development: true, repository });
  let session: DemoSession | null = simulation.createSession('customer-ray-01', '246810');
  let visibleView = 'signed-in';
  repository.advanceTime(30 * 60 * 1_000);

  signOutAndClearSession(simulation, session, () => {
    session = null;
    visibleView = 'signed-out';
  });

  assert.equal(session, null);
  assert.equal(visibleView, 'signed-out');
  assert.throws(
    () => simulation.signOut({
      customerId: 'customer-ray-01',
      role: 'customer',
      expiresAt: '2099-01-01T00:00:00.000Z',
    }),
    DemoAuthorizationError,
  );
});
