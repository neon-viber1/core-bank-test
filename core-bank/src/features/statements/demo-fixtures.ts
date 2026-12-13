import type { LedgerEntry, RepositoryStore } from '../../mocks/repository/index.ts';

const demoTransactions = [
  ['ledger-feb-credit', 12_345, 'Monthly salary', '2026-02-01T00:00:00.000Z'],
  ['ledger-feb-debit', -2_500, 'Card purchase', '2026-02-14T10:30:00.000Z'],
  ['ledger-feb-interest', 5, 'Savings interest', '2026-02-28T23:59:59.999Z'],
] as const;

export function seedStatementDemoRows(
  store: RepositoryStore,
  includeLongDescription = false,
): void {
  let netMinor = 0;
  const seededEntries: LedgerEntry[] = [];
  for (const [id, amountMinor, description, createdAt] of demoTransactions) {
    netMinor += amountMinor;
    const postingGroupId = `posting-${id}`;
    const rowDescription = includeLongDescription && id === 'ledger-feb-credit'
      ? `${description} ${'description'.repeat(32)}`
      : description;
    seededEntries.push(
      {
        id,
        postingGroupId,
        accountId: 'acct-checking-01',
        amount: { minor: amountMinor, currency: 'EUR' },
        status: 'posted',
        description: rowDescription,
        createdAt,
      },
      {
        id: `${id}-clearing`,
        postingGroupId,
        accountId: 'acct-clearing-eur',
        amount: { minor: -amountMinor, currency: 'EUR' },
        status: 'posted',
        description: `Clearing for ${description}`,
        createdAt,
      },
    );
  }

  store.ledgerEntries = [...store.ledgerEntries, ...seededEntries];

  const checkingAccount = store.accounts.find(({ id }) => id === 'acct-checking-01');
  if (!checkingAccount) throw new Error('The synthetic checking fixture is unavailable.');
  checkingAccount.currentBalance.minor += netMinor;
  checkingAccount.availableBalance.minor += netMinor;
}
