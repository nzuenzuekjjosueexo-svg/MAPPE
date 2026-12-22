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
import { RulesPanel } from './RulesPanel';
import { SettingsPanel } from './SettingsPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { LegalModal, type LegalTab } from './LegalModal';
import { DailyQuestsCard } from './DailyQuestsCard';
import { StyledPlayerName } from './PlayerBadgeParts';
import { shouldPromptTutorial, writeTutorialStatus } from '../utils/tutorialPrefs';
import { useI18n } from '../i18n';
import {
  IconBot,
  IconCamera,
  IconCards,
  IconGlobe,
  IconGoogle,
  IconGrid,
  IconHelp,
  IconLock,
  IconMedal,
  IconPack,
  IconPlus,
  IconSliders,
  IconStar,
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
      <div className="w-full max-w-5xl mx-auto px-2 sm:px-4 pt-2 sm:pt-3 pb-2 animate-fade-in min-w-0">
        {!connected && (
          <div
            role="status"
            className="mb-3 px-4 py-2.5 rounded-2xl bg-amber-400/20 border-2 border-amber-300/60 text-xs font-display font-bold text-[#fff3bd] shadow-md text-center"
          >
            Connexion au serveur en cours…
          </div>
        )}

        {showTutorialPrompt && (
          <div className="mb-4 studio-hero px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in">
            <div className="min-w-0">
              <p className="text-sm font-display font-black text-white drop-shadow-[0_1px_0_rgba(0,0,0,0.4)]">
                Nouveau sur La Mappe ?
              </p>
              <p className="text-xs text-[#e0f4ff] mt-0.5 leading-relaxed">
                Lance le match tutoriel guidé (1 min) pour apprendre à jouer directement sur la table !
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={dismissTutorialPrompt}
                className="btn-secondary min-h-[40px] px-3.5 rounded-xl text-xs whitespace-nowrap"
              >
                Plus tard
              </button>
              <button
                type="button"
                onClick={launchTutorial}
                className="arcade-btn-amber min-h-[40px] px-4 rounded-xl text-xs whitespace-nowrap"
              >
                Tutoriel
              </button>
            </div>
          </div>
        )}

        {/* Grille principale : colonne héro arcade (gauche / mobile haut) + cartes récompenses (droite / mobile bas) */}
        <div className="grid gap-4 lg:gap-5 lg:grid-cols-[1.08fr_0.92fr] items-start">
          {/* ─── COLONNE HÉRO ARCADE ─── */}
          <section className="flex flex-col items-center gap-3.5 min-w-0">
            {/* Bandeau identité joueur : étoile niveau + pseudo + tag + bouton photo/profil */}
            <div className="w-full flex items-center justify-center gap-2 flex-wrap pt-1">
              <span className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-b from-[#6fd0ff] to-[#1177c9] border-2 border-white shadow-[0_3px_0_#074273] shrink-0">
                <IconStar className="w-5 h-5 text-[#ffe066]" />
                <span className="absolute text-[10px] font-display font-black text-[#082d4a] top-[11px] tabular-nums leading-none">
                  {shownLevel}
                </span>
              </span>

              <div className="flex items-center gap-1.5 min-w-0 max-w-full">
                <h1 className="text-lg sm:text-xl font-display font-black tracking-wide text-white drop-shadow-[0_2px_0_rgba(4,42,74,0.85)] truncate uppercase">
                  <StyledPlayerName
                    name={name || 'INVITÉ'}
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
                    className="px-2 py-0.5 rounded-lg bg-[#053559]/75 hover:bg-[#053559] border border-white/35 font-mono text-xs font-extrabold text-[#dff3ff] shrink-0 transition"
                  >
                    {idCopied ? t.profile.idCopied : account.playerTag}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenProfile}
                aria-label="Ouvrir mon profil et avatar"
                className="w-8 h-8 rounded-full bg-white/25 hover:bg-white/35 border-2 border-white/70 grid place-items-center text-white shadow shrink-0 transition active:scale-95"
              >
                <IconCamera className="w-4 h-4" />
              </button>
            </div>

            {/* Scène centrale : 4 icônes latérales + Avatar hexagonal + pilule trophées */}
            <div className="w-full max-w-[430px] flex items-center justify-between gap-2 sm:gap-5 px-2 sm:px-4 py-1">
              {/* Flanc gauche : Amis & Classement */}
              <div className="flex flex-col gap-4 shrink-0">
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => {
                    sfx.unlock();
                    onOpenFriends();
                  }}
                  aria-label="Amis"
                  title={t.home.friendsBtn}
                  className="arcade-btn-icon w-13 h-13 sm:w-14 sm:h-14"
                >
                  <IconUser className="w-6 h-6 text-[#fff5cc]" />
                  {incomingFriendCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 rounded-full bg-rose-500 border-2 border-white text-white text-[10px] font-black leading-[16px] text-center shadow">
                      {incomingFriendCount > 9 ? '9+' : incomingFriendCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => {
                    sfx.unlock();
                    onOpenLeaderboard();
                  }}
                  aria-label="Classement général"
                  title="Classement"
                  className="arcade-btn-icon w-13 h-13 sm:w-14 sm:h-14"
                >
                  <IconMedal className="w-6 h-6 text-[#ffe066]" />
                  {stats?.seasonState?.pendingReward && (
                    <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-rose-500 border-2 border-white" />
                  )}
                </button>
              </div>

              {/* Avatar hexagonal central + compteur de trophées attaché */}
              <div className="flex flex-col items-center shrink-0">
                <button
                  type="button"
                  onClick={onOpenProfile}
                  aria-label="Modifier mon profil"
                  className="group focus-visible:outline-none active:scale-95 transition-transform"
                >
                  <div className="arcade-hex-outer w-[138px] h-[152px] sm:w-[154px] sm:h-[170px] flex items-center justify-center">
                    <div className="arcade-hex-mid w-full h-full flex items-center justify-center">
                      <div className="arcade-hex-inner w-full h-full flex items-center justify-center relative">
                        {account?.avatarUrl ? (
                          <img
                            src={account.avatarUrl}
                            alt={name || 'Joueur'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[radial-gradient(circle_at_35%_25%,#78dcff_0%,#1c8de6_52%,#0a497d_100%)] group-hover:brightness-110 transition relative overflow-hidden">
                            <span
                              aria-hidden="true"
                              className="absolute -top-1 -right-1 text-white/20 text-4xl font-display select-none"
                            >
                              ♠
                            </span>
                            <span
                              aria-hidden="true"
                              className="absolute bottom-3 -left-1 text-[#ffe066]/25 text-3xl font-display select-none"
                            >
                              ♥
                            </span>
                            <span className="relative z-10 text-5xl sm:text-6xl font-display font-black text-white drop-shadow-[0_4px_0_rgba(6,44,82,0.75)] select-none pb-2">
                              {(name || 'I').charAt(0).toUpperCase()}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </button>

                <div
                  className="arcade-trophy-pill -mt-5 px-5 py-1.5 min-w-[104px] z-10"
                  title={`Rang : ${badge.label}`}
                >
                  <img
                    src="/assets/ui/trophy.jpg"
                    alt="Trophées"
                    className="w-5 h-5 rounded-md object-cover border border-white/80 shadow-sm shrink-0"
                  />
                  <span className="text-base sm:text-lg font-display font-black tabular-nums leading-none">
                    {trophies}
                  </span>
                </div>
                <span className="mt-1.5 text-[11px] font-display font-extrabold uppercase tracking-wider text-white/95 drop-shadow-[0_1px_0_rgba(0,0,0,0.45)]">
                  {badge.label} · {winRate}% vict.
                </span>
              </div>

              {/* Flanc droit : Réglages & Règles / Tutoriel */}
              <div className="flex flex-col gap-4 shrink-0">
                <button
                  type="button"
                  onClick={() => setDrawer('settings')}
                  aria-label="Réglages"
                  title={t.home.settingsBtn}
                  className="arcade-btn-icon w-13 h-13 sm:w-14 sm:h-14"
                >
                  <IconSliders className="w-6 h-6 text-[#e8f6ff]" />
                </button>

                <button
                  type="button"
                  onClick={() => setDrawer('rules')}
                  aria-label="Règles du jeu"
                  title={t.home.rulesBtn}
                  className="arcade-btn-icon w-13 h-13 sm:w-14 sm:h-14"
                >
                  <IconHelp className="w-6 h-6 text-[#fff0ad]" />
                </button>
              </div>
            </div>

            {hasResumableGame && (
              <button
                type="button"
                onClick={() => void run('rejoin', onRejoinGame)}
                disabled={!ready}
                className="arcade-btn-amber w-full min-h-[50px] px-5 py-3 rounded-2xl text-sm uppercase tracking-wide animate-pop-in"
              >
                {busy === 'rejoin' ? 'Reprise en cours…' : 'Reprendre ma partie en cours !'}
              </button>
            )}

            {/* DEUX GROS BOUTONS 3D : JOUER (Vert) & TOURNOIS (Corail Rouge) */}
            <div className="w-full grid grid-cols-2 gap-3 sm:gap-4 pt-1">
              <button
                type="button"
                onClick={handleQuick}
                disabled={!ready}
                className="arcade-btn-green min-h-[60px] sm:min-h-[68px] px-4 py-3 rounded-[20px] text-xl sm:text-2xl uppercase"
              >
                <span className="relative z-10 truncate">
                  {busy === 'quick' ? '…' : 'JOUER'}
                </span>
              </button>

              <div className="relative">
                {Boolean(stats?.seasonState?.pendingReward) && (
                  <span className="absolute -top-4 left-1/2 -translate-x-1/2 z-20 px-2.5 py-0.5 rounded-lg bg-[#ff2a6d] border-2 border-white text-[9.5px] font-display font-black uppercase text-white shadow-md whitespace-nowrap leading-tight">
                    Nouveau !
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    sfx.unlock();
                    onOpenTournaments();
                  }}
                  disabled={!ready}
                  className="arcade-btn-red w-full min-h-[60px] sm:min-h-[68px] px-3 py-3 rounded-[20px] text-lg sm:text-2xl uppercase"
                >
                  <span className="relative z-10 truncate">TOURNOIS</span>
                </button>
              </div>
            </div>

            {/* Pseudo & Modes de jeu (Solo IA, Tables, Créer, Code) */}
            <div className="w-full studio-card p-3.5 sm:p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <label className="flex-1 min-w-0">
                  <span className="sr-only">Pseudo</span>
                  <input
                    ref={nameInputRef}
                    value={playerName}
                    onChange={(e) => onPlayerNameChange(e.target.value)}
                    placeholder="Ton pseudo (ex. Simon)"
                    maxLength={20}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#05263d] border-2 border-[#39a6f0]/60 text-white placeholder:text-[#8cc6ea] font-display font-bold outline-none transition focus:border-[#ffe066]"
                  />
                </label>

                <button
                  type="button"
                  onClick={launchTutorial}
                  className="btn-secondary min-h-[44px] px-3 rounded-xl text-xs whitespace-nowrap shrink-0"
                  title="Lancer le tutoriel guidé (1 min)"
                >
                  <IconCards className="w-4 h-4 text-[#ffe066]" />
                  <span className="hidden sm:inline">Tutoriel</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => openPanel('bots')}
                  disabled={!ready}
                  className={[
                    'min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-display font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap transition active:translate-y-0.5',
                    panel === 'bots' ? 'arcade-btn-amber' : 'btn-secondary',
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
                  className="btn-secondary min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-display font-extrabold whitespace-nowrap"
                >
                  <IconGrid className="w-4 h-4 shrink-0 text-[#7be2ff]" />
                  <span className="truncate">Tables</span>
                </button>

                <button
                  type="button"
                  onClick={() => openPanel('create')}
                  disabled={!ready}
                  className={[
                    'min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-display font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap transition active:translate-y-0.5',
                    panel === 'create' ? 'arcade-btn-amber' : 'btn-secondary',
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
                    'min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-display font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap transition active:translate-y-0.5',
                    panel === 'join' ? 'arcade-btn-amber' : 'btn-secondary',
                  ].join(' ')}
                >
                  <IconLock className="w-4 h-4 shrink-0" />
                  <span className="truncate">Code</span>
                </button>
              </div>

              {panel === 'bots' && (
                <div className="studio-subcard p-3.5 flex flex-col gap-3 animate-fade-in">
                  <div className="grid grid-cols-3 gap-1 seg-track">
                    {([1, 2, 3] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        data-active={botCount === n}
                        onClick={() => setBotCount(n)}
                        className="seg-btn py-2 text-xs"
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
                        className="seg-btn py-1.5 text-xs"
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
                        className="seg-btn py-1.5 text-xs"
                      >
                        {target === 1 ? '1 manche' : 'Best-of-3'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handlePlayVsBots}
                    disabled={!ready || !hasName}
                    className="arcade-btn-green min-h-[46px] py-2.5 rounded-xl text-sm uppercase"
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
                  className="studio-subcard p-3.5 flex flex-col gap-3 animate-fade-in"
                >
                  <div className="grid grid-cols-2 gap-1 seg-track">
                    {(['private', 'public'] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        data-active={visibility === v}
                        onClick={() => setVisibility(v)}
                        className="seg-btn py-2 text-xs flex items-center justify-center gap-1.5"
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
                        className="seg-btn py-1.5 text-xs"
                      >
                        {target === 1 ? '1 manche' : 'Best-of-3'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={!ready || !hasName}
                    className="arcade-btn-green min-h-[46px] py-2.5 rounded-xl text-sm uppercase"
                  >
                    {busy === 'create' ? 'Création…' : 'Créer la table'}
                  </button>
                </form>
              )}

              {panel === 'join' && (
                <form
                  onSubmit={handleJoin}
                  className="studio-subcard p-3.5 flex flex-col gap-3 animate-fade-in"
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
                    className="px-4 py-2.5 rounded-xl bg-[#041d30] border-2 border-[#39a6f0]/60 text-white text-center text-2xl font-mono font-black tracking-[0.35em] placeholder:text-[#6aaad3] outline-none transition focus:border-[#ffe066]"
                  />
                  <button
                    type="submit"
                    disabled={!ready || !hasName || !codeReady}
                    className="arcade-btn-green min-h-[46px] py-2.5 rounded-xl text-sm uppercase"
                  >
                    {busy === 'join' ? 'Connexion…' : 'Rejoindre'}
                  </button>
                </form>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-rose-600/85 border-2 border-rose-200 text-white animate-pop-in"
                >
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={onClearError}
                    className="shrink-0 underline text-white/90 hover:text-white"
                  >
                    Fermer
                  </button>
                </div>
              )}
            </div>

            {/* Bandeau sauvegarde compte compact (invité) ou état connecté */}
            {authNotice && (
              <div
                role="status"
                className="w-full px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-500/85 border-2 border-emerald-200 text-white text-center"
              >
                {authNotice}
              </div>
            )}

            {!account?.claimed ? (
              <div className="w-full studio-hero px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-display font-black text-white truncate">
                    Sauvegarde tes trophées !
                  </div>
                  <div className="text-[11px] font-semibold text-[#dff3ff] truncate">
                    Connecte Google ou un e-mail en 1 tap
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
                  className="arcade-btn-amber min-h-[40px] px-3.5 rounded-xl text-xs whitespace-nowrap shrink-0"
                >
                  <IconGoogle className="w-3.5 h-3.5 shrink-0" />
                  <span>Connexion</span>
                </button>
              </div>
            ) : (
              <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#052a45]/60 border border-white/25 text-xs">
                <span className="font-semibold text-[#dff3ff] truncate">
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
                    className="btn-secondary min-h-[30px] px-2.5 rounded-lg text-[11px]"
                  >
                    {logoutBusy ? '…' : 'Déco.'}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* ─── COLONNE RÉCOMPENSES (Paquet Mystère + Cadeau du jour + Mission du jour) ─── */}
          <aside className="flex flex-col gap-4 min-w-0">
            {/* Carte Paquets Mystères du jour (bleu royal + bordure or comme la capture) */}
            <section className="arcade-pack-card p-3.5 sm:p-4">
              <div className="flex items-center gap-3.5">
                <div className="flex flex-col items-center gap-1.5 shrink-0 w-[92px] sm:w-[104px]">
                  <div className="w-[82px] h-[82px] sm:w-[92px] sm:h-[92px] rounded-2xl overflow-hidden border-[3px] border-white/90 shadow-[0_5px_0_rgba(12,48,104,0.65)] bg-[#1d7fe0]">
                    <img
                      src="/assets/ui/mystery-pack.jpg"
                      alt="Paquet mystère"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="relative w-full h-5 arcade-progress-track flex items-center justify-center">
                    <div
                      className="absolute inset-y-0 left-0 arcade-progress-fill-amber transition-[width] duration-300"
                      style={{ width: `${Math.max(dailyPackPct, dailyWins > 0 ? 15 : 0)}%` }}
                    />
                    <span className="relative z-10 text-[10.5px] font-display font-black text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)] tabular-nums">
                      {Math.min(dailyWins, 6)}/6
                    </span>
                  </div>
                </div>

                <div className="flex-1 min-w-0 flex flex-col gap-2.5">
                  <div className="rounded-xl bg-[#0e3f82]/75 border border-white/25 px-3 py-2">
                    <h2 className="text-xs sm:text-sm font-display font-black text-white uppercase tracking-wide">
                      Paquets Mystères
                    </h2>
                    <p className="text-[11px] sm:text-xs font-semibold text-[#e3f2ff] leading-snug mt-0.5">
                      Gagne des parties pour débloquer des skins gratuits chaque jour !
                    </p>
                  </div>

                  <div className="grid grid-cols-4 gap-1 text-center">
                    {([1, 3, 6] as const).map((m) => {
                      const done = dailyMilestonesClaimed.includes(m);
                      return (
                        <div
                          key={m}
                          className={[
                            'rounded-lg border-2 py-1 text-[10px] font-display font-black tabular-nums',
                            done
                              ? 'bg-emerald-400 border-white text-[#043620]'
                              : 'bg-[#0b336b]/80 border-[#6bb5ff]/60 text-[#d8edff]',
                          ].join(' ')}
                        >
                          {done ? '✓' : `${m}V`}
                        </div>
                      );
                    })}
                    <div
                      className={[
                        'rounded-lg border-2 py-1 text-[10px] font-display font-black',
                        questPackClaimed
                          ? 'bg-emerald-400 border-white text-[#043620]'
                          : 'bg-[#0b336b]/80 border-[#6bb5ff]/60 text-[#d8edff]',
                      ].join(' ')}
                    >
                      {questPackClaimed ? '✓' : '3/3'}
                    </div>
                  </div>

                  {pendingPacks.length > 0 && onOpenMysteryPacks && (
                    <button
                      type="button"
                      disabled={!connected}
                      onClick={onOpenMysteryPacks}
                      className="arcade-btn-green w-full min-h-[42px] px-3 py-2 rounded-xl text-xs sm:text-sm uppercase"
                    >
                      <IconPack className="w-4 h-4 relative z-10 shrink-0" />
                      <span className="relative z-10">
                        Ouvrir ({pendingPacks.length})
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Cadeau du jour — gros bouton visuel avec icône boîte cadeau */}
            {onOpenDailyGift && (
              <button
                type="button"
                disabled={!connected}
                onClick={onOpenDailyGift}
                className={[
                  'w-full text-left p-3 sm:p-3.5 rounded-[22px] border-[3px] flex items-center justify-between gap-3 transition active:translate-y-0.5 disabled:opacity-50',
                  dailyGiftReady
                    ? 'bg-gradient-to-r from-[#ff9f1c] via-[#ffc93c] to-[#ffae24] border-[#fff5c2] shadow-[0_6px_0_#a65400,0_12px_22px_rgba(0,0,0,0.32)]'
                    : 'studio-card',
                ].join(' ')}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl overflow-hidden border-2 border-white shadow-md shrink-0 relative bg-amber-400">
                    <img
                      src="/assets/ui/gift-box.jpg"
                      alt="Cadeau du jour"
                      className="w-full h-full object-cover"
                    />
                    {dailyGiftReady && (
                      <span className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-rose-500 border-2 border-white animate-ping" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div
                      className={[
                        'text-sm sm:text-base font-display font-black truncate',
                        dailyGiftReady
                          ? 'text-[#4d2200]'
                          : 'text-white',
                      ].join(' ')}
                    >
                      Cadeau du jour
                    </div>
                    <div
                      className={[
                        'text-[11px] font-bold truncate tabular-nums',
                        dailyGiftReady ? 'text-[#6e3500]' : 'text-[#c2e6ff]',
                      ].join(' ')}
                    >
                      Jour {(dailyGiftStatus?.giftStreakDays ?? stats?.dailyRewards?.giftStreakDays ?? 0) % 7}/7 · Série {dailyGiftStatus?.playStreakDays ?? stats?.dailyRewards?.playStreakDays ?? 0} j
                    </div>
                  </div>
                </div>
                <span
                  className={[
                    'min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-display font-black uppercase shrink-0 whitespace-nowrap inline-flex items-center justify-center',
                    dailyGiftReady
                      ? 'arcade-btn-green'
                      : 'bg-emerald-500/85 border-2 border-emerald-200 text-white',
                  ].join(' ')}
                >
                  <span className="relative z-10 leading-none">
                    {dailyGiftReady ? 'Ouvrir' : 'Pris ✓'}
                  </span>
                </span>
              </button>
            )}

            {/* Mission du jour (or + lignes corail-rouge avec gift-box) */}
            <DailyQuestsCard stats={stats} compact />
          </aside>
        </div>

        {/* Pied de page légal discret sur desktop */}
        <footer className="hidden lg:flex mt-5 pt-3 border-t border-white/15 flex-wrap items-center justify-between gap-3 text-[11px] font-semibold text-[#c2e6ff]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => setLegalTab('mentions')}
              className="hover:text-white underline-offset-4 hover:underline"
            >
              {t.home.legalMentions}
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('privacy')}
              className="hover:text-white underline-offset-4 hover:underline"
            >
              {t.home.legalPrivacy}
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('cgu')}
              className="hover:text-white underline-offset-4 hover:underline"
            >
              {t.home.legalCgu}
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('cookies')}
              className="hover:text-white underline-offset-4 hover:underline"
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
                <span className="arcade-btn-icon w-11 h-11 rounded-xl shrink-0">
                  <IconCards className="w-5 h-5" />
                </span>
                <div>
                  <h2 id="tutorial-ask-title" className="text-base font-display font-black text-white">
                    Voulez-vous voir le match tutoriel ?
                  </h2>
                  <p className="text-xs font-semibold text-[#c2e6ff]">Facultatif · environ 1 minute</p>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-[#e0f4ff] leading-relaxed">
                Si vous ne connaissez pas encore La Mappe, ce match guidé vous montre comment jouer directement sur la table sans avoir à lire les règles.
              </p>

              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={launchTutorial}
                  className="arcade-btn-green w-full min-h-[46px] rounded-2xl text-sm uppercase"
                >
                  <span className="relative z-10">Oui, voir le tutoriel</span>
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
                  <h2 id="home-auth-title" className="text-base font-display font-black text-white">
                    Sauvegarder ou restaurer mon compte
                  </h2>
                  <p className="text-xs font-semibold text-[#c2e6ff] mt-1">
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
                  className="btn-secondary min-h-[34px] px-2.5 rounded-lg text-xs shrink-0"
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
