import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Scenario controls exist only in the development server; Vite removes this branch from production builds.
if (import.meta.env.DEV) {
  void import('./app/development.ts');
}
