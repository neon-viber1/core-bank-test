export type Money = {
  minor: number;
  currency: 'EUR';
};

export function createMoney(minor: number, currency: 'EUR' = 'EUR'): Money {
  if (!Number.isSafeInteger(minor)) {
    throw new TypeError('Money minor units must be a safe integer.');
  }

  return { minor, currency };
}
