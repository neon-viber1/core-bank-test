import type { ReactNode } from 'react';
import type { DemoSession } from '../../mocks/repository/index.ts';
import { demoCustomers, getDemoCustomerName, signInDemoCustomer, signOutDemoCustomer } from './session.ts';
import { useDemoSession } from './useDemoSession.ts';
import './demo-pages.css';

/** Renders its children only for an active customer demo session; otherwise offers to start one. */
export function DemoSessionGate({ children }: { children: (session: DemoSession) => ReactNode }) {
  const session = useDemoSession();

  if (!session) {
    return (
      <section className="dp__card" aria-labelledby="dp-sign-in-title">
        <h2 id="dp-sign-in-title">Start a demo session</h2>
        <p>You are signed out. Sign in as a synthetic demo customer to see and change their data.</p>
        <div className="dp__actions">
          {demoCustomers.map(({ id, name }) => (
            <button key={id} type="button" className="dp__button" onClick={() => signInDemoCustomer(id)}>
              Sign in as {name} (demo)
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className="dp">
      <div className="dp__session">
        <p>Signed in as <strong>{getDemoCustomerName(session)}</strong> (demo)</p>
        <button type="button" className="dp__button dp__button--secondary" onClick={signOutDemoCustomer}>Sign out</button>
      </div>
      {/* Keyed so that no form input or loaded data carries over to another session. */}
      <div className="dp" key={`${session.customerId}:${session.expiresAt}`}>{children(session)}</div>
    </div>
  );
}
