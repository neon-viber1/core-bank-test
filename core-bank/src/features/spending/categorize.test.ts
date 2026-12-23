import { describe, expect, it } from 'vitest';
import { categories, categorize } from './categorize.ts';

describe('categorize', () => {
  it.each([
    ['Green Basket Supermarket', 'Groceries'],
    ['Daily Fresh Grocery', 'Groceries'],
    ['Corner Cafe', 'Dining'],
    ['CORNER CAFE', 'Dining'],
    ['Trattoria Luna Restaurant', 'Dining'],
    ['City Transit Ticket', 'Transport'],
    ['Northside Fuel Station', 'Transport'],
    ['Urban Threads Clothing', 'Shopping'],
    ['Electricity Bill - Brightgrid', 'Bills & utilities'],
    ['StreamBox Subscription', 'Entertainment'],
    ['Central Pharmacy', 'Health'],
    ['XJ-4471 Services', 'Other'],
    ['Barber Studio', 'Other'],
  ])('puts %s in %s', (description, category) => {
    expect(categorize(description)).toBe(category);
  });

  it.each(['Barber Studio', 'Business Centre', 'Trainer Depot', 'Billiard Hall', 'Cafeteria9', 'Scafé', ''])(
    'does not match a rule word inside another word: "%s"',
    (description) => {
      expect(categorize(description)).toBe('Other');
    },
  );

  it('matches whole words next to punctuation, accents and repeated spaces', () => {
    expect(categorize('(cafe) 12')).toBe('Dining');
    expect(categorize('CAFÉ Lumen')).toBe('Dining');
    expect(categorize('Cafe\u0301 Lumen')).toBe('Dining');
    expect(categorize('Hillside Gas   Station')).toBe('Transport');
  });

  it('resolves a description matching several rules the same way every time', () => {
    for (const description of ['Gym Subscription', 'Subscription Gym']) {
      expect(categorize(description)).toBe('Health');
    }
    expect(categorize('Cinema Cafe')).toBe('Dining');
    expect(categorize('Cafe Internet Bill')).toBe('Bills & utilities');
  });

  it('offers exactly the agreed categories', () => {
    expect(categories).toEqual([
      'Groceries', 'Dining', 'Transport', 'Shopping', 'Bills & utilities', 'Entertainment', 'Health', 'Other',
    ]);
  });
});
