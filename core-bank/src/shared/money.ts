export type Money = {
  minor: number;
  currency: 'EUR';
};

export function createMoney(minor: number, currency: string = 'EUR'): Money {
  if (currency !== 'EUR') {
    throw new TypeError('Money currency must be EUR.');
  }

  if (!Number.isSafeInteger(minor)) {
    throw new TypeError('Money minor units must be a safe integer.');
  }

  return { minor, currency };
}
