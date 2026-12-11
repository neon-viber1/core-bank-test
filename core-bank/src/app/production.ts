const root = document.querySelector<HTMLElement>('#app');

if (!root) throw new Error('The application root is missing.');

root.innerHTML = `
  <header class="topbar">
    <a class="brand" href="/" aria-label="Core Bank home">Core Bank</a>
    <span class="environment-badge">Simulation</span>
  </header>
  <main class="production-notice">
    <div class="eyebrow">CORE BANK</div>
    <h1>Simulation environment</h1>
    <p>This application uses synthetic data and has no live banking connections.</p>
  </main>
`;

export {};
