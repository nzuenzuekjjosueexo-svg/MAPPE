import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export function isNativePlatform(): boolean {
  try {
    return typeof window !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  try {
    return isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function initNativeChrome(): Promise<void> {
  if (!isNativePlatform()) return;
  if (isNativeAndroid()) {
    try {
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setStyle({ style: Style.Dark });
      await StatusBar.setBackgroundColor({ color: '#0D0F14' });
    } catch {
      /* Ignore on unsupported Android versions */
    }
  }
  try {
    await SplashScreen.hide();
  } catch {
    /* Ignore if already hidden */
  }
}

export function subscribeAppLifecycle(handlers: {
  onActive?: () => void;
  onBackground?: () => void;
}): () => void {
  if (!isNativePlatform()) return () => {};

  let disposed = false;
  let handle: PluginListenerHandle | null = null;

  void CapApp.addListener('appStateChange', ({ isActive }) => {
    if (disposed) return;
    if (isActive) handlers.onActive?.();
    else handlers.onBackground?.();
  }).then((listener) => {
    if (disposed) {
      void listener.remove();
    } else {
      handle = listener;
    }
  }).catch(() => {});

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

export function subscribeNativeNetwork(
  onStatus: (connected: boolean) => void,
): () => void {
  if (!isNativePlatform()) return () => {};

  let disposed = false;
  let handle: PluginListenerHandle | null = null;

  void Network.getStatus()
    .then((status) => {
      if (!disposed) onStatus(Boolean(status.connected));
    })
    .catch(() => {});

  void Network.addListener('networkStatusChange', (status) => {
    if (!disposed) onStatus(Boolean(status.connected));
  })
    .then((listener) => {
      if (disposed) {
        void listener.remove();
      } else {
        handle = listener;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

/**
 * Pile LIFO de gestionnaires pour le bouton Retour matériel Android.
 * Un gestionnaire retourne `true` s'il a consommé l'événement.
 */
type BackHandler = () => boolean;
const backHandlers: BackHandler[] = [];

export function registerBackHandler(handler: BackHandler): () => void {
  backHandlers.push(handler);
  return () => {
    const idx = backHandlers.lastIndexOf(handler);
    if (idx !== -1) backHandlers.splice(idx, 1);
  };
}

export function subscribeNativeBackButton(fallback: () => void): () => void {
  if (!isNativeAndroid()) return () => {};

  let disposed = false;
  let handle: PluginListenerHandle | null = null;

  void CapApp.addListener('backButton', () => {
    if (disposed) return;
    for (let i = backHandlers.length - 1; i >= 0; i -= 1) {
      try {
        if (backHandlers[i]()) return;
      } catch {
        /* Isolate handler errors */
      }
    }
    fallback();
  })
    .then((listener) => {
      if (disposed) {
        void listener.remove();
      } else {
        handle = listener;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

export async function exitNativeApp(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await CapApp.exitApp();
  } catch {
    /* Ignore */
  }
}
