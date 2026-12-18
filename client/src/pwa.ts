/**
 * Enregistrement du service worker, capture précoce de l'invitation PWA et
 * synchronisation forcée du manifeste / des icônes lors des transitions d'état.
 */

import { isNativePlatform } from './utils/native';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const IS_VITE_HMR = Boolean(import.meta.hot);
const SW_UPDATE_THROTTLE_MS = 30_000;
export const SKIN_CACHE_NAME = 'lamappe-skins-v9';

const ICON_ASSET_URLS = [
  '/logo-emblem.png',
  '/favicon.svg?v=20261207',
  '/favicon-32.png?v=20261207',
  '/apple-touch-icon.png?v=20261207',
  '/icon-192.png?v=20261207',
  '/icon-512.png?v=20261207',
  '/icon-maskable-192.png?v=20261207',
  '/icon-maskable-512.png?v=20261207',
];

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let swRegistration: ServiceWorkerRegistration | null = null;
let lastSwUpdateCheckAt = 0;
let lastSyncedStatusKey: string | null = null;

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

function maybeCheckSwUpdate(): void {
  if (!swRegistration) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const now = Date.now();
  if (now - lastSwUpdateCheckAt < SW_UPDATE_THROTTLE_MS) return;
  lastSwUpdateCheckAt = now;
  void swRegistration.update().catch(() => {
    /* Ignorer hors ligne */
  });
}

export function forceSyncPwaAssets(statusKey: string, manifestUrl: string): void {
  if (isNativePlatform()) return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (IS_VITE_HMR) return;
  if (lastSyncedStatusKey === statusKey) return;
  lastSyncedStatusKey = statusKey;

  const target = navigator.serviceWorker.controller ?? swRegistration?.active ?? null;
  if (target) {
    target.postMessage({
      type: 'REFRESH_PWA_ASSETS',
      statusKey,
      manifestUrl,
      iconUrls: ICON_ASSET_URLS,
    });
  }

  maybeCheckSwUpdate();
}

export function requestSwCacheSkinPack(urls: readonly string[]): void {
  if (isNativePlatform()) return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (IS_VITE_HMR) return;
  const filtered = urls.filter((u) => typeof u === 'string' && u.startsWith('/skins/'));
  if (filtered.length === 0) return;

  const target = navigator.serviceWorker.controller ?? swRegistration?.active ?? null;
  if (target) {
    target.postMessage({ type: 'CACHE_SKIN_PACK', urls: filtered });
    return;
  }

  void navigator.serviceWorker.ready
    .then((reg) => {
      reg.active?.postMessage({ type: 'CACHE_SKIN_PACK', urls: filtered });
    })
    .catch(() => {
      /* Service worker indisponible. */
    });
}

export function registerServiceWorker(): void {
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  if (isNativePlatform()) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
    return;
  }
  if (IS_VITE_HMR) return;

  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        swRegistration = registration;
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              installing.postMessage('skip-waiting');
            }
          });
        });

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            maybeCheckSwUpdate();
          }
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
