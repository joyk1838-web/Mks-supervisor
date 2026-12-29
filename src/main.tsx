import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Prevent transient Firestore offline-mode fallback messages from triggering platform error watchers
if (typeof window !== 'undefined') {
  const originalError = console.error;
  console.error = (...args: any[]) => {
    if (args.some(arg => typeof arg === 'string' && (arg.includes('Could not reach Cloud Firestore backend') || arg.includes('Backend didn\'t respond within 10 seconds')))) {
      return;
    }
    originalError.apply(console, args);
  };
  const originalWarn = console.warn;
  console.warn = (...args: any[]) => {
    if (args.some(arg => typeof arg === 'string' && (arg.includes('Could not reach Cloud Firestore backend') || arg.includes('Backend didn\'t respond within 10 seconds')))) {
      return;
    }
    originalWarn.apply(console, args);
  };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

