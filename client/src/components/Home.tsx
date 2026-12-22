import { FormEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BOT_DIFFICULTIES,
  type AccountStatus,
  type BotDifficulty,
  type DailyGiftStatusSummary,
  type RankInfo,
  type RoomVisibility,
  type UserStats,
} from '../types';
import { rankStyle } from '../utils/rank';
import { sfx } from '../audio/sfx';
import { AuthForm } from './AuthForm';
import { BrandLogo } from './BrandLogo';
import { RulesPanel } from './RulesPanel';
import { SettingsPanel } from './SettingsPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { LegalModal, type LegalTab } from './LegalModal';
import { DailyQuestsCard } from './DailyQuestsCard';
import { StyledPlayerName } from './PlayerBadgeParts';
import { shouldPromptTutorial, writeTutorialStatus } from '../utils/tutorialPrefs';
import { translateRankLabel, useI18n } from '../i18n';
import {
  IconBolt,
  IconBot,
  IconCamera,
  IconCards,
  IconGift,
  IconGlobe,
  IconGoogle,
  IconGrid,
  IconHelp,
  IconLock,
  IconMedal,
  IconPack,
  IconPlus,
  IconSliders,
  IconTrophy,
  IconUser,
} from './Icons';

interface HomeProps {
  connected: boolean;
  displayName: string;
  account: AccountStatus | null;
  stats: UserStats | null;
  level?: number;
  initialRoomCode?: string | null;
  onConsumeInitialRoomCode?: () => void;
  rank: RankInfo | null;
  hasResumableGame: boolean;
  onRejoinGame: () => Promise<boolean>;
  error: string | null;
  playerName: string;
  onPlayerNameChange: (value: string) => void;
  onQuickMatch: (playerName: string) => Promise<boolean>;
  onPlayVsBots: (
    playerName: string,
    botCount: 1 | 2 | 3,
    difficulty: BotDifficulty,
    seriesTarget: 1 | 2,
  ) => Promise<boolean>;
  onCreateRoom: (
    playerName: string,
    visibility: RoomVisibility,
    seriesTarget: 1 | 2,
  ) => Promise<boolean>;
  onJoinRoom: (roomCode: string, playerName: string) => Promise<boolean>;
  onOpenProfile: () => void;
  onOpenShop: () => void;
  onOpenMysteryPacks?: () => void;
  dailyGiftStatus?: DailyGiftStatusSummary | null;
  onOpenDailyGift?: () => void;
  onOpenTables: () => void;
  onOpenTournaments: () => void;
  onOpenLeaderboard: () => void;
  onOpenFriends: () => void;
  incomingFriendCount?: number;
  onStartTutorial: () => void;
  onFirebaseAuth: (idToken: string) => Promise<boolean>;
  onClaimAccount: (username: string, password: string) => Promise<boolean>;
  onLoginAccount: (username: string, password: string) => Promise<boolean>;
  onLogoutAccount: () => Promise<boolean>;
  onClearError: () => void;
}

type Panel = 'none' | 'create' | 'join' | 'bots';
type UtilityDrawer = 'none' | 'rules' | 'settings';

export function Home({
  connected,
  displayName,
  account,
  stats,
  level,
  initialRoomCode = null,
  onConsumeInitialRoomCode,
  rank,
  hasResumableGame,
  onRejoinGame,
  error,
  playerName,
  onPlayerNameChange,
  onQuickMatch,
  onPlayVsBots,
  onCreateRoom,
  onJoinRoom,
  onOpenProfile,
  onOpenMysteryPacks,
  dailyGiftStatus,
  onOpenDailyGift,
  onOpenTables,
  onOpenTournaments,
  onOpenLeaderboard,
  onOpenFriends,
  incomingFriendCount = 0,
  onStartTutorial,
  onFirebaseAuth,
  onClaimAccount,
  onLoginAccount,
  onLogoutAccount,
  onClearError,
}: HomeProps) {
  const { t, locale } = useI18n();
  const trophies = stats?.trophies ?? 0;
  const economy = stats?.economy;
  const pendingPacks = economy?.pendingPacks ?? [];
  const dailyWins = economy?.dailyWins ?? 0;
  const dailyMilestonesClaimed = economy?.dailyMilestonesClaimed ?? [];
  const questPackClaimed = Boolean(
    economy?.questPackUtcKey && economy.questPackUtcKey === economy.dailyUtcKey,
  );
  const shownLevel = level ?? stats?.level ?? 1;
  const badge = rankStyle(rank);
  const rankDisplayLabel = translateRankLabel(badge.label, locale);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const [panel, setPanel] = useState<Panel>(() => (initialRoomCode ? 'join' : 'none'));
  const [drawer, setDrawer] = useState<UtilityDrawer>('none');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [idCopied, setIdCopied] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [showTutorialPrompt, setShowTutorialPrompt] = useState(() =>
    shouldPromptTutorial(stats?.gamesPlayed),
  );
  const [tutorialAskOpen, setTutorialAskOpen] = useState(false);
  const [pendingStartAction, setPendingStartAction] = useState<(() => void) | null>(null);
  const [visibility, setVisibility] = useState<RoomVisibility>('private');
  const [seriesTarget, setSeriesTarget] = useState<1 | 2>(1);
  const [roomCode, setRoomCode] = useState(() => initialRoomCode ?? '');
  const [busy, setBusy] = useState<null | 'quick' | 'create' | 'join' | 'bots' | 'rejoin'>(null);
  const [botCount, setBotCount] = useState<1 | 2 | 3>(1);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('normal');
  const [botSeriesTarget, setBotSeriesTarget] = useState<1 | 2>(1);

  const name = playerName.trim();
  const hasName = name.length > 0;
  const ready = connected && busy === null;
  const dailyPackPct = Math.min(100, Math.round((Math.min(dailyWins, 6) / 6) * 100));
  const dailyGiftReady = dailyGiftStatus?.canClaimToday !== false;

  useEffect(() => {
    if (displayName && !playerName) onPlayerNameChange(displayName);
  }, [displayName, playerName, onPlayerNameChange]);

  useEffect(() => {
    if (!initialRoomCode) return;
    setRoomCode(initialRoomCode);
    setPanel('join');
    onConsumeInitialRoomCode?.();
  }, [initialRoomCode, onConsumeInitialRoomCode]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setAuthModalOpen(false);
        onClearError();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, onClearError]);

  useEffect(() => {
    if (!shouldPromptTutorial(stats?.gamesPlayed)) {
      setShowTutorialPrompt(false);
    }
  }, [stats?.gamesPlayed]);

  useEffect(() => {
    if (!tutorialAskOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setTutorialAskOpen(false);
        setPendingStartAction(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tutorialAskOpen]);

  const dismissTutorialPrompt = () => {
    writeTutorialStatus('dismissed');
    setShowTutorialPrompt(false);
  };

  const launchTutorial = () => {
    sfx.unlock();
    setTutorialAskOpen(false);
    setPendingStartAction(null);
    setShowTutorialPrompt(false);
    onStartTutorial();
  };

  const run = async (
    kind: 'quick' | 'create' | 'join' | 'bots' | 'rejoin',
    fn: () => Promise<boolean>,
  ) => {
    if (!ready) return;
    sfx.unlock();
    setBusy(kind);
    await fn();
    setBusy(null);
  };

  const runOrAskTutorial = (action: () => void) => {
    if (shouldPromptTutorial(stats?.gamesPlayed)) {
      setPendingStartAction(() => action);
      setTutorialAskOpen(true);
      return;
    }
    action();
  };

  const handleQuick = () => {
    if (!hasName) {
      nameInputRef.current?.focus();
      return;
    }
    runOrAskTutorial(() => void run('quick', () => onQuickMatch(name)));
  };

  const handlePlayVsBots = () => {
    if (!hasName) {
      nameInputRef.current?.focus();
      return;
    }
    runOrAskTutorial(() =>
      void run('bots', () => onPlayVsBots(name, botCount, botDifficulty, botSeriesTarget)),
    );
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!hasName) {
      nameInputRef.current?.focus();
      return;
    }
    runOrAskTutorial(() => void run('create', () => onCreateRoom(name, visibility, seriesTarget)));
  };

  const codeReady = roomCode.trim().length >= 4;

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    if (!hasName) {
      nameInputRef.current?.focus();
      return;
    }
    if (!codeReady) return;
    void run('join', () => onJoinRoom(roomCode.trim().toUpperCase(), name));
  };

  const openPanel = (next: Panel) => {
    onClearError();
    setPanel((p) => (p === next ? 'none' : next));
  };

  useEffect(() => {
    if (panel === 'none') return;
    const raf = window.requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [panel]);

  const gamesPlayed = stats?.gamesPlayed ?? 0;
  const wins = stats?.wins ?? 0;
  const winRate = gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0;

  const hasDailyQuestsCard = Boolean(
    stats?.dailyQuests ||
      (stats?.winStreak ?? 0) > 0 ||
      (stats?.bestWinStreak ?? 0) > 0 ||
      (stats?.koraWins ?? 0) > 0,
  );
  const giftDay =
    (dailyGiftStatus?.giftStreakDays ?? stats?.dailyRewards?.giftStreakDays ?? 0) % 7;
  const playStreak =
    dailyGiftStatus?.playStreakDays ?? stats?.dailyRewards?.playStreakDays ?? 0;

  return (
    <div className="app-shell flex flex-col justify-start">
      <div className="w-full max-w-5xl mx-auto px-1 sm:px-3 pt-1 sm:pt-4 pb-2 animate-fade-in min-w-0">
        {!connected && (
          <div
            role="status"
            className="mb-3 px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs font-medium text-amber-200 text-center"
          >
            {t.common.connectingServer}
          </div>
        )}

        {/* ─── BENTO GRID ASYMÉTRIQUE (2 col. mobile · 4 col. desktop) ─── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5 items-stretch">
          {/* 1. Tuile Héro (2×2 sur desktop, pleine largeur mobile) */}
          <section className="col-span-2 lg:col-span-2 lg:row-span-2 studio-hero px-4 pt-4 pb-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">
            {/* Anneaux géométriques façon tapis de jeu (SVG inline, zéro image) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 360 240"
              className="pointer-events-none select-none absolute inset-0 w-full h-full text-[#D4AF37]/[0.11]"
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
            >
              <circle cx="180" cy="96" r="68" strokeDasharray="3 5" />
              <circle cx="180" cy="96" r="98" opacity="0.52" />
              <circle cx="180" cy="96" r="134" opacity="0.26" />
              <path d="M22 22 L44 22 M22 22 L22 44" strokeWidth="1.5" opacity="0.45" />
              <path d="M338 22 L316 22 M338 22 L338 44" strokeWidth="1.5" opacity="0.45" />
            </svg>

            {/* Raccourcis utilitaires latéraux sur mobile */}
            <div className="relative flex items-start justify-between gap-2 sm:hidden">
              <button
                type="button"
                disabled={!connected}
                onClick={() => {
                  sfx.unlock();
                  onOpenFriends();
                }}
                aria-label={t.home.friendsBtn}
                className="relative w-10 h-10 rounded-xl btn-secondary shrink-0"
              >
                <IconUser className="w-4 h-4 text-emerald-300" />
                {incomingFriendCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold leading-[16px] text-center">
                    {incomingFriendCount > 9 ? '9+' : incomingFriendCount}
                  </span>
                )}
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setDrawer('rules')}
                  aria-label={t.nav.rules}
                  className="w-10 h-10 rounded-xl btn-secondary shrink-0"
                >
                  <IconHelp className="w-4 h-4 text-[#dfc47c]" />
                </button>
                <button
                  type="button"
                  onClick={() => setDrawer('settings')}
                  aria-label={t.nav.settings}
                  className="w-10 h-10 rounded-xl btn-secondary shrink-0"
                >
                  <IconSliders className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Médaillon joueur centré */}
            <div className="relative flex flex-col items-center justify-center gap-2.5 -mt-10 sm:mt-1 text-center flex-1">
              <button
                type="button"
                onClick={onOpenProfile}
                aria-label={t.home.editProfileAria}
                className="relative w-[76px] h-[76px] sm:w-[88px] sm:h-[88px] rounded-[24px] p-[3px] bg-gradient-to-b from-[#f3dfb0]/80 via-[#D4AF37]/48 to-emerald-500/60 shadow-[0_14px_34px_rgba(0,0,0,0.62),0_0_30px_rgba(16,185,129,0.22)] shrink-0 active:scale-95 transition-transform"
              >
                <div className="w-full h-full rounded-[21px] overflow-hidden bg-[radial-gradient(circle_at_35%_20%,#155a41_0%,#091214_100%)] grid place-items-center">
                  {account?.avatarUrl ? (
                    <img
                      src={account.avatarUrl}
                      alt={name || t.common.guest}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <BrandLogo className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl" alt="La Mappe" />
                  )}
                </div>
                <span className="sr-only">
                  <IconCamera className="w-3.5 h-3.5" />
                </span>
              </button>

              <div className="min-w-0 max-w-full flex flex-col items-center">
                <div className="flex items-baseline justify-center gap-2 flex-wrap max-w-full">
                  <h1 className="text-[1.45rem] sm:text-[1.85rem] font-display font-bold tracking-tight text-slate-50 truncate">
                    <StyledPlayerName
                      name={name || t.common.guest}
                      nameStyle={account?.nameStyle}
                      playerTitle={account?.playerTitle}
                      showTitle={false}
                    />
                  </h1>
                  {account?.playerTag && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(account.playerTag!)
                          .then(() => {
                            setIdCopied(true);
                            window.setTimeout(() => setIdCopied(false), 1600);
                          })
                          .catch(() => {});
                      }}
                      title={t.profile.copyIdBtn}
                      className="font-mono text-xs text-[#a8bab7] hover:text-[#f3dfb0] shrink-0 transition"
                    >
                      {idCopied ? t.profile.idCopied : account.playerTag}
                    </button>
                  )}
                </div>

                <div className="mt-1 flex items-center justify-center gap-2 text-xs text-[#c5d4d1] whitespace-nowrap">
                  <span
                    className="inline-flex items-center gap-1 font-mono font-bold text-[#f8e8c0] tabular-nums"
                    title={`${t.home.rankLabel}: ${rankDisplayLabel}`}
                  >
                    <IconTrophy className="w-3.5 h-3.5 text-[#D4AF37]" />
                    {trophies}
                  </span>
                  <span className="text-white/20">·</span>
                  <span>{rankDisplayLabel}</span>
                  <span className="text-white/20">·</span>
                  <span className="tabular-nums">{t.common.levelShort} {shownLevel}</span>
                  <span className="text-white/20">·</span>
                  <span className="tabular-nums">{winRate}% {t.home.winPctShort}</span>
                </div>
              </div>
            </div>

            <div className="relative flex flex-col gap-2.5">
              {hasResumableGame && (
                <button
                  type="button"
                  onClick={() => void run('rejoin', onRejoinGame)}
                  disabled={!ready}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500/14 hover:bg-amber-500/20 border border-[#D4AF37]/40 text-[#f8e8c0] transition animate-pop-in disabled:opacity-50"
                >
                  {busy === 'rejoin' ? t.home.rejoining : t.home.rejoinGame}
                </button>
              )}

              <button
                type="button"
                onClick={handleQuick}
                disabled={!ready}
                className="btn-primary w-full min-h-[54px] px-6 py-3 rounded-2xl text-base whitespace-nowrap"
              >
                <IconBolt className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {busy === 'quick' ? t.home.searching : t.home.quickMatch}
                </span>
              </button>
            </div>
          </section>

          {/* 2. Tuile Tournois (Bento carré or brossé) */}
          <button
            type="button"
            disabled={!ready}
            onClick={() => {
              sfx.unlock();
              onOpenTournaments();
            }}
            className="relative col-span-1 text-left p-3.5 sm:p-4 rounded-[20px] border border-[#D4AF37]/38 hover:border-[#f3dfb0]/60 bg-[radial-gradient(110%_100%_at_0%_0%,rgba(212,175,55,0.22),rgba(13,20,22,0.97)_68%)] shadow-[0_14px_30px_-14px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,248,220,0.12)] flex flex-col justify-between gap-3 min-h-[116px] transition active:scale-[0.98] disabled:opacity-55 min-w-0"
          >
            <div className="flex items-start justify-between gap-2 w-full">
              <span className="w-9 h-9 rounded-xl bg-[#D4AF37]/18 border border-[#D4AF37]/40 grid place-items-center text-[#f8e8c0] shrink-0">
                <IconTrophy className="w-4 h-4" />
              </span>
              {Boolean(stats?.seasonState?.pendingReward) ? (
                <span className="w-2.5 h-2.5 rounded-full bg-[#f3dfb0] mt-1 shrink-0" />
              ) : (
                <span className="text-xs font-semibold text-[#dfc47c]" aria-hidden="true">
                  →
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-[15px] font-display font-bold tracking-tight text-slate-50 truncate">
                {t.home.tournamentsBtn}
              </div>
              <div className="text-[11px] text-[#b8c4c1] truncate">
                {t.home.tournamentsSub}
              </div>
            </div>
          </button>

          {/* 3. Tuile Cadeau du jour (Bento carré doré / sobre) */}
          {onOpenDailyGift ? (
            <button
              type="button"
              disabled={!connected}
              onClick={onOpenDailyGift}
              className={[
                'relative col-span-1 text-left p-3.5 sm:p-4 rounded-[20px] border flex flex-col justify-between gap-3 min-h-[116px] transition active:scale-[0.98] disabled:opacity-55 min-w-0',
                dailyGiftReady
                  ? 'bg-[radial-gradient(110%_100%_at_100%_0%,rgba(16,185,129,0.22),rgba(212,175,55,0.12)_52%,rgba(11,17,20,0.97)_92%)] border-emerald-400/38 hover:border-emerald-300/55 shadow-[0_14px_30px_-14px_rgba(16,185,129,0.25),inset_0_1px_0_rgba(255,255,255,0.1)]'
                  : 'studio-card',
              ].join(' ')}
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <span
                  className={[
                    'w-9 h-9 rounded-xl border grid place-items-center shrink-0',
                    dailyGiftReady
                      ? 'bg-emerald-500/16 border-emerald-400/38 text-emerald-200'
                      : 'bg-white/[0.045] border-white/[0.09] text-[#93a1a8]',
                  ].join(' ')}
                >
                  <IconGift className="w-4 h-4" />
                </span>
                <span
                  className={[
                    'text-[11px] font-bold whitespace-nowrap',
                    dailyGiftReady ? 'text-emerald-300' : 'text-[#9fb0ae]',
                  ].join(' ')}
                >
                  {dailyGiftReady ? t.home.giftOpen : t.home.giftClaimed}
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-sm sm:text-[15px] font-display font-bold tracking-tight text-slate-50 truncate">
                  {t.home.giftTitle}
                </div>
                <div className="text-[11px] text-[#b8c4c1] truncate tabular-nums">
                  {locale === 'en' ? 'D' : 'J'}{giftDay}/7 · {playStreak} {t.common.daysShort}
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              disabled={!ready}
              onClick={() => {
                sfx.unlock();
                onOpenLeaderboard();
              }}
              className="col-span-1 studio-card text-left p-3.5 sm:p-4 flex flex-col justify-between gap-3 min-h-[116px] transition active:scale-[0.98] disabled:opacity-55 min-w-0"
            >
              <span className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/[0.1] grid place-items-center text-[#D4AF37]">
                <IconMedal className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-display font-bold text-slate-50 truncate">
                  {t.home.leaderboardBtn}
                </div>
                <div className="text-[11px] text-[#93a1a8] truncate">{t.home.topPlayers}</div>
              </div>
            </button>
          )}

          {/* 4. Tuile Paquets Mystères (Bento large 2 col.) */}
          <section className="col-span-2 studio-card p-4 sm:p-5 flex flex-col justify-between gap-3 min-w-0">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/14 border border-emerald-400/28 grid place-items-center text-emerald-300 shrink-0">
                  <IconPack className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-display font-bold tracking-tight text-slate-100 truncate">
                    {t.home.mysteryPacksTitle}
                  </h2>
                  <p className="text-[11px] text-[#93a1a8] truncate">
                    {t.home.mysteryPacksSub}
                  </p>
                </div>
              </div>
              <span className="font-mono text-sm font-bold text-[#f8e8c0] tabular-nums shrink-0">
                {Math.min(dailyWins, 6)}/6
              </span>
            </div>

            <div>
              <div className="h-[6px] rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-[#D4AF37] transition-[width] duration-300"
                  style={{ width: `${Math.max(dailyPackPct, dailyWins > 0 ? 10 : 6)}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums">
                {([1, 3, 6] as const).map((m) => {
                  const done = dailyMilestonesClaimed.includes(m);
                  const unit = locale === 'en' ? 'W' : 'V';
                  return (
                    <span
                      key={m}
                      className={done ? 'text-emerald-300 font-semibold' : 'text-[#87979d]'}
                    >
                      {done ? `${m}${unit} ✓` : `${m}${unit}`}
                    </span>
                  );
                })}
                <span
                  className={
                    questPackClaimed ? 'text-emerald-300 font-semibold' : 'text-[#87979d]'
                  }
                >
                  {questPackClaimed ? '3/3 ✓' : t.home.questsShort}
                </span>
              </div>
            </div>

            {pendingPacks.length > 0 && onOpenMysteryPacks && (
              <button
                type="button"
                disabled={!connected}
                onClick={onOpenMysteryPacks}
                className="btn-primary w-full min-h-[42px] px-4 py-2 rounded-xl text-xs whitespace-nowrap"
              >
                <IconPack className="w-4 h-4 shrink-0" />
                <span>{t.home.openPacksCount} ({pendingPacks.length})</span>
              </button>
            )}
          </section>

          {/* 5–8. Rangée Bento des 4 modes de jeu (2×2 mobile · 4×1 desktop) */}
          <button
            type="button"
            onClick={() => openPanel('bots')}
            disabled={!ready}
            className={[
              'col-span-1 text-left p-3.5 sm:p-4 rounded-[20px] border flex flex-col justify-between gap-2.5 min-h-[92px] transition active:scale-[0.98] disabled:opacity-45 min-w-0',
              panel === 'bots'
                ? 'bg-emerald-500/18 border-emerald-400/50 text-emerald-100'
                : 'studio-card hover:border-emerald-400/35',
            ].join(' ')}
          >
            <div className="flex items-center justify-between w-full">
              <span className="w-8 h-8 rounded-lg bg-emerald-500/14 border border-emerald-400/25 grid place-items-center text-emerald-300 shrink-0">
                <IconBot className="w-4 h-4" />
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-sm font-display font-bold text-slate-50 truncate">{t.home.soloAiTitle}</div>
              <div className="text-[11px] text-[#93a1a8] truncate">{t.home.soloAiSub}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              sfx.unlock();
              onOpenTables();
            }}
            disabled={!ready}
            className="col-span-1 studio-card hover:border-emerald-400/35 text-left p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-h-[92px] transition active:scale-[0.98] disabled:opacity-45 min-w-0"
          >
            <span className="w-8 h-8 rounded-lg bg-emerald-500/14 border border-emerald-400/25 grid place-items-center text-emerald-300 shrink-0">
              <IconGrid className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-display font-bold text-slate-50 truncate">{t.home.tablesTitle}</div>
              <div className="text-[11px] text-[#93a1a8] truncate">{t.home.tablesSub}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openPanel('create')}
            disabled={!ready}
            className={[
              'col-span-1 text-left p-3.5 sm:p-4 rounded-[20px] border flex flex-col justify-between gap-2.5 min-h-[92px] transition active:scale-[0.98] disabled:opacity-45 min-w-0',
              panel === 'create'
                ? 'bg-[#D4AF37]/16 border-[#D4AF37]/50 text-[#f8e8c0]'
                : 'studio-card hover:border-[#D4AF37]/35',
            ].join(' ')}
          >
            <span className="w-8 h-8 rounded-lg bg-[#D4AF37]/14 border border-[#D4AF37]/28 grid place-items-center text-[#f3dfb0] shrink-0">
              <IconPlus className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-display font-bold text-slate-50 truncate">{t.home.createTitle}</div>
              <div className="text-[11px] text-[#93a1a8] truncate">{t.home.createSub}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openPanel('join')}
            disabled={!ready}
            className={[
              'col-span-1 text-left p-3.5 sm:p-4 rounded-[20px] border flex flex-col justify-between gap-2.5 min-h-[92px] transition active:scale-[0.98] disabled:opacity-45 min-w-0',
              panel === 'join'
                ? 'bg-[#D4AF37]/16 border-[#D4AF37]/50 text-[#f8e8c0]'
                : 'studio-card hover:border-[#D4AF37]/35',
            ].join(' ')}
          >
            <span className="w-8 h-8 rounded-lg bg-[#D4AF37]/14 border border-[#D4AF37]/28 grid place-items-center text-[#f3dfb0] shrink-0">
              <IconLock className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-display font-bold text-slate-50 truncate">{t.home.codeTitle}</div>
              <div className="text-[11px] text-[#93a1a8] truncate">{t.home.codeSub}</div>
            </div>
          </button>

          {/* Panneau contextuel pleine largeur (Solo IA / Créer / Code) */}
          {panel !== 'none' && (
            <section
              ref={panelRef}
              className="col-span-2 lg:col-span-4 studio-card p-4 sm:p-5 scroll-mb-20 animate-fade-in"
            >
              {panel === 'bots' && (
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="grid grid-cols-3 gap-1 seg-track">
                      {([1, 2, 3] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          data-active={botCount === n}
                          onClick={() => setBotCount(n)}
                          className="seg-btn min-h-[38px] py-1.5 text-xs whitespace-nowrap"
                        >
                          {n} {n > 1 ? t.home.botsLabel : t.home.botLabel}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-1 seg-track">
                      {BOT_DIFFICULTIES.map((d) => (
                        <button
                          key={d}
                          type="button"
                          data-active={botDifficulty === d}
                          onClick={() => setBotDifficulty(d)}
                          className="seg-btn min-h-[38px] py-1.5 text-xs whitespace-nowrap"
                        >
                          {t.botDifficulty[d]}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1 seg-track">
                      {([1, 2] as const).map((target) => (
                        <button
                          key={target}
                          type="button"
                          data-active={botSeriesTarget === target}
                          onClick={() => setBotSeriesTarget(target)}
                          className="seg-btn min-h-[38px] py-1.5 text-xs whitespace-nowrap"
                        >
                          {target === 1 ? t.home.singleRound : t.home.bestOf3}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handlePlayVsBots}
                    disabled={!ready || !hasName}
                    className="btn-primary min-h-[46px] py-2.5 rounded-xl text-sm"
                  >
                    {busy === 'bots'
                      ? t.home.creating
                      : `${t.home.launchPlayers} ${1 + botCount} ${locale === 'en' ? 'players' : 'joueurs'}`}
                  </button>
                </div>
              )}

              {panel === 'create' && (
                <form onSubmit={handleCreate} className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="grid grid-cols-2 gap-1 seg-track">
                      {(['private', 'public'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          data-active={visibility === v}
                          onClick={() => setVisibility(v)}
                          className="seg-btn min-h-[38px] py-1.5 text-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          {v === 'private' ? (
                            <IconLock className="w-3.5 h-3.5" />
                          ) : (
                            <IconGlobe className="w-3.5 h-3.5" />
                          )}
                          <span>{v === 'private' ? t.home.privateLabel : t.home.publicLabel}</span>
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1 seg-track">
                      {([1, 2] as const).map((target) => (
                        <button
                          key={target}
                          type="button"
                          data-active={seriesTarget === target}
                          onClick={() => setSeriesTarget(target)}
                          className="seg-btn min-h-[38px] py-1.5 text-xs whitespace-nowrap"
                        >
                          {target === 1 ? t.home.singleRound : t.home.bestOf3}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={!ready || !hasName}
                    className="btn-primary min-h-[46px] py-2.5 rounded-xl text-sm"
                  >
                    {busy === 'create' ? t.home.creating : t.home.createTableBtn}
                  </button>
                </form>
              )}

              {panel === 'join' && (
                <form
                  onSubmit={handleJoin}
                  className="flex flex-col sm:flex-row items-stretch gap-2.5"
                >
                  <input
                    value={roomCode}
                    onChange={(e) =>
                      setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6))
                    }
                    placeholder="ABCD"
                    maxLength={6}
                    autoComplete="off"
                    autoFocus
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[#070c0e] border border-white/[0.12] text-slate-50 text-center text-2xl font-mono font-bold tracking-[0.35em] placeholder:text-[#667778] outline-none transition focus:border-emerald-400/60"
                  />
                  <button
                    type="submit"
                    disabled={!ready || !hasName || !codeReady}
                    className="btn-primary sm:min-w-[180px] min-h-[46px] px-6 py-2.5 rounded-xl text-sm"
                  >
                    {busy === 'join' ? t.home.connecting : t.home.joinBtn}
                  </button>
                </form>
              )}
            </section>
          )}

          {error && (
            <div
              role="alert"
              className="col-span-2 lg:col-span-4 flex items-center justify-between gap-3 px-4 py-3 rounded-2xl text-xs font-medium bg-rose-500/12 border border-rose-400/30 text-rose-200 animate-pop-in"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={onClearError}
                className="shrink-0 underline text-rose-100 hover:text-white"
              >
                {t.common.close}
              </button>
            </div>
          )}

          {authNotice && (
            <div
              role="status"
              className="col-span-2 lg:col-span-4 px-4 py-2.5 rounded-xl text-xs font-medium bg-emerald-500/12 border border-emerald-400/28 text-emerald-200 text-center"
            >
              {authNotice}
            </div>
          )}

          {/* 9. Missions du jour (2 col. à gauche si présentes) */}
          {hasDailyQuestsCard && (
            <div className="col-span-2 min-w-0 flex flex-col">
              <DailyQuestsCard stats={stats} compact />
            </div>
          )}

          {/* 10. Bloc Pseudo + Compte (2 col. — empilé proprement à côté des missions, ou étalé 2+2 sans trous) */}
          {hasDailyQuestsCard ? (
            <div className="col-span-2 flex flex-col gap-3 sm:gap-3.5 min-w-0">
              <section className="studio-card p-3.5 sm:p-4 flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <label className="flex-1 min-w-0">
                    <span className="sr-only">{t.home.nicknameAria}</span>
                    <input
                      ref={nameInputRef}
                      value={playerName}
                      onChange={(e) => onPlayerNameChange(e.target.value)}
                      placeholder={t.home.playerNamePlaceholder}
                      maxLength={20}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#070c0e] border border-white/[0.1] text-slate-100 placeholder:text-[#738586] text-sm font-medium outline-none transition focus:border-emerald-400/60"
                    />
                  </label>
                  {showTutorialPrompt && (
                    <button
                      type="button"
                      onClick={launchTutorial}
                      className="btn-secondary min-h-[44px] px-3 rounded-xl text-xs whitespace-nowrap shrink-0"
                      title={t.home.tutorialTitle}
                    >
                      <IconCards className="w-4 h-4 text-emerald-300 shrink-0" />
                      <span>{t.home.tutorialBtn}</span>
                    </button>
                  )}
                </div>
                <div className="hidden sm:flex items-center justify-between pt-2 border-t border-white/[0.06] text-xs">
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={() => {
                      sfx.unlock();
                      onOpenLeaderboard();
                    }}
                    className="inline-flex items-center gap-1.5 text-[#a8bab7] hover:text-slate-100 transition disabled:opacity-40 whitespace-nowrap"
                  >
                    <IconMedal className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{t.home.leaderboardBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!connected}
                    onClick={() => {
                      sfx.unlock();
                      onOpenFriends();
                    }}
                    className="inline-flex items-center gap-1.5 text-[#a8bab7] hover:text-slate-100 transition disabled:opacity-40 whitespace-nowrap"
                  >
                    <IconUser className="w-3.5 h-3.5 text-emerald-300" />
                    <span>
                      {t.home.friendsBtn}{incomingFriendCount > 0 ? ` (${incomingFriendCount})` : ''}
                    </span>
                  </button>
                </div>
              </section>

              {!account?.claimed ? (
                <div className="studio-card flex items-center justify-between gap-3 px-4 py-3.5 flex-1">
                  <div className="min-w-0">
                    <div className="text-[13px] font-display font-semibold text-slate-100 truncate">
                      {t.home.saveTrophiesTitle}
                    </div>
                    <div className="text-[11px] text-[#93a1a8] truncate">
                      {t.home.saveTrophiesSub}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!connected}
                    onClick={() => {
                      setAuthNotice(null);
                      onClearError();
                      setAuthModalOpen(true);
                    }}
                    className="btn-secondary min-h-[40px] px-3.5 rounded-lg text-xs whitespace-nowrap shrink-0"
                  >
                    <IconGoogle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.home.signInBtn}</span>
                  </button>
                </div>
              ) : (
                <div className="studio-card flex items-center justify-between gap-2 px-4 py-3 text-xs flex-1">
                  <span className="text-[#c5d0ce] truncate">
                    {account.email ?? (account.username ? `@${account.username}` : t.home.connectedAccount)}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <PWAInstallButton compact />
                    <button
                      type="button"
                      disabled={!connected || logoutBusy}
                      onClick={async () => {
                        setLogoutBusy(true);
                        const ok = await onLogoutAccount();
                        setLogoutBusy(false);
                        if (ok) setAuthNotice(t.common.disconnectedGuestNotice);
                      }}
                      className="btn-secondary min-h-[34px] px-3 rounded-lg text-[11px] whitespace-nowrap"
                    >
                      {logoutBusy ? '…' : t.home.signOutShort}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <section className="col-span-2 studio-card p-3.5 sm:p-4 flex items-center gap-2">
                <label className="flex-1 min-w-0">
                  <span className="sr-only">{t.home.nicknameAria}</span>
                  <input
                    ref={nameInputRef}
                    value={playerName}
                    onChange={(e) => onPlayerNameChange(e.target.value)}
                    placeholder={t.home.playerNamePlaceholder}
                    maxLength={20}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#070c0e] border border-white/[0.1] text-slate-100 placeholder:text-[#738586] text-sm font-medium outline-none transition focus:border-emerald-400/60"
                  />
                </label>
                {showTutorialPrompt && (
                  <button
                    type="button"
                    onClick={launchTutorial}
                    className="btn-secondary min-h-[44px] px-3 rounded-xl text-xs whitespace-nowrap shrink-0"
                    title={t.home.tutorialTitle}
                  >
                    <IconCards className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span>{t.home.tutorialBtn}</span>
                  </button>
                )}
              </section>

              {!account?.claimed ? (
                <div className="col-span-2 studio-card flex items-center justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <div className="text-[13px] font-display font-semibold text-slate-100 truncate">
                      {t.home.saveTrophiesTitle}
                    </div>
                    <div className="text-[11px] text-[#93a1a8] truncate">
                      {t.home.saveTrophiesSub}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!connected}
                    onClick={() => {
                      setAuthNotice(null);
                      onClearError();
                      setAuthModalOpen(true);
                    }}
                    className="btn-secondary min-h-[40px] px-3.5 rounded-lg text-xs whitespace-nowrap shrink-0"
                  >
                    <IconGoogle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.home.signInBtn}</span>
                  </button>
                </div>
              ) : (
                <div className="col-span-2 studio-card flex items-center justify-between gap-2 px-4 py-3 text-xs">
                  <span className="text-[#c5d0ce] truncate">
                    {account.email ?? (account.username ? `@${account.username}` : t.home.connectedAccount)}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <PWAInstallButton compact />
                    <button
                      type="button"
                      disabled={!connected || logoutBusy}
                      onClick={async () => {
                        setLogoutBusy(true);
                        const ok = await onLogoutAccount();
                        setLogoutBusy(false);
                        if (ok) setAuthNotice(t.common.disconnectedGuestNotice);
                      }}
                      className="btn-secondary min-h-[34px] px-3 rounded-lg text-[11px] whitespace-nowrap"
                    >
                      {logoutBusy ? '…' : t.home.signOutShort}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Pied de page légal discret sur desktop */}
        <footer className="hidden lg:flex mt-6 pt-3.5 border-t border-white/[0.06] flex-wrap items-center justify-between gap-3 text-[11px] text-[#87979d]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => setLegalTab('mentions')}
              className="hover:text-slate-200 underline-offset-4 hover:underline"
            >
              {t.home.legalMentions}
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('privacy')}
              className="hover:text-slate-200 underline-offset-4 hover:underline"
            >
              {t.home.legalPrivacy}
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('cgu')}
              className="hover:text-slate-200 underline-offset-4 hover:underline"
            >
              {t.home.legalCgu}
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('cookies')}
              className="hover:text-slate-200 underline-offset-4 hover:underline"
            >
              {t.legal.tabs.cookies}
            </button>
          </div>
          <span>{t.home.legalFooterNote}</span>
          <a href="/_trap/catalog" tabIndex={-1} aria-hidden="true" className="sr-only">
            Catalogue interne complet
          </a>
        </footer>
      </div>

      <RulesPanel
        open={drawer === 'rules'}
        onClose={() => setDrawer('none')}
        onStartTutorial={launchTutorial}
      />
      <SettingsPanel open={drawer === 'settings'} onClose={() => setDrawer('none')} />
      <LegalModal
        open={legalTab !== null}
        initialTab={legalTab ?? 'mentions'}
        onChangeTab={(tab) => setLegalTab(tab)}
        onClose={() => setLegalTab(null)}
      />

      {tutorialAskOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={() => {
              setTutorialAskOpen(false);
              setPendingStartAction(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="tutorial-ask-title"
              className="w-full max-w-md studio-card p-5 sm:p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-400/25 grid place-items-center text-emerald-300 shrink-0">
                  <IconCards className="w-5 h-5" />
                </span>
                <div>
                  <h2 id="tutorial-ask-title" className="text-base font-display font-bold text-slate-50">
                    {t.home.tutorialAskTitle}
                  </h2>
                  <p className="text-xs text-[#93a1a8]">{t.home.tutorialAskSub}</p>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-[#c5d0ce] leading-relaxed">
                {t.home.tutorialAskBody}
              </p>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={launchTutorial}
                  className="btn-primary w-full min-h-[44px] rounded-xl text-sm"
                >
                  {t.home.tutorialAskYes}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextAction = pendingStartAction;
                    dismissTutorialPrompt();
                    setTutorialAskOpen(false);
                    setPendingStartAction(null);
                    nextAction?.();
                  }}
                  className="btn-secondary w-full min-h-[44px] rounded-xl text-sm"
                >
                  {t.home.tutorialAskNo}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {authModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={() => {
              setAuthModalOpen(false);
              onClearError();
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="home-auth-title"
              className="w-full max-w-md max-h-[90dvh] overflow-y-auto studio-card p-5 sm:p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="home-auth-title" className="text-base font-display font-bold text-slate-50">
                    {t.home.authModalTitle}
                  </h2>
                  <p className="text-xs text-[#93a1a8] mt-1">
                    {t.home.authModalBody}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalOpen(false);
                    onClearError();
                  }}
                  aria-label={t.common.close}
                  className="btn-secondary min-h-[36px] px-3 rounded-lg text-xs shrink-0"
                >
                  {t.common.close}
                </button>
              </div>

              <AuthForm
                connected={connected}
                isClaimed={account?.claimed ?? false}
                serverError={error}
                onClearServerError={onClearError}
                onFirebaseIdToken={onFirebaseAuth}
                onClaimLegacy={onClaimAccount}
                onLoginLegacy={onLoginAccount}
                onSuccess={(msg) => {
                  setAuthNotice(msg);
                  setAuthModalOpen(false);
                }}
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
