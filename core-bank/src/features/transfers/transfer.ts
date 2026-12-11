import type { TransferPayload } from '../../mocks/transfers/adapter.ts';

export type TransferValues = {
  sourceAccountId: string;
  beneficiaryId: string;
  amount: string;
  reference: string;
};

export function parseEuroAmount(value: string) {
  const trimmed = value.trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(trimmed)) return null;

  if (trimmed.length > 40) return null;
  const [whole, fraction = ''] = trimmed.replace(',', '.').split('.');
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (minor > BigInt(Number.MAX_SAFE_INTEGER) || minor <= 0n) return null;
  return { minor: Number(minor), currency: 'EUR' as const };
}

export function validateTransfer(values: TransferValues): Partial<Record<keyof TransferValues, string>> {
  const errors: Partial<Record<keyof TransferValues, string>> = {};
  if (!values.sourceAccountId) errors.sourceAccountId = 'Choose a source account.';
  if (!values.beneficiaryId) errors.beneficiaryId = 'Choose a beneficiary.';
  if (!parseEuroAmount(values.amount)) errors.amount = 'Enter an amount greater than €0.00 with no more than two decimal places.';
  if (values.reference.length > 70) errors.reference = 'Keep the reference to 70 characters or fewer.';
  return errors;
}

export function createTransferPayload(values: TransferValues): TransferPayload {
  const amount = parseEuroAmount(values.amount);
  if (!amount) throw new Error('A valid EUR amount is required.');
  return {
    sourceAccountId: values.sourceAccountId,
    beneficiaryId: values.beneficiaryId,
    amount,
    reference: values.reference.trim(),
  };
}

export function formatEuro(money: { minor: number; currency: 'EUR' }): string {
  return new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(money.minor / 100);
}
