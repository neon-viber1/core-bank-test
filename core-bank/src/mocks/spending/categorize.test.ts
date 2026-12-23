import { describe, expect, it } from 'vitest';
import { categorize, categorizationRules, spendingCategories } from './categorize.ts';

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
  ])('%s -> %s', (description, category) => {
    expect(categorize(description)).toBe(category);
  });

  it('matches whole words only', () => {
    expect(categorize('Barber Studio')).toBe('Other');
    expect(categorize('Busybody Shop')).toBe('Other');
    expect(categorize('Wine Bar')).toBe('Dining');
    expect(categorize('Café Noir')).toBe('Dining');
  });

  it('is deterministic when several rules match: the earliest rule wins', () => {
    const description = 'Central Pharmacy Cafe Supermarket';
    const matching = categorizationRules.filter(({ pattern }) => pattern.test(description)).map(({ category }) => category);
    expect(matching.length).toBeGreaterThan(1);
    expect(categorize(description)).toBe(matching[0]);
    expect(categorize('Cinema Bar')).toBe('Dining');
    for (let i = 0; i < 5; i += 1) expect(categorize(description)).toBe('Health');
  });

  it('only returns the eight known categories', () => {
    expect(spendingCategories).toEqual(['Groceries', 'Dining', 'Transport', 'Shopping', 'Bills & utilities', 'Entertainment', 'Health', 'Other']);
    for (const rule of categorizationRules) expect(spendingCategories).toContain(rule.category);
  });
});
