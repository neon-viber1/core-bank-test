import React from 'react';
import ReactDOM from 'react-dom/client';
import { PortalAuth } from './app/PortalAuth.tsx';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PortalAuth />
  </React.StrictMode>,
);

// Scenario controls exist only in the development server; Vite removes this branch from production builds.
if (import.meta.env.DEV) {
  void import('./app/development.ts');
}
