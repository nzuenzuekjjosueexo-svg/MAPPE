import { FormEvent, useEffect, useState } from 'react';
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
import { BrandLogo } from './BrandLogo';
import { DailyQuestsCard } from './DailyQuestsCard';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';
import { shouldPromptTutorial, writeTutorialStatus } from '../utils/tutorialPrefs';
import { useI18n } from '../i18n';
import {
  IconBolt,
  IconBot,
  IconCards,
  IconCoin,
  IconGift,
  IconGlobe,
  IconGoogle,
  IconGrid,
  IconHelp,
  IconLock,
  IconMedal,
  IconPack,
  IconShard,
  IconShop,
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
  onOpenShop,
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
  const coins = stats?.coins ?? 0;
  const shards = stats?.shards ?? 0;
  const economy = stats?.economy;
  const pendingPacks = economy?.pendingPacks ?? [];
  const dailyWins = economy?.dailyWins ?? 0;
  const dailyMilestonesClaimed = economy?.dailyMilestonesClaimed ?? [];
  const questPackClaimed = Boolean(
    economy?.questPackUtcKey && economy.questPackUtcKey === economy.dailyUtcKey,
  );
  const shownLevel = level ?? stats?.level ?? 1;
  const badge = rankStyle(rank);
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
    if (!hasName) return;
    runOrAskTutorial(() => void run('quick', () => onQuickMatch(name)));
  };

  const handlePlayVsBots = () => {
    if (!hasName) return;
    runOrAskTutorial(() =>
      void run('bots', () => onPlayVsBots(name, botCount, botDifficulty, botSeriesTarget)),
    );
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!hasName) return;
    runOrAskTutorial(() => void run('create', () => onCreateRoom(name, visibility, seriesTarget)));
  };

  const codeReady = roomCode.trim().length >= 4;

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    if (!hasName || !codeReady) return;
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
    <div className="app-shell flex flex-col justify-start lg:justify-center">
      <div className="w-full max-w-5xl mx-auto px-1 sm:px-4 py-2 sm:py-6 animate-fade-in min-w-0">
        {/* Barre supérieure studio (desktop ; sur mobile, remplacée par MobileTopBar) */}
        <header className="hidden lg:flex flex-wrap items-center justify-between gap-3 mb-5 sm:mb-7">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo className="w-11 h-11 rounded-xl shrink-0" />
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-slate-50 truncate">
                La Mappe
              </h1>
              <p className="text-xs text-[#8D98A8]">{t.home.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenFriends}
              disabled={!connected}
              className="btn-secondary min-h-[40px] px-3 rounded-xl text-xs relative disabled:opacity-45"
            >
              <IconUser className="w-4 h-4 text-[#00D4FF]" />
              <span>{t.home.friendsBtn}</span>
              {incomingFriendCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-amber-400 text-[#09121B] text-[0.65rem] font-extrabold leading-none">
                  {incomingFriendCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setDrawer('rules')}
              className="btn-secondary min-h-[40px] px-3 rounded-xl text-xs"
            >
              <IconHelp className="w-4 h-4 text-[#8D98A8]" />
              <span>{t.home.rulesBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawer('settings')}
              className="btn-secondary min-h-[40px] px-3 rounded-xl text-xs"
            >
              <IconSliders className="w-4 h-4 text-[#8D98A8]" />
              <span>{t.home.settingsBtn}</span>
            </button>
          </div>
        </header>

        {!connected && (
          <div
            role="status"
            className="mb-4 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs font-medium text-amber-200"
          >
            Connexion au serveur en cours…
          </div>
        )}

        {showTutorialPrompt && (
          <div className="mb-4 studio-hero px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in">
            <div className="min-w-0">
              <p className="text-sm font-display font-bold text-slate-50">
                Nouveau sur La Mappe ?
              </p>
              <p className="text-xs text-[#C8D1DD] mt-0.5 leading-relaxed">
                Voulez-vous assister à un match tutoriel guidé (1 min) pour apprendre à jouer directement sur la table ?
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={dismissTutorialPrompt}
                className="btn-secondary min-h-[40px] px-3.5 rounded-xl text-xs whitespace-nowrap"
              >
                Non merci
              </button>
              <button
                type="button"
                onClick={launchTutorial}
                className="btn-primary min-h-[40px] px-4 rounded-xl text-xs whitespace-nowrap"
              >
                Voir le tutoriel
              </button>
            </div>
          </div>
        )}

        {/* Grille studio 2 colonnes sur desktop, 1 colonne sur mobile */}
        <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr] items-start">
          {/* Colonne gauche : Jouer */}
          <section className="studio-card p-5 sm:p-6 min-w-0">
            <div className="flex items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-50">Entrer en table</h2>
                <p className="text-xs text-[#8D98A8] mt-0.5">
                  Choisissez votre pseudo et lancez une partie.
                </p>
              </div>
              <span className="text-xs font-mono text-[#8D98A8] hidden sm:inline">
                ♠ ♥ ♣ ♦
              </span>
            </div>

            {hasResumableGame && (
              <button
                type="button"
                onClick={() => void run('rejoin', onRejoinGame)}
                disabled={!ready}
                className="w-full mb-4 min-h-[48px] px-4 py-3 rounded-xl font-semibold text-amber-100 bg-amber-500/15 border border-amber-400/40 transition hover:bg-amber-500/25 disabled:opacity-40 animate-pop-in"
              >
                {busy === 'rejoin' ? 'Reprise en cours…' : 'Reprendre ma partie en cours'}
              </button>
            )}

            <label className="flex flex-col gap-1.5 mb-5">
              <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-[#8D98A8]">
                Pseudo
              </span>
              <input
                value={playerName}
                onChange={(e) => onPlayerNameChange(e.target.value)}
                placeholder="Ex. Simon"
                maxLength={20}
                className="px-4 py-3 rounded-xl bg-[#11131B] border border-white/10 text-slate-50 placeholder:text-slate-500 outline-none transition focus:border-[#00D4FF]"
              />
            </label>

            {/* Action principale : Partie rapide */}
            <button
              type="button"
              onClick={handleQuick}
              disabled={!ready || !hasName}
              className="btn-primary w-full min-h-[50px] px-5 py-3.5 rounded-xl text-[0.95rem]"
            >
              <IconBolt className="w-4 h-4 shrink-0" />
              <span>{busy === 'quick' ? t.common.loading : t.home.quickMatch}</span>
            </button>

            {/* Modes de jeu secondaires — grille tactile 2x2 sur mobile */}
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => openPanel('bots')}
                disabled={!ready}
                className={[
                  'min-h-[48px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition active:scale-[0.98] flex items-center justify-center gap-2 whitespace-nowrap',
                  panel === 'bots'
                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                    : 'btn-secondary',
                  !ready ? 'opacity-40 cursor-not-allowed' : '',
                ].join(' ')}
              >
                <IconBot className="w-4 h-4 shrink-0 text-emerald-400" />
                <span className="truncate">{t.home.playVsBots}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sfx.unlock();
                  onOpenTables();
                }}
                disabled={!ready}
                className="btn-secondary min-h-[48px] px-3 py-2.5 rounded-xl text-xs sm:text-sm active:scale-[0.98] whitespace-nowrap"
              >
                <IconGrid className="w-4 h-4 shrink-0 text-[#00D4FF]" />
                <span className="truncate">{t.home.tablesBtn}</span>
              </button>
            </div>

            {panel === 'bots' && (
              <div className="mt-3 studio-subcard p-4 flex flex-col gap-3 animate-fade-in">
                <p className="text-xs text-[#B4BECB] leading-relaxed">
                  Entraînement hors classement : l’IA s’adapte progressivement à votre style de jeu.
                </p>
                <div className="grid grid-cols-3 gap-1 seg-track">
                  {([1, 2, 3] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      data-active={botCount === n}
                      onClick={() => setBotCount(n)}
                      className="seg-btn py-2 text-xs sm:text-sm"
                    >
                      {n} robot{n > 1 ? 's' : ''}
                    </button>
                  ))}
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[0.68rem] uppercase tracking-wider text-[#8D98A8] font-semibold">
                    Difficulté des robots
                  </span>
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
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[0.68rem] uppercase tracking-wider text-[#8D98A8] font-semibold">
                    Format du match
                  </span>
                  <div className="grid grid-cols-2 gap-1 seg-track">
                    {([1, 2] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        data-active={botSeriesTarget === t}
                        onClick={() => setBotSeriesTarget(t)}
                        className="seg-btn py-1.5 text-xs"
                      >
                        {t === 1 ? '1 manche' : 'Best-of-3 (2 victoires)'}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handlePlayVsBots}
                  disabled={!ready || !hasName}
                  className="min-h-[44px] py-2.5 rounded-xl font-bold text-[#051B11] bg-emerald-400 transition hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {busy === 'bots'
                    ? 'Création…'
                    : `Lancer à ${1 + botCount} joueur${1 + botCount > 1 ? 's' : ''}${botSeriesTarget === 2 ? ' · BO3' : ''}`}
                </button>
              </div>
            )}

            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => openPanel('create')}
                disabled={!ready}
                className={[
                  'min-h-[44px] px-3 py-2.5 rounded-xl text-sm font-semibold border transition',
                  panel === 'create'
                    ? 'bg-[#262C3C] border-white/25 text-white'
                    : 'btn-secondary',
                  !ready ? 'opacity-40 cursor-not-allowed' : '',
                ].join(' ')}
              >
                Créer un salon
              </button>
              <button
                type="button"
                onClick={() => openPanel('join')}
                disabled={!ready}
                className={[
                  'min-h-[44px] px-3 py-2.5 rounded-xl text-sm font-semibold border transition',
                  panel === 'join'
                    ? 'bg-[#262C3C] border-white/25 text-white'
                    : 'btn-secondary',
                  !ready ? 'opacity-40 cursor-not-allowed' : '',
                ].join(' ')}
              >
                Code d’invitation
              </button>
            </div>

            {panel === 'create' && (
              <form onSubmit={handleCreate} className="mt-3 studio-subcard p-4 flex flex-col gap-3 animate-fade-in">
                <div className="grid grid-cols-2 gap-1 seg-track">
                  {(['private', 'public'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      data-active={visibility === v}
                      onClick={() => setVisibility(v)}
                      className="seg-btn py-2 text-xs sm:text-sm flex items-center justify-center gap-1.5"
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
                <div className="flex flex-col gap-1">
                  <span className="text-[0.68rem] uppercase tracking-wider text-[#8D98A8] font-semibold">
                    Format du match
                  </span>
                  <div className="grid grid-cols-2 gap-1 seg-track">
                    {([1, 2] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        data-active={seriesTarget === t}
                        onClick={() => setSeriesTarget(t)}
                        className="seg-btn py-1.5 text-xs"
                      >
                        {t === 1 ? '1 manche' : 'Best-of-3 (2 victoires)'}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-[#8D98A8] leading-relaxed">
                  {visibility === 'private'
                    ? 'Salon privé : partagez le code avec vos proches.'
                    : 'Salon public : visible dans la liste des tables et en partie rapide.'}
                </p>
                <button
                  type="submit"
                  disabled={!ready || !hasName}
                  className="btn-primary min-h-[44px] py-2.5 rounded-xl text-sm"
                >
                  {busy === 'create' ? 'Création…' : 'Créer la table'}
                </button>
              </form>
            )}

            {panel === 'join' && (
              <form onSubmit={handleJoin} className="mt-3 studio-subcard p-4 flex flex-col gap-3 animate-fade-in">
                <input
                  value={roomCode}
                  onChange={(e) =>
                    setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6))
                  }
                  placeholder="ABCD"
                  maxLength={6}
                  autoComplete="off"
                  autoFocus
                  className="px-4 py-3 rounded-xl bg-[#11131B] border border-white/10 text-slate-50 text-center text-2xl font-mono font-bold tracking-[0.35em] placeholder:text-slate-600 outline-none transition focus:border-[#00D4FF]"
                />
                <button
                  type="submit"
                  disabled={!ready || !hasName || !codeReady}
                  className="btn-primary min-h-[44px] py-2.5 rounded-xl text-sm"
                >
                  {busy === 'join' ? 'Connexion…' : 'Rejoindre la table'}
                </button>
              </form>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm bg-rose-500/12 border border-rose-500/35 text-rose-200 animate-pop-in"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={onClearError}
                  className="shrink-0 text-rose-200/80 hover:text-white underline text-xs"
                >
                  Fermer
                </button>
              </div>
            )}
          </section>

          {/* Colonne droite : Identité, progression & navigation */}
          <aside className="flex flex-col gap-3.5 sm:gap-4 min-w-0">
            {/* Bandeau compact mobile si le compte est encore invité */}
            {!account?.claimed && (
              <div className="lg:hidden studio-hero p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-display font-bold text-slate-50 truncate">
                    Sauvegardez vos trophées
                  </div>
                  <div className="text-[0.68rem] text-[#B4BECB] truncate">
                    Liez Google ou un e-mail en 1 tap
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
                  className="btn-secondary shrink-0 min-h-[38px] px-3 rounded-xl text-xs border-[#00D4FF]/35 active:scale-95"
                >
                  <IconGoogle className="w-3.5 h-3.5 shrink-0" />
                  <span>Connexion</span>
                </button>
              </div>
            )}

            <div className="hidden lg:block studio-hero p-5 sm:p-6">
              <div className="flex items-center gap-3.5">
                <PlayerAvatar
                  size="md"
                  name={name || 'Invité'}
                  avatarUrl={account?.avatarUrl}
                  avatarFrame={account?.avatarFrame}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-base font-display font-bold text-slate-50 leading-tight">
                    <StyledPlayerName
                      name={name || 'Invité'}
                      nameStyle={account?.nameStyle}
                      playerTitle={account?.playerTitle}
                      showTitle
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                    <p
                      className="text-xs text-[#B4BECB]"
                      title={
                        rank
                          ? rank.lossPenalty === 0
                            ? 'Aucune perte de trophée en défaite à ce rang.'
                            : `Une défaite coûte ${Math.abs(rank.lossPenalty)} trophées à ce rang.`
                          : undefined
                      }
                    >
                      <span className={badge.textClass}>{badge.label}</span>
                      <span className="text-slate-500"> · </span>
                      <span className="text-[#00D4FF] font-medium">Niveau {shownLevel}</span>
                    </p>
                    {account?.playerTag && (
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(account.playerTag!).then(() => {
                            setIdCopied(true);
                            window.setTimeout(() => setIdCopied(false), 1600);
                          }).catch(() => {});
                        }}
                        title={t.profile.copyIdBtn}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/6 hover:bg-white/12 border border-white/10 font-mono text-[0.68rem] font-semibold text-slate-200 transition"
                      >
                        <span>{account.playerTag}</span>
                        {idCopied && (
                          <span className="text-[0.62rem] font-sans text-emerald-300">
                            {t.profile.idCopied}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                  {account?.claimed && (
                    <p className="text-[0.7rem] text-[#8D98A8] mt-0.5 truncate">
                      {account.email ?? (account.username ? `@${account.username}` : 'Compte connecté')}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-5 grid grid-cols-3 sm:grid-cols-5 gap-2 pt-4 border-t border-white/10">
                <div>
                  <div className="text-lg sm:text-xl font-display font-extrabold text-amber-300 tabular-nums">
                    {trophies}
                  </div>
                  <div className="text-[0.68rem] text-[#8D98A8]">Trophées</div>
                </div>
                <div>
                  <div className="text-lg sm:text-xl font-display font-extrabold text-amber-200 tabular-nums flex items-center gap-1">
                    <IconCoin className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>{coins}</span>
                  </div>
                  <div className="text-[0.68rem] text-[#8D98A8]">Pièces</div>
                </div>
                <div>
                  <div className="text-lg sm:text-xl font-display font-extrabold text-fuchsia-300 tabular-nums flex items-center gap-1">
                    <IconShard className="w-4 h-4 text-fuchsia-300 shrink-0" />
                    <span>{shards}</span>
                  </div>
                  <div className="text-[0.68rem] text-[#8D98A8]">Éclats</div>
                </div>
                <div>
                  <div className="text-lg sm:text-xl font-display font-extrabold text-emerald-400 tabular-nums">
                    {wins}
                  </div>
                  <div className="text-[0.68rem] text-[#8D98A8]">Victoires</div>
                </div>
                <div>
                  <div className="text-lg sm:text-xl font-display font-extrabold text-slate-100 tabular-nums">
                    {winRate}%
                  </div>
                  <div className="text-[0.68rem] text-[#8D98A8]">Réussite</div>
                </div>
              </div>

              {authNotice && (
                <div
                  role="status"
                  className="mt-4 px-3.5 py-2 rounded-xl text-xs bg-emerald-500/12 border border-emerald-400/35 text-emerald-200"
                >
                  {authNotice}
                </div>
              )}

              <div className="mt-4 pt-3.5 border-t border-white/10">
                {!account?.claimed ? (
                  <button
                    type="button"
                    disabled={!connected}
                    onClick={() => {
                      setAuthNotice(null);
                      onClearError();
                      setAuthModalOpen(true);
                    }}
                    className="btn-secondary w-full min-h-[42px] px-3.5 py-2 rounded-xl text-xs border-[#00D4FF]/30 hover:border-[#00D4FF]/60"
                  >
                    <IconGoogle className="w-3.5 h-3.5 shrink-0" />
                    <span>Connexion Google / E-mail</span>
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!connected}
                      onClick={() => {
                        setAuthNotice(null);
                        onClearError();
                        setAuthModalOpen(true);
                      }}
                      className="btn-secondary flex-1 min-h-[40px] px-3 py-2 rounded-xl text-xs"
                    >
                      Changer de compte
                    </button>
                    <button
                      type="button"
                      disabled={!connected || logoutBusy}
                      onClick={async () => {
                        setLogoutBusy(true);
                        const ok = await onLogoutAccount();
                        setLogoutBusy(false);
                        if (ok) setAuthNotice('Déconnecté. Session invitée active.');
                      }}
                      className="btn-secondary min-h-[40px] px-3 py-2 rounded-xl text-xs text-slate-300"
                    >
                      {logoutBusy ? '…' : 'Déconnexion'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <nav className="hidden lg:flex studio-card p-3 flex-col gap-1.5" aria-label="Espaces du jeu">
              <button
                type="button"
                onClick={onOpenProfile}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-100 hover:bg-[#1E212C] transition flex items-center justify-between"
              >
                <span className="flex items-center gap-3">
                  <IconUser className="w-4 h-4 text-[#00D4FF]" />
                  <span>Mon profil et cosmétiques</span>
                </span>
                <span className="text-xs text-[#8D98A8]">→</span>
              </button>

              <button
                type="button"
                onClick={onOpenShop}
                disabled={!connected}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-100 hover:bg-[#1E212C] transition flex items-center justify-between disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span className="flex items-center gap-3">
                  <IconShop className="w-4 h-4 text-amber-300" />
                  <span>Boutique &amp; Paquets</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 tabular-nums">
                  <IconCoin className="w-3.5 h-3.5" />
                  <span>{coins}</span>
                  <span className="text-[#8D98A8]">→</span>
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenTournaments}
                disabled={!ready}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-100 hover:bg-[#1E212C] transition flex items-center justify-between disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span className="flex items-center gap-3">
                  <IconTrophy className="w-4 h-4 text-amber-400" />
                  <span>Tournois</span>
                </span>
                <span className="text-xs text-[#8D98A8]">→</span>
              </button>

              <button
                type="button"
                onClick={onOpenLeaderboard}
                disabled={!ready}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-100 hover:bg-[#1E212C] transition flex items-center justify-between disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span className="flex items-center gap-3">
                  <IconMedal className="w-4 h-4 text-emerald-400" />
                  <span>Classement général</span>
                </span>
                {stats?.seasonState?.pendingReward ? (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/45 text-[0.65rem] font-bold text-amber-200">
                    Récompense
                  </span>
                ) : (
                  <span className="text-xs text-[#8D98A8]">→</span>
                )}
              </button>

              <button
                type="button"
                onClick={launchTutorial}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-100 hover:bg-[#1E212C] transition flex items-center justify-between"
              >
                <span className="flex items-center gap-3">
                  <IconCards className="w-4 h-4 text-[#00D4FF]" />
                  <span>Match tutoriel (1 min)</span>
                </span>
                <span className="text-xs text-[#8D98A8]">→</span>
              </button>
            </nav>

            {onOpenDailyGift && (
              <button
                type="button"
                disabled={!connected}
                onClick={onOpenDailyGift}
                className={[
                  'studio-card p-3.5 w-full text-left flex items-center justify-between gap-3 transition disabled:opacity-45',
                  dailyGiftStatus?.canClaimToday !== false
                    ? 'border-amber-400/50 bg-gradient-to-r from-amber-500/12 to-[#151822] hover:border-amber-300/70'
                    : 'hover:border-white/20',
                ].join(' ')}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/35 grid place-items-center text-amber-300 shrink-0 relative">
                    <IconGift className="w-4 h-4" />
                    {dailyGiftStatus?.canClaimToday !== false && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-display font-bold text-slate-50 truncate">
                      Cadeau du jour
                    </div>
                    <div className="text-[0.68rem] text-[#8D98A8] truncate tabular-nums">
                      Cycle {(dailyGiftStatus?.giftStreakDays ?? stats?.dailyRewards?.giftStreakDays ?? 0) % 7}/7 · Série active {dailyGiftStatus?.playStreakDays ?? stats?.dailyRewards?.playStreakDays ?? 0} j
                    </div>
                  </div>
                </div>
                <span
                  className={[
                    'px-2.5 py-1 rounded-lg text-[0.7rem] font-bold shrink-0 whitespace-nowrap',
                    dailyGiftStatus?.canClaimToday !== false
                      ? 'bg-amber-400 text-[#09121B]'
                      : 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-200',
                  ].join(' ')}
                >
                  {dailyGiftStatus?.canClaimToday !== false ? 'Récupérer' : 'Récupéré ✓'}
                </span>
              </button>
            )}

            <section className="studio-card p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <IconPack className="w-4 h-4 text-[#00D4FF] shrink-0" />
                  <h3 className="text-xs font-display font-bold uppercase tracking-wider text-slate-200 truncate">
                    Paquets Mystères du jour
                  </h3>
                </div>
                <span className="text-[0.7rem] text-[#8D98A8] tabular-nums shrink-0">
                  {dailyWins} victoire{dailyWins > 1 ? 's' : ''} aujourd’hui
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-center">
                {([1, 3, 6] as const).map((m) => {
                  const done = dailyMilestonesClaimed.includes(m);
                  return (
                    <div
                      key={m}
                      className={[
                        'rounded-lg border px-2 py-1.5 text-[0.68rem] font-semibold tabular-nums',
                        done
                          ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                          : 'bg-[#11131B] border-white/10 text-[#8D98A8]',
                      ].join(' ')}
                    >
                      {done ? '✓ ' : ''}
                      {m}<sup>{m === 1 ? 're' : 'e'}</sup> vict.
                    </div>
                  );
                })}
                <div
                  className={[
                    'rounded-lg border px-2 py-1.5 text-[0.68rem] font-semibold tabular-nums',
                    questPackClaimed
                      ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                      : 'bg-[#11131B] border-white/10 text-[#8D98A8]',
                  ].join(' ')}
                >
                  {questPackClaimed ? '✓ ' : ''}Défis 3/3
                </div>
              </div>

              {pendingPacks.length > 0 && onOpenMysteryPacks && (
                <button
                  type="button"
                  disabled={!connected}
                  onClick={onOpenMysteryPacks}
                  className="btn-primary w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold"
                >
                  <IconPack className="w-4 h-4 shrink-0" />
                  <span className="tabular-nums">
                    Ouvrir {pendingPacks.length} paquet{pendingPacks.length > 1 ? 's' : ''} mystère{pendingPacks.length > 1 ? 's' : ''}
                  </span>
                </button>
              )}
            </section>

            <DailyQuestsCard stats={stats} compact />

            <p className="hidden lg:block px-1 text-xs text-[#8D98A8] leading-relaxed">
              5 cartes par joueur, du 3 au 9. Remportez le dernier pli, annoncez un Tout déposer
              (≤ 21) ou réalisez un Triple 7.
            </p>
          </aside>
        </div>

        {/* [MODIF] Pied de page légal accessible sur desktop (dans Réglages sur mobile) */}
        <footer className="hidden lg:flex mt-6 pt-4 border-t border-white/8 flex-wrap items-center justify-between gap-3 text-[0.72rem] text-[#8D98A8]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <button
              type="button"
              onClick={() => setLegalTab('mentions')}
              className="hover:text-slate-100 underline-offset-4 hover:underline"
            >
              {t.home.legalMentions}
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('privacy')}
              className="hover:text-slate-100 underline-offset-4 hover:underline"
            >
              {t.home.legalPrivacy}
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('cgu')}
              className="hover:text-slate-100 underline-offset-4 hover:underline"
            >
              {t.home.legalCgu}
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('cookies')}
              className="hover:text-slate-100 underline-offset-4 hover:underline"
            >
              {t.legal.tabs.cookies}
            </button>
          </div>
          <span>Aucun traceur publicitaire · Stockage technique minimal</span>
          <a
            href="/_trap/catalog"
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          >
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
              className="w-full max-w-md rounded-2xl bg-[#151822] border border-[#00D4FF]/30 p-5 sm:p-6 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#121B28] border border-[#00D4FF]/30 grid place-items-center text-[#00D4FF] shrink-0">
                  <IconCards className="w-5 h-5" />
                </span>
                <div>
                  <h2 id="tutorial-ask-title" className="text-base font-display font-bold text-slate-50">
                    Voulez-vous voir le match tutoriel ?
                  </h2>
                  <p className="text-xs text-[#8D98A8]">Facultatif · environ 1 minute</p>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-[#C8D1DD] leading-relaxed">
                Si vous ne connaissez pas encore La Mappe, ce match guidé vous montre comment jouer directement sur la table sans avoir à lire les règles.
              </p>

              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={launchTutorial}
                  className="btn-primary w-full min-h-[44px] rounded-xl text-sm"
                >
                  Oui, voir le match tutoriel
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
              className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#151822] border border-white/12 p-5 sm:p-6 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="home-auth-title" className="text-base font-display font-bold text-slate-50">
                    Sauvegarder ou restaurer mon compte
                  </h2>
                  <p className="text-xs text-[#8D98A8] mt-1">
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
