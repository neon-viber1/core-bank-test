import type { Money } from './money';

export type SessionRole = 'customer' | 'operations';

export interface DemoSession {
  customerId: string;
  role: SessionRole;
  expiresAt: string;
}

export type PaymentStatus = 'scheduled' | 'pending' | 'posted' | 'failed' | 'cancelled' | 'reversed';

export interface PaymentTransition {
  status: PaymentStatus;
  at: string;
  note?: string;
}

export interface Account {
  id: string;
  customerId: string;
  name: string;
  maskedNumber: string;
  currentBalance: Money;
  availableBalance: Money;
}

export interface AccountActivity {
  id: string;
  accountId: string;
  description: string;
  amount: Money;
  status: Extract<PaymentStatus, 'pending' | 'posted' | 'failed' | 'reversed'>;
  occurredAt: string;
}

export interface Beneficiary {
  id: string;
  customerId: string;
  name: string;
  maskedIban: string;
}

export interface Payment {
  id: string;
  customerId: string;
  sourceAccountId: string;
  beneficiaryId: string;
  amount: Money;
  fee: Money;
  reference: string;
  status: PaymentStatus;
  transitions: PaymentTransition[];
}

export interface TransferRequest {
  sourceAccountId: string;
  beneficiaryId: string;
  amount: Money;
  idempotencyKey: string;
  reference: string;
  scheduledFor?: string;
}

export interface AuditEvent {
  id: string;
  actorId: string;
  action: string;
  targetId: string;
  occurredAt: string;
}

export interface AuthenticationAdapter {
  signIn(input: { customerId: string; oneTimeCode: string }): Promise<DemoSession>;
  getSession(): Promise<DemoSession | null>;
  signOut(): Promise<void>;
  resendCode(customerId: string): Promise<void>;
}

export interface AccountsAdapter {
  listAccounts(session: DemoSession): Promise<Account[]>;
  getAccount(session: DemoSession, accountId: string): Promise<Account | null>;
  listActivity(session: DemoSession, accountId: string): Promise<AccountActivity[]>;
}

export interface BeneficiariesAdapter {
  listBeneficiaries(session: DemoSession): Promise<Beneficiary[]>;
  createBeneficiary(session: DemoSession, input: { name: string; iban: string }): Promise<Beneficiary>;
}

export interface TransfersAdapter {
  listPayments(session: DemoSession): Promise<Payment[]>;
  getPayment(session: DemoSession, paymentId: string): Promise<Payment | null>;
  submitTransfer(session: DemoSession, request: TransferRequest): Promise<Payment>;
  cancelPayment(session: DemoSession, paymentId: string): Promise<Payment>;
}

export interface OperationsAdapter {
  listAuditEvents(session: DemoSession, query?: string): Promise<AuditEvent[]>;
  resetSimulation(session: DemoSession): Promise<void>;
}

export interface SimulationAdapters {
  authentication: AuthenticationAdapter;
  accounts: AccountsAdapter;
  beneficiaries: BeneficiariesAdapter;
  transfers: TransfersAdapter;
  operations: OperationsAdapter;
}
