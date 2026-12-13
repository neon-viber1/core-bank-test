import {
  DemoAuthorizationError,
  type DemoSimulation,
} from '../mocks/simulation/index.ts';
import type { DemoSession } from '../mocks/repository/index.ts';

export function signOutAndClearSession(
  simulation: DemoSimulation,
  session: DemoSession | null,
  onSignedOut: () => void,
): void {
  try {
    if (session) simulation.signOut(session);
  } catch (error) {
    if (!(error instanceof DemoAuthorizationError)) throw error;
  } finally {
    onSignedOut();
  }
}
