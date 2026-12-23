export const categories = [
  'Groceries',
  'Dining',
  'Transport',
  'Shopping',
  'Bills & utilities',
  'Entertainment',
  'Health',
  'Other',
] as const;

export type Category = (typeof categories)[number];

/** Matches any of the words or phrases only when no letter or digit touches either end. */
function words(...patterns: string[]): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${patterns.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
}

/**
 * Ordered rules on the purchase description. The first match wins, so a description
 * that matches several rules always gets the same category.
 */
const rules: ReadonlyArray<readonly [Exclude<Category, 'Other'>, RegExp]> = [
  ['Bills & utilities', words('bills?', 'electricity', 'utility', 'utilities', 'broadband', 'internet', 'insurance', 'mobile\\s+plan')],
  ['Health', words('pharmacy', 'pharmacies', 'chemist', 'clinic', 'dental', 'dentist', 'doctor', 'optician', 'physio', 'gym', 'fitness')],
  ['Transport', words('transit', 'fuel', 'petrol', 'gas\\s+station', 'taxi', 'bus', 'train', 'metro', 'tram', 'parking', 'railway')],
  ['Groceries', words('supermarket', 'grocery', 'groceries', 'greengrocer', 'bakery', 'butcher', 'market\\s+hall')],
  ['Dining', words('cafe', 'café', 'coffee', 'restaurant', 'trattoria', 'bistro', 'diner', 'pizzeria', 'bar', 'takeaway')],
  ['Entertainment', words('subscription', 'streaming', 'cinema', 'theatre', 'concert', 'museum', 'games?', 'arcade')],
  ['Shopping', words('clothing', 'apparel', 'shoes?', 'bookshop', 'books', 'electronics', 'homeware', 'furniture', 'boutique')],
];

export function categorize(description: string): Category {
  // Composed form, so an accented letter typed as two code points still matches.
  const text = description.normalize('NFC');
  return rules.find(([, pattern]) => pattern.test(text))?.[0] ?? 'Other';
}
