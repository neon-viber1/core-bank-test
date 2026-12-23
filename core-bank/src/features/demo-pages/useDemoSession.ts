import { useSyncExternalStore } from 'react';
import type { DemoSession } from '../../mocks/repository/index.ts';
import { getDemoSession, subscribeToDemoSession } from './session.ts';

export function useDemoSession(): DemoSession | null {
  return useSyncExternalStore(subscribeToDemoSession, getDemoSession);
}
