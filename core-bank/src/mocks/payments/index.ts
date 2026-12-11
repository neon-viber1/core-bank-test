import type {
  Account,
  DemoSession,
  MockRepository,
  Payment,
  PaymentStatus,
} from '../repository/index.ts';
import { getRepository } from '../repository/index.ts';

export type PaymentSubmission = {
  sourceAccountId: string;
  beneficiaryId: string;
  amount: { minor: number; currency: 'EUR' };
  idempotencyKey: string;
  scheduledFor?: string;
};

export type PaymentErrorCode =
  | 'unauthorized'
  | 'not_found'
  | 'invalid_payment'
  | 'insufficient_funds'
  | 'idempotency_conflict'
  | 'invalid_transition';

export class PaymentError extends Error {
  readonly code: PaymentErrorCode;

  constructor(
    code: PaymentErrorCode,
    message: string,
  ) {
    super(message);
    this.code = code;
    this.name = 'PaymentError';
  }
}

const clearingAccountId = 'acct-clearing-eur';

export function createPaymentService(repository: MockRepository = getRepository()) {
  function authorize(session: DemoSession): void {
    if (!session || typeof session !== 'object') {
      throw new PaymentError('unauthorized', 'An active customer session is required');
    }
    if (session.role !== 'customer' || !repository.isActiveSession(session)) {
      throw new PaymentError('unauthorized', 'An active customer session is required');
    }
  }

  function authorizeOperations(session: DemoSession): void {
    if (!session || typeof session !== 'object') {
      throw new PaymentError('unauthorized', 'An active operations session is required');
    }
    if (session.role !== 'operations' || !repository.isActiveSession(session)) {
      throw new PaymentError('unauthorized', 'An active operations session is required');
    }
  }

  function ownedPayment(session: DemoSession, paymentId: string): Payment {
    authorize(session);
    const payment = repository
      .getStore()
      .payments.find(
        (candidate) => candidate.id === paymentId && candidate.customerId === session.customerId,
      );
    if (!payment) {
      throw new PaymentError('not_found', 'Payment was not found');
    }
    return payment;
  }

  function transition(payment: Payment, status: PaymentStatus, description: string): void {
    const at = repository.getNow();
    payment.status = status;
    payment.history.push({ status, at, description });
  }

  function requireStatus(payment: Payment, statuses: PaymentStatus[], action: string): void {
    if (!statuses.includes(payment.status)) {
      throw new PaymentError(
        'invalid_transition',
        `Cannot ${action} a payment in ${payment.status} status`,
      );
    }
  }

  function accountForPayment(payment: Payment): Account {
    const account = repository
      .getStore()
      .accounts.find((candidate) => candidate.id === payment.sourceAccountId);
    if (!account) {
      throw new PaymentError('invalid_payment', 'Payment source account is unavailable');
    }
    return account;
  }

  function releaseReservation(payment: Payment): void {
    const account = accountForPayment(payment);
    const available = account.availableBalance.minor + payment.amount.minor;
    if (!Number.isSafeInteger(available)) {
      throw new PaymentError('invalid_payment', 'Payment balance exceeds the supported range');
    }
    account.availableBalance.minor = available;
  }

  function applyPosting(payment: Payment, reverse = false): void {
    const store = repository.getStore();
    const account = accountForPayment(payment);
    const amount = payment.amount.minor;
    const balanceDelta = reverse ? amount : -amount;
    const nextCurrent = account.currentBalance.minor + balanceDelta;
    const nextAvailable = reverse ? account.availableBalance.minor + amount : account.availableBalance.minor;
    if (
      !Number.isSafeInteger(nextCurrent) ||
      !Number.isSafeInteger(nextAvailable) ||
      nextCurrent < 0 ||
      nextAvailable < 0
    ) {
      throw new PaymentError('insufficient_funds', 'Payment cannot be posted without overdrawing');
    }

    const operation = reverse ? 'reversal' : 'settlement';
    const postingGroupId = `posting-${payment.id}-${operation}`;
    const timestamp = repository.getNow();
    const sourceDelta = reverse ? amount : -amount;
    const clearingDelta = -sourceDelta;
    const entries = [
      {
        id: `${postingGroupId}-source`,
        postingGroupId,
        accountId: account.id,
        amount: { minor: sourceDelta, currency: 'EUR' as const },
        status: 'posted' as const,
        description: reverse ? 'Payment reversal' : 'Payment settlement',
        createdAt: timestamp,
      },
      {
        id: `${postingGroupId}-clearing`,
        postingGroupId,
        accountId: clearingAccountId,
        amount: { minor: clearingDelta, currency: 'EUR' as const },
        status: 'posted' as const,
        description: reverse ? 'Payment reversal clearing' : 'Payment settlement clearing',
        createdAt: timestamp,
      },
    ];

    account.currentBalance.minor = nextCurrent;
    account.availableBalance.minor = nextAvailable;
    store.ledgerEntries.push(...entries);
  }

  function canonicalScheduledFor(scheduledFor: string | undefined): string | undefined {
    if (scheduledFor === undefined) return undefined;
    if (typeof scheduledFor !== 'string') {
      throw new PaymentError('invalid_payment', 'Scheduled time must include an explicit timezone');
    }
    const match =
      /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-](\d{2}):(\d{2}))$/.exec(
        scheduledFor,
      );
    if (!match) {
      throw new PaymentError('invalid_payment', 'Scheduled time must use ISO format with millisecond precision');
    }
    const [, yearText, monthText, dayText, hourText, minuteText, secondText, , zone, offsetHour, offsetMinute] = match;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    const hour = Number(hourText);
    const minute = Number(minuteText);
    const second = Number(secondText);
    const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const daysInMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > daysInMonth[month - 1]! ||
      hour > 23 ||
      minute > 59 ||
      second > 59 ||
      (zone !== 'Z' && (Number(offsetHour) > 23 || Number(offsetMinute) > 59))
    ) {
      throw new PaymentError('invalid_payment', 'Scheduled time must be a valid timestamp');
    }
    const timestamp = Date.parse(scheduledFor);
    if (!Number.isFinite(timestamp)) {
      throw new PaymentError('invalid_payment', 'Scheduled time must be a valid timestamp');
    }
    return new Date(timestamp).toISOString();
  }

  function validateSubmission(session: DemoSession, submission: PaymentSubmission): void {
    const store = repository.getStore();
    if (
      !submission ||
      typeof submission !== 'object' ||
      !submission.amount ||
      typeof submission.amount !== 'object'
    ) {
      throw new PaymentError('invalid_payment', 'Payment details are invalid');
    }
    const account = store.accounts.find(
      (candidate) =>
        candidate.id === submission.sourceAccountId && candidate.customerId === session.customerId,
    );
    const beneficiary = store.beneficiaries.find(
      (candidate) =>
        candidate.id === submission.beneficiaryId && candidate.customerId === session.customerId,
    );
    if (
      !account ||
      !beneficiary ||
      !Number.isSafeInteger(submission.amount.minor) ||
      submission.amount.minor <= 0 ||
      submission.amount.currency !== 'EUR' ||
      typeof submission.idempotencyKey !== 'string' ||
      submission.idempotencyKey.trim().length === 0
    ) {
      throw new PaymentError('invalid_payment', 'Payment details are invalid');
    }
  }

  function samePayload(payment: Payment, submission: PaymentSubmission, scheduledFor?: string): boolean {
    try {
      return (
        payment.sourceAccountId === submission.sourceAccountId &&
        payment.beneficiaryId === submission.beneficiaryId &&
        payment.amount.minor === submission.amount?.minor &&
        payment.amount.currency === submission.amount?.currency &&
        payment.scheduledFor === canonicalScheduledFor(submission.scheduledFor)
      );
    } catch {
      return false;
    }
  }

  function submit(session: DemoSession, submission: PaymentSubmission): Payment {
    authorize(session);
    if (
      !submission ||
      typeof submission !== 'object' ||
      typeof submission.idempotencyKey !== 'string' ||
      submission.idempotencyKey.trim().length === 0
    ) {
      throw new PaymentError('invalid_payment', 'Payment details are invalid');
    }
    const store = repository.getStore();
    const prior = store.payments.find(
      (payment) =>
        payment.customerId === session.customerId &&
        payment.idempotencyKey === submission.idempotencyKey,
    );
    if (prior) {
      if (!samePayload(prior, submission)) {
        throw new PaymentError('idempotency_conflict', 'Idempotency key was used for another payment');
      }
      return structuredClone(prior);
    }

    validateSubmission(session, submission);
    const scheduledFor = canonicalScheduledFor(submission.scheduledFor);
    const account = store.accounts.find((candidate) => candidate.id === submission.sourceAccountId)!;
    const isScheduled = scheduledFor !== undefined && Date.parse(scheduledFor) > Date.parse(repository.getNow());
    if (!isScheduled && account.availableBalance.minor < submission.amount.minor) {
      throw new PaymentError('insufficient_funds', 'Available balance is too low for this payment');
    }
    const id = `payment-${String(store.payments.length + 1).padStart(4, '0')}`;
    const status: PaymentStatus = isScheduled ? 'scheduled' : 'pending';
    const payment: Payment = {
      id,
      customerId: session.customerId,
      sourceAccountId: account.id,
      beneficiaryId: submission.beneficiaryId,
      amount: { ...submission.amount },
      idempotencyKey: submission.idempotencyKey,
      status,
      ...(scheduledFor !== undefined ? { scheduledFor } : {}),
      history: [{ status, at: repository.getNow(), description: 'Payment created' }],
    };

    if (!isScheduled) {
      account.availableBalance.minor -= payment.amount.minor;
    }
    store.payments.push(payment);
    return structuredClone(payment);
  }

  function getPayment(session: DemoSession, paymentId: string): Payment {
    return structuredClone(ownedPayment(session, paymentId));
  }

  function listPayments(session: DemoSession): Payment[] {
    authorize(session);
    return repository
      .getStore()
      .payments.filter((payment) => payment.customerId === session.customerId)
      .map((payment) => structuredClone(payment));
  }

  function processDuePayments(session: DemoSession): number {
    authorizeOperations(session);
    const now = Date.parse(repository.getNow());
    let processed = 0;
    for (const payment of repository.getStore().payments) {
      if (payment.status !== 'scheduled' || Date.parse(payment.scheduledFor!) > now) continue;
      const account = accountForPayment(payment);
      if (account.availableBalance.minor < payment.amount.minor) {
        transition(payment, 'failed', 'Payment failed because funds were unavailable at the due time');
      } else {
        account.availableBalance.minor -= payment.amount.minor;
        transition(payment, 'pending', 'Payment became due');
      }
      processed += 1;
    }
    return processed;
  }

  function settle(session: DemoSession, paymentId: string, outcome: 'posted' | 'failed'): Payment {
    const payment = ownedPayment(session, paymentId);
    requireStatus(payment, ['pending'], 'settle');
    if (outcome !== 'posted' && outcome !== 'failed') {
      throw new PaymentError('invalid_transition', 'Settlement outcome is invalid');
    }
    if (outcome === 'posted') {
      const account = accountForPayment(payment);
      if (account.currentBalance.minor < payment.amount.minor) {
        releaseReservation(payment);
        transition(payment, 'failed', 'Payment failed because funds were unavailable at posting');
        return structuredClone(payment);
      }
      applyPosting(payment);
      transition(payment, 'posted', 'Payment posted');
    } else {
      releaseReservation(payment);
      transition(payment, 'failed', 'Payment failed during simulated settlement');
    }
    return structuredClone(payment);
  }

  function cancel(session: DemoSession, paymentId: string): Payment {
    const payment = ownedPayment(session, paymentId);
    requireStatus(payment, ['scheduled', 'pending'], 'cancel');
    if (payment.status === 'pending') releaseReservation(payment);
    transition(payment, 'cancelled', 'Payment cancelled');
    return structuredClone(payment);
  }

  function reverse(session: DemoSession, paymentId: string): Payment {
    const payment = ownedPayment(session, paymentId);
    requireStatus(payment, ['posted'], 'reverse');
    applyPosting(payment, true);
    transition(payment, 'reversed', 'Payment reversed');
    return structuredClone(payment);
  }

  return {
    advanceTime: repository.advanceTime,
    cancel,
    getNow: repository.getNow,
    getPayment,
    listPayments,
    processDuePayments,
    reverse,
    settle,
    submit,
  };
}
