import { StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AccountOverview } from './features/account-overview/AccountOverview.tsx';
import { createAccountOverviewAdapter, type Scenario } from './mocks/accounts/adapter.ts';
import type { DemoSession } from './mocks/repository/index.ts';

// Minimal development harness: the portal shell belongs to the foundation story.
const params = new URLSearchParams(location.search);
const adapter = createAccountOverviewAdapter({ latencyMs: 150 });
const scenario = params.get('scenario') as Scenario | null;
if (scenario) adapter.setScenario(scenario);
if (params.get('fail') === '1') adapter.failNext(2); // StrictMode runs the first request twice in development

function Harness() {
  const [role] = useState<DemoSession['role']>(params.get('role') === 'operations' ? 'operations' : 'customer');
  const session = useMemo<DemoSession>(
    () => ({ customerId: 'customer-ray-01', role, expiresAt: new Date(Date.now() + 3600_000).toISOString() }),
    [role],
  );
  return (
    <main style={{ padding: '1.5rem', background: '#f1f4f8', minHeight: '100vh' }}>
      <p style={{ fontWeight: 700, color: '#066b5e' }}>Core Bank · SIMULATION</p>
      <AccountOverview session={session} adapter={adapter} />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Harness />
  </StrictMode>,
);
