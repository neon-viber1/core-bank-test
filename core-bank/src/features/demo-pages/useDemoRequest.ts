import { useCallback, useEffect, useRef, useState } from 'react';
import { getRepository, type MockRepository } from '../../mocks/repository/index.ts';
import { DemoRequestError, subscribeToSimulation } from '../../mocks/demo-pages/gateway.ts';

export type DemoRequestState<T> =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'denied' }
  | { kind: 'ready'; data: T };

export const isDeniedError = (error: unknown): boolean =>
  error instanceof DemoRequestError && error.code !== 'unavailable';

/**
 * Loads page data whenever `load` changes (memoize it), on `reload()`, and when the
 * simulation changes (scenario or reset). `reload` keeps current data on screen meanwhile.
 */
export function useDemoRequest<T>(
  load: () => Promise<T>,
  repository: MockRepository = getRepository(),
): { state: DemoRequestState<T>; reload: () => void } {
  const [state, setState] = useState<DemoRequestState<T>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const previousLoad = useRef(load);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => subscribeToSimulation(repository, reload), [repository, reload]);

  useEffect(() => {
    // `active` stops a late response from an earlier request replacing newer state.
    let active = true;
    const changed = previousLoad.current !== load;
    previousLoad.current = load;
    setState((current) => (changed || current.kind !== 'ready' ? { kind: 'loading' } : current));
    load().then(
      (data) => {
        if (active) setState({ kind: 'ready', data });
      },
      (error: unknown) => {
        if (active) setState({ kind: isDeniedError(error) ? 'denied' : 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [load, attempt]);

  return { state, reload };
}
