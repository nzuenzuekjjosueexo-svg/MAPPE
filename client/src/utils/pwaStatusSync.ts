import type { GamePhase, RankTierId } from '../types';
import type { ExtendedAppView } from '../hooks/useGame';

export interface PwaStatusInput {
  appView: ExtendedAppView;
  isClaimed: boolean;
  rankTier: RankTierId | null;
  gamePhase: GamePhase | null;
  isMyTurn: boolean;
  reconnecting: boolean;
  hasPendingTournamentMatch: boolean;
  tutorialOpen: boolean;
}

export interface PwaStatusDescriptor {
  statusKey: string;
  rimColor: string;
  badgeDotColor: string | null;
  appBadgeCount: number;
}

const RANK_RIM: Record<RankTierId, string> = {
  bois: '#D4AF37',
  bronze: '#E08E45',
  argent: '#CBD5E1',
  or: '#FACC15',
  prestige: '#38BDF8',
};

export function derivePwaStatus(input: PwaStatusInput): PwaStatusDescriptor {
  const rimColor = input.rankTier ? RANK_RIM[input.rankTier] : '#D4AF37';

  if (input.reconnecting) {
    return {
      statusKey: 'reconnecting',
      rimColor,
      badgeDotColor: '#FB7185',
      appBadgeCount: 0,
    };
  }

  if (input.tutorialOpen) {
    return {
      statusKey: 'tutorial',
      rimColor,
      badgeDotColor: '#00D4FF',
      appBadgeCount: 0,
    };
  }

  if (input.appView === 'game' && input.gamePhase === 'playing' && input.isMyTurn) {
    return {
      statusKey: `turn-${input.rankTier ?? 'bois'}`,
      rimColor,
      badgeDotColor: '#00D4FF',
      appBadgeCount: 1,
    };
  }

  if (input.hasPendingTournamentMatch) {
    return {
      statusKey: `tmatch-${input.rankTier ?? 'bois'}`,
      rimColor,
      badgeDotColor: '#FACC15',
      appBadgeCount: 1,
    };
  }

  if (input.appView === 'game' || input.appView === 'waiting') {
    return {
      statusKey: `${input.appView}-${input.gamePhase ?? 'lobby'}-${input.rankTier ?? 'bois'}`,
      rimColor,
      badgeDotColor: '#10B981',
      appBadgeCount: 0,
    };
  }

  const authFlag = input.isClaimed ? 'auth' : 'guest';
  return {
    statusKey: `${authFlag}-${input.appView}-${input.rankTier ?? 'bois'}`,
    rimColor,
    badgeDotColor: input.isClaimed ? '#34D399' : null,
    appBadgeCount: 0,
  };
}

export function buildStatusFaviconDataUri(status: PwaStatusDescriptor): string {
  const dotMarkup = status.badgeDotColor
    ? `<circle cx="52" cy="12" r="8" fill="#0B0E14"/><circle cx="52" cy="12" r="5.5" fill="${status.badgeDotColor}"/>`
    : '';

  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
    '<defs><radialGradient id="f" cx="50%" cy="38%" r="72%">',
    '<stop offset="0%" stop-color="#14533C"/><stop offset="100%" stop-color="#072219"/>',
    '</radialGradient></defs>',
    '<rect width="64" height="64" rx="15" fill="#0B0E14"/>',
    `<rect x="4" y="4" width="56" height="56" rx="12" fill="url(#f)" stroke="${status.rimColor}" stroke-width="2.4"/>`,
    '<g transform="rotate(11 36 33)">',
    '<rect x="24" y="13" width="24" height="35" rx="4.5" fill="#151C28" stroke="#00D4FF" stroke-width="1.6"/>',
    '<path d="M36 24 L40 30.5 L36 37 L32 30.5 Z" fill="#00D4FF" fill-opacity="0.9"/>',
    '</g>',
    '<g transform="rotate(-7 27 34)">',
    '<rect x="14" y="14" width="26" height="37" rx="5" fill="#FAF7EE" stroke="#E5DEC9" stroke-width="1"/>',
    `<path d="M21.5 23 L23 18.5 L27 21 L31 18.5 L32.5 23 Z" fill="${status.rimColor}"/>`,
    '<text x="27" y="43.5" text-anchor="middle" font-family="Georgia,serif" font-weight="800" font-size="24" fill="#C1121F">3</text>',
    '</g>',
    dotMarkup,
    '</svg>',
  ].join('');

  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

let lastAppliedKey: string | null = null;

type NavigatorWithBadging = {
  setAppBadge?: (contents?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

export function applyPwaGlobalStatus(status: PwaStatusDescriptor): {
  changed: boolean;
  manifestUrl: string;
} {
  const manifestUrl = `/manifest.webmanifest?v=20261207&s=${encodeURIComponent(status.statusKey)}`;
  if (typeof document === 'undefined') {
    return { changed: false, manifestUrl };
  }

  const changed = lastAppliedKey !== status.statusKey;
  if (!changed) {
    return { changed: false, manifestUrl };
  }
  lastAppliedKey = status.statusKey;

  const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
  if (iconLink) {
    iconLink.href = buildStatusFaviconDataUri(status);
  }

  const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifestLink && manifestLink.getAttribute('href') !== manifestUrl) {
    manifestLink.setAttribute('href', manifestUrl);
  }

  if (typeof navigator !== 'undefined') {
    const nav = navigator as unknown as NavigatorWithBadging;
    if (status.appBadgeCount > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(status.appBadgeCount).catch(() => {});
    } else if (status.appBadgeCount === 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  }

  return { changed: true, manifestUrl };
}
