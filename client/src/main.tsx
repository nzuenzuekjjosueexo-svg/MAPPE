import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// [MODIF] Polices auto-hébergées localement (aucun appel tiers, compatible CSP strict et cache 1 an).
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PrefsProvider } from './prefs/PrefsContext';
import { registerServiceWorker } from './pwa';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <PrefsProvider>
        <App />
      </PrefsProvider>
    </ErrorBoundary>
  </StrictMode>,
);

// Installable et instantané à l'ouverture. Sans effet en développement.
registerServiceWorker();
