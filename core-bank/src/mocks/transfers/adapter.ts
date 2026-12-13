import { createAuthorizationContract } from '../../auth/authorization.ts';
import type { DemoSession, Money, RepositoryStore } from '../repository/index.ts';

export type TransferPayload = {
  sourceAccountId: string;
  beneficiaryId: string;
  amount: Money;
  reference: string;
};

export type TransferOutcome = 'success' | 'timeout_once' | 'insufficient_funds' | 'session_expired' | 'access_denied';

type Receipt = TransferPayload & { paymentReference: string; status: string };

export class TransferError extends Error {
  override name = 'TransferError';
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const failureMessages: Partial<Record<TransferOutcome, string>> = {
  insufficient_funds: 'There are not enough available funds for this transfer.',
  session_expired: 'Your demo session has expired. Sign in again to continue.',
  access_denied: 'This demo session cannot submit transfers.',
};

type Submission = { payload: TransferPayload; receipt: Receipt };
type TransferLedgerState = { submissions: Map<string, Submission>; nextReference: number; keys: ReturnType<typeof createIdempotencyKeyManager> };

// Submission records, the reference counter and idempotency keys belong to the store, not to an
// adapter instance, so a remounted journey replays the original submission instead of debiting again.
// A reset creates a new store object and therefore starts from an empty state.
const ledgerStates = new WeakMap<RepositoryStore, TransferLedgerState>();

function ledgerStateFor(store: RepositoryStore): TransferLedgerState {
  let state = ledgerStates.get(store);
  if (!state) {
    state = { submissions: new Map(), nextReference: 1, keys: createIdempotencyKeyManager() };
    ledgerStates.set(store, state);
  }
  return state;
}

export function getStoreIdempotencyKeys(store: RepositoryStore) {
  return ledgerStateFor(store).keys;
}

export function createMockTransferAdapter({ store, timeoutOnce = false }: { store: RepositoryStore; timeoutOnce?: boolean }) {
  const state = ledgerStateFor(store);
  const submissions = state.submissions;
  const sessionClaims = new WeakMap<DemoSession, Pick<DemoSession, 'customerId' | 'role' | 'expiresAt'>>();
  for (const session of store.sessions) {
    sessionClaims.set(session, { customerId: session.customerId, role: session.role, expiresAt: session.expiresAt });
  }
  let shouldTimeout = timeoutOnce;

  return {
    authorizeSession(session: DemoSession) {
      authorizeSession(store, session, sessionClaims);
    },
    async quote() {
      return {
        fee: { minor: 0, currency: 'EUR' as const },
        deliveryEstimate: '1 business day',
        simulated: true,
      };
    },
    async submit({ session, idempotencyKey, payload, outcome = 'success' }: {
      session: DemoSession;
      idempotencyKey: string;
      payload: TransferPayload;
      outcome?: TransferOutcome;
    }): Promise<Receipt> {
      if (!idempotencyKey) {
        throw new TransferError('invalid_request', 'Transfer details are incomplete.');
      }

      authorizeSession(store, session, sessionClaims);
      if (outcome === 'session_expired' || outcome === 'access_denied') {
        throw new TransferError(outcome, failureMessages[outcome]!);
      }
      if (outcome === 'insufficient_funds') {
        throw new TransferError(outcome, failureMessages[outcome]!);
      }

      validatePayload(payload);
      const source = store.accounts.find((account) => account.id === payload.sourceAccountId);
      const beneficiary = store.beneficiaries.find((item) => item.id === payload.beneficiaryId);
      if (!source || source.customerId !== session.customerId || !beneficiary || beneficiary.customerId !== session.customerId) {
        throw new TransferError('access_denied', failureMessages.access_denied!);
      }

      const key = `${session.customerId}:${idempotencyKey}`;
      const previous = submissions.get(key);
      if (previous) {
        if (stableSerialize(previous.payload) !== stableSerialize(payload)) {
          throw new TransferError('conflict', 'This confirmation key belongs to different transfer details.');
        }
        return structuredClone(previous.receipt);
      }

      if (source.availableBalance.currency !== payload.amount.currency || !Number.isSafeInteger(source.availableBalance.minor)
        || source.availableBalance.minor < payload.amount.minor) {
        throw new TransferError('insufficient_funds', failureMessages.insufficient_funds!);
      }

      const receipt: Receipt = {
        paymentReference: `PAY-${String(state.nextReference).padStart(6, '0')}`,
        status: 'Pending',
        sourceAccountId: payload.sourceAccountId,
        beneficiaryId: payload.beneficiaryId,
        amount: structuredClone(payload.amount),
        reference: payload.reference,
      };
      state.nextReference += 1;
      source.availableBalance = {
        minor: source.availableBalance.minor - payload.amount.minor,
        currency: source.availableBalance.currency,
      };
      submissions.set(key, { payload: structuredClone(payload), receipt: structuredClone(receipt) });

      if (shouldTimeout || outcome === 'timeout_once') {
        shouldTimeout = false;
        throw new TransferError('timeout', 'The response was delayed. Check the transfer by retrying confirmation.');
      }

      return structuredClone(receipt);
    },
  };
}

export function createIdempotencyKeyManager(createKey: () => string = defaultKey) {
  const keys = new Map<string, string>();

  return {
    forTransfer(customerId: string, payload: TransferPayload): string {
      const fingerprint = `${customerId}:${stableSerialize(payload)}`;
      if (!keys.has(fingerprint)) keys.set(fingerprint, createKey());
      return keys.get(fingerprint)!;
    },
    clear(): void {
      keys.clear();
    },
  };
}

function authorizeSession(
  store: RepositoryStore,
  session: DemoSession,
  sessionClaims: WeakMap<DemoSession, Pick<DemoSession, 'customerId' | 'role' | 'expiresAt'>>,
): void {
  if (!session || !store.sessions.includes(session)) {
    throw new TransferError('access_denied', failureMessages.access_denied!);
  }
  const claims = sessionClaims.get(session);
  if (!claims || session.customerId !== claims.customerId || session.role !== claims.role || session.expiresAt !== claims.expiresAt) {
    throw new TransferError('access_denied', failureMessages.access_denied!);
  }
  // Role is checked before expiry, then expiry, as before the shared contract was applied.
  if (session.role !== 'customer') {
    throw new TransferError('access_denied', failureMessages.access_denied!);
  }
  const now = new Date();
  if (!Number.isFinite(Date.parse(session.expiresAt)) || Date.parse(session.expiresAt) <= now.getTime()) {
    throw new TransferError('session_expired', failureMessages.session_expired!);
  }
  // Final check against the central contract so the adapter cannot drift from it.
  if (createAuthorizationContract(() => session, () => now).requireCustomer().status !== 200) {
    throw new TransferError('access_denied', failureMessages.access_denied!);
  }
}

function stableSerialize(value: unknown): string {
  return JSON.stringify(sortObjectKeys(value));
}

function sortObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortObjectKeys);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, sortObjectKeys((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

function validatePayload(payload: TransferPayload): void {
  if (!payload?.sourceAccountId || !payload.beneficiaryId || !Number.isSafeInteger(payload.amount?.minor)
    || payload.amount.minor <= 0 || payload.amount.currency !== 'EUR') {
    throw new TransferError('invalid_request', 'Enter a valid EUR amount and transfer details.');
  }
}

function defaultKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `demo-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
