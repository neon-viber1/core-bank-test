import { useState } from 'react';

const sections = [
  { id: 'overview', label: 'Overview' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'payments', label: 'Payments' },
  { id: 'beneficiaries', label: 'Beneficiaries' },
  { id: 'activity', label: 'Activity' },
  { id: 'operations', label: 'Operations' },
] as const;

type SectionId = (typeof sections)[number]['id'];

function App() {
  const [activeSection, setActiveSection] = useState<SectionId>('overview');
  const activeLabel = sections.find(({ id }) => id === activeSection)?.label ?? 'Overview';

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#overview" onClick={() => setActiveSection('overview')}>
          <span className="brand-mark" aria-hidden="true">C</span>
          <span className="brand-name">Core Bank</span>
        </a>
        <nav className="primary-nav" aria-label="Primary navigation">
          {sections.map(({ id, label }) => (
            <a
              key={id}
              href={`#${id}`}
              aria-current={activeSection === id ? 'page' : undefined}
              onClick={() => setActiveSection(id)}
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="profile-chip" aria-label="Demo profile">
          <span className="profile-avatar" aria-hidden="true">R</span>
          <span>Ray Penber</span>
        </div>
      </header>

      <div className="simulation-banner" role="status">
        <span className="simulation-dot" aria-hidden="true" />
        <strong>Simulation</strong>
        <span>This portal uses fictional data. No real accounts or transactions.</span>
      </div>

      <main id={activeSection} className="main-content">
        <div className="page-heading">
          <div>
            <p className="eyebrow">CUSTOMER PORTAL</p>
            <h1>{activeSection === 'overview' ? 'Good morning, Ray' : activeLabel}</h1>
            <p className="page-subtitle">
              {activeSection === 'overview'
                ? 'Your simulated banking workspace is ready.'
                : `${activeLabel} workspace`}
            </p>
          </div>
          <span className="date-chip">DEMO ENVIRONMENT</span>
        </div>

        {activeSection === 'overview' ? (
          <section className="welcome-card" aria-labelledby="welcome-title">
            <div className="welcome-copy">
              <div className="welcome-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <path d="M3.5 9.5h17M5 9.5v9m4-9v9m6-9v9m4-9v9M3.5 20h17M12 4l8.5 4H3.5L12 4Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                </svg>
              </div>
              <p className="eyebrow">WELCOME TO YOUR PORTAL</p>
              <h2 id="welcome-title">A clear view of your banking, all in one place.</h2>
              <p className="welcome-description">
                This foundation is ready for simulated accounts, payments and activity. Choose a section to explore what is planned.
              </p>
            </div>
            <div className="welcome-art" aria-hidden="true">
              <span className="art-orbit orbit-one" />
              <span className="art-orbit orbit-two" />
              <span className="art-coin">€</span>
              <span className="art-spark spark-one">✦</span>
              <span className="art-spark spark-two">✦</span>
            </div>
          </section>
        ) : (
          <section className="placeholder-card" aria-labelledby="placeholder-title">
            <span className="placeholder-icon" aria-hidden="true">⌁</span>
            <p className="eyebrow">FOUNDATION PREVIEW</p>
            <h2 id="placeholder-title">{activeLabel} is a placeholder</h2>
            <p>This destination is part of the simulated portal, but its feature is not implemented yet.</p>
            <a href="#overview" onClick={() => setActiveSection('overview')}>Back to overview</a>
          </section>
        )}

        <section className="status-row" aria-label="Simulation information">
          <article className="status-card">
            <div className="status-icon status-icon-green" aria-hidden="true">✓</div>
            <div>
              <h2>Safe to explore</h2>
              <p>All activity is simulated</p>
            </div>
          </article>
          <article className="status-card">
            <div className="status-icon status-icon-blue" aria-hidden="true">⌘</div>
            <div>
              <h2>Built for a demo</h2>
              <p>No live banking connections</p>
            </div>
          </article>
          <article className="status-card">
            <div className="status-icon status-icon-amber" aria-hidden="true">↗</div>
            <div>
              <h2>Features are coming</h2>
              <p>Navigation previews are marked</p>
            </div>
          </article>
        </section>

        <footer className="page-footer">
          <span>Core Bank Simulation</span>
          <span>For demonstration only</span>
        </footer>
      </main>
    </div>
  );
}

export default App;
