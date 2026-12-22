import type { AccountStatus, RankInfo, XpProgress } from '../types';
import type { ExtendedAppView } from '../hooks/useGame';
import { haptics } from '../utils/haptics';
import {
  IconArrowLeft,
  IconCoin,
  IconHelp,
  IconMedal,
  IconShard,
  IconShop,
  IconSliders,
  IconStar,
  IconTrophy,
  IconUser,
} from './Icons';

export type HubView = 'home' | 'tables' | 'tournaments' | 'leaderboard' | 'shop' | 'profile';

export const HUB_VIEWS = new Set<string>([
  'home',
  'tables',
  'tournaments',
  'leaderboard',
  'shop',
  'profile',
]);

interface MobileTopBarProps {
  activeView: ExtendedAppView;
  playerName: string;
  account: AccountStatus | null;
  rank: RankInfo | null;
  level: number;
  xpProgress?: XpProgress | null;
  coins: number;
  shards?: number;
  connected: boolean;
  incomingFriendCount: number;
  onNavigate: (view: HubView) => void;
  onBackFromTables: () => void;
  onOpenFriends: () => void;
  onOpenRules: () => void;
  onOpenSettings: () => void;
}

export function MobileTopBar({
  activeView,
  level,
  xpProgress,
  coins,
  shards = 0,
  connected,
  incomingFriendCount,
  onNavigate,
  onBackFromTables,
  onOpenFriends,
  onOpenRules,
  onOpenSettings,
}: MobileTopBarProps) {
  const xpPct = xpProgress
    ? Math.max(8, Math.min(100, Math.round(xpProgress.fraction * 100)))
    : Math.min(100, Math.max(12, (level * 17) % 100));
  const xpLabel = xpProgress
    ? xpProgress.isMaxLevel
      ? `Niv. ${level} MAX`
      : `${xpProgress.xpIntoLevel}/${xpProgress.xpForNextLevel}`
    : `Niv. ${level}`;

  return (
    <header
      className="sticky top-0 z-30 arcade-top-bar"
      style={{
        paddingTop: 'var(--sat)',
        paddingLeft: 'max(0.75rem, var(--sal))',
        paddingRight: 'max(0.75rem, var(--sar))',
      }}
    >
      <div className="max-w-5xl mx-auto h-[56px] flex items-center justify-between gap-2 sm:gap-3">
        {activeView === 'tables' ? (
          <button
            type="button"
            onClick={() => {
              haptics.buzz('select');
              onBackFromTables();
            }}
            className="inline-flex items-center gap-2 min-h-[40px] pr-2 text-white active:scale-[0.97] transition-transform min-w-0"
          >
            <span className="arcade-btn-icon w-9 h-9 rounded-xl shrink-0">
              <IconArrowLeft className="w-4 h-4" />
            </span>
            <span className="text-sm font-display font-extrabold tracking-wide truncate">
              Tables ouvertes
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              haptics.buzz('select');
              onNavigate('profile');
            }}
            aria-label="Voir ma progression"
            className="relative flex items-center gap-0 min-h-[38px] max-w-[44vw] sm:max-w-[240px] w-full flex-1 sm:flex-none active:scale-[0.98] transition-transform"
          >
            <span className="relative z-10 w-8 h-8 -mr-2.5 rounded-full bg-gradient-to-b from-[#6fd0ff] to-[#0e74c8] border-2 border-white shadow-md grid place-items-center shrink-0">
              <IconStar className="w-4 h-4 text-[#ffe066]" />
            </span>
            <div className="relative flex-1 h-7 arcade-progress-track flex items-center justify-center pl-4 pr-2.5 min-w-[78px]">
              <div
                className="absolute inset-y-0 left-0 arcade-progress-fill-cyan transition-[width] duration-300"
                style={{ width: `${xpPct}%` }}
              />
              <span className="relative z-10 text-[11px] font-display font-extrabold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)] tabular-nums truncate">
                {xpLabel}
              </span>
            </div>
          </button>
        )}

        {/* Ressources : Éclats & Pièces + utilitaires compacts sur les écrans secondaires */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            disabled={!connected}
            onClick={() => {
              haptics.buzz('select');
              onNavigate('shop');
            }}
            aria-label="Éclats — ouvrir la boutique"
            className="arcade-resource-pill relative flex items-center h-7 sm:h-8 pl-2 pr-2.5 sm:pr-3 gap-1.5 text-xs sm:text-sm font-display font-extrabold text-white tabular-nums active:scale-95 transition-transform disabled:opacity-50"
          >
            <IconShard className="w-4 h-4 text-fuchsia-400 drop-shadow-[0_1px_2px_rgba(232,121,249,0.6)] shrink-0" />
            <span>{shards}</span>
          </button>

          <button
            type="button"
            disabled={!connected}
            onClick={() => {
              haptics.buzz('select');
              onNavigate('shop');
            }}
            aria-label="Pièces — ouvrir la boutique"
            className="arcade-resource-pill relative flex items-center h-7 sm:h-8 pl-2 pr-2.5 sm:pr-3 gap-1.5 text-xs sm:text-sm font-display font-extrabold text-[#ffe478] tabular-nums active:scale-95 transition-transform disabled:opacity-50"
          >
            <IconCoin className="w-4 h-4 text-amber-300 drop-shadow-[0_1px_2px_rgba(251,191,36,0.65)] shrink-0" />
            <span>{coins}</span>
          </button>

          <div className="hidden sm:flex items-center gap-1.5 ml-1">
            <button
              type="button"
              disabled={!connected}
              onClick={() => {
                haptics.buzz('select');
                onOpenFriends();
              }}
              aria-label="Amis"
              className="arcade-btn-icon w-9 h-9 rounded-xl shrink-0"
            >
              <IconUser className="w-4 h-4" />
              {incomingFriendCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 border border-white text-white text-[9px] font-black leading-[14px] text-center">
                  {incomingFriendCount > 9 ? '9+' : incomingFriendCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                haptics.buzz('select');
                onOpenRules();
              }}
              aria-label="Règles du jeu"
              className="arcade-btn-icon w-9 h-9 rounded-xl shrink-0"
            >
              <IconHelp className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                haptics.buzz('select');
                onOpenSettings();
              }}
              aria-label="Réglages"
              className="arcade-btn-icon w-9 h-9 rounded-xl shrink-0"
            >
              <IconSliders className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

interface MobileBottomNavProps {
  activeView: ExtendedAppView;
  connected: boolean;
  pendingPacksCount?: number;
  hasPendingSeasonReward?: boolean;
  dailyGiftAvailable?: boolean;
  onNavigate: (view: HubView) => void;
}

export function MobileBottomNav({
  activeView,
  connected,
  pendingPacksCount = 0,
  hasPendingSeasonReward = false,
  dailyGiftAvailable = false,
  onNavigate,
}: MobileBottomNavProps) {
  const normalized: HubView =
    activeView === 'tables' ? 'home' : ((activeView as HubView) ?? 'home');

  const tabs: Array<{
    id: HubView;
    label: string;
    disabled?: boolean;
    badge?: string | number;
    dot?: boolean;
    center?: boolean;
    icon: (active: boolean) => React.ReactNode;
  }> = [
    {
      id: 'shop',
      label: 'Boutique',
      disabled: !connected,
      badge: pendingPacksCount > 0 ? pendingPacksCount : undefined,
      icon: () => <IconShop className="w-6 h-6" />,
    },
    {
      id: 'profile',
      label: 'Profil',
      dot: dailyGiftAvailable,
      icon: () => <IconUser className="w-6 h-6" />,
    },
    {
      id: 'home',
      label: 'JOUER',
      center: true,
      icon: () => (
        <img
          src="/assets/ui/card-badge.jpg"
          alt="Jouer"
          className="w-full h-full object-cover"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
      ),
    },
    {
      id: 'leaderboard',
      label: 'Classement',
      disabled: !connected,
      dot: hasPendingSeasonReward,
      icon: () => <IconMedal className="w-6 h-6" />,
    },
    {
      id: 'tournaments',
      label: 'Tournois',
      disabled: !connected,
      dot: hasPendingSeasonReward,
      icon: () => <IconTrophy className="w-6 h-6" />,
    },
  ];

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed bottom-0 inset-x-0 z-40 arcade-bottom-nav"
      style={{
        paddingBottom: 'var(--sab)',
        paddingLeft: 'var(--sal)',
        paddingRight: 'var(--sar)',
      }}
    >
      <div className="max-w-5xl mx-auto grid grid-cols-5 h-[66px] items-end px-1 sm:px-4">
        {tabs.map((tab) => {
          const isActive = normalized === tab.id;
          if (tab.center) {
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  if (tab.id === activeView) return;
                  haptics.buzz('select');
                  onNavigate(tab.id);
                }}
                className="relative flex flex-col items-center justify-end pb-1.5 min-h-[66px] group active:scale-95 transition-transform"
              >
                <span
                  className={[
                    'absolute -top-6 w-14 h-14 sm:-top-7 sm:w-[60px] sm:h-[60px] rounded-2xl overflow-hidden border-[3px] shadow-[0_6px_0_#041827,0_10px_20px_rgba(0,0,0,0.45)] transition-transform bg-[#0b2538] grid place-items-center',
                    isActive
                      ? 'border-[#ffe066] scale-105'
                      : 'border-[#5ecbff] group-hover:scale-105',
                  ].join(' ')}
                >
                  {tab.icon(isActive)}
                </span>
                <span
                  className={[
                    'text-[11px] font-display font-black tracking-wider leading-none uppercase mt-auto mb-0.5 relative z-10',
                    isActive ? 'text-[#ffe066]' : 'text-white',
                  ].join(' ')}
                >
                  {tab.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={tab.id}
              type="button"
              disabled={tab.disabled}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                if (tab.id === activeView) return;
                haptics.buzz('select');
                onNavigate(tab.id);
              }}
              className={[
                'relative flex flex-col items-center justify-center gap-1 h-[62px] rounded-t-2xl transition-colors active:scale-95 disabled:opacity-40',
                isActive
                  ? 'text-[#ffe066] bg-[#14476e]/70'
                  : 'text-[#b8e0ff] hover:text-white',
              ].join(' ')}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 w-10 h-1 rounded-full bg-[#ffe066]"
                />
              )}
              <span className="relative">
                {tab.icon(isActive)}
                {tab.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 border-2 border-white text-white text-[9px] font-black leading-[14px] text-center shadow">
                    {tab.badge}
                  </span>
                )}
                {tab.badge === undefined && tab.dot && (
                  <span className="absolute -top-1 -right-1.5 w-3 h-3 rounded-full bg-rose-500 border-2 border-white shadow" />
                )}
              </span>
              <span className="text-[10.5px] sm:text-xs font-display font-extrabold tracking-tight leading-none whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
