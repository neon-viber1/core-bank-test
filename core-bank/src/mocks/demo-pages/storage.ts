import type { MockRepository } from '../repository/index.ts';

export type DemoStore<T> = {
  /** Returns a fresh copy of the current value. */
  read: () => T;
  write: (value: T) => void;
};

/**
 * Keeps a JSON value that survives a tab reload (sessionStorage, with an in-memory
 * fallback) and returns to its seeded state when the demo is reset.
 */
export function createDemoStore<T>(options: {
  key: string;
  seed: () => T;
  /** Rejects stored data of the wrong shape, which falls back to the seed. */
  isValid: (value: unknown) => value is T;
  repository: MockRepository;
  storage?: Storage;
}): DemoStore<T> {
  const { key, seed, isValid, repository } = options;
  let storage: Storage | undefined = options.storage;
  if (!storage) {
    try {
      storage = globalThis.sessionStorage;
    } catch {
      storage = undefined;
    }
  }
  let memory: string | undefined;

  repository.onReset(() => {
    memory = undefined;
    try {
      storage?.removeItem(key);
    } catch {
      // Storage is unavailable; the in-memory copy is already cleared.
    }
  });

  return {
    read() {
      let raw = memory;
      if (raw === undefined) {
        try {
          raw = storage?.getItem(key) ?? undefined;
        } catch {
          raw = undefined;
        }
      }
      if (raw !== undefined) {
        try {
          const value: unknown = JSON.parse(raw);
          if (isValid(value)) return value;
        } catch {
          // Unreadable data is replaced by the seed.
        }
      }
      return seed();
    },
    write(value) {
      const raw = JSON.stringify(value);
      try {
        if (!storage) throw new Error('Storage is unavailable.');
        storage.setItem(key, raw);
        memory = undefined;
      } catch {
        memory = raw;
      }
    },
  };
}
