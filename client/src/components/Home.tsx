import { FormEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BOT_DIFFICULTIES,
  BOT_DIFFICULTY_LABELS,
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
import { useI18n } from '../i18n';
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
  const { t } = useI18n();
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
  const nameInputRef = useRef<HTMLInputElement | null>(null);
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

  const gamesPlayed = stats?.gamesPlayed ?? 0;
  const wins = stats?.wins ?? 0;
  const winRate = gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0;

  return (
    <div className="app-shell flex flex-col justify-start">
      <div className="w-full max-w-5xl mx-auto px-1 sm:px-3 pt-1 sm:pt-4 pb-2 animate-fade-in min-w-0">
        {!connected && (
          <div
            role="status"
            className="mb-3 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs font-medium text-amber-200 text-center"
          >
            Connexion au serveur en cours…
          </div>
        )}

        <div className="grid gap-4 lg:gap-6 lg:grid-cols-[1.12fr_0.88fr] items-start">
          {/* ─── COLONNE PRINCIPALE : Hero Table + Modes de jeu ─── */}
          <section className="flex flex-col gap-4 min-w-0">
            {/* Carte héro unique : identité joueur + CTA principal Partie rapide */}
            <div className="studio-hero p-5 sm:p-6 flex flex-col gap-5">
              {/* Motif géométrique discret de tapis de cartes (SVG inline, zéro asset externe) */}
              <svg
                aria-hidden="true"
                viewBox="0 0 180 180"
                className="pointer-events-none select-none absolute -right-10 -top-10 w-44 h-44 text-[#D4AF37]/[0.07]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
              >
                <circle cx="90" cy="90" r="68" strokeDasharray="4 5" />
                <circle cx="90" cy="90" r="46" />
                <path d="M90 22 L158 90 L90 158 L22 90 Z" />
              </svg>

              <div className="relative flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={onOpenProfile}
                      aria-label="Modifier mon profil"
                      className="relative w-12 h-12 sm:w-16 sm:h-16 rounded-2xl overflow-hidden border border-[#D4AF37]/35 bg-[#0c1114] shadow-[0_8px_22px_rgba(0,0,0,0.42)] shrink-0 active:scale-95 transition-transform"
                    >
                      {account?.avatarUrl ? (
                        <img
                          src={account.avatarUrl}
                          alt={name || 'Joueur'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full grid place-items-center bg-[radial-gradient(circle_at_35%_25%,#124634_0%,#0b1416_100%)]">
                          <BrandLogo className="w-8 h-8 sm:w-11 sm:h-11 rounded-lg" alt="La Mappe" />
                        </div>
                      )}
                      <span className="sr-only">
                        <IconCamera className="w-3.5 h-3.5" />
                      </span>
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-50 truncate">
                          <StyledPlayerName
                            name={name || 'Invité'}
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
                            className="font-mono text-xs text-[#9fb0ae] hover:text-[#f3dfb0] shrink-0 transition"
                          >
                            {idCopied ? t.profile.idCopied : account.playerTag}
                          </button>
                        )}
                      </div>

                      <div className="hidden sm:flex mt-1 items-center gap-2 text-xs text-[#b8c6c4] whitespace-nowrap">
                        <span
                          className="inline-flex items-center gap-1 font-mono font-semibold text-[#f3dfb0] tabular-nums"
                          title={`Rang : ${badge.label}`}
                        >
                          <IconTrophy className="w-3.5 h-3.5 text-[#D4AF37]" />
                          {trophies}
                        </span>
                        <span className="text-white/20">·</span>
                        <span>{badge.label}</span>
                        <span className="text-white/20">·</span>
                        <span className="tabular-nums">Niv. {shownLevel}</span>
                        <span className="text-white/20">·</span>
                        <span className="tabular-nums">{winRate}% vict.</span>
                      </div>
                    </div>
                  </div>

                  {/* Raccourcis utilitaires discrets (mobile uniquement) */}
                  <div className="flex items-center gap-1.5 shrink-0 sm:hidden">
                    <button
                      type="button"
                      disabled={!connected}
                      onClick={() => {
                        sfx.unlock();
                        onOpenFriends();
                      }}
                      aria-label="Amis"
                      className="relative w-9 h-9 rounded-lg btn-secondary shrink-0"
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
                      onClick={() => setDrawer('rules')}
                      aria-label="Règles du jeu"
                      className="w-9 h-9 rounded-lg btn-secondary shrink-0"
                    >
                      <IconHelp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawer('settings')}
                      aria-label="Réglages"
                      className="w-9 h-9 rounded-lg btn-secondary shrink-0"
                    >
                      <IconSliders className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Ligne de stats pleine largeur sur mobile */}
                <div className="flex sm:hidden items-center gap-2 text-xs text-[#b8c6c4] whitespace-nowrap pt-2.5 border-t border-white/[0.07]">
                  <span
                    className="inline-flex items-center gap-1 font-mono font-semibold text-[#f3dfb0] tabular-nums"
                    title={`Rang : ${badge.label}`}
                  >
                    <IconTrophy className="w-3.5 h-3.5 text-[#D4AF37]" />
                    {trophies}
                  </span>
                  <span className="text-white/20">·</span>
                  <span>{badge.label}</span>
                  <span className="text-white/20">·</span>
                  <span className="tabular-nums">Niv. {shownLevel}</span>
                  <span className="text-white/20">·</span>
                  <span className="tabular-nums">{winRate}% vict.</span>
                </div>
              </div>

              {hasResumableGame && (
                <button
                  type="button"
                  onClick={() => void run('rejoin', onRejoinGame)}
                  disabled={!ready}
                  className="relative w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold bg-amber-500/12 hover:bg-amber-500/18 border border-[#D4AF37]/35 text-[#f3dfb0] transition animate-pop-in disabled:opacity-45"
                >
                  {busy === 'rejoin' ? 'Reprise en cours…' : 'Reprendre ma partie en cours'}
                </button>
              )}

              {/* Actions principales : Partie rapide (focal anchor) & Tournois */}
              <div className="relative grid grid-cols-1 sm:grid-cols-[1.3fr_0.7fr] gap-2.5">
                <button
                  type="button"
                  onClick={handleQuick}
                  disabled={!ready}
                  className="btn-primary min-h-[54px] px-6 py-3 rounded-xl text-base whitespace-nowrap"
                >
                  <IconBolt className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {busy === 'quick' ? 'Recherche…' : 'Partie rapide'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sfx.unlock();
                    onOpenTournaments();
                  }}
                  disabled={!ready}
                  className="relative btn-secondary min-h-[54px] px-5 py-3 rounded-xl text-sm font-display font-bold whitespace-nowrap"
                >
                  <IconTrophy className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span className="truncate">Tournois</span>
                  {Boolean(stats?.seasonState?.pendingReward) && (
                    <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[#D4AF37]" />
                  )}
                </button>
              </div>
            </div>

            {/* Ribbon tutoriel discret (n'écrase jamais la carte héro) */}
            {showTutorialPrompt && (
              <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white/[0.03] border border-white/[0.07] animate-fade-in">
                <div className="flex items-center gap-2.5 min-w-0">
                  <IconCards className="w-4 h-4 text-emerald-300 shrink-0" />
                  <p className="text-xs text-[#c5d0ce] truncate">
                    <span className="hidden sm:inline">Nouveau sur La Mappe ? </span>
                    Match guidé en 1 min
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={dismissTutorialPrompt}
                    className="text-xs text-[#93a1a8] hover:text-slate-200 px-1.5 py-1 transition whitespace-nowrap"
                  >
                    Ignorer
                  </button>
                  <button
                    type="button"
                    onClick={launchTutorial}
                    className="text-xs font-semibold text-emerald-300 hover:text-emerald-200 underline underline-offset-4 px-1 py-1 transition whitespace-nowrap"
                  >
                    Tutoriel
                  </button>
                </div>
              </div>
            )}

            {/* Pseudo & Modes de jeu */}
            <div className="studio-card p-4 sm:p-5 flex flex-col gap-3.5">
              <div className="flex items-center gap-2">
                <label className="flex-1 min-w-0">
                  <span className="sr-only">Pseudo</span>
                  <input
                    ref={nameInputRef}
                    value={playerName}
                    onChange={(e) => onPlayerNameChange(e.target.value)}
                    placeholder="Ton pseudo (ex. Simon)"
                    maxLength={20}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0b1012] border border-white/[0.09] text-slate-100 placeholder:text-[#7a8b8c] text-sm font-medium outline-none transition focus:border-emerald-400/55"
                  />
                </label>

                <button
                  type="button"
                  onClick={launchTutorial}
                  className="btn-secondary min-h-[44px] px-3.5 rounded-xl text-xs whitespace-nowrap shrink-0"
                  title="Lancer le tutoriel guidé (1 min)"
                >
                  <IconCards className="w-4 h-4 text-emerald-300" />
                  <span className="hidden sm:inline">Tutoriel</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => openPanel('bots')}
                  disabled={!ready}
                  className={[
                    'min-h-[44px] px-3 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 whitespace-nowrap transition',
                    panel === 'bots'
                      ? 'bg-emerald-500/16 border border-emerald-400/40 text-emerald-200 font-semibold'
                      : 'btn-secondary',
                  ].join(' ')}
                >
                  <IconBot className="w-4 h-4 shrink-0" />
                  <span className="truncate">Solo IA</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sfx.unlock();
                    onOpenTables();
                  }}
                  disabled={!ready}
                  className="btn-secondary min-h-[44px] px-3 py-2 rounded-xl text-xs whitespace-nowrap"
                >
                  <IconGrid className="w-4 h-4 shrink-0 text-emerald-300" />
                  <span className="truncate">Tables</span>
                </button>

                <button
                  type="button"
                  onClick={() => openPanel('create')}
                  disabled={!ready}
                  className={[
                    'min-h-[44px] px-3 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 whitespace-nowrap transition',
                    panel === 'create'
                      ? 'bg-emerald-500/16 border border-emerald-400/40 text-emerald-200 font-semibold'
                      : 'btn-secondary',
                  ].join(' ')}
                >
                  <IconPlus className="w-4 h-4 shrink-0" />
                  <span className="truncate">Créer</span>
                </button>

                <button
                  type="button"
                  onClick={() => openPanel('join')}
                  disabled={!ready}
                  className={[
                    'min-h-[44px] px-3 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 whitespace-nowrap transition',
                    panel === 'join'
                      ? 'bg-emerald-500/16 border border-emerald-400/40 text-emerald-200 font-semibold'
                      : 'btn-secondary',
                  ].join(' ')}
                >
                  <IconLock className="w-4 h-4 shrink-0" />
                  <span className="truncate">Code</span>
                </button>
              </div>

              {panel === 'bots' && (
                <div className="pt-3 border-t border-white/[0.065] flex flex-col gap-3 animate-fade-in">
                  <div className="grid grid-cols-3 gap-1 seg-track">
                    {([1, 2, 3] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        data-active={botCount === n}
                        onClick={() => setBotCount(n)}
                        className="seg-btn min-h-[38px] py-1.5 text-xs whitespace-nowrap"
                      >
                        {n} robot{n > 1 ? 's' : ''}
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
                        {BOT_DIFFICULTY_LABELS[d]}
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
                        {target === 1 ? '1 manche' : 'Best-of-3'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handlePlayVsBots}
                    disabled={!ready || !hasName}
                    className="btn-primary min-h-[46px] py-2.5 rounded-xl text-sm"
                  >
                    {busy === 'bots'
                      ? 'Création…'
                      : `Lancer à ${1 + botCount} joueur${1 + botCount > 1 ? 's' : ''}`}
                  </button>
                </div>
              )}

              {panel === 'create' && (
                <form
                  onSubmit={handleCreate}
                  className="pt-3 border-t border-white/[0.065] flex flex-col gap-3 animate-fade-in"
                >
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
                        <span>{v === 'private' ? 'Privé' : 'Public'}</span>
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
                        {target === 1 ? '1 manche' : 'Best-of-3'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={!ready || !hasName}
                    className="btn-primary min-h-[46px] py-2.5 rounded-xl text-sm"
                  >
                    {busy === 'create' ? 'Création…' : 'Créer la table'}
                  </button>
                </form>
              )}

              {panel === 'join' && (
                <form
                  onSubmit={handleJoin}
                  className="pt-3 border-t border-white/[0.065] flex flex-col gap-3 animate-fade-in"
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
                    className="px-4 py-2.5 rounded-xl bg-[#0b1012] border border-white/[0.11] text-slate-50 text-center text-2xl font-mono font-bold tracking-[0.35em] placeholder:text-[#667778] outline-none transition focus:border-emerald-400/55"
                  />
                  <button
                    type="submit"
                    disabled={!ready || !hasName || !codeReady}
                    className="btn-primary min-h-[46px] py-2.5 rounded-xl text-sm"
                  >
                    {busy === 'join' ? 'Connexion…' : 'Rejoindre'}
                  </button>
                </form>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-rose-500/12 border border-rose-400/30 text-rose-200 animate-pop-in"
                >
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={onClearError}
                    className="shrink-0 underline text-rose-100 hover:text-white"
                  >
                    Fermer
                  </button>
                </div>
              )}

              <div className="hidden sm:flex items-center justify-between pt-2.5 border-t border-white/[0.06] text-xs">
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => {
                    sfx.unlock();
                    onOpenLeaderboard();
                  }}
                  className="inline-flex items-center gap-1.5 text-[#9fb0ae] hover:text-slate-100 transition disabled:opacity-40 whitespace-nowrap"
                >
                  <IconMedal className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Classement</span>
                </button>
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => {
                    sfx.unlock();
                    onOpenFriends();
                  }}
                  className="inline-flex items-center gap-1.5 text-[#9fb0ae] hover:text-slate-100 transition disabled:opacity-40 whitespace-nowrap"
                >
                  <IconUser className="w-3.5 h-3.5 text-emerald-300" />
                  <span>
                    Amis{incomingFriendCount > 0 ? ` (${incomingFriendCount})` : ''}
                  </span>
                </button>
              </div>
            </div>

            {authNotice && (
              <div
                role="status"
                className="w-full px-4 py-2.5 rounded-xl text-xs font-medium bg-emerald-500/12 border border-emerald-400/28 text-emerald-200 text-center"
              >
                {authNotice}
              </div>
            )}

            {!account?.claimed ? (
              <div className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-[18px] bg-white/[0.025] border border-white/[0.07]">
                <div className="min-w-0">
                  <div className="text-[13px] font-display font-semibold text-slate-100 truncate">
                    Sauvegarde tes trophées
                  </div>
                  <div className="text-[11px] text-[#93a1a8] truncate">
                    Google ou e-mail pour sauvegarder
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
                  <span>Connexion</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-white/[0.025] border border-white/[0.07] text-xs">
                <span className="text-[#c5d0ce] truncate">
                  {account.email ?? (account.username ? `@${account.username}` : 'Compte connecté')}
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
                      if (ok) setAuthNotice('Déconnecté. Session invitée active.');
                    }}
                    className="btn-secondary min-h-[34px] px-3 rounded-lg text-[11px] whitespace-nowrap"
                  >
                    {logoutBusy ? '…' : 'Déco.'}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* ─── COLONNE RÉCOMPENSES : Paquets, Cadeau du jour, Missions ─── */}
          <aside className="flex flex-col gap-4 min-w-0">
            <section className="studio-card p-4 sm:p-5 flex flex-col gap-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-emerald-500/12 border border-emerald-400/22 grid place-items-center text-emerald-300 shrink-0">
                    <IconPack className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-display font-bold tracking-tight text-slate-100">
                      Paquets Mystères
                    </h2>
                    <p className="text-[11px] text-[#93a1a8] leading-snug">
                      Victoires du jour pour débloquer des cosmétiques
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-[#f3dfb0] tabular-nums shrink-0">
                  {Math.min(dailyWins, 6)}/6
                </span>
              </div>

              <div>
                <div className="h-[5px] rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-[#D4AF37] transition-[width] duration-300"
                    style={{ width: `${Math.max(dailyPackPct, dailyWins > 0 ? 10 : 0)}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums">
                  {([1, 3, 6] as const).map((m) => {
                    const done = dailyMilestonesClaimed.includes(m);
                    return (
                      <span
                        key={m}
                        className={done ? 'text-emerald-300 font-semibold' : 'text-[#87979d]'}
                      >
                        {done ? `${m}V ✓` : `${m}V`}
                      </span>
                    );
                  })}
                  <span
                    className={
                      questPackClaimed ? 'text-emerald-300 font-semibold' : 'text-[#87979d]'
                    }
                  >
                    {questPackClaimed ? '3/3 ✓' : 'Quêtes 3/3'}
                  </span>
                </div>
              </div>

              {pendingPacks.length > 0 && onOpenMysteryPacks && (
                <button
                  type="button"
                  disabled={!connected}
                  onClick={onOpenMysteryPacks}
                  className="btn-primary w-full min-h-[44px] px-4 py-2 rounded-xl text-xs whitespace-nowrap"
                >
                  <IconPack className="w-4 h-4 shrink-0" />
                  <span>Ouvrir ({pendingPacks.length})</span>
                </button>
              )}
            </section>

            {onOpenDailyGift && (
              <button
                type="button"
                disabled={!connected}
                onClick={onOpenDailyGift}
                className={[
                  'w-full text-left p-4 sm:p-5 rounded-[18px] border flex items-center justify-between gap-3 transition active:scale-[0.99] disabled:opacity-45',
                  dailyGiftReady
                    ? 'bg-[radial-gradient(120%_100%_at_0%_50%,rgba(212,175,55,0.14),rgba(16,22,25,0.96)_62%)] border-[#D4AF37]/35 hover:border-[#D4AF37]/50'
                    : 'studio-card',
                ].join(' ')}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={[
                      'w-9 h-9 rounded-lg border grid place-items-center shrink-0',
                      dailyGiftReady
                        ? 'bg-[#D4AF37]/14 border-[#D4AF37]/35 text-[#f3dfb0]'
                        : 'bg-white/[0.04] border-white/[0.08] text-[#93a1a8]',
                    ].join(' ')}
                  >
                    <IconGift className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-display font-bold tracking-tight text-slate-100 truncate">
                      Cadeau du jour
                    </div>
                    <div className="text-[11px] text-[#9fb0ae] truncate tabular-nums">
                      Jour {(dailyGiftStatus?.giftStreakDays ?? stats?.dailyRewards?.giftStreakDays ?? 0) % 7}/7 · Série {dailyGiftStatus?.playStreakDays ?? stats?.dailyRewards?.playStreakDays ?? 0} j
                    </div>
                  </div>
                </div>
                <span
                  className={[
                    'text-xs font-semibold shrink-0 whitespace-nowrap',
                    dailyGiftReady ? 'text-[#f3dfb0]' : 'text-emerald-300',
                  ].join(' ')}
                >
                  {dailyGiftReady ? 'Ouvrir →' : 'Pris ✓'}
                </span>
              </button>
            )}

            <DailyQuestsCard stats={stats} compact />
          </aside>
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
          <span>Aucun traceur publicitaire · Stockage technique minimal</span>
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
                    Voulez-vous voir le match tutoriel ?
                  </h2>
                  <p className="text-xs text-[#93a1a8]">Facultatif · environ 1 minute</p>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-[#c5d0ce] leading-relaxed">
                Si vous ne connaissez pas encore La Mappe, ce match guidé vous montre comment jouer directement sur la table sans avoir à lire les règles.
              </p>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={launchTutorial}
                  className="btn-primary w-full min-h-[44px] rounded-xl text-sm"
                >
                  Oui, voir le tutoriel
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
                  Non merci, jouer directement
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
                    Sauvegarder ou restaurer mon compte
                  </h2>
                  <p className="text-xs text-[#93a1a8] mt-1">
                    Connectez-vous avec Google ou par e-mail pour retrouver vos trophées et cosmétiques partout.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalOpen(false);
                    onClearError();
                  }}
                  aria-label="Fermer"
                  className="btn-secondary min-h-[36px] px-3 rounded-lg text-xs shrink-0"
                >
                  Fermer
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
