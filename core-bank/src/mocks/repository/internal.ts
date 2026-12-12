import type { RepositoryStore } from './index.ts';

export type RepositoryAccess = {
  getMutableStore: () => RepositoryStore;
  advanceTime: (milliseconds: number) => string;
};

const repositoryAccesses = new WeakMap<object, RepositoryAccess>();

export function registerRepositoryAccess(repository: object, access: RepositoryAccess): void {
  repositoryAccesses.set(repository, access);
}

export function getRepositoryAccess(repository: object): RepositoryAccess {
  const access = repositoryAccesses.get(repository);
  if (!access) throw new TypeError('Repository access is unavailable');
  return access;
}
