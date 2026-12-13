import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createDemoSimulation, DemoAuthorizationError } from '../mocks/simulation/index.ts';
import type { DemoSession } from '../mocks/repository/index.ts';
import { signOutAndClearSession } from './session-actions.ts';

test('expired session sign-out clears local state and returns to the signed-out view', () => {
  let currentTime = 1_000;
  const simulation = createDemoSimulation({
    development: true,
    now: () => currentTime,
    sessionDurationMs: 100,
  });
  let session: DemoSession | null = simulation.createSession('customer-ray-01');
  let visibleView = 'signed-in';
  currentTime += 100;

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
