import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createFreshStore, type DemoSession } from '../../mocks/repository/index.ts';
import { createIdempotencyKeyManager, createMockTransferAdapter, getStoreIdempotencyKeys, type TransferPayload } from '../../mocks/transfers/adapter.ts';
import { createTransferPayload, formatEuro, parseEuroAmount, validateTransfer, type TransferValues } from './transfer.ts';

const completeValues: TransferValues = {
  sourceAccountId: 'acct-checking-01',
  beneficiaryId: 'beneficiary-ray-01',
  amount: '25.00',
  reference: 'Rent',
};

// Named sub-steps run sequentially inside one Vitest test.
async function step(_name: string, run: () => unknown): Promise<void> {
  await run();
}

function createSession(customerId = 'customer-ray-01', role: DemoSession['role'] = 'customer', expiresAt = new Date(Date.now() + 60_000).toISOString()) {
  const store = createFreshStore();
  const session: DemoSession = { customerId, role, expiresAt };
  store.sessions.push(session);
  return { store, session };
}

test('converts EUR text to safe integer minor units and formats large values without losing cents', () => {
  assert.deepEqual(parseEuroAmount('25.00'), { minor: 2500, currency: 'EUR' });
  assert.deepEqual(parseEuroAmount('25,5'), { minor: 2550, currency: 'EUR' });
  assert.deepEqual(parseEuroAmount('0.01'), { minor: 1, currency: 'EUR' });
  assert.equal(parseEuroAmount('0'), null);
  assert.equal(parseEuroAmount('-1'), null);
  assert.equal(parseEuroAmount('1.001'), null);
  assert.equal(parseEuroAmount('1e3'), null);
  assert.equal(parseEuroAmount('90071992547409.92'), null);
  assert.deepEqual(parseEuroAmount('90071992547409.91'), { minor: Number.MAX_SAFE_INTEGER, currency: 'EUR' });
  assert.deepEqual(parseEuroAmount(`${'0'.repeat(100)}25.00`), { minor: 2500, currency: 'EUR' });
  assert.equal(parseEuroAmount('not money'), null);
  assert.equal(formatEuro({ minor: 2500, currency: 'EUR' }), '€25.00');
  assert.equal(formatEuro({ minor: 9007199254740987, currency: 'EUR' }), '€90,071,992,547,409.87');
  assert.equal(formatEuro({ minor: 9007199254740988, currency: 'EUR' }), '€90,071,992,547,409.88');
});

test('requires source, beneficiary and valid amount, while keeping the original values available for correction', () => {
  const invalid = { sourceAccountId: '', beneficiaryId: '', amount: '0.001', reference: 'Rent' };
  assert.deepEqual(Object.keys(validateTransfer(invalid)), ['sourceAccountId', 'beneficiaryId', 'amount']);
  assert.deepEqual(invalid, { sourceAccountId: '', beneficiaryId: '', amount: '0.001', reference: 'Rent' });
  const corrected = { ...invalid, sourceAccountId: completeValues.sourceAccountId, beneficiaryId: completeValues.beneficiaryId, amount: '25.00' };
  assert.deepEqual(validateTransfer(corrected), {});
});

test('builds the reviewed transfer payload and preserves values for back navigation', () => {
  const payload = createTransferPayload(completeValues);
  assert.deepEqual(payload, {
    sourceAccountId: 'acct-checking-01',
    beneficiaryId: 'beneficiary-ray-01',
    amount: { minor: 2500, currency: 'EUR' },
    reference: 'Rent',
  });
  assert.deepEqual(completeValues, { ...completeValues });
  assert.equal(validateTransfer(completeValues).reference, undefined);
  assert.equal(validateTransfer({ ...completeValues, reference: 'x'.repeat(71) }).reference, 'Keep the reference to 70 characters or fewer.');
});

test('provides an explicit simulated quote', async () => {
  const { store } = createSession();
  const adapter = createMockTransferAdapter({ store });
  assert.deepEqual(await adapter.quote(), {
    fee: { minor: 0, currency: 'EUR' },
    deliveryEstimate: '1 business day',
    simulated: true,
  });
});

test('an ambiguous timeout retries with the same key and payload and reserves available funds once', async () => {
  const { store, session } = createSession();
  const adapter = createMockTransferAdapter({ store, timeoutOnce: true });
  const payload = createTransferPayload(completeValues);
  const key = 'stable-key';
  const account = store.accounts.find((item) => item.id === payload.sourceAccountId)!;
  await assert.rejects(adapter.submit({ session, idempotencyKey: key, payload }), { code: 'timeout' });
  assert.equal(account.availableBalance.minor, 247_500);
  assert.equal(account.currentBalance.minor, 250_000);
  const receipt = await adapter.submit({ session, idempotencyKey: key, payload });
  assert.equal(receipt.paymentReference, 'PAY-000001');
  assert.equal(receipt.status, 'Pending');
  assert.deepEqual(await adapter.submit({ session, idempotencyKey: key, payload }), receipt);
  assert.equal(account.availableBalance.minor, 247_500);
});

test('a new journey with identical details gets a fresh idempotency key and transfer reference', async () => {
  let nextKey = 0;
  const keys = createIdempotencyKeyManager(() => `key-${++nextKey}`);
  const { store, session } = createSession();
  const adapter = createMockTransferAdapter({ store });
  const payload: TransferPayload = createTransferPayload(completeValues);
  const firstKey = keys.forTransfer(session.customerId, payload);
  assert.equal(keys.forTransfer(session.customerId, payload), firstKey);
  const first = await adapter.submit({ session, idempotencyKey: firstKey, payload });
  keys.clear();
  const secondKey = keys.forTransfer(session.customerId, payload);
  assert.notEqual(secondKey, firstKey);
  const second = await adapter.submit({ session, idempotencyKey: secondKey, payload });
  assert.equal(first.paymentReference, 'PAY-000001');
  assert.equal(second.paymentReference, 'PAY-000002');
  assert.equal(store.accounts.find((item) => item.id === payload.sourceAccountId)!.availableBalance.minor, 245_000);
});

test('same-key duplicate confirmation returns the original reference without reserving funds twice', async () => {
  const { store, session } = createSession();
  const adapter = createMockTransferAdapter({ store });
  const payload = createTransferPayload(completeValues);
  const request = { session, idempotencyKey: 'repeat-key', payload };
  const first = await adapter.submit(request);
  first.paymentReference = 'CALLER-EDITED';
  first.status = 'Changed';
  first.amount.minor = 999_999;
  const duplicate = await adapter.submit(request);
  assert.notStrictEqual(duplicate, first);
  assert.equal(duplicate.paymentReference, 'PAY-000001');
  assert.equal(duplicate.status, 'Pending');
  assert.equal(duplicate.amount.minor, 2500);
  assert.equal(store.accounts.find((item) => item.id === payload.sourceAccountId)!.availableBalance.minor, 247_500);
});

test('canonical payload ordering preserves the key and replays the original receipt', async () => {
  let nextKey = 0;
  const keys = createIdempotencyKeyManager(() => `key-${++nextKey}`);
  const original: TransferPayload = createTransferPayload(completeValues);
  const reordered = {
    reference: original.reference,
    amount: { currency: 'EUR' as const, minor: 2500 },
    beneficiaryId: original.beneficiaryId,
    sourceAccountId: original.sourceAccountId,
  };
  assert.equal(keys.forTransfer('customer-ray-01', original), 'key-1');
  assert.equal(keys.forTransfer('customer-ray-01', reordered), 'key-1');

  const { store, session } = createSession();
  const adapter = createMockTransferAdapter({ store });
  await adapter.submit({ session, idempotencyKey: 'shared', payload: original });
  assert.equal((await adapter.submit({ session, idempotencyKey: 'shared', payload: reordered })).paymentReference, 'PAY-000001');
});

test('changed transfer details cannot reuse a prior confirmation key', async () => {
  const original: TransferPayload = createTransferPayload(completeValues);
  const changed = createTransferPayload({ ...completeValues, amount: '26.00' });
  const { store, session } = createSession();
  const adapter = createMockTransferAdapter({ store });
  await adapter.submit({ session, idempotencyKey: 'shared', payload: original });
  await assert.rejects(adapter.submit({ session, idempotencyKey: 'shared', payload: changed }), { code: 'conflict' });
});

test('registered customer sessions cannot be mutated to another customer', async () => {
  const { store, session } = createSession();
  const adapter = createMockTransferAdapter({ store });
  (session as { customerId: string }).customerId = 'customer-mara-02';
  await assert.rejects(adapter.submit({
    session,
    idempotencyKey: 'mutated-session',
    payload: {
      sourceAccountId: 'acct-checking-02',
      beneficiaryId: 'beneficiary-mara-01',
      amount: { minor: 2500, currency: 'EUR' },
      reference: 'Foreign transfer',
    },
  }), { code: 'access_denied' });
});

test('session expiry and access denial take precedence over replay after an ambiguous timeout', async () => {
  for (const outcome of ['session_expired', 'access_denied'] as const) {
    await step(outcome, async () => {
      const { store, session } = createSession();
      const adapter = createMockTransferAdapter({ store, timeoutOnce: true });
      const payload = createTransferPayload(completeValues);
      const request = { session, idempotencyKey: `retry-${outcome}`, payload };
      await assert.rejects(adapter.submit(request), { code: 'timeout' });
      await assert.rejects(adapter.submit({ ...request, outcome }), { code: outcome });
      const receipt = await adapter.submit(request);
      assert.equal(receipt.paymentReference, 'PAY-000001');
      assert.equal(store.accounts.find((item) => item.id === payload.sourceAccountId)!.availableBalance.minor, 247_500);
    });
  }
});

test('rejects missing, expired, non-customer, and unregistered sessions', async () => {
  const payload = createTransferPayload(completeValues);
  await step('missing session', async () => {
    const { store } = createSession();
    const adapter = createMockTransferAdapter({ store });
    await assert.rejects(adapter.submit({ session: undefined as unknown as DemoSession, idempotencyKey: 'missing', payload }), { code: 'access_denied' });
  });
  await step('expired session', async () => {
    const { store, session } = createSession('customer-ray-01', 'customer', new Date(Date.now() - 1_000).toISOString());
    const adapter = createMockTransferAdapter({ store });
    await assert.rejects(adapter.submit({ session, idempotencyKey: 'expired', payload }), { code: 'session_expired' });
  });
  await step('operations role', async () => {
    const { store, session } = createSession('customer-ray-01', 'operations');
    const adapter = createMockTransferAdapter({ store });
    await assert.rejects(adapter.submit({ session, idempotencyKey: 'operations', payload }), { code: 'access_denied' });
  });
  await step('expired operations session is still access_denied', async () => {
    const { store, session } = createSession('customer-ray-01', 'operations', new Date(Date.now() - 1_000).toISOString());
    const adapter = createMockTransferAdapter({ store });
    await assert.rejects(adapter.submit({ session, idempotencyKey: 'ops-expired', payload }), { code: 'access_denied' });
  });
  await step('invalid expiry is session_expired', async () => {
    const { store, session } = createSession('customer-ray-01', 'customer', 'not-a-date');
    const adapter = createMockTransferAdapter({ store });
    await assert.rejects(adapter.submit({ session, idempotencyKey: 'bad-expiry', payload }), { code: 'session_expired' });
  });
  await step('unregistered session', async () => {
    const { store, session } = createSession();
    const adapter = createMockTransferAdapter({ store });
    await assert.rejects(adapter.submit({ session: { ...session }, idempotencyKey: 'forged', payload }), { code: 'access_denied' });
  });
});

test('rejects cross-customer accounts and beneficiaries', async () => {
  const { store, session } = createSession();
  const adapter = createMockTransferAdapter({ store });
  await step('foreign source account', async () => {
    const payload = { ...createTransferPayload(completeValues), sourceAccountId: 'acct-checking-02' };
    await assert.rejects(adapter.submit({ session, idempotencyKey: 'foreign-source', payload }), { code: 'access_denied' });
  });
  await step('foreign beneficiary', async () => {
    const payload = { ...createTransferPayload(completeValues), beneficiaryId: 'beneficiary-mara-01' };
    await assert.rejects(adapter.submit({ session, idempotencyKey: 'foreign-beneficiary', payload }), { code: 'access_denied' });
  });
  await step('replay after ownership changes', async () => {
    const payload = createTransferPayload(completeValues);
    await adapter.submit({ session, idempotencyKey: 'ownership-changed', payload });
    store.accounts.find((item) => item.id === payload.sourceAccountId)!.customerId = 'customer-mara-02';
    await assert.rejects(adapter.submit({ session, idempotencyKey: 'ownership-changed', payload }), { code: 'access_denied' });
  });
});

test('prevents insufficient-funds transfer without changing balances', async () => {
  const { store, session } = createSession();
  const adapter = createMockTransferAdapter({ store });
  const account = store.accounts.find((item) => item.id === 'acct-checking-01')!;
  const payload = createTransferPayload({ ...completeValues, amount: '2501.00' });
  await step('actual available balance check', async () => {
    await assert.rejects(adapter.submit({ session, idempotencyKey: 'too-large', payload }), { code: 'insufficient_funds' });
    assert.equal(account.availableBalance.minor, 250_000);
    assert.equal(account.currentBalance.minor, 250_000);
  });
  await step('selected simulated failure', async () => {
    await assert.rejects(adapter.submit({ session, idempotencyKey: 'selected-failure', payload: createTransferPayload(completeValues), outcome: 'insufficient_funds' }), { code: 'insufficient_funds' });
    assert.equal(account.availableBalance.minor, 250_000);
  });
});

test('submissions, references and keys belong to the store, so a new adapter replays a timed-out submit once', async () => {
  const { store, session } = createSession();
  const payload = createTransferPayload(completeValues);
  const first = createMockTransferAdapter({ store });
  const key = createStoreKey(store, session.customerId, payload);
  await assert.rejects(first.submit({ session, idempotencyKey: key, payload, outcome: 'timeout_once' }), { code: 'timeout' });
  const before = store.accounts.find((a) => a.id === payload.sourceAccountId)!.availableBalance.minor;
  const second = createMockTransferAdapter({ store });
  assert.equal(createStoreKey(store, session.customerId, payload), key);
  const receipt = await second.submit({ session, idempotencyKey: key, payload });
  assert.equal(receipt.paymentReference, 'PAY-000001');
  assert.equal(store.accounts.find((a) => a.id === payload.sourceAccountId)!.availableBalance.minor, before);
  const other = createTransferPayload({ ...completeValues, amount: '10.00' });
  const next = await second.submit({ session, idempotencyKey: createStoreKey(store, session.customerId, other), payload: other });
  assert.equal(next.paymentReference, 'PAY-000002');
});

function createStoreKey(store: Parameters<typeof getStoreIdempotencyKeys>[0], customerId: string, payload: TransferPayload): string {
  return getStoreIdempotencyKeys(store).forTransfer(customerId, payload);
}
