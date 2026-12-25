import { DemoSessionGate } from '../demo-pages/DemoSessionGate.tsx';
import { getMonthlyStatementAdapter } from '../../mocks/monthly-statement/index.ts';
import { MonthlyStatementView } from './MonthlyStatementView.tsx';

export function MonthlyStatementPage() {
  return (
    <DemoSessionGate>
      {(session) => <MonthlyStatementView session={session} adapter={getMonthlyStatementAdapter()} />}
    </DemoSessionGate>
  );
}
