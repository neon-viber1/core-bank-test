import type {
  AccountsAdapter,
  AuthenticationAdapter,
  BeneficiariesAdapter,
  OperationsAdapter,
  SimulationAdapters,
  TransfersAdapter,
} from './contracts';
import { describe, expect, it } from 'vitest';

const authentication: AuthenticationAdapter = {
  signIn: async ({ customerId }) => ({ customerId, role: 'customer', expiresAt: '2030-01-01T00:00:00Z' }),
  getSession: async () => null,
  signOut: async () => undefined,
  resendCode: async () => undefined,
};
const accounts: AccountsAdapter = {
  listAccounts: async () => [],
  getAccount: async () => null,
  listActivity: async () => [],
};
const beneficiaries: BeneficiariesAdapter = {
  listBeneficiaries: async () => [],
  createBeneficiary: async (_session, input) => ({ id: 'beneficiary-demo-01', customerId: 'customer-demo-01', ...input, maskedIban: '•••• 0000' }),
};
const transfers: TransfersAdapter = {
  listPayments: async () => [],
  getPayment: async () => null,
  submitTransfer: async () => {
    throw new Error('Not implemented in this type-check fixture');
  },
  cancelPayment: async () => {
    throw new Error('Not implemented in this type-check fixture');
  },
};
const operations: OperationsAdapter = {
  listAuditEvents: async () => [],
  resetSimulation: async () => undefined,
};
const adapters: SimulationAdapters = { authentication, accounts, beneficiaries, transfers, operations };

describe('shared adapter contracts', () => {
  it('exposes the shared adapter boundaries for future implementations', () => {
    expect(Object.keys(adapters)).toEqual(['authentication', 'accounts', 'beneficiaries', 'transfers', 'operations']);
  });
});
