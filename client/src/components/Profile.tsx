import { FormEvent, useEffect, useState } from 'react';
import type {
  AccountStatus,
  CosmeticCatalogueAck,
  RankInfo,
  RankTierSummary,
  UserStats,
  XpProgress,
} from '../types';
import { rankStyle } from '../utils/rank';
import { SkinGallery } from './SkinGallery';
import { IconArrowLeft, IconCheck, IconLock, IconShuffle, IconTrophy } from './Icons';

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
  error: string | null;
  onBack: () => void;
  onClearError: () => void;
  onSetDisplayName: (name: string) => Promise<boolean>;
  onClaimAccount: (username: string, password: string) => Promise<boolean>;
  onLoginAccount: (username: string, password: string) => Promise<boolean>;
  // [MODIF] Action de suppression définitive du compte (RGPD).
  onDeleteAccount: () => Promise<boolean>;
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

type Panel = 'none' | 'name' | 'claim' | 'login';
type CosmeticTab = 'card_backs' | 'table_themes' | 'skins';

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
  error,
  onBack,
  onClearError,
  onSetDisplayName,
  onClaimAccount,
  onLoginAccount,
  onDeleteAccount,
}: ProfileProps) {
  const [panel, setPanel] = useState<Panel>('none');
  const [cosmeticTab, setCosmeticTab] = useState<CosmeticTab>('card_backs');
  const [cosmeticBusy, setCosmeticBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [nameInput, setNameInput] = useState(displayName);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [showLadder, setShowLadder] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const claimed = account?.claimed ?? false;
  const shownName = displayName || account?.displayName || 'Invité';
  const elo = stats?.elo ?? 1000;
  const trophies = stats?.trophies ?? 0;
  const badge = rankStyle(rank);

  const activeProg = progression ?? cosmetics?.progression ?? null;
  const level = activeProg?.level ?? cosmetics?.level ?? stats?.level ?? 1;
  const xpFraction = activeProg ? Math.round(activeProg.fraction * 100) : 0;

  useEffect(() => {
    if (connected && !cosmetics) void onLoadCosmetics();
  }, [connected, cosmetics, onLoadCosmetics]);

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

  const resetCreds = () => {
    setUsername('');
    setPassword('');
  };

  const closePanel = () => {
    setPanel('none');
    resetCreds();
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

  const handleClaim = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || password.length < 8 || loading) return;
    setLoading(true);
    const ok = await onClaimAccount(username.trim(), password);
    setLoading(false);
    if (ok) {
      setNotice('Compte enregistré. Vous pourrez le récupérer sur un autre appareil.');
      closePanel();
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password || loading) return;
    setLoading(true);
    const ok = await onLoginAccount(username.trim(), password);
    setLoading(false);
    if (ok) {
      setNotice('Compte restauré sur cet appareil.');
      closePanel();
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
                <span className="grid place-items-center w-14 h-14 rounded-xl bg-[#171922] border border-[#00D4FF]/30 text-2xl font-display font-extrabold text-[#00D4FF] shrink-0">
                  {shownName.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl font-display font-extrabold text-slate-50 truncate">
                    {shownName}
                  </h2>
                  <p className="text-xs text-[#B4BECB] mt-0.5 truncate">
                    {claimed
                      ? `Compte enregistré · @${account?.username}`
                      : 'Session invitée sur cet appareil'}
                  </p>
                </div>
              </div>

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

            {/* Gestion du compte */}
            <section className="studio-card p-5 flex flex-col gap-3">
              <h2 className="text-sm font-display font-bold text-slate-50">Compte & appareil</h2>

              {notice && (
                <div className="px-3.5 py-2.5 rounded-xl text-xs bg-emerald-500/12 border border-emerald-400/35 text-emerald-200 animate-pop-in">
                  {notice}
                </div>
              )}

              {error && (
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
                    Fermer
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
                    Modifier le pseudo
                  </button>

                  {!claimed && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotice(null);
                        onClearError();
                        setPanel('claim');
                      }}
                      className="btn-primary min-h-[46px] py-2.5 px-4 rounded-xl text-sm"
                    >
                      Enregistrer mon compte
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      onClearError();
                      setPanel('login');
                    }}
                    className="btn-secondary min-h-[44px] py-2.5 px-4 rounded-xl text-sm"
                  >
                    Se connecter à un compte existant
                  </button>

                  {/* [MODIF] Droit à l'effacement RGPD */}
                  <div className="mt-2 pt-3 border-t border-white/8">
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
                      Supprimer mon compte et mes données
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

              {(panel === 'claim' || panel === 'login') && (
                <form
                  onSubmit={panel === 'claim' ? handleClaim : handleLogin}
                  className="flex flex-col gap-3 animate-fade-in"
                >
                  <p className="text-xs text-[#8D98A8] leading-relaxed">
                    {panel === 'claim'
                      ? 'Choisissez un identifiant et un mot de passe (8 caractères min.) pour retrouver votre progression sur un autre appareil.'
                      : 'Entrez vos identifiants pour restaurer votre compte.'}
                  </p>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    maxLength={20}
                    autoFocus
                    autoComplete="username"
                    placeholder="Identifiant (3 à 20 caractères)"
                    className="px-4 py-3 rounded-xl bg-[#11131B] border border-white/10 text-slate-50 placeholder:text-slate-500 outline-none focus:border-[#00D4FF]"
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={panel === 'claim' ? 8 : undefined}
                    autoComplete={panel === 'claim' ? 'new-password' : 'current-password'}
                    placeholder={panel === 'claim' ? 'Mot de passe (8 car. min.)' : 'Mot de passe'}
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
                      disabled={
                        !username.trim() ||
                        !password ||
                        (panel === 'claim' && password.length < 8) ||
                        loading
                      }
                      className="btn-primary flex-1 min-h-[44px] rounded-xl text-sm"
                    >
                      {loading
                        ? 'Patientez…'
                        : panel === 'claim'
                          ? 'Créer le compte'
                          : 'Se connecter'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>

          {/* Colonne droite : Cosmétiques */}
          <section className="studio-card p-5 sm:p-6 min-w-0">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-display font-bold text-slate-50">Personnalisation</h2>
              <span className="text-xs text-[#8D98A8]">Niveau {level}</span>
            </div>

            <div className="grid grid-cols-3 gap-1 seg-track mb-4">
              {(
                [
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
                  className="seg-btn min-h-[38px] py-1.5 px-2 text-xs"
                >
                  {label}
                </button>
              ))}
            </div>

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
                onSelect={onSelectSkin}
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
