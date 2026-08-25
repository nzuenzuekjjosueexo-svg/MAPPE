import { FormEvent, useEffect, useState } from 'react';
import type {
  AccountStatus,
  CosmeticCatalogueAck,
  RankInfo,
  RankTierSummary,
  UserStats,
} from '../types';
import { rankStyle } from '../utils/rank';
import { SkinGallery } from './SkinGallery';

interface ProfileProps {
  connected: boolean;
  displayName: string;
  account: AccountStatus | null;
  stats: UserStats | null;
  /** Rang courant, calculé par le serveur d'après les trophées. */
  rank: RankInfo | null;
  /** Barème complet des paliers, pour le repli dépliable. */
  rankLadder: RankTierSummary[];
  /** Catalogue cosmétique (dos, décors, skins) + état de déblocage. */
  cosmetics: CosmeticCatalogueAck | null;
  onLoadCosmetics: () => Promise<void>;
  onSelectSkin: (id: string) => Promise<boolean>;
  error: string | null;
  onBack: () => void;
  onClearError: () => void;
  onSetDisplayName: (name: string) => Promise<boolean>;
  onClaimAccount: (username: string, password: string) => Promise<boolean>;
  onLoginAccount: (username: string, password: string) => Promise<boolean>;
}

interface StatCardProps {
  label: string;
  value: number;
  accent: string;
}

function StatCard({ label, value, accent }: StatCardProps) {
  return (
    <div className={`rounded-2xl border bg-gradient-to-br p-4 text-center ${accent}`}>
      <div className="text-3xl font-display font-bold text-white">{value}</div>
      <div className="mt-1 text-[0.7rem] uppercase tracking-wider text-white/55">{label}</div>
    </div>
  );
}

type Panel = 'none' | 'name' | 'claim' | 'login';

export function Profile({
  connected,
  displayName,
  account,
  stats,
  rank,
  rankLadder,
  cosmetics,
  onLoadCosmetics,
  onSelectSkin,
  error,
  onBack,
  onClearError,
  onSetDisplayName,
  onClaimAccount,
  onLoginAccount,
}: ProfileProps) {
  const [panel, setPanel] = useState<Panel>('none');
  const [loading, setLoading] = useState(false);
  const [nameInput, setNameInput] = useState(displayName);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const [showLadder, setShowLadder] = useState(false);

  const claimed = account?.claimed ?? false;
  const shownName = displayName || account?.displayName || 'Invité';
  const elo = stats?.elo ?? 1000;
  const trophies = stats?.trophies ?? 0;
  const badge = rankStyle(rank);

  // Le catalogue n'est demandé qu'à l'ouverture du profil : inutile de le
  // charger au démarrage pour un écran que le joueur n'ouvrira peut-être jamais.
  useEffect(() => {
    if (connected && !cosmetics) void onLoadCosmetics();
  }, [connected, cosmetics, onLoadCosmetics]);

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
    if (!username.trim() || !password || loading) return;
    setLoading(true);
    const ok = await onClaimAccount(username.trim(), password);
    setLoading(false);
    if (ok) {
      setNotice('Compte enregistré ! Vous pourrez le récupérer sur un autre appareil.');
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
      setNotice('Connecté. Votre compte a été restauré.');
      closePanel();
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-5">
      <div className="w-full max-w-md animate-fade-in">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={onBack}
            className="text-sm text-white/55 hover:text-white/90 transition flex items-center gap-1.5"
          >
            ← Retour
          </button>
          <span
            className={[
              'flex items-center gap-1.5 text-xs',
              connected ? 'text-emerald-300/80' : 'text-amber-300/80',
            ].join(' ')}
          >
            <span
              className={[
                'w-2 h-2 rounded-full',
                connected ? 'bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400' : 'bg-amber-400',
              ].join(' ')}
            />
            {connected ? 'Connecté' : 'Hors-ligne'}
          </span>
        </div>

        <div className="glass-strong rounded-3xl p-6 shadow-2xl shadow-black/50">
          {/* Identity header */}
          <div className="flex items-center gap-4">
            <span className="grid place-items-center w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-500/40 to-cyan-500/30 border border-white/15 text-3xl font-display font-bold">
              {shownName.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <h1 className="text-2xl font-display font-bold text-glow truncate">{shownName}</h1>
              {claimed ? (
                <span className="inline-flex items-center gap-1.5 mt-1 text-xs px-2.5 py-0.5 rounded-full bg-emerald-400/15 border border-emerald-400/40 text-emerald-200">
                  ✓ Compte enregistré · @{account?.username}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 mt-1 text-xs px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-white/60">
                  Invité (non enregistré)
                </span>
              )}
            </div>
          </div>

          {/* Rang et trophées — la progression compétitive affichée. */}
          <div className="mt-6 rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-500/12 to-violet-500/10 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-2xl">{badge.icon}</span>
                <div>
                  <div className="text-[0.7rem] uppercase tracking-wider text-white/55">Rang</div>
                  <span
                    className={[
                      'inline-block mt-0.5 text-[0.65rem] uppercase tracking-wider px-2 py-0.5 rounded-full border',
                      badge.badgeClass,
                    ].join(' ')}
                  >
                    {badge.label}
                  </span>
                </div>
              </div>
              <div className="text-right">
                <div className={`text-3xl font-display font-bold ${badge.textClass}`}>{trophies}</div>
                <div className="text-[0.6rem] uppercase tracking-wider text-white/45">trophées</div>
                {/* L'ELO reste consultable — c'est la mesure de force réelle,
                    mais elle ne décide plus du rang affiché. */}
                <div className="text-[0.58rem] text-white/30 mt-0.5">ELO {elo}</div>
              </div>
            </div>

            {rank && (
              <>
                {/* Progression vers le palier suivant. */}
                <div className="mt-3 h-1.5 rounded-full bg-black/40 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-violet-400 transition-[width] duration-500"
                    style={{ width: `${Math.round(rank.fraction * 100)}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[0.65rem] text-white/45">
                  <span>
                    {rank.lossPenalty === 0
                      ? 'Aucune perte en défaite'
                      : `Défaite : ${rank.lossPenalty} trophées`}
                  </span>
                  <span>
                    {rank.intoTier} / {rank.tierSpan}
                  </span>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowLadder((v) => !v)}
              className="mt-2 text-[0.68rem] text-white/50 underline hover:text-white/80 transition"
            >
              {showLadder ? 'Masquer le barème' : 'Voir le barème des rangs'}
            </button>

            {showLadder && rankLadder.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1 animate-fade-in">
                {rankLadder.map((tier) => (
                  <li
                    key={tier.label}
                    className={[
                      'flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-[0.68rem]',
                      rank?.label === tier.label
                        ? 'bg-white/10 text-white'
                        : 'text-white/50',
                    ].join(' ')}
                  >
                    <span className="font-medium">{tier.label}</span>
                    <span className="text-white/40">
                      {tier.min}
                      {tier.max === null ? '+' : `–${tier.max}`}
                    </span>
                    <span className="w-24 text-right">{tier.lossLabel}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Personnalisation par skin (plateau + dos et face des cartes). */}
          <SkinGallery
            entries={cosmetics?.skins ?? []}
            selectedId={cosmetics?.selectedSkin ?? 'aucun'}
            level={cosmetics?.level ?? 1}
            onSelect={onSelectSkin}
          />

          {/* Stats grid */}
          <div className="mt-6">
            <h2 className="text-xs font-medium uppercase tracking-wider text-white/45 mb-3">
              Statistiques
            </h2>
            <div className="grid grid-cols-3 gap-2.5">
              <StatCard
                label="Parties"
                value={stats?.gamesPlayed ?? 0}
                accent="from-white/10 to-white/0 border-white/15"
              />
              <StatCard
                label="Victoires"
                value={stats?.wins ?? 0}
                accent="from-emerald-500/25 to-emerald-500/5 border-emerald-400/40"
              />
              <StatCard
                label="Défaites"
                value={stats?.losses ?? 0}
                accent="from-rose-500/25 to-rose-500/5 border-rose-400/40"
              />
              <StatCard
                label="Triple 7"
                value={stats?.triple7Wins ?? 0}
                accent="from-amber-500/25 to-amber-500/5 border-amber-400/40"
              />
              <StatCard
                label="Tout déposer"
                value={stats?.dumpAllWins ?? 0}
                accent="from-violet-500/25 to-violet-500/5 border-violet-400/40"
              />
              <StatCard
                label="Ratio %"
                value={
                  stats && stats.gamesPlayed > 0
                    ? Math.round((stats.wins / stats.gamesPlayed) * 100)
                    : 0
                }
                accent="from-cyan-500/25 to-cyan-500/5 border-cyan-400/40"
              />
            </div>
          </div>

          {notice && (
            <div className="mt-4 px-4 py-3 rounded-xl text-sm bg-emerald-500/15 border border-emerald-500/40 text-emerald-100 animate-pop-in">
              {notice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm bg-rose-500/15 border border-rose-500/40 text-rose-100 animate-pop-in"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={onClearError}
                className="shrink-0 text-rose-200/70 hover:text-rose-100 underline text-xs"
              >
                Fermer
              </button>
            </div>
          )}

          {/* Actions */}
          <div className="mt-6 flex flex-col gap-3">
            {panel === 'none' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    setNameInput(shownName === 'Invité' ? '' : shownName);
                    setPanel('name');
                  }}
                  className="w-full py-3 rounded-xl font-medium text-white/80 bg-white/5 border border-white/10 transition hover:bg-white/10"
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
                    className="w-full py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5"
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
                  className="w-full py-3 rounded-xl font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
                >
                  Se connecter à un compte existant
                </button>
              </>
            )}

            {panel === 'name' && (
              <form onSubmit={handleName} className="flex flex-col gap-3 animate-fade-in">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium uppercase tracking-wider text-white/45">
                    Nouveau pseudo
                  </span>
                  <input
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={20}
                    autoFocus
                    placeholder="Ex. Simon"
                    className="px-4 py-3 rounded-xl bg-black/30 border border-white/10 text-white placeholder:text-white/30 outline-none transition focus:border-cyan-400/60 focus:bg-black/40"
                  />
                </label>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={closePanel}
                    className="px-5 py-3 rounded-xl font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={!nameInput.trim() || loading}
                    className="flex-1 py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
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
                <p className="text-sm text-white/55">
                  {panel === 'claim'
                    ? 'Choisissez un identifiant et un mot de passe pour sauvegarder votre progression et la récupérer sur un autre appareil.'
                    : 'Entrez vos identifiants pour récupérer un compte existant sur cet appareil.'}
                </p>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium uppercase tracking-wider text-white/45">
                    Nom d'utilisateur
                  </span>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    maxLength={20}
                    autoFocus
                    autoComplete="username"
                    placeholder="3 à 20 caractères"
                    className="px-4 py-3 rounded-xl bg-black/30 border border-white/10 text-white placeholder:text-white/30 outline-none transition focus:border-cyan-400/60 focus:bg-black/40"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium uppercase tracking-wider text-white/45">
                    Mot de passe
                  </span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={panel === 'claim' ? 'new-password' : 'current-password'}
                    placeholder="4 caractères minimum"
                    className="px-4 py-3 rounded-xl bg-black/30 border border-white/10 text-white placeholder:text-white/30 outline-none transition focus:border-cyan-400/60 focus:bg-black/40"
                  />
                </label>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={closePanel}
                    className="px-5 py-3 rounded-xl font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={!username.trim() || !password || loading}
                    className="flex-1 py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
                  >
                    {loading
                      ? 'Veuillez patienter…'
                      : panel === 'claim'
                        ? 'Créer le compte'
                        : 'Se connecter'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
