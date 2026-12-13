import { FormEvent, useEffect, useRef, useState, type ChangeEvent } from 'react';
import type {
  AccountStatus,
  CosmeticCatalogueAck,
  MatchHistoryEntry,
  RankInfo,
  RankTierSummary,
  UserStats,
  XpProgress,
} from '../types';
import { rankStyle } from '../utils/rank';
import { processAvatarFile } from '../utils/avatarImage';
import {
  formatLiveBattleStatLabel,
  resolveBattleBannerClass,
  resolvePlayerTitleLabel,
  resolveTrickFxMeta,
} from '../utils/playerCosmetics';
import { usePrefs } from '../prefs/PrefsContext';
import { useI18n } from '../i18n';
import { centerOf, fx } from '../fx/engine';
import { SkinGallery } from './SkinGallery';
import { AuthForm } from './AuthForm';
import { DailyQuestsCard } from './DailyQuestsCard';
import { MatchHistoryList } from './MatchHistoryList';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';
import {
  IconArrowLeft,
  IconBolt,
  IconCamera,
  IconCheck,
  IconLock,
  IconMail,
  IconShop,
  IconShuffle,
  IconTrash,
  IconTrophy,
} from './Icons';

interface ProfileProps {
  connected: boolean;
  displayName: string;
  account: AccountStatus | null;
  stats: UserStats | null;
  progression: XpProgress | null;
  rank: RankInfo | null;
  rankLadder: RankTierSummary[];
  cosmetics: CosmeticCatalogueAck | null;
  onLoadCosmetics: () => Promise<void>;
  onSelectCardBack: (id: string) => Promise<boolean>;
  onSelectTableTheme: (id: string | null) => Promise<boolean>;
  onSelectSkin: (id: string) => Promise<boolean>;
  onOpenShop?: () => void;
  onSelectNameStyle: (id: string) => Promise<boolean>;
  onSelectPlayerTitle: (id: string) => Promise<boolean>;
  onSelectAvatarFrame: (id: string) => Promise<boolean>;
  onSelectBattleBanner: (id: string) => Promise<boolean>;
  onSelectBattleStat: (id: string) => Promise<boolean>;
  onSelectTrickFx: (id: string) => Promise<boolean>;
  onSetAvatar: (avatarUrl: string | null) => Promise<boolean>;
  error: string | null;
  onBack: () => void;
  onClearError: () => void;
  onSetDisplayName: (name: string) => Promise<boolean>;
  onClaimAccount: (username: string, password: string) => Promise<boolean>;
  onLoginAccount: (username: string, password: string) => Promise<boolean>;
  onFirebaseAuth: (idToken: string) => Promise<boolean>;
  onLogoutAccount: () => Promise<boolean>;
  // [MODIF] Export JSON RGPD et suppression définitive du compte.
  onExportData?: () => Promise<Record<string, unknown> | null>;
  onDeleteAccount: () => Promise<boolean>;
  matchHistory?: MatchHistoryEntry[];
  onLoadMatchHistory?: () => Promise<void>;
  onInspectPlayer?: (userId: string) => void;
}

const THEME_SWATCH: Record<string, string> = {
  'felt-green': '#175c3c',
  'felt-burgundy': '#5e1726',
  wood: '#6b4529',
  midnight: '#16233f',
  'sable-royal': '#b78b4b',
  emeraude: '#0e6b54',
  ardoise: '#3d4756',
  'velours-nuit': '#3f2259',
};

function StatCard({
  label,
  value,
  tone = 'text-slate-50',
}: {
  label: string;
  value: number | string;
  tone?: string;
}) {
  return (
    <div className="studio-subcard p-3.5 text-left">
      <div className={`text-2xl font-display font-extrabold tabular-nums ${tone}`}>{value}</div>
      <div className="mt-0.5 text-[0.72rem] text-[#8D98A8]">{label}</div>
    </div>
  );
}

type Panel = 'none' | 'name' | 'auth';
type CosmeticTab =
  | 'name_styles'
  | 'player_titles'
  | 'avatar_frames'
  | 'battle_cards'
  | 'trick_fx'
  | 'card_backs'
  | 'table_themes'
  | 'skins';

export function Profile({
  connected,
  displayName,
  account,
  stats,
  progression,
  rank,
  rankLadder,
  cosmetics,
  onLoadCosmetics,
  onSelectCardBack,
  onSelectTableTheme,
  onSelectSkin,
  onOpenShop,
  onSelectNameStyle,
  onSelectPlayerTitle,
  onSelectAvatarFrame,
  onSelectBattleBanner,
  onSelectBattleStat,
  onSelectTrickFx,
  onSetAvatar,
  error,
  onBack,
  onClearError,
  onSetDisplayName,
  onClaimAccount,
  onLoginAccount,
  onFirebaseAuth,
  onLogoutAccount,
  onExportData,
  onDeleteAccount,
  matchHistory = [],
  onLoadMatchHistory,
  onInspectPlayer,
}: ProfileProps) {
  const { fxMult } = usePrefs();
  const { t } = useI18n();
  const [panel, setPanel] = useState<Panel>('none');
  const [cosmeticTab, setCosmeticTab] = useState<CosmeticTab>('name_styles');
  const [cosmeticBusy, setCosmeticBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [nameInput, setNameInput] = useState(displayName);
  const [notice, setNotice] = useState<string | null>(null);
  const [idCopied, setIdCopied] = useState(false);
  const [showLadder, setShowLadder] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const claimed = account?.claimed ?? false;
  const shownName = displayName || account?.displayName || 'Invité';
  const activeNameStyle = cosmetics?.selectedNameStyle ?? account?.nameStyle ?? 'classique';
  const activePlayerTitle = cosmetics?.selectedPlayerTitle ?? account?.playerTitle ?? 'aucun';
  const activeAvatarFrame = cosmetics?.selectedAvatarFrame ?? account?.avatarFrame ?? 'aucun';
  const activeBattleBanner = cosmetics?.selectedBattleBanner ?? account?.battleBanner ?? 'classique';
  const activeBattleStat = cosmetics?.selectedBattleStat ?? account?.battleStat ?? 'trophies';
  const accountLabel = claimed
    ? account?.email
      ? `Connecté · ${account.email}`
      : account?.username
        ? `Compte enregistré · @${account.username}`
        : 'Compte connecté'
    : 'Session invitée sur cet appareil';
  const elo = stats?.elo ?? 1000;
  const trophies = stats?.trophies ?? 0;
  const coins = stats?.coins ?? cosmetics?.coins ?? 0;
  const badge = rankStyle(rank);

  const activeProg = progression ?? cosmetics?.progression ?? null;
  const level = activeProg?.level ?? cosmetics?.level ?? stats?.level ?? 1;
  const xpFraction = activeProg ? Math.round(activeProg.fraction * 100) : 0;

  useEffect(() => {
    if (connected && !cosmetics) void onLoadCosmetics();
  }, [connected, cosmetics, onLoadCosmetics]);

  useEffect(() => {
    if (connected && onLoadMatchHistory) void onLoadMatchHistory();
  }, [connected, onLoadMatchHistory]);

  useEffect(() => {
    if (!confirmDeleteOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        e.stopPropagation();
        setConfirmDeleteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDeleteOpen, loading]);

  const closePanel = () => {
    setPanel('none');
    onClearError();
  };

  const handleName = async (e: FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim() || loading) return;
    setLoading(true);
    const ok = await onSetDisplayName(nameInput.trim());
    setLoading(false);
    if (ok) {
      setNotice('Pseudo mis à jour.');
      setPanel('none');
    }
  };

  const handleLogout = async () => {
    if (loading) return;
    setLoading(true);
    const ok = await onLogoutAccount();
    setLoading(false);
    if (ok) {
      setNotice('Déconnecté. Session invitée active.');
      setPanel('none');
    }
  };

  const handleExportData = async () => {
    if (!onExportData || exporting) return;
    setExporting(true);
    setNotice(null);
    onClearError();
    try {
      const data = await onExportData();
      if (!data) return;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const day = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `la-mappe-export-${day}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(t.profile.exportSuccess);
    } finally {
      setExporting(false);
    }
  };

  // [MODIF] Confirmation et exécution de la suppression du compte.
  const handleConfirmDelete = async () => {
    if (loading) return;
    setLoading(true);
    const ok = await onDeleteAccount();
    setLoading(false);
    if (ok) {
      setConfirmDeleteOpen(false);
    }
  };

  const chooseCardBack = async (id: string) => {
    if (cosmeticBusy) return;
    setCosmeticBusy(id);
    await onSelectCardBack(id);
    setCosmeticBusy(null);
  };

  const chooseTableTheme = async (id: string | null) => {
    if (cosmeticBusy) return;
    setCosmeticBusy(id ?? '__random__');
    await onSelectTableTheme(id);
    setCosmeticBusy(null);
  };

  const chooseNameStyle = async (id: string) => {
    if (cosmeticBusy) return;
    setCosmeticBusy(`name:${id}`);
    await onSelectNameStyle(id);
    setCosmeticBusy(null);
  };

  const choosePlayerTitle = async (id: string) => {
    if (cosmeticBusy) return;
    setCosmeticBusy(`title:${id}`);
    await onSelectPlayerTitle(id);
    setCosmeticBusy(null);
  };

  const chooseAvatarFrame = async (id: string) => {
    if (cosmeticBusy) return;
    setCosmeticBusy(`frame:${id}`);
    await onSelectAvatarFrame(id);
    setCosmeticBusy(null);
  };

  const chooseBattleBanner = async (id: string) => {
    if (cosmeticBusy) return;
    setCosmeticBusy(`banner:${id}`);
    await onSelectBattleBanner(id);
    setCosmeticBusy(null);
  };

  const chooseBattleStat = async (id: string) => {
    if (cosmeticBusy) return;
    setCosmeticBusy(`stat:${id}`);
    await onSelectBattleStat(id);
    setCosmeticBusy(null);
  };

  const chooseTrickFx = async (id: string) => {
    if (cosmeticBusy) return;
    setCosmeticBusy(`fx:${id}`);
    await onSelectTrickFx(id);
    setCosmeticBusy(null);
  };

  const handlePhotoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || avatarBusy) return;
    setAvatarError(null);
    setNotice(null);
    setAvatarBusy(true);
    try {
      const compressed = await processAvatarFile(file);
      const ok = await onSetAvatar(compressed);
      if (ok) setNotice('Photo de profil mise à jour. Elle apparaîtra dans vos matchs.');
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Impossible de charger cette photo.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handlePhotoRemove = async () => {
    if (avatarBusy) return;
    setAvatarError(null);
    setNotice(null);
    setAvatarBusy(true);
    const ok = await onSetAvatar(null);
    setAvatarBusy(false);
    if (ok) setNotice('Photo de profil retirée.');
  };

  const ratio =
    stats && stats.gamesPlayed > 0 ? Math.round((stats.wins / stats.gamesPlayed) * 100) : 0;

  return (
    <div className="app-shell">
      <div className="w-full max-w-5xl mx-auto px-1 sm:px-4 py-3 sm:py-6 animate-fade-in min-w-0">
        <header className="flex items-center justify-between gap-3 mb-5">
          <button
            type="button"
            onClick={onBack}
            className="btn-secondary min-h-[42px] px-3.5 rounded-xl text-sm"
          >
            <IconArrowLeft className="w-4 h-4" />
            <span>Accueil</span>
          </button>
          <h1 className="text-lg sm:text-xl font-display font-bold text-slate-50 truncate">
            Mon profil
          </h1>
          <span className="w-20 hidden sm:block" aria-hidden />
        </header>

        {!connected && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200">
            Hors ligne — reconnexion en cours…
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr] items-start">
          {/* Colonne gauche : Identité, progression, stats, compte */}
          <div className="flex flex-col gap-4 min-w-0">
            <section className="studio-hero p-5 sm:p-6">
              <div className="flex items-center gap-4">
                <PlayerAvatar
                  size="lg"
                  name={shownName}
                  avatarUrl={account?.avatarUrl}
                  avatarFrame={activeAvatarFrame}
                />
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl font-display font-extrabold text-slate-50 leading-tight">
                    <StyledPlayerName
                      name={shownName}
                      nameStyle={activeNameStyle}
                      playerTitle={activePlayerTitle}
                      showTitle
                    />
                  </h2>
                  <p className="text-xs text-[#B4BECB] mt-1 truncate">{accountLabel}</p>
                  {account?.playerTag && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[0.7rem] uppercase tracking-wider text-[#8D98A8]">
                        {t.profile.playerIdLabel} :
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(account.playerTag!).then(() => {
                            setIdCopied(true);
                            window.setTimeout(() => setIdCopied(false), 1600);
                          }).catch(() => {});
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#11131B] hover:bg-white/10 border border-[#00D4FF]/30 font-mono text-xs font-bold text-[#00D4FF] transition"
                      >
                        <span>{account.playerTag}</span>
                        <span className="font-sans text-[0.68rem] font-semibold text-slate-300">
                          {idCopied ? t.profile.idCopied : t.profile.copyIdBtn}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handlePhotoSelect}
                  aria-label="Choisir une photo de profil"
                />
                <button
                  type="button"
                  disabled={!connected || avatarBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-secondary min-h-[38px] px-3 py-1.5 rounded-xl text-xs"
                >
                  <IconCamera className="w-3.5 h-3.5 text-[#00D4FF]" />
                  <span>
                    {avatarBusy
                      ? 'Enregistrement…'
                      : account?.avatarUrl
                        ? 'Changer la photo'
                        : 'Ajouter une photo'}
                  </span>
                </button>
                {account?.avatarUrl && (
                  <button
                    type="button"
                    disabled={!connected || avatarBusy}
                    onClick={() => void handlePhotoRemove()}
                    className="btn-secondary min-h-[38px] px-3 py-1.5 rounded-xl text-xs text-rose-300"
                  >
                    <IconTrash className="w-3.5 h-3.5" />
                    <span>Retirer</span>
                  </button>
                )}
              </div>

              {avatarError && (
                <p role="alert" className="mt-2 text-xs text-rose-300">
                  {avatarError}
                </p>
              )}

              {/* Niveau XP */}
              <div className="mt-5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#00D4FF]">Niveau {level}</span>
                  <span className="text-[#B4BECB] font-mono tabular-nums">
                    {activeProg
                      ? activeProg.isMaxLevel
                        ? `${activeProg.xp} XP · Max`
                        : `${activeProg.xpIntoLevel} / ${activeProg.xpForNextLevel} XP`
                      : `${stats?.xp ?? 0} XP`}
                  </span>
                </div>
                <div className="mt-2 h-2 rounded-full bg-black/40 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#00D4FF] to-[#3B82F6] transition-[width] duration-500"
                    style={{ width: `${xpFraction}%` }}
                  />
                </div>
              </div>

              {/* Rang & trophées */}
              <div className="mt-5 pt-4 border-t border-white/10">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <IconTrophy className="w-5 h-5 shrink-0" style={{ color: badge.accentColor }} />
                    <div>
                      <div className="text-[0.7rem] uppercase tracking-wider text-[#8D98A8]">Rang</div>
                      <div className={`text-sm font-bold ${badge.textClass}`}>{badge.label}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-display font-extrabold text-amber-300 tabular-nums">
                      {trophies}
                    </div>
                    <div className="text-[0.7rem] text-[#8D98A8] font-mono">ELO {elo}</div>
                  </div>
                </div>

                {rank && (
                  <>
                    <div className="mt-3 h-1.5 rounded-full bg-black/40 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-400 transition-[width] duration-500"
                        style={{ width: `${Math.round(rank.fraction * 100)}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[0.7rem] text-[#8D98A8]">
                      <span>
                        {rank.lossPenalty === 0
                          ? 'Aucune perte en défaite'
                          : `Défaite : ${rank.lossPenalty} trophées`}
                      </span>
                      <span className="font-mono tabular-nums">
                        {rank.intoTier} / {rank.tierSpan}
                      </span>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowLadder((v) => !v)}
                  className="mt-2.5 text-xs text-[#00D4FF] hover:underline"
                >
                  {showLadder ? 'Masquer le barème' : 'Voir le barème des rangs'}
                </button>

                {showLadder && rankLadder.length > 0 && (
                  <ul className="mt-2.5 flex flex-col gap-1 animate-fade-in">
                    {rankLadder.map((tier) => (
                      <li
                        key={tier.label}
                        className={[
                          'flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs',
                          rank?.label === tier.label
                            ? 'bg-white/10 text-slate-50 font-semibold'
                            : 'text-[#8D98A8]',
                        ].join(' ')}
                      >
                        <span>{tier.label}</span>
                        <span className="font-mono">
                          {tier.min}
                          {tier.max === null ? '+' : `–${tier.max}`}
                        </span>
                        <span className="w-24 text-right">{tier.lossLabel}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* Statistiques */}
            <section className="studio-card p-5">
              <h2 className="text-sm font-display font-bold text-slate-50 mb-3">Statistiques</h2>
              <div className="grid grid-cols-3 gap-2.5">
                <StatCard label="Parties" value={stats?.gamesPlayed ?? 0} />
                <StatCard label="Victoires" value={stats?.wins ?? 0} tone="text-emerald-400" />
                <StatCard label="Défaites" value={stats?.losses ?? 0} tone="text-rose-400" />
                <StatCard label="Triple 7" value={stats?.triple7Wins ?? 0} tone="text-amber-300" />
                <StatCard label="Tout déposer" value={stats?.dumpAllWins ?? 0} tone="text-[#00D4FF]" />
                <StatCard label="Réussite" value={`${ratio}%`} />
              </div>
            </section>

            <DailyQuestsCard stats={stats} />

            <section className="studio-card p-5">
              <h2 className="text-sm font-display font-bold text-slate-50 mb-3">
                Historique récent
              </h2>
              <MatchHistoryList
                matches={matchHistory}
                viewerUserId={account?.userId ?? ''}
                selfUserId={account?.userId ?? null}
                onInspectPlayer={onInspectPlayer}
              />
            </section>

            {/* Gestion du compte */}
            <section className="studio-card p-5 flex flex-col gap-3">
              <h2 className="text-sm font-display font-bold text-slate-50">{t.profile.accountSection}</h2>

              {notice && (
                <div className="px-3.5 py-2.5 rounded-xl text-xs bg-emerald-500/12 border border-emerald-400/35 text-emerald-200 animate-pop-in">
                  {notice}
                </div>
              )}

              {error && panel !== 'auth' && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-xs bg-rose-500/12 border border-rose-500/35 text-rose-200 animate-pop-in"
                >
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={onClearError}
                    className="shrink-0 underline hover:text-white"
                  >
                    {t.common.close}
                  </button>
                </div>
              )}

              {panel === 'none' && (
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      setNameInput(shownName === 'Invité' ? '' : shownName);
                      setPanel('name');
                    }}
                    className="btn-secondary min-h-[44px] py-2.5 px-4 rounded-xl text-sm"
                  >
                    {t.profile.editNameBtn}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      onClearError();
                      setPanel('auth');
                    }}
                    className={
                      claimed
                        ? 'btn-secondary min-h-[44px] py-2.5 px-4 rounded-xl text-sm'
                        : 'btn-primary min-h-[46px] py-2.5 px-4 rounded-xl text-sm'
                    }
                  >
                    <IconMail className="w-4 h-4 shrink-0" />
                    <span>
                      {claimed
                        ? t.profile.authBtnSwitch
                        : t.profile.authBtnLink}
                    </span>
                  </button>

                  {claimed && (
                    <button
                      type="button"
                      disabled={!connected || loading}
                      onClick={() => void handleLogout()}
                      className="btn-secondary min-h-[44px] py-2.5 px-4 rounded-xl text-sm"
                    >
                      {loading ? t.profile.loggingOutBtn : t.profile.logoutBtn}
                    </button>
                  )}

                  {/* [MODIF] Portabilité & effacement RGPD */}
                  <div className="mt-2 pt-3 border-t border-white/8 flex flex-col gap-2">
                    {onExportData && (
                      <button
                        type="button"
                        disabled={!connected || exporting || loading}
                        onClick={() => void handleExportData()}
                        className="btn-secondary w-full min-h-[42px] py-2 px-4 rounded-xl text-xs font-semibold disabled:opacity-40"
                      >
                        {exporting ? t.profile.exportingBtn : t.profile.exportDataBtn}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!connected || loading}
                      onClick={() => {
                        setNotice(null);
                        onClearError();
                        setConfirmDeleteOpen(true);
                      }}
                      className="w-full min-h-[42px] py-2 px-4 rounded-xl text-xs font-semibold text-rose-300 bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 transition disabled:opacity-40"
                    >
                      {t.profile.deleteAccountBtn}
                    </button>
                  </div>
                </div>
              )}

              {panel === 'name' && (
                <form onSubmit={handleName} className="flex flex-col gap-3 animate-fade-in">
                  <input
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={20}
                    autoFocus
                    placeholder="Nouveau pseudo"
                    className="px-4 py-3 rounded-xl bg-[#11131B] border border-white/10 text-slate-50 placeholder:text-slate-500 outline-none focus:border-[#00D4FF]"
                  />
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={closePanel}
                      className="btn-secondary min-h-[44px] px-4 rounded-xl text-sm"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={!nameInput.trim() || loading}
                      className="btn-primary flex-1 min-h-[44px] rounded-xl text-sm"
                    >
                      {loading ? 'Enregistrement…' : 'Enregistrer'}
                    </button>
                  </div>
                </form>
              )}

              {panel === 'auth' && (
                <AuthForm
                  connected={connected}
                  isClaimed={claimed}
                  serverError={error}
                  onClearServerError={onClearError}
                  onFirebaseIdToken={onFirebaseAuth}
                  onClaimLegacy={onClaimAccount}
                  onLoginLegacy={onLoginAccount}
                  onSuccess={(msg) => {
                    setNotice(msg);
                    setPanel('none');
                  }}
                  onCancel={closePanel}
                />
              )}
            </section>
          </div>

          {/* Colonne droite : Cosmétiques */}
          <section className="studio-card p-5 sm:p-6 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-display font-bold text-slate-50">Personnalisation</h2>
                <span className="text-xs text-[#8D98A8] tabular-nums">
                  Niveau {level} · {coins} pièces d’or
                </span>
              </div>
              {onOpenShop && (
                <button
                  type="button"
                  onClick={onOpenShop}
                  className="btn-secondary min-h-[36px] px-3 py-1.5 rounded-xl text-xs whitespace-nowrap"
                >
                  <IconShop className="w-3.5 h-3.5 text-amber-300" />
                  <span>Boutique</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-1 seg-track mb-4">
              {(
                [
                  ['name_styles', 'Pseudo'],
                  ['player_titles', 'Titres'],
                  ['avatar_frames', 'Cadres'],
                  ['battle_cards', 'Carte'],
                  ['trick_fx', 'Effets'],
                  ['card_backs', 'Dos'],
                  ['table_themes', 'Décors'],
                  ['skins', 'Apparence'],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  data-active={cosmeticTab === tabId}
                  onClick={() => setCosmeticTab(tabId)}
                  aria-pressed={cosmeticTab === tabId}
                  className="seg-btn min-h-[38px] py-1.5 px-1.5 text-[0.7rem] sm:text-xs whitespace-nowrap"
                >
                  {label}
                </button>
              ))}
            </div>

            {cosmeticTab === 'name_styles' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(cosmetics?.nameStyles ?? []).map((entry) => {
                  const locked = !entry.unlocked;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={locked || cosmeticBusy !== null}
                      onClick={() => void chooseNameStyle(entry.id)}
                      className={[
                        'flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition min-w-0',
                        entry.selected
                          ? 'bg-[#00D4FF]/10 border-[#00D4FF]/60'
                          : 'bg-[#1E212C] border-white/8 hover:border-white/20',
                        locked ? 'opacity-50 cursor-not-allowed' : '',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-base font-display font-extrabold min-w-0 truncate">
                          <StyledPlayerName name={shownName} nameStyle={entry.id} />
                        </span>
                        {entry.selected && <IconCheck className="w-4 h-4 text-[#00D4FF] shrink-0" />}
                      </div>
                      <div className="text-xs font-semibold text-slate-200">{entry.label}</div>
                      <div className="text-[0.68rem] text-[#8D98A8] flex items-center gap-1 w-full truncate">
                        {locked ? (
                          <>
                            <IconLock className="w-3 h-3 shrink-0" />
                            <span>Niveau {entry.requiredLevel}</span>
                          </>
                        ) : entry.selected ? (
                          <span className="text-[#00D4FF] font-semibold">Équipé</span>
                        ) : (
                          <span className="truncate">{entry.hint}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {cosmeticTab === 'player_titles' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(cosmetics?.playerTitles ?? []).map((entry) => {
                  const locked = !entry.unlocked;
                  const isExploit = Boolean(entry.achievementId);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={locked || cosmeticBusy !== null}
                      onClick={() => void choosePlayerTitle(entry.id)}
                      className={[
                        'flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition min-w-0',
                        entry.selected
                          ? 'bg-[#00D4FF]/10 border-[#00D4FF]/60'
                          : 'bg-[#1E212C] border-white/8 hover:border-white/20',
                        locked ? 'opacity-55 cursor-not-allowed' : '',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="flex items-center gap-1.5 min-w-0">
                          {isExploit && (
                            <IconTrophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          )}
                          <span
                            className={
                              entry.id === 'aucun'
                                ? 'text-xs font-semibold text-slate-300'
                                : 'player-title-tag text-xs truncate'
                            }
                          >
                            {entry.label}
                          </span>
                        </span>
                        {entry.selected && <IconCheck className="w-4 h-4 text-[#00D4FF] shrink-0" />}
                      </div>
                      <div className="text-[0.68rem] text-[#8D98A8] flex items-center gap-1 w-full truncate">
                        {locked ? (
                          <>
                            <IconLock className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {entry.unlockLabel ?? `Niveau ${entry.requiredLevel}`}
                            </span>
                          </>
                        ) : entry.selected ? (
                          <span className="text-[#00D4FF] font-semibold">Équipé</span>
                        ) : (
                          <span className="truncate">{entry.hint}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {cosmeticTab === 'battle_cards' && (
              <div className="flex flex-col gap-4">
                {/* Aperçu en direct de la carte affichée avant chaque match */}
                <div className="rounded-xl bg-[#11131B] border border-white/10 p-4 flex flex-col items-center gap-2">
                  <div className="text-[0.65rem] uppercase tracking-wider text-[#8D98A8] font-semibold">
                    Aperçu avant match
                  </div>
                  <div
                    className={[
                      'w-48 rounded-2xl px-3.5 py-3 flex flex-col items-center gap-1.5 text-center',
                      resolveBattleBannerClass(activeBattleBanner),
                    ].join(' ')}
                  >
                    <PlayerAvatar
                      size="intro"
                      name={shownName}
                      avatarUrl={account?.avatarUrl}
                      avatarFrame={activeAvatarFrame}
                    />
                    <StyledPlayerName
                      name={shownName}
                      nameStyle={activeNameStyle}
                      nameClassName="text-sm font-bold truncate max-w-full"
                    />
                    {resolvePlayerTitleLabel(activePlayerTitle) && (
                      <span className="player-title-tag text-[0.68rem] truncate max-w-full">
                        {resolvePlayerTitleLabel(activePlayerTitle)}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md text-[0.68rem] font-bold text-slate-100 bg-black/55 border border-white/15">
                      {formatLiveBattleStatLabel(activeBattleStat, stats, level)}
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-200 mb-2">Bannière</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(cosmetics?.battleBanners ?? []).map((entry) => {
                      const locked = !entry.unlocked;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          disabled={locked || cosmeticBusy !== null}
                          onClick={() => void chooseBattleBanner(entry.id)}
                          className={[
                            'flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left transition min-w-0',
                            entry.selected
                              ? 'bg-[#00D4FF]/10 border-[#00D4FF]/60'
                              : 'bg-[#1E212C] border-white/8 hover:border-white/20',
                            locked ? 'opacity-50 cursor-not-allowed' : '',
                          ].join(' ')}
                        >
                          <div
                            className={`h-7 w-full rounded-lg ${resolveBattleBannerClass(entry.id)}`}
                            aria-hidden
                          />
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {entry.label}
                            </span>
                            {entry.selected && <IconCheck className="w-3.5 h-3.5 text-[#00D4FF] shrink-0" />}
                          </div>
                          <div className="text-[0.65rem] text-[#8D98A8] flex items-center gap-1 w-full truncate">
                            {locked ? (
                              <>
                                <IconLock className="w-3 h-3 shrink-0" />
                                <span>Niv. {entry.requiredLevel}</span>
                              </>
                            ) : entry.selected ? (
                              <span className="text-[#00D4FF] font-semibold">Équipé</span>
                            ) : (
                              <span className="truncate">{entry.hint}</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-200 mb-2">Statistique mise en avant</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(cosmetics?.battleStats ?? []).map((entry) => {
                      const locked = !entry.unlocked;
                      const previewVal = formatLiveBattleStatLabel(entry.id, stats, level);
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          disabled={locked || cosmeticBusy !== null}
                          onClick={() => void chooseBattleStat(entry.id)}
                          className={[
                            'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition min-w-0',
                            entry.selected
                              ? 'bg-[#00D4FF]/10 border-[#00D4FF]/60'
                              : 'bg-[#1E212C] border-white/8 hover:border-white/20',
                            locked ? 'opacity-50 cursor-not-allowed' : '',
                          ].join(' ')}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {entry.label}
                            </div>
                            <div className="text-[0.65rem] text-[#8D98A8] flex items-center gap-1 truncate">
                              {locked ? (
                                <>
                                  <IconLock className="w-3 h-3 shrink-0" />
                                  <span>Niv. {entry.requiredLevel}</span>
                                </>
                              ) : (
                                <span className="truncate">{previewVal}</span>
                              )}
                            </div>
                          </div>
                          {entry.selected && <IconCheck className="w-4 h-4 text-[#00D4FF] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {cosmeticTab === 'trick_fx' && (
              <div className="flex flex-col gap-2.5">
                {(cosmetics?.trickFx ?? []).map((entry) => {
                  const locked = !entry.unlocked;
                  const meta = resolveTrickFxMeta(entry.id);
                  return (
                    <div
                      key={entry.id}
                      className={[
                        'flex items-center gap-2.5 rounded-xl border p-3 transition min-w-0',
                        entry.selected
                          ? 'bg-[#00D4FF]/10 border-[#00D4FF]/60'
                          : 'bg-[#1E212C] border-white/8 hover:border-white/20',
                      ].join(' ')}
                    >
                      <button
                        type="button"
                        disabled={locked || cosmeticBusy !== null}
                        onClick={() => void chooseTrickFx(entry.id)}
                        className={[
                          'flex-1 flex items-center gap-3 text-left min-w-0',
                          locked ? 'opacity-50 cursor-not-allowed' : '',
                        ].join(' ')}
                      >
                        <span
                          className="w-8 h-8 rounded-lg border border-white/15 bg-[#11131B] shrink-0 grid place-items-center"
                          style={{ color: meta.accent }}
                          aria-hidden
                        >
                          <IconBolt className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {entry.label}
                            </span>
                            {entry.selected && (
                              <IconCheck className="w-3.5 h-3.5 text-[#00D4FF] shrink-0" />
                            )}
                          </div>
                          <div className="text-[0.68rem] text-[#8D98A8] flex items-center gap-1 truncate">
                            {locked ? (
                              <>
                                <IconLock className="w-3 h-3 shrink-0" />
                                <span>Niveau {entry.requiredLevel}</span>
                              </>
                            ) : entry.selected ? (
                              <span className="text-[#00D4FF] font-semibold">Équipé</span>
                            ) : (
                              <span className="truncate">{entry.hint}</span>
                            )}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          const c = centerOf(e.currentTarget);
                          if (c) fx.trickWin(entry.id, c.x, c.y, Math.max(1, fxMult));
                        }}
                        className="btn-secondary min-h-[34px] px-2.5 py-1 rounded-lg text-[0.7rem] shrink-0"
                      >
                        Tester l’effet
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {cosmeticTab === 'avatar_frames' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {(cosmetics?.avatarFrames ?? []).map((entry) => {
                  const locked = !entry.unlocked;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={locked || cosmeticBusy !== null}
                      onClick={() => void chooseAvatarFrame(entry.id)}
                      className={[
                        'flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition',
                        entry.selected
                          ? 'bg-[#00D4FF]/10 border-[#00D4FF]/60'
                          : 'bg-[#1E212C] border-white/8 hover:border-white/20',
                        locked ? 'opacity-50 cursor-not-allowed' : '',
                      ].join(' ')}
                    >
                      <PlayerAvatar
                        size="md"
                        name={shownName}
                        avatarUrl={account?.avatarUrl}
                        avatarFrame={entry.id}
                      />
                      <div className="min-w-0 w-full">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {entry.label}
                        </div>
                        <div className="text-[0.68rem] text-[#8D98A8] truncate flex items-center justify-center gap-1 mt-0.5">
                          {locked ? (
                            <>
                              <IconLock className="w-3 h-3 shrink-0" />
                              <span>Niv. {entry.requiredLevel}</span>
                            </>
                          ) : entry.selected ? (
                            <span className="text-[#00D4FF] font-semibold">Équipé</span>
                          ) : (
                            <span>{entry.hint}</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {cosmeticTab === 'card_backs' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {(cosmetics?.cardBacks ?? []).map((entry) => {
                  const locked = !entry.unlocked;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={locked || cosmeticBusy !== null}
                      onClick={() => void chooseCardBack(entry.id)}
                      className={[
                        'relative flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition',
                        entry.selected
                          ? 'bg-[#00D4FF]/10 border-[#00D4FF]/60'
                          : 'bg-[#1E212C] border-white/8 hover:border-white/20',
                        locked ? 'opacity-50 cursor-not-allowed' : '',
                      ].join(' ')}
                    >
                      <div
                        className="card-back w-11 shrink-0"
                        data-card-back={entry.id}
                        style={{ ['--card-w' as string]: '44px' }}
                        aria-hidden
                      />
                      <div className="min-w-0 w-full">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {entry.label}
                        </div>
                        <div className="text-[0.68rem] text-[#8D98A8] truncate flex items-center justify-center gap-1 mt-0.5">
                          {locked ? (
                            <>
                              <IconLock className="w-3 h-3 shrink-0" />
                              <span>Niv. {entry.requiredLevel}</span>
                            </>
                          ) : entry.selected ? (
                            <span className="text-[#00D4FF] font-semibold">Équipé</span>
                          ) : (
                            <span>{entry.hint}</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {cosmeticTab === 'table_themes' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={cosmeticBusy !== null}
                  onClick={() => void chooseTableTheme(null)}
                  className={[
                    'sm:col-span-2 flex items-center gap-3 rounded-xl border p-3 text-left transition min-h-[52px]',
                    cosmetics?.preferredTableTheme == null
                      ? 'bg-[#00D4FF]/10 border-[#00D4FF]/60'
                      : 'bg-[#1E212C] border-white/8 hover:border-white/20',
                  ].join(' ')}
                >
                  <span className="w-8 h-8 rounded-lg border border-white/15 bg-[#11131B] shrink-0 grid place-items-center text-[#00D4FF]">
                    <IconShuffle className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-100">Tirage au sort</div>
                    <div className="text-[0.68rem] text-[#8D98A8]">
                      Alterne automatiquement à chaque partie.
                    </div>
                  </div>
                  {cosmetics?.preferredTableTheme == null && (
                    <IconCheck className="w-4 h-4 text-[#00D4FF] shrink-0" />
                  )}
                </button>

                {(cosmetics?.tableThemes ?? []).map((entry) => {
                  const locked = !entry.unlocked;
                  const swatch = THEME_SWATCH[entry.id] ?? '#175c3c';
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={locked || cosmeticBusy !== null}
                      onClick={() => void chooseTableTheme(entry.id)}
                      className={[
                        'flex items-center gap-2.5 rounded-xl border p-3 text-left transition min-h-[52px]',
                        entry.selected
                          ? 'bg-[#00D4FF]/10 border-[#00D4FF]/60'
                          : 'bg-[#1E212C] border-white/8 hover:border-white/20',
                        locked ? 'opacity-50 cursor-not-allowed' : '',
                      ].join(' ')}
                    >
                      <span
                        className="w-8 h-8 rounded-lg border border-white/20 shrink-0"
                        style={{ backgroundColor: swatch }}
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {entry.label}
                        </div>
                        <div className="text-[0.68rem] text-[#8D98A8] truncate flex items-center gap-1">
                          {locked ? (
                            <>
                              <IconLock className="w-3 h-3 shrink-0" />
                              <span>Niv. {entry.requiredLevel}</span>
                            </>
                          ) : entry.selected ? (
                            <span className="text-[#00D4FF] font-semibold">Équipé</span>
                          ) : (
                            <span>{entry.hint}</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {cosmeticTab === 'skins' && (
              <SkinGallery
                entries={cosmetics?.skins ?? []}
                selectedId={cosmetics?.selectedSkin ?? 'aucun'}
                level={level}
                coins={coins}
                onSelect={onSelectSkin}
                onOpenShop={onOpenShop}
              />
            )}
          </section>
        </div>
      </div>

      {/* [MODIF] Modale accessible de confirmation avant suppression définitive */}
      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
          onClick={() => !loading && setConfirmDeleteOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="w-full max-w-md rounded-2xl bg-[#151822] border border-rose-500/35 p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-account-title" className="text-base font-display font-bold text-slate-50">
              Supprimer mon compte et mes données ?
            </h2>
            <p className="text-xs text-[#C8D1DD] leading-relaxed">
              Cette action est définitive. Votre pseudo, vos statistiques, vos trophées, votre
              niveau XP, vos cosmétiques et vos identifiants de connexion seront supprimés de la
              base de données et de cet appareil.
            </p>
            <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={() => setConfirmDeleteOpen(false)}
                className="btn-secondary flex-1 min-h-[42px] rounded-xl text-xs"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleConfirmDelete()}
                className="flex-1 min-h-[42px] px-4 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-500 transition disabled:opacity-40"
              >
                {loading ? 'Suppression…' : 'Supprimer définitivement'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
