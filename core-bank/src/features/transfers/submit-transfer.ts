import type {
  DemoSession,
  Money,
  RepositoryStore,
  Transfer,
  TransferSnapshot,
  TransferSubmissionPayload,
} from '../../mocks/repository/index.ts';
import type {
  MockTransferRail,
  TransferRailSubmission,
} from '../../mocks/rail/transfer-rail.ts';

export type TransferRequest = {
  session: DemoSession;
  idempotencyKey: string;
  sourceAccountId: string;
  beneficiaryId: string;
  amount: Money;
};

export type TransferSubmissionResult = Readonly<{
  transfer: TransferSnapshot;
  reused: boolean;
}>;

export type TransferSubmissionErrorCode =
  | 'unauthorized'
  | 'invalid_request'
  | 'not_found'
  | 'conflict'
  | 'insufficient_funds';

export class TransferSubmissionError extends Error {
  readonly code: TransferSubmissionErrorCode;

  constructor(code: TransferSubmissionErrorCode, message: string) {
    super(message);
    this.name = 'TransferSubmissionError';
    this.code = code;
  }
}

type TransferSubmissionOptions = {
  now?: () => Date;
};

const pendingOperations = new WeakMap<
  RepositoryStore,
  Map<string, Promise<TransferSubmissionResult>>
>();

const clearingAccountId = 'acct-clearing-eur';

export async function submitTransfer(
  store: RepositoryStore,
  rail: MockTransferRail,
  request: TransferRequest,
  options: TransferSubmissionOptions = {},
): Promise<TransferSubmissionResult> {
  const now = options.now ?? (() => new Date());
  const timestamp = now().toISOString();
  const session = request?.session;

  if (
    !session ||
    typeof session.customerId !== 'string' ||
    session.role !== 'customer' ||
    typeof session.expiresAt !== 'string' ||
    !Number.isFinite(Date.parse(session.expiresAt)) ||
    Date.parse(session.expiresAt) <= Date.parse(timestamp) ||
    !Object.isFrozen(session) ||
    !store.sessions.includes(session)
  ) {
    throw new TransferSubmissionError('unauthorized', 'A valid customer session is required.');
  }

  if (
    !request ||
    typeof request.idempotencyKey !== 'string' ||
    request.idempotencyKey.trim().length === 0 ||
    request.idempotencyKey.length > 200 ||
    !request.amount ||
    !Number.isSafeInteger(request.amount.minor) ||
    request.amount.minor <= 0 ||
    request.amount.currency !== 'EUR'
  ) {
    throw new TransferSubmissionError('invalid_request', 'Enter a valid idempotency key and EUR amount.');
  }

  const account = store.accounts.find(
    ({ id, customerId }) => id === request.sourceAccountId && customerId === session.customerId,
  );
  const beneficiary = store.beneficiaries.find(
    ({ id, customerId }) => id === request.beneficiaryId && customerId === session.customerId,
  );

  if (!account || !beneficiary) {
    throw new TransferSubmissionError('not_found', 'The source account or beneficiary is unavailable.');
  }

  const key = JSON.stringify([session.customerId, request.idempotencyKey]);
  const idempotencyRecord = store.transferIdempotencyRecords.find(
    ({ customerId, key: storedKey }) =>
      customerId === session.customerId && storedKey === request.idempotencyKey,
  );
  if (idempotencyRecord) {
    if (!samePayload(idempotencyRecord.payload, request)) {
      throw new TransferSubmissionError('conflict', 'This idempotency key was used for a different transfer.');
    }
    const inFlight = pendingOperations.get(store)?.get(key);
    if (inFlight) {
      const shared = await inFlight;
      return createSubmissionResult(shared.transfer, shared.reused);
    }
    if (!idempotencyRecord.result) {
      throw new Error('Transfer idempotency record has no completed result.');
    }
    return createSubmissionResult(idempotencyRecord.result, true);
  }

  if (
    account.currentBalance.currency !== 'EUR' ||
    account.availableBalance.currency !== 'EUR' ||
    !Number.isSafeInteger(account.currentBalance.minor) ||
    !Number.isSafeInteger(account.availableBalance.minor) ||
    account.currentBalance.minor < 0 ||
    account.availableBalance.minor < 0 ||
    account.availableBalance.minor > account.currentBalance.minor ||
    account.availableBalance.minor < request.amount.minor ||
    account.currentBalance.minor < request.amount.minor
  ) {
    throw new TransferSubmissionError('insufficient_funds', 'The source account has insufficient available funds.');
  }

  const transferNumber = store.transfers.length + 1;
  const id = `transfer-${String(transferNumber).padStart(6, '0')}`;
  const reference = `REF-${String(transferNumber).padStart(6, '0')}`;
  const transfer: Transfer = {
    id,
    customerId: session.customerId,
    idempotencyKey: request.idempotencyKey,
    sourceAccountId: account.id,
    beneficiaryId: beneficiary.id,
    amount: { minor: request.amount.minor, currency: 'EUR' },
    status: 'pending',
    reference,
    createdAt: timestamp,
    statusHistory: [{ status: 'pending', createdAt: timestamp, detail: 'Transfer reserved for rail submission.' }],
  };

  account.availableBalance = {
    minor: account.availableBalance.minor - request.amount.minor,
    currency: 'EUR',
  };
  store.transfers.push(createTransferSnapshot(transfer));
  const payload = Object.freeze({
    sourceAccountId: request.sourceAccountId,
    beneficiaryId: request.beneficiaryId,
    amount: Object.freeze({ minor: request.amount.minor, currency: 'EUR' as const }),
  });
  store.transferIdempotencyRecords.push(Object.freeze({
    customerId: session.customerId,
    key: request.idempotencyKey,
    transferId: id,
    payload,
  }));

  const submission: TransferRailSubmission = {
    reference,
    sourceAccountId: account.id,
    beneficiaryId: beneficiary.id,
    amountMinor: request.amount.minor,
  };
  const operation = Promise.resolve().then(async () => {
    let result;
    try {
      result = await rail.submit(submission);
    } catch (error: unknown) {
      releaseReservation(
        account,
        transfer,
        now().toISOString(),
        error instanceof Error ? error.message : 'The simulated rail failed unexpectedly.',
      );
      return createSubmissionResult(persistTransferResult(store, transfer), false);
    }

    if (result.outcome === 'success') {
      postTransfer(store, account.id, transfer, now().toISOString());
    } else if (result.outcome === 'failure') {
      releaseReservation(account, transfer, now().toISOString(), result.reason);
    } else {
      transfer.statusHistory.push({
        status: 'pending',
        createdAt: now().toISOString(),
        detail: 'The simulated rail timed out; the reserved transfer remains pending.',
      });
    }
    return createSubmissionResult(persistTransferResult(store, transfer), false);
  });

  let operations = pendingOperations.get(store);
  if (!operations) {
    operations = new Map();
    pendingOperations.set(store, operations);
  }
  operations.set(key, operation);
  const removeOperation = () => {
    if (operations?.get(key) === operation) {
      operations.delete(key);
    }
  };
  void operation.then(removeOperation, removeOperation);

  const first = await operation;
  return createSubmissionResult(first.transfer, first.reused);
}

function samePayload(payload: TransferSubmissionPayload, request: TransferRequest): boolean {
  return (
    payload.sourceAccountId === request.sourceAccountId &&
    payload.beneficiaryId === request.beneficiaryId &&
    payload.amount.minor === request.amount.minor &&
    payload.amount.currency === request.amount.currency
  );
}

function createSubmissionResult(
  transfer: TransferSnapshot,
  reused: boolean,
): TransferSubmissionResult {
  return Object.freeze({ transfer, reused });
}

function createTransferSnapshot(transfer: Transfer): TransferSnapshot {
  return Object.freeze({
    ...transfer,
    amount: Object.freeze({ ...transfer.amount }),
    statusHistory: Object.freeze(
      transfer.statusHistory.map((transition) => Object.freeze({ ...transition })),
    ),
  });
}

function persistTransferResult(store: RepositoryStore, transfer: Transfer): TransferSnapshot {
  const snapshot = createTransferSnapshot(transfer);
  const transferIndex = store.transfers.findIndex(({ id }) => id === transfer.id);
  const idempotencyIndex = store.transferIdempotencyRecords.findIndex(
    ({ transferId }) => transferId === transfer.id,
  );
  const idempotencyRecord = store.transferIdempotencyRecords[idempotencyIndex];
  if (transferIndex < 0 || idempotencyIndex < 0 || !idempotencyRecord) {
    throw new Error('Transfer result cannot be persisted in the repository.');
  }

  store.transfers[transferIndex] = snapshot;
  store.transferIdempotencyRecords[idempotencyIndex] = Object.freeze({
    ...idempotencyRecord,
    result: snapshot,
  });
  return snapshot;
}

function postTransfer(
  store: RepositoryStore,
  accountId: string,
  transfer: Transfer,
  timestamp: string,
): void {
  const account = store.accounts.find(({ id }) => id === accountId);
  if (!account) {
    throw new Error('Reserved transfer account is missing from the repository.');
  }

  account.currentBalance = {
    minor: account.currentBalance.minor - transfer.amount.minor,
    currency: 'EUR',
  };
  const postingGroupId = `posting-${transfer.id}`;
  store.ledgerEntries.push(
    {
      id: `ledger-${transfer.id}`,
      postingGroupId,
      accountId,
      amount: { minor: -transfer.amount.minor, currency: 'EUR' },
      status: 'posted',
      description: `Transfer to ${transfer.beneficiaryId}`,
      createdAt: timestamp,
    },
    {
      id: `ledger-clearing-${transfer.id}`,
      postingGroupId,
      accountId: clearingAccountId,
      amount: { minor: transfer.amount.minor, currency: 'EUR' },
      status: 'posted',
      description: 'Transfer clearing',
      createdAt: timestamp,
    },
  );
  transfer.status = 'posted';
  transfer.statusHistory.push({ status: 'posted', createdAt: timestamp, detail: 'Transfer posted by the simulated rail.' });
}

function releaseReservation(
  account: RepositoryStore['accounts'][number],
  transfer: Transfer,
  timestamp: string,
  detail: string,
): void {
  account.availableBalance = {
    minor: account.availableBalance.minor + transfer.amount.minor,
    currency: 'EUR',
  };
  transfer.status = 'failed';
  transfer.statusHistory.push({ status: 'failed', createdAt: timestamp, detail });
}
