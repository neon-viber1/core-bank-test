export const spendingCategories = [
  'Groceries',
  'Dining',
  'Transport',
  'Shopping',
  'Bills & utilities',
  'Entertainment',
  'Health',
  'Other',
] as const;

export type SpendingCategory = (typeof spendingCategories)[number];

type Rule = { category: Exclude<SpendingCategory, 'Other'>; pattern: RegExp };

/** Builds a case-insensitive pattern that matches whole words only, so "bar" never matches "Barber". */
function words(...terms: string[]): RegExp {
  return new RegExp(`\\b(?:${terms.join('|')})\\b`, 'i');
}

/**
 * Ordered rules. When a description matches several rules the earliest rule wins,
 * so the result never depends on anything but this list.
 */
export const categorizationRules: readonly Rule[] = [
  { category: 'Health', pattern: words('pharmacy', 'chemist', 'clinic', 'dentist', 'dental', 'doctor', 'medical', 'optician', 'hospital', 'physio', 'physiotherapy') },
  { category: 'Bills & utilities', pattern: words('bill', 'bills', 'electricity', 'utility', 'utilities', 'water', 'broadband', 'internet', 'insurance', 'telecom') },
  { category: 'Groceries', pattern: words('supermarket', 'grocery', 'groceries', 'grocer', 'greengrocer', 'bakery', 'butcher', 'fishmonger') },
  { category: 'Transport', pattern: words('transit', 'fuel', 'petrol', 'taxi', 'train', 'bus', 'metro', 'tram', 'parking', 'toll') },
  { category: 'Dining', pattern: words('cafe', 'restaurant', 'trattoria', 'bistro', 'pizzeria', 'diner', 'bar', 'pub', 'coffee', 'takeaway', 'sushi') },
  { category: 'Entertainment', pattern: words('subscription', 'streaming', 'cinema', 'theatre', 'theater', 'concert', 'gaming', 'games', 'music', 'museum') },
  { category: 'Shopping', pattern: words('clothing', 'apparel', 'shoes', 'boutique', 'electronics', 'furniture', 'bookshop', 'hardware', 'toys') },
];

function normalize(description: string): string {
  // "Café" must match "cafe": strip combining accents before matching.
  return description.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
}

/** Categorizes using the purchase description only. Unmatched descriptions are "Other". */
export function categorize(description: string): SpendingCategory {
  const text = normalize(description);
  return categorizationRules.find(({ pattern }) => pattern.test(text))?.category ?? 'Other';
}
