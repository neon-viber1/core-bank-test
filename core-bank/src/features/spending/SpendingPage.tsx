import { useMemo, useState } from 'react';
import { getRepository, type DemoSession } from '../../mocks/repository/index.ts';
import { createSpendingAdapter, type SpendingAdapter } from '../../mocks/spending/index.ts';
import { SpendingView } from './SpendingView.tsx';
import { getDemoSession } from '../demo-pages/session.ts';

// Spending follows the customer signed in on the other pages. With nobody signed in, it signs in
// the documented synthetic demo customer (see README) and keeps that session in memory.
const demoCustomerId = 'customer-ray-01';
const demoOneTimeCode = '246810';
let sharedAdapter: SpendingAdapter | undefined;
let sharedSession: DemoSession | null = null;

export function clearSpendingSession(): void {
  if (sharedSession) getRepository().revokeSession(sharedSession);
  sharedSession = null;
}

function getAdapter(): SpendingAdapter {
  sharedAdapter ??= createSpendingAdapter();
  return sharedAdapter;
}

export function SpendingPage() {
  const adapter = useMemo(getAdapter, []);
  const [session, setSession] = useState<DemoSession | null>(() => {
    const shared = getDemoSession();
    if (shared) return shared;
    const repository = getRepository();
    if (!sharedSession || !repository.isActiveSession(sharedSession)) {
      sharedSession = repository.authenticate(demoCustomerId, demoOneTimeCode);
    }
    return sharedSession;
  });

  return (
    <SpendingView
      session={session}
      adapter={adapter}
      now={getRepository().getNow()}
      onSignIn={() => {
        sharedSession = getRepository().authenticate(demoCustomerId, demoOneTimeCode);
        setSession(sharedSession);
      }}
    />
  );
}
