import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { initServiceWorkerAutoUpdate } from './pwa/registerServiceWorker.ts';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Missing #root mount element');
}

initServiceWorkerAutoUpdate();

createRoot(rootEl).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
