import { getSubscriptionsAdapter } from '../../mocks/subscriptions/index.ts';
import { DemoSessionGate } from '../demo-pages/DemoSessionGate.tsx';
import { SubscriptionsView } from './SubscriptionsView.tsx';

export function SubscriptionsPage() {
  return (
    <DemoSessionGate>
      {(session) => <SubscriptionsView session={session} adapter={getSubscriptionsAdapter()} />}
    </DemoSessionGate>
  );
}
