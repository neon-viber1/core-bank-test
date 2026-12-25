import { getCardControlsAdapter } from '../../mocks/card-controls/index.ts';
import { DemoSessionGate } from '../demo-pages/DemoSessionGate.tsx';
import { CardControlsView } from './CardControlsView.tsx';

export function CardControlsPage() {
  return (
    <DemoSessionGate>
      {(session) => <CardControlsView session={session} adapter={getCardControlsAdapter()} />}
    </DemoSessionGate>
  );
}
