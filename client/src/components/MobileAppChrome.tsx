import type { AccountStatus, RankInfo, XpProgress } from '../types';
import type { ExtendedAppView } from '../hooks/useGame';
import { haptics } from '../utils/haptics';
import { useI18n } from '../i18n';
import { BrandLogo } from './BrandLogo';
import {
  IconArrowLeft,
  IconCoin,
  IconHelp,
  IconMedal,
  IconShard,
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
  const { t } = useI18n();
  const xpPct = xpProgress
    ? Math.max(6, Math.min(100, Math.round(xpProgress.fraction * 100)))
    : Math.min(100, Math.max(12, (level * 17) % 100));
  const xpLabel = xpProgress
    ? xpProgress.isMaxLevel
      ? `${t.common.levelShort} ${level} ${t.common.max.toLowerCase()}`
      : `${t.common.levelShort} ${level} · ${xpProgress.xpIntoLevel}/${xpProgress.xpForNextLevel}`
    : `${t.common.levelShort} ${level}`;

  return (
    <header
      className="sticky top-0 z-30 bg-[#070b0d]/92 backdrop-blur-xl border-b border-white/[0.075]"
      style={{
        paddingTop: 'var(--sat)',
        paddingLeft: 'max(0.75rem, var(--sal))',
        paddingRight: 'max(0.75rem, var(--sar))',
      }}
    >
      <div className="max-w-5xl mx-auto h-[52px] flex items-center justify-between gap-3">
        {activeView === 'tables' ? (
          <button
            type="button"
            onClick={() => {
              haptics.buzz('select');
              onBackFromTables();
            }}
            className="inline-flex items-center gap-2.5 min-h-[40px] pr-2 text-slate-100 hover:text-white active:scale-[0.98] transition min-w-0"
          >
            <span className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/[0.1] grid place-items-center shrink-0">
              <IconArrowLeft className="w-4 h-4" />
            </span>
            <span className="text-sm font-display font-bold tracking-tight truncate">
              {t.nav.openTables}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              haptics.buzz('select');
              onNavigate('profile');
            }}
            aria-label={t.nav.viewProgressAria}
            className="inline-flex items-center gap-2.5 min-h-[40px] max-w-[52vw] sm:max-w-[240px] flex-1 sm:flex-none active:scale-[0.98] transition-transform min-w-0"
          >
            <span className="w-7 h-7 rounded-lg bg-emerald-500/12 border border-[#D4AF37]/30 grid place-items-center text-[11px] font-mono font-bold text-[#f3dfb0] tabular-nums shrink-0">
              {level}
            </span>
            <div className="flex flex-col gap-1 min-w-0 flex-1 text-left">
              <span className="text-[11px] font-medium text-[#c5d0ce] tabular-nums leading-none truncate">
                {xpLabel}
              </span>
              <div className="h-[3px] rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-[#D4AF37] transition-[width] duration-300"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>
          </button>
        )}

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!connected}
            onClick={() => {
              haptics.buzz('select');
              onNavigate('shop');
            }}
            aria-label={t.nav.shardsShopAria}
            className="inline-flex items-center h-9 px-2 gap-1.5 rounded-lg hover:bg-white/[0.06] text-xs font-mono font-semibold text-slate-200 tabular-nums transition active:scale-95 disabled:opacity-45 whitespace-nowrap"
          >
            <IconShard className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
            <span>{shards}</span>
          </button>

          <button
            type="button"
            disabled={!connected}
            onClick={() => {
              haptics.buzz('select');
              onNavigate('shop');
            }}
            aria-label={t.nav.coinsShopAria}
            className="inline-flex items-center h-9 px-2 gap-1.5 rounded-lg hover:bg-white/[0.06] text-xs font-mono font-semibold text-[#f3dfb0] tabular-nums transition active:scale-95 disabled:opacity-45 whitespace-nowrap"
          >
            <IconCoin className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
            <span>{coins}</span>
          </button>

          <div className="hidden sm:flex items-center gap-1.5 pl-2 ml-1 border-l border-white/[0.08]">
            <button
              type="button"
              disabled={!connected}
              onClick={() => {
                haptics.buzz('select');
                onOpenFriends();
              }}
              aria-label={t.nav.friends}
              className="relative w-8 h-8 rounded-lg btn-secondary shrink-0"
            >
              <IconUser className="w-4 h-4" />
              {incomingFriendCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold leading-[16px] text-center">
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
              aria-label={t.nav.rules}
              className="w-8 h-8 rounded-lg btn-secondary shrink-0"
            >
              <IconHelp className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                haptics.buzz('select');
                onOpenSettings();
              }}
              aria-label={t.nav.settings}
              className="w-8 h-8 rounded-lg btn-secondary shrink-0"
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
  const { t } = useI18n();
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
      label: t.nav.shop,
      disabled: !connected,
      badge: pendingPacksCount > 0 ? pendingPacksCount : undefined,
      icon: () => <IconShop className="w-5 h-5" />,
    },
    {
      id: 'profile',
      label: t.nav.profile,
      dot: dailyGiftAvailable,
      icon: () => <IconUser className="w-5 h-5" />,
    },
    {
      id: 'home',
      label: t.nav.play,
      center: true,
      icon: () => <BrandLogo className="w-full h-full rounded-xl" alt="La Mappe" />,
    },
    {
      id: 'leaderboard',
      label: t.nav.leaderboard,
      disabled: !connected,
      dot: hasPendingSeasonReward,
      icon: () => <IconMedal className="w-5 h-5" />,
    },
    {
      id: 'tournaments',
      label: t.nav.tournaments,
      disabled: !connected,
      dot: hasPendingSeasonReward,
      icon: () => <IconTrophy className="w-5 h-5" />,
    },
  ];

  return (
    <nav
      aria-label={t.nav.mainNavAria}
      className="fixed bottom-0 inset-x-0 z-40 bg-[#070b0d]/95 backdrop-blur-xl border-t border-[#D4AF37]/[0.14]"
      style={{
        paddingBottom: 'var(--sab)',
        paddingLeft: 'var(--sal)',
        paddingRight: 'var(--sar)',
      }}
    >
      <div className="max-w-5xl mx-auto grid grid-cols-5 h-[60px] items-center px-1 sm:px-4">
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
                className="relative flex flex-col items-center justify-end pb-1.5 h-[60px] group active:scale-95 transition-transform"
              >
                <span
                  className={[
                    'absolute -top-4 w-12 h-12 rounded-2xl overflow-hidden border-2 transition-all duration-150 bg-[#091214]',
                    isActive
                      ? 'border-[#f3dfb0]/85 shadow-[0_8px_24px_rgba(16,185,129,0.36),0_0_0_2px_rgba(16,185,129,0.28)] scale-105'
                      : 'border-white/20 opacity-95 group-hover:opacity-100',
                  ].join(' ')}
                >
                  {tab.icon(isActive)}
                </span>
                <span
                  className={[
                    'text-[10.5px] font-display font-bold tracking-wide leading-none mt-auto',
                    isActive ? 'text-emerald-300' : 'text-[#93a1a8]',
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
                'relative flex flex-col items-center justify-center gap-1 h-[54px] rounded-xl transition-colors active:scale-95 disabled:opacity-35',
                isActive ? 'text-emerald-300' : 'text-[#93a1a8] hover:text-slate-100',
              ].join(' ')}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 w-7 h-[2px] rounded-full bg-emerald-400"
                />
              )}
              <span className="relative">
                {tab.icon(isActive)}
                {tab.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold leading-[16px] text-center">
                    {tab.badge}
                  </span>
                )}
                {tab.badge === undefined && tab.dot && (
                  <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#D4AF37]" />
                )}
              </span>
              <span className="text-[10.5px] font-medium tracking-tight leading-none whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
