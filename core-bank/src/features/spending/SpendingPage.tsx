import { useMemo, useState } from 'react';
import { getBudgetAdapter } from '../../mocks/budgets/index.ts';
import type { DemoSession } from '../../mocks/repository/index.ts';
import { createSpendingAdapter, type SpendingAdapter } from '../../mocks/spending/index.ts';
import { useDemoSession } from '../demo-pages/useDemoSession.ts';
import { BudgetPanel } from './BudgetPanel.tsx';
import { SpendingView } from './SpendingView.tsx';

// Spending follows the customer signed in on the other pages. With nobody signed in, it signs in
// the documented synthetic demo customer (see README) and keeps that session in memory.
const demoCustomerId = 'customer-ray-01';
const demoOneTimeCode = '246810';
let sharedAdapter: SpendingAdapter | undefined;
let sharedSession: DemoSession | null = null;

function getAdapter(): SpendingAdapter {
  sharedAdapter ??= createSpendingAdapter();
  return sharedAdapter;
}

export function SpendingPage() {
  const adapter = useMemo(getAdapter, []);
  const budgetAdapter = getBudgetAdapter();
  const repository = budgetAdapter.repository;
  const shared = useDemoSession();
  const [fallback, setFallback] = useState<DemoSession | null>(() => {
    if (shared) return null;
    if (!sharedSession || !repository.isActiveSession(sharedSession)) {
      sharedSession = repository.authenticate(demoCustomerId, demoOneTimeCode);
    }
    return sharedSession;
  });

  if (shared && fallback) setFallback(null);
  const session = shared ?? fallback;

  return (
    <SpendingView
      session={session}
      adapter={adapter}
      now={repository.getNow()}
      budgetPanel={<BudgetPanel adapter={budgetAdapter} />}
    />
  );
}
