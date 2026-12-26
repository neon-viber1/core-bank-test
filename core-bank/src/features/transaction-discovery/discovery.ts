export const sortFields = {
  default: 'Default order',
  date: 'Date',
  description: 'Description',
  amount: 'Amount',
} as const;

export type Discovery = {
  query: string;
  field: keyof typeof sortFields;
  direction: 'asc' | 'desc';
};

export const defaultDiscovery: Discovery = { query: '', field: 'default', direction: 'asc' };

type Transaction = { date: string; description: string; amountMinor: number };

const descriptionOrder = new Intl.Collator('en-GB', { sensitivity: 'accent' });
const compare = {
  date: (a: Transaction, b: Transaction) => Date.parse(a.date) - Date.parse(b.date),
  description: (a: Transaction, b: Transaction) => descriptionOrder.compare(a.description, b.description),
  amount: (a: Transaction, b: Transaction) => a.amountMinor - b.amountMinor,
};

export function discoverTransactions<T extends Transaction>(
  transactions: readonly T[],
  { query, field, direction }: Discovery,
): readonly T[] {
  const search = query.trim().toLowerCase();
  const matches = search
    ? transactions.filter(({ description }) => description.toLowerCase().includes(search))
    : transactions;
  if (field === 'default') return matches;

  const compareField = compare[field];
  const order = direction === 'asc' ? 1 : -1;
  return [...matches].sort((a, b) => order * compareField(a, b));
}
