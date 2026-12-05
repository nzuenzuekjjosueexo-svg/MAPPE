export type PWAPlatform = 'ios' | 'android' | 'desktop';

export function detectPWAPlatform({
  userAgent,
  platform = '',
  maxTouchPoints = 0,
  hasMSStream = false,
}: {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  hasMSStream?: boolean;
}): PWAPlatform {
  if ((/iPad|iPhone|iPod/.test(userAgent) && !hasMSStream) || (platform === 'MacIntel' && maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(userAgent)) {
    return 'android';
  }
  return 'desktop';
}

export function isStandaloneDisplay({
  matchMediaStandalone,
  navigatorStandalone = false,
}: {
  matchMediaStandalone: boolean;
  navigatorStandalone?: boolean;
}): boolean {
  return matchMediaStandalone || navigatorStandalone === true;
}

export function isEmbeddedContext(check: () => boolean): boolean {
  try {
    return check();
  } catch {
    return true;
  }
}

export function canShowInstallAction({
  isStandalone,
}: {
  isStandalone: boolean;
}): boolean {
  return !isStandalone;
}
