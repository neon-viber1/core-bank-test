import type {
  LedgerPosting,
  PaymentLedgerRecord,
  PostingLeg,
  RepositoryStore,
} from './index.ts';

export type RepositoryAccess = {
  getMutableStore: () => RepositoryStore;
  advanceTime: (milliseconds: number) => string;
  paymentLedger: Map<string, PaymentLedgerRecord>;
  postWithClearing: (
    legs: PostingLeg[],
    options?: { description?: string; consumeReservationId?: string },
  ) => LedgerPosting;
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
