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

export function createMockTransferAdapter({ store, timeoutOnce = false }: { store: RepositoryStore; timeoutOnce?: boolean }) {
  const submissions = new Map<string, { payload: TransferPayload; receipt: Receipt }>();
  let nextReference = 1;
  let shouldTimeout = timeoutOnce;

  return {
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

      authorizeSession(store, session);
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
        if (JSON.stringify(previous.payload) !== JSON.stringify(payload)) {
          throw new TransferError('conflict', 'This confirmation key belongs to different transfer details.');
        }
        return previous.receipt;
      }

      if (source.availableBalance.currency !== payload.amount.currency || !Number.isSafeInteger(source.availableBalance.minor)
        || source.availableBalance.minor < payload.amount.minor) {
        throw new TransferError('insufficient_funds', failureMessages.insufficient_funds!);
      }

      const receipt: Receipt = {
        paymentReference: `PAY-${String(nextReference).padStart(6, '0')}`,
        status: 'Pending',
        sourceAccountId: payload.sourceAccountId,
        beneficiaryId: payload.beneficiaryId,
        amount: structuredClone(payload.amount),
        reference: payload.reference,
      };
      nextReference += 1;
      source.availableBalance = {
        minor: source.availableBalance.minor - payload.amount.minor,
        currency: source.availableBalance.currency,
      };
      submissions.set(key, { payload: structuredClone(payload), receipt });

      if (shouldTimeout || outcome === 'timeout_once') {
        shouldTimeout = false;
        throw new TransferError('timeout', 'The response was delayed. Check the transfer by retrying confirmation.');
      }

      return receipt;
    },
  };
}

export function createIdempotencyKeyManager(createKey: () => string = defaultKey) {
  const keys = new Map<string, string>();

  return {
    forTransfer(customerId: string, payload: TransferPayload): string {
      const fingerprint = `${customerId}:${JSON.stringify(payload)}`;
      if (!keys.has(fingerprint)) keys.set(fingerprint, createKey());
      return keys.get(fingerprint)!;
    },
    clear(): void {
      keys.clear();
    },
  };
}

function authorizeSession(store: RepositoryStore, session: DemoSession): void {
  if (!session || !store.sessions.includes(session)) {
    throw new TransferError('access_denied', failureMessages.access_denied!);
  }
  if (session.role !== 'customer') {
    throw new TransferError('access_denied', failureMessages.access_denied!);
  }
  if (!Number.isFinite(Date.parse(session.expiresAt)) || Date.parse(session.expiresAt) <= Date.now()) {
    throw new TransferError('session_expired', failureMessages.session_expired!);
  }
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
