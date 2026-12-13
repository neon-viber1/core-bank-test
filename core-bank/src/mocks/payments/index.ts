import type {
  DemoSession,
  MockRepository,
  Payment,
  PaymentStatus,
} from '../repository/index.ts';
import { clearingAccountId, getRepository, LedgerError } from '../repository/index.ts';
import { getRepositoryAccess } from '../repository/internal.ts';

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


function dataProperties(
  value: unknown,
  required: string[],
  optional: string[] = [],
): Record<string, unknown> | undefined {
  try {
    if (!value || typeof value !== 'object') return undefined;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return undefined;
    const allowed = new Set([...required, ...optional]);
    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => typeof key !== 'string' || !allowed.has(key))) return undefined;
    const properties: Record<string, unknown> = {};
    for (const key of keys as string[]) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) {
        return undefined;
      }
      properties[key] = descriptor.value;
    }
    if (required.some((key) => !Object.hasOwn(properties, key))) return undefined;
    return properties;
  } catch {
    return undefined;
  }
}

function ownDataValue(value: unknown, property: string): unknown {
  try {
    if (!value || typeof value !== 'object') return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(value, property);
    return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
  } catch {
    return undefined;
  }
}

function normalizedSubmission(value: unknown): PaymentSubmission | undefined {
  const properties = dataProperties(
    value,
    ['sourceAccountId', 'beneficiaryId', 'amount', 'idempotencyKey'],
    ['scheduledFor'],
  );
  if (!properties) return undefined;
  const amount = dataProperties(properties.amount, ['minor', 'currency']);
  if (!amount) return undefined;
  return {
    sourceAccountId: properties.sourceAccountId as string,
    beneficiaryId: properties.beneficiaryId as string,
    amount: {
      minor: amount.minor as number,
      currency: amount.currency as 'EUR',
    },
    idempotencyKey: properties.idempotencyKey as string,
    ...(Object.hasOwn(properties, 'scheduledFor')
      ? { scheduledFor: properties.scheduledFor as string }
      : {}),
  };
}

export function createPaymentService(repository: MockRepository = getRepository()) {
  const repositoryAccess = getRepositoryAccess(repository);
  const getMutableStore = repositoryAccess.getMutableStore;
  function authorize(session: DemoSession): void {
    if (!session || typeof session !== 'object') {
      throw new PaymentError('unauthorized', 'An active customer session is required');
    }
    if (session.role !== 'customer' || !repository.isActiveSession(session)) {
      throw new PaymentError('unauthorized', 'An active customer session is required');
    }
  }

  function ownedPayment(session: DemoSession, paymentId: string): Payment {
    authorize(session);
    const payment = getMutableStore().payments.find(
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

  function reserveFunds(payment: Payment): boolean {
    try {
      const reservation = repository.reserve(payment.sourceAccountId, payment.amount);
      repositoryAccess.paymentLedger.set(payment.id, { reservationId: reservation.id });
      return true;
    } catch (error) {
      if (error instanceof LedgerError && error.code === 'insufficient_funds') return false;
      throw error;
    }
  }

  function releaseReservation(payment: Payment): void {
    const record = repositoryAccess.paymentLedger.get(payment.id);
    if (!record?.reservationId) return;
    repository.release(record.reservationId);
    repositoryAccess.paymentLedger.set(payment.id, { ...record, reservationId: undefined });
  }

  function postPayment(payment: Payment): boolean {
    const record = repositoryAccess.paymentLedger.get(payment.id);
    if (!record?.reservationId) return false;
    try {
      const posting = repositoryAccess.postWithClearing(
        [
          { accountId: payment.sourceAccountId, amount: { minor: -payment.amount.minor, currency: 'EUR' } },
          { accountId: clearingAccountId, amount: { minor: payment.amount.minor, currency: 'EUR' } },
        ],
        { description: 'Payment settlement', consumeReservationId: record.reservationId },
      );
      repositoryAccess.paymentLedger.set(payment.id, { postingGroupId: posting.postingGroupId });
      return true;
    } catch (error) {
      if (error instanceof LedgerError && error.code === 'insufficient_funds') return false;
      throw error;
    }
  }

  function reversePayment(payment: Payment): void {
    const record = repositoryAccess.paymentLedger.get(payment.id);
    if (!record?.postingGroupId) {
      throw new PaymentError('invalid_payment', 'Payment has no posting to reverse');
    }
    repository.reverse(record.postingGroupId);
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
    const store = getMutableStore();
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

  function samePayload(payment: Payment, submission: PaymentSubmission): boolean {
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
    const idempotencyKey = ownDataValue(submission, 'idempotencyKey');
    if (typeof idempotencyKey !== 'string' || idempotencyKey.trim().length === 0) {
      throw new PaymentError('invalid_payment', 'Payment details are invalid');
    }
    const store = getMutableStore();
    const prior = store.payments.find(
      (payment) =>
        payment.customerId === session.customerId &&
        payment.idempotencyKey === idempotencyKey,
    );
    const safeSubmission = normalizedSubmission(submission);
    if (prior) {
      if (!safeSubmission || !samePayload(prior, safeSubmission)) {
        throw new PaymentError('idempotency_conflict', 'Idempotency key was used for another payment');
      }
      return structuredClone(prior);
    }

    if (!safeSubmission) {
      throw new PaymentError('invalid_payment', 'Payment details are invalid');
    }
    validateSubmission(session, safeSubmission);
    const scheduledFor = canonicalScheduledFor(safeSubmission.scheduledFor);
    const account = store.accounts.find((candidate) => candidate.id === safeSubmission.sourceAccountId)!;
    const isScheduled = scheduledFor !== undefined && Date.parse(scheduledFor) > Date.parse(repository.getNow());
    if (!isScheduled && account.availableBalance.minor < safeSubmission.amount.minor) {
      throw new PaymentError('insufficient_funds', 'Available balance is too low for this payment');
    }
    const id = `payment-${String(store.payments.length + 1).padStart(4, '0')}`;
    const status: PaymentStatus = isScheduled ? 'scheduled' : 'pending';
    const payment: Payment = {
      id,
      customerId: session.customerId,
      sourceAccountId: account.id,
      beneficiaryId: safeSubmission.beneficiaryId,
      amount: { minor: safeSubmission.amount.minor, currency: safeSubmission.amount.currency },
      idempotencyKey,
      status,
      ...(scheduledFor !== undefined ? { scheduledFor } : {}),
      history: [{ status, at: repository.getNow(), description: 'Payment created' }],
    };

    if (!isScheduled && !reserveFunds(payment)) {
      throw new PaymentError('insufficient_funds', 'Available balance is too low for this payment');
    }
    store.payments.push(payment);
    return structuredClone(payment);
  }

  function getPayment(session: DemoSession, paymentId: string): Payment {
    return structuredClone(ownedPayment(session, paymentId));
  }

  function listPayments(session: DemoSession): Payment[] {
    authorize(session);
    return getMutableStore()
      .payments.filter((payment) => payment.customerId === session.customerId)
      .map((payment) => structuredClone(payment));
  }

  function processDuePayments(session: DemoSession): number {
    authorize(session);
    const now = Date.parse(repository.getNow());
    let processed = 0;
    for (const payment of getMutableStore().payments) {
      if (payment.customerId !== session.customerId) continue;
      if (payment.status !== 'scheduled' || Date.parse(payment.scheduledFor!) > now) continue;
      if (reserveFunds(payment)) {
        transition(payment, 'pending', 'Payment became due');
      } else {
        transition(payment, 'failed', 'Payment failed because funds were unavailable at the due time');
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
      if (!postPayment(payment)) {
        releaseReservation(payment);
        transition(payment, 'failed', 'Payment failed because funds were unavailable at posting');
        return structuredClone(payment);
      }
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
    reversePayment(payment);
    transition(payment, 'reversed', 'Payment reversed');
    return structuredClone(payment);
  }

  return {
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
