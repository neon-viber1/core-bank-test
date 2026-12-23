import { DemoSessionGate } from '../demo-pages/DemoSessionGate.tsx';
import { getSavingsGoalsAdapter } from '../../mocks/savings-goals/index.ts';
import { SavingsGoalsView } from './SavingsGoalsView.tsx';

export function SavingsGoalsPage() {
  return (
    <DemoSessionGate>
      {(session) => <SavingsGoalsView session={session} adapter={getSavingsGoalsAdapter()} />}
    </DemoSessionGate>
  );
}
