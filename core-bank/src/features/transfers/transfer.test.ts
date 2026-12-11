import assert from 'node:assert/strict';
import test from 'node:test';
import { createIdempotencyKeyManager, createMockTransferAdapter, TransferError, type TransferPayload } from '../../mocks/transfers/adapter.ts';
import { createTransferPayload, formatEuro, parseEuroAmount, validateTransfer, type TransferValues } from './transfer.ts';

const completeValues: TransferValues = {
  sourceAccountId: 'acct-checking-01',
  beneficiaryId: 'beneficiary-ray-01',
  amount: '25.00',
  reference: 'Rent',
};

test('converts EUR text to safe integer minor units without floating point', () => {
  assert.deepEqual(parseEuroAmount('25.00'), { minor: 2500, currency: 'EUR' });
  assert.deepEqual(parseEuroAmount('25,5'), { minor: 2550, currency: 'EUR' });
  assert.deepEqual(parseEuroAmount('0.01'), { minor: 1, currency: 'EUR' });
  assert.equal(parseEuroAmount('0'), null);
  assert.equal(parseEuroAmount('-1'), null);
  assert.equal(parseEuroAmount('1.001'), null);
  assert.equal(parseEuroAmount('1e3'), null);
  assert.equal(parseEuroAmount('90071992547409.92'), null);
  assert.deepEqual(parseEuroAmount('90071992547409.91'), { minor: Number.MAX_SAFE_INTEGER, currency: 'EUR' });
  assert.equal(parseEuroAmount('not money'), null);
  assert.equal(formatEuro({ minor: 2500, currency: 'EUR' }), '€25.00');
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
  const adapter = createMockTransferAdapter();
  assert.deepEqual(await adapter.quote(), {
    fee: { minor: 0, currency: 'EUR' },
    deliveryEstimate: '1 business day',
    simulated: true,
  });
});

test('an ambiguous timeout retries with the same key and payload and returns the original receipt', async () => {
  const adapter = createMockTransferAdapter({ timeoutOnce: true });
  const payload = createTransferPayload(completeValues);
  const key = 'stable-key';
  await assert.rejects(adapter.submit({ customerId: 'customer-ray-01', idempotencyKey: key, payload }), { code: 'timeout' });
  const receipt = await adapter.submit({ customerId: 'customer-ray-01', idempotencyKey: key, payload });
  assert.equal(receipt.paymentReference, 'PAY-000001');
  assert.equal(receipt.status, 'Pending');
  assert.deepEqual(await adapter.submit({ customerId: 'customer-ray-01', idempotencyKey: key, payload }), receipt);
});

test('repeated confirmation returns the original payment reference', async () => {
  const adapter = createMockTransferAdapter();
  const payload = createTransferPayload(completeValues);
  const request = { customerId: 'customer-ray-01', idempotencyKey: 'repeat-key', payload };
  const first = await adapter.submit(request);
  const duplicate = await adapter.submit(request);
  assert.strictEqual(duplicate, first);
  assert.equal(duplicate.paymentReference, 'PAY-000001');
});

test('changed transfer details receive a new key and cannot reuse a prior confirmation key', async () => {
  let nextKey = 0;
  const keys = createIdempotencyKeyManager(() => `key-${++nextKey}`);
  const original: TransferPayload = createTransferPayload(completeValues);
  const changed = createTransferPayload({ ...completeValues, amount: '26.00' });
  assert.equal(keys.forTransfer('customer-ray-01', original), 'key-1');
  assert.equal(keys.forTransfer('customer-ray-01', original), 'key-1');
  assert.equal(keys.forTransfer('customer-ray-01', changed), 'key-2');

  const adapter = createMockTransferAdapter();
  await adapter.submit({ customerId: 'customer-ray-01', idempotencyKey: 'shared', payload: original });
  await assert.rejects(adapter.submit({ customerId: 'customer-ray-01', idempotencyKey: 'shared', payload: changed }), { code: 'conflict' });
});

test('presents insufficient funds, session expiry and access denial as failures', async (context) => {
  const adapter = createMockTransferAdapter();
  const payload = createTransferPayload(completeValues);
  for (const [outcome, expectedCode] of [
    ['insufficient_funds', 'insufficient_funds'],
    ['session_expired', 'session_expired'],
    ['access_denied', 'access_denied'],
  ] as const) {
    await context.test(outcome, async () => {
      await assert.rejects(
        adapter.submit({ customerId: 'customer-ray-01', idempotencyKey: outcome, payload, outcome }),
        (error) => error instanceof TransferError && error.code === expectedCode && error.message.length > 0,
      );
    });
  }
});
