import type { Money } from '../../mocks/repository/index.ts';

/** Formats safe-integer EUR minor units exactly, without floating point division. */
export function formatMoney(money: Money): string {
  if (!Number.isSafeInteger(money.minor)) throw new RangeError('Money.minor must be a safe integer');
  const abs = Math.abs(money.minor);
  const major = Math.trunc(abs / 100).toLocaleString('en-US');
  const cents = String(abs % 100).padStart(2, '0');
  return `${money.minor < 0 ? '-' : ''}€${major}.${cents}`;
}

/** Signed amount for activity rows, e.g. "− €38.40" or "+ €2,120.00". */
export function formatSignedMoney(money: Money): string {
  const unsigned = formatMoney({ ...money, minor: Math.abs(money.minor) });
  return `${money.minor < 0 ? '−' : '+'} ${unsigned}`;
}
