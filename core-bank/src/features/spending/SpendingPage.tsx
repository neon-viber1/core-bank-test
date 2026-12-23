import { useMemo, useState } from 'react';
import { getRepository, type DemoSession } from '../../mocks/repository/index.ts';
import { createSpendingAdapter, type SpendingAdapter } from '../../mocks/spending/index.ts';
import { SpendingView } from './SpendingView.tsx';

// The portal shell has no sign-in screen yet, so the Spending page signs in the
// documented synthetic demo customer (see README) and keeps the session in memory.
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
  const [session, setSession] = useState<DemoSession | null>(() => {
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
