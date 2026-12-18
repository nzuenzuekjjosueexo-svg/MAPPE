import { useCallback, useEffect, useState } from 'react';
import {
  clearDeferredInstallPrompt,
  getDeferredInstallPrompt,
  subscribeAppInstalled,
  subscribeInstallPrompt,
  type BeforeInstallPromptEvent,
} from '../pwa';
import {
  canShowInstallAction,
  detectPWAPlatform,
  isEmbeddedContext,
  isStandaloneDisplay,
  type PWAPlatform,
} from '../utils/pwaPlatform';
import { isNativePlatform } from '../utils/native';

declare global {
  interface Navigator {
    standalone?: boolean;
  }
}

export interface PWAInstallState {
  canInstall: boolean;
  hasNativePrompt: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isEmbedded: boolean;
  platform: PWAPlatform;
  isStandalone: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

function readStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return isStandaloneDisplay({
    matchMediaStandalone: window.matchMedia('(display-mode: standalone)').matches,
    navigatorStandalone: window.navigator.standalone,
  });
}

function readPlatform(): PWAPlatform {
  if (typeof window === 'undefined') return 'desktop';
  return detectPWAPlatform({
    userAgent: window.navigator.userAgent,
    platform: window.navigator.platform,
    maxTouchPoints: window.navigator.maxTouchPoints,
    hasMSStream: 'MSStream' in window,
  });
}

function readEmbedded(): boolean {
  if (typeof window === 'undefined') return false;
  return isEmbeddedContext(() => window.self !== window.top);
}

export function usePWAInstall(): PWAInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    getDeferredInstallPrompt(),
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(readStandalone);
  const platform = readPlatform();
  const isIOS = platform === 'ios';
  const isEmbedded = readEmbedded();

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    setDeferredPrompt(getDeferredInstallPrompt());

    const unsubPrompt = subscribeInstallPrompt(setDeferredPrompt);
    const unsubInstalled = subscribeAppInstalled(() => {
      setDeferredPrompt(null);
      setIsInstalled(true);
    });

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = (e: MediaQueryListEvent) => {
      if (e.matches) setIsInstalled(true);
    };
    mediaQuery.addEventListener('change', handleDisplayChange);

    return () => {
      unsubPrompt();
      unsubInstalled();
      mediaQuery.removeEventListener('change', handleDisplayChange);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = deferredPrompt ?? getDeferredInstallPrompt();
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        clearDeferredInstallPrompt();
        setIsInstalled(true);
      }
      return outcome;
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  const nativeInstalled = isNativePlatform();
  const canInstall = nativeInstalled
    ? false
    : canShowInstallAction({ isStandalone: isInstalled });

  return {
    canInstall,
    hasNativePrompt: deferredPrompt !== null,
    isInstalled,
    isIOS,
    isEmbedded,
    platform,
    isStandalone: isInstalled,
    promptInstall,
  };
}
