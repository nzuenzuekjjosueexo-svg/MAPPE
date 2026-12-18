import type { AccountStatus, RankInfo } from '../types';
import type { ExtendedAppView } from '../hooks/useGame';
import { haptics } from '../utils/haptics';
import { rankStyle } from '../utils/rank';
import { PlayerAvatar } from './PlayerBadgeParts';
import {
  IconArrowLeft,
  IconCards,
  IconCoin,
  IconHelp,
  IconMedal,
  IconShop,
  IconSliders,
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
  coins: number;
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
  playerName,
  account,
  rank,
  level,
  coins,
  connected,
  incomingFriendCount,
  onNavigate,
  onBackFromTables,
  onOpenFriends,
  onOpenRules,
  onOpenSettings,
}: MobileTopBarProps) {
  const badge = rankStyle(rank);
  const displayTitle = playerName.trim() || account?.displayName?.trim() || 'Invité';

  return (
    <header
      className="lg:hidden sticky top-0 z-30 bg-[#0d0f14]/94 backdrop-blur-md border-b border-white/8"
      style={{
        paddingTop: 'var(--sat)',
        paddingLeft: 'max(0.75rem, var(--sal))',
        paddingRight: 'max(0.75rem, var(--sar))',
      }}
    >
      <div className="h-[52px] flex items-center justify-between gap-2">
        {activeView === 'tables' ? (
          <button
            type="button"
            onClick={() => {
              haptics.buzz('select');
              onBackFromTables();
            }}
            className="inline-flex items-center gap-2 min-h-[40px] pr-2 text-slate-50 active:scale-[0.98] transition-transform min-w-0"
          >
            <span className="w-8 h-8 rounded-xl bg-white/8 grid place-items-center shrink-0">
              <IconArrowLeft className="w-4 h-4" />
            </span>
            <span className="text-sm font-display font-bold truncate">Tables ouvertes</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              haptics.buzz('select');
              onNavigate('profile');
            }}
            aria-label="Ouvrir mon profil"
            className="flex items-center gap-2 min-h-[40px] max-w-[48vw] text-left rounded-xl pr-2 active:scale-[0.98] transition-transform min-w-0"
          >
            <PlayerAvatar
              size="sm"
              name={displayTitle}
              avatarUrl={account?.avatarUrl}
              avatarFrame={account?.avatarFrame}
            />
            <div className="min-w-0 leading-tight">
              <div className="text-[0.8rem] font-display font-bold text-slate-50 truncate">
                {displayTitle}
              </div>
              <div className="text-[0.65rem] text-[#8D98A8] truncate">
                <span className={badge.textClass}>{badge.label}</span>
                <span> · Niv. {level}</span>
              </div>
            </div>
          </button>
        )}

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!connected}
            onClick={() => {
              haptics.buzz('select');
              onNavigate('shop');
            }}
            aria-label="Ouvrir la boutique"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-xl bg-[#171a24] border border-amber-400/25 text-xs font-bold text-amber-200 tabular-nums active:scale-95 transition-transform disabled:opacity-45"
          >
            <IconCoin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>{coins}</span>
          </button>

          <button
            type="button"
            disabled={!connected}
            onClick={() => {
              haptics.buzz('select');
              onOpenFriends();
            }}
            aria-label="Amis"
            className="relative w-10 h-10 rounded-xl grid place-items-center text-[#00D4FF] active:bg-white/10 transition disabled:opacity-40"
          >
            <IconUser className="w-[18px] h-[18px]" />
            {incomingFriendCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-400 text-[#09121B] text-[9px] font-extrabold leading-[15px] text-center">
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
            className="w-10 h-10 rounded-xl grid place-items-center text-slate-300 active:bg-white/10 transition"
          >
            <IconHelp className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.buzz('select');
              onOpenSettings();
            }}
            aria-label="Réglages"
            className="w-10 h-10 rounded-xl grid place-items-center text-slate-300 active:bg-white/10 transition"
          >
            <IconSliders className="w-[18px] h-[18px]" />
          </button>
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
    icon: (active: boolean) => React.ReactNode;
  }> = [
    {
      id: 'home',
      label: 'Jouer',
      icon: () => <IconCards className="w-5 h-5" />,
    },
    {
      id: 'tournaments',
      label: 'Tournois',
      disabled: !connected,
      icon: () => <IconTrophy className="w-5 h-5" />,
    },
    {
      id: 'leaderboard',
      label: 'Classement',
      disabled: !connected,
      dot: hasPendingSeasonReward,
      icon: () => <IconMedal className="w-5 h-5" />,
    },
    {
      id: 'shop',
      label: 'Boutique',
      disabled: !connected,
      badge: pendingPacksCount > 0 ? pendingPacksCount : undefined,
      icon: () => <IconShop className="w-5 h-5" />,
    },
    {
      id: 'profile',
      label: 'Profil',
      dot: dailyGiftAvailable,
      icon: () => <IconUser className="w-5 h-5" />,
    },
  ];

  return (
    <nav
      aria-label="Navigation principale"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#11141d]/96 backdrop-blur-md border-t border-white/10"
      style={{
        paddingBottom: 'var(--sab)',
        paddingLeft: 'var(--sal)',
        paddingRight: 'var(--sar)',
      }}
    >
      <div className="grid grid-cols-5 h-[58px]">
        {tabs.map((tab) => {
          const isActive = normalized === tab.id;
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
                'relative flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors active:scale-95 disabled:opacity-40',
                isActive ? 'text-[#00D4FF]' : 'text-[#8D98A8]',
              ].join(' ')}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 w-7 h-0.5 rounded-full bg-[#00D4FF]"
                />
              )}
              <span className="relative">
                {tab.icon(isActive)}
                {tab.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-400 text-[#09121B] text-[9px] font-extrabold leading-[15px] text-center">
                    {tab.badge}
                  </span>
                )}
                {tab.badge === undefined && tab.dot && (
                  <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-400" />
                )}
              </span>
              <span className="text-[10.5px] font-semibold tracking-tight leading-none whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
