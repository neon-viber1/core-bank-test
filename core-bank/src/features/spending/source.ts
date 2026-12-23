import { getRepository, type DemoSession } from '../../mocks/repository/index.ts';
import { readSpendingRecords } from '../../mocks/spending/adapter.ts';
import type { SpendingRecord } from '../../mocks/spending/records.ts';

export type SpendingSource = (session: DemoSession) => Promise<SpendingRecord[]>;

/** Dispatched when the development controls change what a read would return. */
export const spendingChangedEvent = 'core-bank:spending-changed';

const repositorySource: SpendingSource = async (session) => readSpendingRecords(getRepository(), session);

let currentSource = repositorySource;

export const readSpending: SpendingSource = (session) => currentSource(session);

/** Lets the development server route reads through the demo scenarios. */
export function setSpendingSource(source: SpendingSource = repositorySource): void {
  currentSource = source;
}
