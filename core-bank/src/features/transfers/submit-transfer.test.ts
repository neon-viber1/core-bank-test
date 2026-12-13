import assert from 'node:assert/strict';
import { it as test } from 'vitest';
import {
  createRepository,
  getRepository,
  getStore,
  resetStore,
  type DemoSession,
} from '../../mocks/repository/index.ts';
import {
  createMockTransferRail,
  type MockTransferRail,
  type TransferRailResult,
} from '../../mocks/rail/transfer-rail.ts';
import {
  submitTransfer,
  TransferSubmissionError,
  type TransferRequest,
} from './submit-transfer.ts';

const fixedNow = () => new Date('2026-01-15T10:05:00.000Z');

const demoCodes: Record<string, string> = {
  'customer-ray-01': '246810',
  'customer-mara-02': '135790',
};

function createSession(
  repository: { authenticate: (customerId: string, code: string) => DemoSession },
  customerId = 'customer-ray-01',
): DemoSession {
  return repository.authenticate(customerId, demoCodes[customerId]!);
}

function createRequest(session: DemoSession, overrides: Partial<TransferRequest> = {}): TransferRequest {
  return {
    session,
    idempotencyKey: 'transfer-once-001',
    sourceAccountId: session.customerId === 'customer-ray-01' ? 'acct-checking-01' : 'acct-checking-02',
    beneficiaryId: session.customerId === 'customer-ray-01' ? 'beneficiary-ray-01' : 'beneficiary-mara-01',
    amount: { minor: 2_500, currency: 'EUR' },
    ...overrides,
  };
}

function expectTransferError(
  promise: Promise<unknown>,
  code: TransferSubmissionError['code'],
): Promise<void> {
  return assert.rejects(promise, (error: unknown) => {
    if (!(error instanceof TransferSubmissionError)) {
      return false;
    }
    assert.equal(error.code, code);
    return true;
  });
}

test('posts a €25.00 transfer once and reuses its reference for sequential retries', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const session = createSession(repository);
  const rail = createMockTransferRail('success');
  const request = createRequest(session);
  const initialAvailable = store.accounts[0]!.availableBalance.minor;
  const initialCurrent = store.accounts[0]!.currentBalance.minor;

  const first = await submitTransfer(store, rail, request, { now: fixedNow });
  const retry = await submitTransfer(store, rail, request, { now: fixedNow });

  assert.equal(first.transfer.status, 'posted');
  assert.equal(first.transfer.amount.minor, 2_500);
  assert.equal(first.transfer.amount.currency, 'EUR');
  assert.equal(retry.transfer.reference, first.transfer.reference);
  assert.strictEqual(retry.transfer, first.transfer);
  assert.equal(retry.reused, true);
  assert.equal(rail.getSubmissionCount(), 1);
  assert.equal(store.accounts[0]!.availableBalance.minor, initialAvailable - 2_500);
  assert.equal(store.accounts[0]!.currentBalance.minor, initialCurrent - 2_500);

  const postings = store.ledgerEntries.filter(({ description }) => description.includes(first.transfer.reference));
  assert.equal(postings.length, 2);
  assert.equal(postings.reduce((total, entry) => total + entry.amount.minor, 0), 0);
  assert.equal(postings.every(({ status }) => status === 'posted'), true);
  assert.deepEqual(first.transfer.statusHistory.map(({ status }) => status), ['pending', 'posted']);
});

test('coalesces concurrent identical submissions for every rail outcome', async () => {
  for (const outcome of ['success', 'failure', 'timeout'] as const) {
    const repository = createRepository();
    const store = repository.getStore();
    const session = createSession(repository);
    let finishRail!: (result: TransferRailResult) => void;
    let submissionCount = 0;
    const rail: MockTransferRail = {
      submit: () => {
        submissionCount += 1;
        return new Promise((resolve) => {
          finishRail = resolve;
        });
      },
      getSubmissionCount: () => submissionCount,
    };
    const request = createRequest(session);

    const firstPending = submitTransfer(store, rail, request, { now: fixedNow });
    const secondPending = submitTransfer(store, rail, request, { now: fixedNow });
    const mutationCheck = firstPending.then((result) => {
      assert.throws(
        () => Object.assign(result, { transfer: { id: 'fabricated-transfer' } }),
        TypeError,
      );
    });
    const secondObserved = secondPending.then((result) => result);
    await Promise.resolve();
    finishRail(
      outcome === 'failure'
        ? { outcome, reason: 'Test failure' }
        : { outcome },
    );
    const [first, second] = await Promise.all([firstPending, secondObserved, mutationCheck]);

    assert.equal(submissionCount, 1);
    assert.notStrictEqual(second, first);
    assert.deepStrictEqual(second, first);
    assert.strictEqual(second.transfer, first.transfer);
    assert.equal(
      first.transfer.status,
      outcome === 'success' ? 'posted' : outcome === 'timeout' ? 'pending' : 'failed',
    );
    assert.equal(
      store.ledgerEntries.filter(({ description }) => description.includes(first.transfer.reference)).length,
      outcome === 'success' ? 2 : 0,
    );
    assert.equal(
      store.accounts[0]!.availableBalance.minor,
      outcome === 'timeout' ? 247_500 : 250_000 - (outcome === 'success' ? 2_500 : 0),
    );
  }
});

test('rejects a conflicting payload while the original submission is in flight', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const session = createSession(repository);
  let finishRail!: (result: TransferRailResult) => void;
  let submissionCount = 0;
  const rail: MockTransferRail = {
    submit: () => {
      submissionCount += 1;
      return new Promise((resolve) => {
        finishRail = resolve;
      });
    },
    getSubmissionCount: () => submissionCount,
  };
  const original = submitTransfer(store, rail, createRequest(session), { now: fixedNow });
  await Promise.resolve();

  await expectTransferError(
    submitTransfer(
      store,
      rail,
      createRequest(session, { amount: { minor: 2_501, currency: 'EUR' } }),
      { now: fixedNow },
    ),
    'conflict',
  );
  assert.equal(submissionCount, 1);
  assert.equal(store.transfers.length, 1);
  assert.equal(store.accounts[0]!.availableBalance.minor, 247_500);
  assert.equal(store.accounts[0]!.currentBalance.minor, 250_000);

  finishRail({ outcome: 'success' });
  const result = await original;

  assert.equal(result.transfer.amount.minor, 2_500);
  assert.equal(result.transfer.status, 'posted');
  assert.equal(submissionCount, 1);
  assert.equal(store.accounts[0]!.availableBalance.minor, 247_500);
  assert.equal(store.accounts[0]!.currentBalance.minor, 247_500);
  assert.equal(store.ledgerEntries.filter(({ description }) => description.includes(result.transfer.reference)).length, 2);
});

test('completes the key as failed when the reservation is released while the rail call is in flight', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const session = createSession(repository);
  let finishRail!: (result: TransferRailResult) => void;
  let submissionCount = 0;
  const rail: MockTransferRail = {
    submit: () => {
      submissionCount += 1;
      return new Promise((resolve) => {
        finishRail = resolve;
      });
    },
    getSubmissionCount: () => submissionCount,
  };
  const request = createRequest(session);
  const original = submitTransfer(store, rail, request, { now: fixedNow });
  await Promise.resolve();

  repository.release(repository.getReservations()[0]!.id);
  finishRail({ outcome: 'success' });
  const result = await original;
  const retry = await submitTransfer(store, rail, request, { now: fixedNow });

  assert.equal(result.transfer.status, 'failed');
  assert.equal(retry.reused, true);
  assert.equal(retry.transfer.reference, result.transfer.reference);
  assert.equal(submissionCount, 1);
  assert.equal(store.accounts[0]!.currentBalance.minor, 250_000);
  assert.equal(store.accounts[0]!.availableBalance.minor, 250_000);
});

test('stores rail failure as a reusable result and releases the full reservation', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const session = createSession(repository);
  const rail = createMockTransferRail('failure');
  const before = { ...store.accounts[0]!.currentBalance };

  const result = await submitTransfer(store, rail, createRequest(session), { now: fixedNow });
  const retry = await submitTransfer(store, rail, createRequest(session), { now: fixedNow });

  assert.equal(result.transfer.status, 'failed');
  assert.equal(retry.transfer.reference, result.transfer.reference);
  assert.equal(retry.reused, true);
  assert.equal(rail.getSubmissionCount(), 1);
  assert.deepEqual(store.accounts[0]!.currentBalance, before);
  assert.deepEqual(store.accounts[0]!.availableBalance, before);
  assert.equal(store.ledgerEntries.length, 6);
});

test('keeps timed-out transfer pending with a reservation and never resubmits it', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const session = createSession(repository);
  const rail = createMockTransferRail('timeout');

  const result = await submitTransfer(store, rail, createRequest(session), { now: fixedNow });

  assert.throws(() => Object.assign(result.transfer, { status: 'posted' }), TypeError);
  assert.throws(() => Object.assign(result.transfer.amount, { minor: 2_501 }), TypeError);
  assert.throws(
    () => Object.assign(result.transfer.statusHistory[0]!, { detail: 'Changed result' }),
    TypeError,
  );
  await expectTransferError(
    submitTransfer(
      store,
      rail,
      createRequest(session, { amount: { minor: 2_501, currency: 'EUR' } }),
      { now: fixedNow },
    ),
    'conflict',
  );
  const retry = await submitTransfer(store, rail, createRequest(session), { now: fixedNow });

  assert.equal(result.transfer.status, 'pending');
  assert.strictEqual(retry.transfer, result.transfer);
  assert.equal(retry.transfer.reference, result.transfer.reference);
  assert.equal(retry.transfer.status, 'pending');
  assert.equal(retry.reused, true);
  assert.equal(rail.getSubmissionCount(), 1);
  assert.equal(store.accounts[0]!.currentBalance.minor, 250_000);
  assert.equal(store.accounts[0]!.availableBalance.minor, 247_500);
  assert.equal(result.transfer.statusHistory.at(-1)?.detail.includes('timed out'), true);
});

test('rejects changed business payload for an existing customer key without effects', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const session = createSession(repository);
  store.beneficiaries.push({
    id: 'beneficiary-ray-02',
    customerId: session.customerId,
    name: 'Ivo Neri',
    maskedAccountNumber: '•••• 9901',
  });
  const rail = createMockTransferRail('success');
  const original = createRequest(session);
  await submitTransfer(store, rail, original, { now: fixedNow });
  const transferCount = store.transfers.length;
  const balance = store.accounts[0]!.availableBalance.minor;

  await expectTransferError(
    submitTransfer(store, rail, createRequest(session, { amount: { minor: 2_501, currency: 'EUR' } }), { now: fixedNow }),
    'conflict',
  );
  await expectTransferError(
    submitTransfer(store, rail, createRequest(session, { sourceAccountId: 'acct-savings-01' }), { now: fixedNow }),
    'conflict',
  );
  await expectTransferError(
    submitTransfer(store, rail, createRequest(session, { beneficiaryId: 'beneficiary-ray-02' }), { now: fixedNow }),
    'conflict',
  );

  assert.equal(store.transfers.length, transferCount);
  assert.equal(store.accounts[0]!.availableBalance.minor, balance);
  assert.equal(rail.getSubmissionCount(), 1);
});

test('scopes the same idempotency key independently to each authorized customer', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const raySession = createSession(repository);
  const maraSession = createSession(repository, 'customer-mara-02');
  const rail = createMockTransferRail('success');

  const ray = await submitTransfer(store, rail, createRequest(raySession), { now: fixedNow });
  const mara = await submitTransfer(store, rail, createRequest(maraSession), { now: fixedNow });

  assert.notEqual(mara.transfer.id, ray.transfer.id);
  assert.notEqual(mara.transfer.reference, ray.transfer.reference);
  assert.equal(mara.transfer.customerId, maraSession.customerId);
  assert.equal(mara.reused, false);
  assert.equal(rail.getSubmissionCount(), 2);
  assert.equal(store.transferIdempotencyRecords.length, 2);
});

test('requires a current stored customer session on every submission', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const expired = createSession(repository);
  repository.advanceTime(31 * 60 * 1000);
  const rail = createMockTransferRail('success');

  await expectTransferError(
    submitTransfer(store, rail, createRequest(expired), { now: fixedNow }),
    'unauthorized',
  );
  const session = createSession(repository);
  const copy = { ...session };
  await expectTransferError(
    submitTransfer(store, rail, createRequest(copy), { now: fixedNow }),
    'unauthorized',
  );
  const mutableStoredSession: DemoSession = {
    customerId: 'customer-ray-01',
    role: 'customer',
    expiresAt: '2026-01-15T11:00:00.000Z',
  };
  store.sessions.push(mutableStoredSession);
  await expectTransferError(
    submitTransfer(store, rail, createRequest(mutableStoredSession), { now: fixedNow }),
    'unauthorized',
  );
  assert.equal(rail.getSubmissionCount(), 0);
  assert.equal(store.transfers.length, 0);
});

test('rechecks session validity before returning an idempotent retry result', async () => {
  const repository = createRepository();
  const session = createSession(repository);
  const rail = createMockTransferRail('success');
  const request = createRequest(session);
  await submitTransfer(repository.getStore(), rail, request, { now: fixedNow });

  await expectTransferError(
    submitTransfer(repository.getStore(), rail, request, {
      now: () => new Date('2026-01-15T11:00:00.000Z'),
    }),
    'unauthorized',
  );
  assert.equal(rail.getSubmissionCount(), 1);
});

test('registered session claims cannot be changed by callers', async () => {
  const repository = createRepository();
  const session = createSession(repository);
  const rail = createMockTransferRail('success');
  const store = repository.getStore();

  assert.throws(
    () => Object.assign(session, { customerId: 'customer-mara-02' }),
    TypeError,
  );
  assert.throws(
    () => Object.assign(session, { expiresAt: '2099-12-11T13:00:00.000Z' }),
    TypeError,
  );
  const result = await submitTransfer(store, rail, createRequest(session), { now: fixedNow });

  assert.equal(result.transfer.customerId, 'customer-ray-01');
  assert.equal(store.accounts[0]!.availableBalance.minor, 247_500);
  assert.equal(store.accounts[2]!.availableBalance.minor, 175_500);
});

test('checks account and beneficiary ownership before reserving funds', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const session = createSession(repository);
  const rail = createMockTransferRail();

  await expectTransferError(
    submitTransfer(store, rail, createRequest(session, { sourceAccountId: 'acct-checking-02' }), { now: fixedNow }),
    'not_found',
  );
  await expectTransferError(
    submitTransfer(store, rail, createRequest(session, { beneficiaryId: 'beneficiary-mara-01' }), { now: fixedNow }),
    'not_found',
  );

  await submitTransfer(store, rail, createRequest(session), { now: fixedNow });
  await expectTransferError(
    submitTransfer(
      store,
      rail,
      createRequest(session, { sourceAccountId: 'acct-checking-02' }),
      { now: fixedNow },
    ),
    'not_found',
  );
  await expectTransferError(
    submitTransfer(
      store,
      rail,
      createRequest(session, { beneficiaryId: 'beneficiary-mara-01' }),
      { now: fixedNow },
    ),
    'not_found',
  );
  assert.equal(store.transfers.length, 1);
  assert.equal(rail.getSubmissionCount(), 1);
});

test('rejects invalid EUR amounts and keys without recording or submitting', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const session = createSession(repository);
  const rail = createMockTransferRail();
  const invalidAmounts = [
    { minor: 0, currency: 'EUR' },
    { minor: -1, currency: 'EUR' },
    { minor: 1.5, currency: 'EUR' },
    { minor: Number.MAX_SAFE_INTEGER + 1, currency: 'EUR' },
    { minor: 100, currency: 'USD' },
  ] as TransferRequest['amount'][];

  for (const amount of invalidAmounts) {
    await expectTransferError(
      submitTransfer(store, rail, createRequest(session, { amount }), { now: fixedNow }),
      'invalid_request',
    );
  }
  await expectTransferError(
    submitTransfer(store, rail, createRequest(session, { idempotencyKey: '  ' }), { now: fixedNow }),
    'invalid_request',
  );
  assert.equal(store.transfers.length, 0);
  assert.equal(rail.getSubmissionCount(), 0);
});

test('rejects insufficient available funds without overdraft or idempotency claim', async () => {
  const repository = createRepository();
  const store = repository.getStore();
  const session = createSession(repository);
  const rail = createMockTransferRail();
  const available = store.accounts[0]!.availableBalance.minor;

  await expectTransferError(
    submitTransfer(
      store,
      rail,
      createRequest(session, { amount: { minor: available + 1, currency: 'EUR' } }),
      { now: fixedNow },
    ),
    'insufficient_funds',
  );

  assert.equal(store.accounts[0]!.availableBalance.minor, available);
  assert.equal(store.transfers.length, 0);
  assert.equal(store.transferIdempotencyRecords.length, 0);
  assert.equal(rail.getSubmissionCount(), 0);
});

test('rejects amounts above the funded balance without claiming a key', async () => {
  const repository = createRepository({ openingBalances: { 'acct-checking-01': 1_000 } });
  const store = repository.getStore();
  const session = createSession(repository);
  const rail = createMockTransferRail();

  await expectTransferError(
    submitTransfer(
      store,
      rail,
      createRequest(session, { amount: { minor: 1_500, currency: 'EUR' } }),
      { now: fixedNow },
    ),
    'insufficient_funds',
  );

  assert.equal(store.accounts[0]!.currentBalance.minor, 1_000);
  assert.equal(store.accounts[0]!.availableBalance.minor, 1_000);
  assert.equal(store.transfers.length, 0);
  assert.equal(rail.getSubmissionCount(), 0);
});

test('reset clears transfers and idempotency records and restores available funds', async () => {
  const repository = createRepository();
  const session = createSession(repository);
  const rail = createMockTransferRail('timeout');
  await submitTransfer(repository.getStore(), rail, createRequest(session), { now: fixedNow });

  const reset = repository.reset();
  const freshSession = createSession(repository);
  const freshRail = createMockTransferRail('success');
  const afterReset = await submitTransfer(reset, freshRail, createRequest(freshSession), { now: fixedNow });

  assert.equal(reset.transfers.length, 1);
  assert.equal(reset.transferIdempotencyRecords.length, 1);
  assert.equal(afterReset.transfer.status, 'posted');
  assert.equal(afterReset.transfer.reference, 'REF-000001');
  assert.equal(reset.accounts[0]!.availableBalance.minor, 247_500);
  assert.equal(rail.getSubmissionCount(), 1);
  assert.equal(freshRail.getSubmissionCount(), 1);
});

test('the default reset path also clears transfer idempotency and reservations', async () => {
  resetStore();
  const store = getStore();
  const session = createSession(getRepository());
  const rail = createMockTransferRail('timeout');

  await submitTransfer(store, rail, createRequest(session), { now: fixedNow });
  assert.equal(getStore().transfers.length, 1);

  const reset = resetStore();
  assert.equal(reset.transfers.length, 0);
  assert.equal(reset.transferIdempotencyRecords.length, 0);
  assert.equal(reset.sessions.length, 0);
  assert.equal(reset.accounts[0]!.currentBalance.minor, 250_000);
  assert.equal(reset.accounts[0]!.availableBalance.minor, 250_000);
});
