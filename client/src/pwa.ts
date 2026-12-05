/**
 * Enregistrement du service worker et capture précoce de l'invitation PWA.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const IS_VITE_HMR = Boolean(import.meta.hot);

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(prompt: BeforeInstallPromptEvent | null) => void>();
const installedListeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    for (const listener of promptListeners) listener(deferredPrompt);
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    for (const listener of promptListeners) listener(null);
    for (const listener of installedListeners) listener();
  });
}

export function getDeferredInstallPrompt(): BeforeInstallPromptEvent | null {
  return deferredPrompt;
}

export function clearDeferredInstallPrompt(): void {
  deferredPrompt = null;
  for (const listener of promptListeners) listener(null);
}

export function subscribeInstallPrompt(
  listener: (prompt: BeforeInstallPromptEvent | null) => void,
): () => void {
  promptListeners.add(listener);
  return () => {
    promptListeners.delete(listener);
  };
}

export function subscribeAppInstalled(listener: () => void): () => void {
  installedListeners.add(listener);
  return () => {
    installedListeners.delete(listener);
  };
}

export function registerServiceWorker(): void {
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  if (IS_VITE_HMR) return;

  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              installing.postMessage('skip-waiting');
            }
          });
        });
      })
      .catch(() => {
        /* Sans PWA, le jeu reste accessible normalement. */
      });
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
