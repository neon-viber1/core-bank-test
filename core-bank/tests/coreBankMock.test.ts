import { beforeEach, describe, expect, it } from 'vitest';
import {
  CoreBankMock,
  maskAccountIdentifier,
  MockError,
  validateBeneficiaryInput,
} from '../src/mocks/coreBankMock';

describe('beneficiary mock contract', () => {
  let mock: CoreBankMock;
  let session: ReturnType<CoreBankMock['signIn']>;

  beforeEach(() => {
    mock = new CoreBankMock();
    session = mock.signIn();
  });

  it('lists only the signed-in customer’s beneficiaries', () => {
    expect(mock.listBeneficiaries(session).map((item) => item.id)).toEqual([
      'beneficiary-01',
      'beneficiary-02',
    ]);
  });

  it('creates a normalized beneficiary after mock-side validation', () => {
    const created = mock.createBeneficiary(session, {
      name: '  Maple   Services  ',
      accountIdentifier: 'sim acct 8019',
    });
    expect(created).toMatchObject({
      name: 'Maple   Services',
      accountIdentifier: 'SIMACCT8019',
      active: true,
      customerId: 'customer-01',
    });
  });

  it.each([
    ['', 'SIMACCT1', 'Enter a beneficiary name.'],
    ['A valid name', '', 'Enter an account identifier.'],
    ['A valid name', '12-345', 'Use 5–34 letters and numbers for the simulated account identifier.'],
    ['A valid name', 'a'.repeat(35), 'Use 5–34 letters and numbers for the simulated account identifier.'],
  ])('rejects invalid create values', (name, accountIdentifier, message) => {
    expect(() => mock.createBeneficiary(session, { name, accountIdentifier })).toThrow(message);
  });

  it('edits a beneficiary and preserves its account when replacement is blank', () => {
    const unchangedAccount = mock.editBeneficiary(session, 'beneficiary-01', {
      name: 'Northwind Studio Europe',
      accountIdentifier: '   ',
    });
    expect(unchangedAccount.name).toBe('Northwind Studio Europe');
    expect(unchangedAccount.accountIdentifier).toBe('SIMACCT4821');

    const replacedAccount = mock.editBeneficiary(session, 'beneficiary-01', {
      name: 'Northwind Studio Europe',
      accountIdentifier: 'simacct 2026',
    });
    expect(replacedAccount.accountIdentifier).toBe('SIMACCT2026');
  });

  it('rejects invalid names and replacement identifiers on edit', () => {
    expect(() => mock.editBeneficiary(session, 'beneficiary-01', { name: '   ' })).toThrow(
      'Enter a beneficiary name.',
    );
    expect(() =>
      mock.editBeneficiary(session, 'beneficiary-01', {
        name: 'Northwind Studio',
        accountIdentifier: '12!45',
      }),
    ).toThrow('Use 5–34 letters and numbers');
  });

  it('shows only the last four account characters in masked form', () => {
    expect(maskAccountIdentifier('SIMACCT4821')).toBe('•••• 4821');
    expect(maskAccountIdentifier('SIMACCT4821')).not.toContain('SIMACCT');
  });

  it('deactivates instead of deleting and keeps the inactive record visible', () => {
    const inactive = mock.deactivateBeneficiary(session, 'beneficiary-01');
    expect(inactive.active).toBe(false);
    expect(mock.listBeneficiaries(session)).toContainEqual(inactive);
  });

  it('prevents cross-customer reads and mutations', () => {
    expect(() => mock.editBeneficiary(session, 'beneficiary-03', { name: 'Changed' })).toThrow(
      'Beneficiary not found.',
    );
    expect(() => mock.deactivateBeneficiary(session, 'beneficiary-03')).toThrow(
      'Beneficiary not found.',
    );
  });

  it('rejects operations sessions and expired or reset sessions', () => {
    const operations = mock.signIn('customer-01', 'operations');
    expect(() => mock.listBeneficiaries(operations)).toThrow('Customer access is required');
    const expired = mock.signIn('customer-01', 'customer', 100, 10);
    expect(() => mock.listBeneficiaries(expired, 110)).toThrow('session has expired');
    mock.reset();
    expect(() => mock.listBeneficiaries(session)).toThrow('session has expired or is invalid');
    expect(() => mock.listBeneficiaries(expired)).toThrow('session has expired or is invalid');
  });

  it('restores deterministic fixtures and clears simulated sessions on reset', () => {
    mock.createBeneficiary(session, { name: 'Temporary', accountIdentifier: 'SIMTMP0042' });
    mock.reset();
    expect(() => mock.listBeneficiaries(session)).toThrow(MockError);
    const newSession = mock.signIn();
    expect(() => mock.listBeneficiaries(session)).toThrow('session has expired or is invalid');
    expect(mock.listBeneficiaries(newSession).map((item) => item.id)).toEqual([
      'beneficiary-01',
      'beneficiary-02',
    ]);
  });

  it('validates form-level rules and trims the name before persistence', () => {
    expect(validateBeneficiaryInput({ name: '  Rowan  ', accountIdentifier: 'simab 1234' }, true)).toEqual({
      name: 'Rowan',
      accountIdentifier: 'SIMAB1234',
    });
  });
});

describe('payment mock contract', () => {
  let mock: CoreBankMock;
  let session: ReturnType<CoreBankMock['signIn']>;

  beforeEach(() => {
    mock = new CoreBankMock();
    session = mock.signIn();
  });

  it('submits and executes an active beneficiary payment with balanced postings', () => {
    const pending = mock.submitPayment(session, 'beneficiary-01', 2500, 'key-active');
    expect(pending.status).toBe('pending');
    expect(mock.balance(session)).toEqual({ currentMinor: 100_000, availableMinor: 97_500 });
    const posted = mock.executePayment(session, pending.id);
    expect(posted.status).toBe('posted');
    expect(mock.balance(session)).toEqual({ currentMinor: 97_500, availableMinor: 97_500 });
    expect(mock.getPostings(session).reduce((total, posting) => total + posting.amountMinor, 0)).toBe(0);
  });

  it('executes a payment that reserves the full available balance', () => {
    const pending = mock.submitPayment(session, 'beneficiary-01', 100_000, 'full-balance');
    expect(mock.balance(session).availableMinor).toBe(0);
    expect(mock.executePayment(session, pending.id).status).toBe('posted');
    expect(mock.balance(session)).toEqual({ currentMinor: 0, availableMinor: 0 });
  });

  it('rejects a direct payment submission to an inactive beneficiary without a debit', () => {
    mock.deactivateBeneficiary(session, 'beneficiary-01');
    expect(() => mock.submitPayment(session, 'beneficiary-01', 2500, 'key-inactive')).toThrow(
      'This beneficiary is inactive.',
    );
    expect(mock.balance(session)).toEqual({ currentMinor: 100_000, availableMinor: 100_000 });
    expect(mock.getPostings(session)).toEqual([]);
  });

  it('fails a pending payment if the beneficiary is deactivated before execution', () => {
    const pending = mock.submitPayment(session, 'beneficiary-01', 2500, 'key-after-submit');
    mock.deactivateBeneficiary(session, 'beneficiary-01');
    expect(mock.executePayment(session, pending.id)).toMatchObject({
      status: 'failed',
      failureReason: 'beneficiary_inactive',
    });
    expect(mock.balance(session)).toEqual({ currentMinor: 100_000, availableMinor: 100_000 });
    expect(mock.getPostings(session)).toEqual([]);
  });

  it('returns original identical retries and conflicts on a changed payload', () => {
    const original = mock.submitPayment(session, 'beneficiary-01', 2500, 'retry-key');
    mock.deactivateBeneficiary(session, 'beneficiary-01');
    expect(mock.submitPayment(session, 'beneficiary-01', 2500, 'retry-key')).toEqual(original);
    expect(() => mock.submitPayment(session, 'beneficiary-02', 2500, 'retry-key')).toThrow(
      'already used for a different payment',
    );
    expect(() => mock.submitPayment(session, 'beneficiary-01', 3000, 'retry-key')).toThrow(
      'already used for a different payment',
    );
    expect(mock.balance(session).availableMinor).toBe(97_500);
  });

  it('rejects repeated execution without duplicate postings', () => {
    const pending = mock.submitPayment(session, 'beneficiary-01', 2500, 'execute-once');
    mock.executePayment(session, pending.id);
    mock.executePayment(session, pending.id);
    expect(mock.getPostings(session)).toHaveLength(2);
  });
});
