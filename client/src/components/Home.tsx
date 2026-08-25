import { FormEvent, useEffect, useState } from 'react';
import type { RankInfo, RoomVisibility, UserStats } from '../types';
import { rankStyle } from '../utils/rank';
import { sfx } from '../audio/sfx';

interface HomeProps {
  connected: boolean;
  displayName: string;
  stats: UserStats | null;
  /** Rang courant, calculé par le serveur d'après les trophées. */
  rank: RankInfo | null;
  /** Une table tourne encore : propose la reprise plutôt que de l'abandonner. */
  hasResumableGame: boolean;
  onRejoinGame: () => Promise<boolean>;
  error: string | null;
  /** Pseudo saisi — remonté à App pour que le navigateur de tables y accède. */
  playerName: string;
  onPlayerNameChange: (value: string) => void;
  onQuickMatch: (playerName: string) => Promise<boolean>;
  onPlayVsBots: (playerName: string, botCount: 1 | 2 | 3) => Promise<boolean>;
  onCreateRoom: (playerName: string, visibility: RoomVisibility) => Promise<boolean>;
  onJoinRoom: (roomCode: string, playerName: string) => Promise<boolean>;
  onOpenProfile: () => void;
  onOpenTables: () => void;
  onOpenTournaments: () => void;
  onOpenLeaderboard: () => void;
  onClearError: () => void;
}

type Panel = 'none' | 'create' | 'join' | 'bots';

export function Home({
  connected,
  displayName,
  stats,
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
  onOpenTables,
  onOpenTournaments,
  onOpenLeaderboard,
  onClearError,
}: HomeProps) {
  const trophies = stats?.trophies ?? 0;
  const badge = rankStyle(rank);
  const [panel, setPanel] = useState<Panel>('none');
  const [visibility, setVisibility] = useState<RoomVisibility>('private');
  const [roomCode, setRoomCode] = useState('');
  const [busy, setBusy] = useState<null | 'quick' | 'create' | 'join' | 'bots' | 'rejoin'>(null);
  const [botCount, setBotCount] = useState<1 | 2 | 3>(1);

  const name = playerName.trim();
  const hasName = name.length > 0;
  const ready = connected && busy === null;

  // Le pseudo du compte arrive après le handshake : on préremplit le champ tant
  // que le joueur n'a rien saisi (l'ancien `useState(displayName)` ne se
  // resynchronisait jamais).
  useEffect(() => {
    if (displayName && !playerName) onPlayerNameChange(displayName);
  }, [displayName, playerName, onPlayerNameChange]);

  const run = async (
    kind: 'quick' | 'create' | 'join' | 'bots' | 'rejoin',
    fn: () => Promise<boolean>,
  ) => {
    if (!ready) return;
    // Premier vrai geste utilisateur : c'est ici qu'iOS autorise l'AudioContext.
    sfx.unlock();
    setBusy(kind);
    await fn();
    setBusy(null);
  };

  const handleQuick = () => {
    if (!hasName) return;
    void run('quick', () => onQuickMatch(name));
  };

  const handlePlayVsBots = () => {
    if (!hasName) return;
    void run('bots', () => onPlayVsBots(name, botCount));
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!hasName) return;
    void run('create', () => onCreateRoom(name, visibility));
  };

  // Les codes émis font 4 lettres, mais on en accepte jusqu'à 6 : c'est la
  // fenêtre que valide le serveur, l'interface ne doit pas être plus stricte.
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

  return (
    <div className="app-shell flex items-center justify-center">
      <div className="w-full max-w-md animate-fade-in">
        <div className="text-center mb-7">
          <div className="text-2xl tracking-[0.5em] text-white/40 mb-3 select-none">♠ ♥ ♣ ♦</div>
          <h1 className="text-6xl font-display font-bold text-glow bg-gradient-to-br from-white via-violet-200 to-cyan-200 bg-clip-text text-transparent">
            La Mappe
          </h1>
          <p className="mt-2 text-sm text-white/45">Jeu de cartes multijoueur · temps réel</p>
        </div>

        <div className="glass-strong rounded-3xl p-6 shadow-2xl shadow-black/50">
          {/* Identity + quick stats */}
          <div className="flex items-center gap-4 mb-6">
            <span className="grid place-items-center w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-500/40 to-cyan-500/30 border border-white/15 text-2xl font-display font-bold shrink-0">
              {(name || 'I').charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs uppercase tracking-wider text-white/45">Bonjour</p>
              <p className="text-lg font-semibold truncate">{name || 'Invité'}</p>
              <span
                className={[
                  'inline-block mt-1 text-[0.6rem] uppercase tracking-wider px-1.5 py-0.5 rounded-full border',
                  badge.badgeClass,
                ].join(' ')}
                title={
                  rank
                    ? rank.lossPenalty === 0
                      ? 'Aucune perte de trophée en défaite à ce rang.'
                      : `Une défaite coûte ${Math.abs(rank.lossPenalty)} trophées à ce rang.`
                    : undefined
                }
              >
                {badge.icon} {badge.label}
              </span>
            </div>
            <div className="flex gap-2 shrink-0">
              {/* Les trophées passent devant l'ELO : c'est la progression que le
                  joueur suit et comprend. */}
              <div className="text-center px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-400/30">
                <div className="text-lg font-display font-bold leading-none text-amber-200">
                  {trophies}
                </div>
                <div className="text-[0.6rem] uppercase tracking-wider text-white/45 mt-0.5">
                  Trophées
                </div>
              </div>
              <div className="text-center px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-400/30">
                <div className="text-lg font-display font-bold leading-none text-emerald-200">{stats?.wins ?? 0}</div>
                <div className="text-[0.6rem] uppercase tracking-wider text-white/45 mt-0.5">Victoires</div>
              </div>
            </div>
          </div>

          {/*
            Reprise à chaud : une table tourne encore côté serveur. Placé AVANT
            « Partie rapide » — reprendre sa partie prime toujours sur en
            commencer une autre, qui laisserait la première partir en forfait.
          */}
          {hasResumableGame && (
            <button
              type="button"
              onClick={() => void run('rejoin', onRejoinGame)}
              disabled={!ready}
              className="w-full mb-4 py-3.5 rounded-xl font-semibold text-amber-50 bg-amber-500/20 border border-amber-400/50 shadow-lg shadow-amber-500/10 transition-all hover:bg-amber-500/30 hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed animate-pop-in"
            >
              {busy === 'rejoin' ? 'Reprise…' : '↩ Rejoindre ma partie'}
            </button>
          )}

          {/* Pseudo */}
          <label className="flex flex-col gap-1.5 mb-5">
            <span className="text-xs font-medium uppercase tracking-wider text-white/45">Votre pseudo</span>
            <input
              value={playerName}
              onChange={(e) => onPlayerNameChange(e.target.value)}
              placeholder="Ex. Simon"
              maxLength={20}
              className="px-4 py-3 rounded-xl bg-black/30 border border-white/10 text-white placeholder:text-white/30 outline-none transition focus:border-cyan-400/60 focus:bg-black/40"
            />
          </label>

          {/* Primary action: Quick Match */}
          <button
            type="button"
            onClick={handleQuick}
            disabled={!ready || !hasName}
            className="w-full py-4 rounded-xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:shadow-cyan-500/40 hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
          >
            {busy === 'quick' ? 'Recherche…' : '⚡ Partie rapide'}
          </button>

          {/* Solo vs bots */}
          <button
            type="button"
            onClick={() => openPanel('bots')}
            disabled={!ready}
            className={[
              'w-full mt-3 py-3.5 rounded-xl font-semibold border transition-all',
              panel === 'bots'
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100 shadow-lg shadow-emerald-500/15'
                : 'bg-white/5 border-white/10 text-white/90 hover:bg-emerald-500/10 hover:border-emerald-400/30',
              !ready ? 'opacity-40 cursor-not-allowed' : 'hover:-translate-y-0.5',
            ].join(' ')}
          >
            🤖 Jouer contre le robot
          </button>

          {panel === 'bots' && (
            <div className="mt-4 flex flex-col gap-3 animate-fade-in">
              <p className="text-xs text-white/45 leading-relaxed">
                Entraînez-vous en solo : vous + robots sur la même table, règles identiques au
                multijoueur en ligne.
              </p>
              <div className="grid grid-cols-3 gap-2 p-1 rounded-2xl bg-white/5 border border-white/10">
                {([1, 2, 3] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setBotCount(n)}
                    className={[
                      'py-2.5 rounded-xl text-sm font-semibold transition-all',
                      botCount === n
                        ? 'bg-gradient-to-br from-emerald-500/90 to-cyan-500/80 text-white shadow-lg shadow-emerald-500/25'
                        : 'text-white/55 hover:text-white/80',
                    ].join(' ')}
                  >
                    {n} robot{n > 1 ? 's' : ''}
                  </button>
                ))}
              </div>
              <p className="text-xs text-white/40 text-center">
                {1 + botCount} joueur{1 + botCount > 1 ? 's' : ''} à la table (vous + {botCount}{' '}
                robot{botCount > 1 ? 's' : ''})
              </p>
              <button
                type="button"
                onClick={handlePlayVsBots}
                disabled={!ready || !hasName}
                className="py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-emerald-500 to-cyan-500 shadow-lg shadow-emerald-500/20 transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
              >
                {busy === 'bots' ? 'Création…' : 'Lancer la partie solo'}
              </button>
            </div>
          )}

          {/* Navigateur de tables publiques */}
          <button
            type="button"
            onClick={() => {
              sfx.unlock();
              onOpenTables();
            }}
            disabled={!ready}
            className="w-full mt-3 min-h-[48px] py-3.5 rounded-xl font-semibold border transition-all bg-white/5 border-white/10 text-white/90 hover:bg-cyan-500/10 hover:border-cyan-400/30 hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
          >
            🎲 Tables ouvertes
          </button>

          {/* Secondary actions */}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => openPanel('create')}
              disabled={!ready}
              className={[
                'py-3 rounded-xl text-sm font-medium border transition',
                panel === 'create'
                  ? 'bg-white/15 border-white/25 text-white'
                  : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10',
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
                'py-3 rounded-xl text-sm font-medium border transition',
                panel === 'join'
                  ? 'bg-white/15 border-white/25 text-white'
                  : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10',
                !ready ? 'opacity-40 cursor-not-allowed' : '',
              ].join(' ')}
            >
              Rejoindre avec un code
            </button>
          </div>

          {/* Create panel: public/private choice */}
          {panel === 'create' && (
            <form onSubmit={handleCreate} className="mt-4 flex flex-col gap-3 animate-fade-in">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-white/5 border border-white/10">
                {(['private', 'public'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVisibility(v)}
                    className={[
                      'py-2.5 rounded-xl text-sm font-semibold transition-all',
                      visibility === v
                        ? 'bg-gradient-to-br from-violet-500/90 to-cyan-500/80 text-white shadow-lg shadow-violet-500/25'
                        : 'text-white/55 hover:text-white/80',
                    ].join(' ')}
                  >
                    {v === 'private' ? '🔒 Privé' : '🌐 Public'}
                  </button>
                ))}
              </div>
              <p className="text-xs text-white/45 leading-relaxed">
                {visibility === 'private'
                  ? 'Salon privé : partagez le code à 4 lettres pour inviter vos amis.'
                  : 'Salon public : visible dans la partie rapide, démarrage automatique.'}
              </p>
              <button
                type="submit"
                disabled={!ready || !hasName}
                className="py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
              >
                {busy === 'create' ? 'Création…' : 'Créer la table'}
              </button>
            </form>
          )}

          {/* Join panel: code entry */}
          {panel === 'join' && (
            <form onSubmit={handleJoin} className="mt-4 flex flex-col gap-3 animate-fade-in">
              <input
                value={roomCode}
                onChange={(e) =>
                  setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6))
                }
                placeholder="ABCD"
                maxLength={6}
                autoComplete="off"
                autoFocus
                className="px-4 py-3 rounded-xl bg-black/30 border border-white/10 text-white text-center text-2xl font-display font-bold tracking-[0.4em] placeholder:text-white/20 placeholder:tracking-[0.4em] outline-none transition focus:border-cyan-400/60 focus:bg-black/40"
              />
              <button
                type="submit"
                disabled={!ready || !hasName || !codeReady}
                className="py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
              >
                {busy === 'join' ? 'Connexion…' : 'Rejoindre la table'}
              </button>
            </form>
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

          {/* Tertiary: profile + tournaments + leaderboard */}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onOpenProfile}
              className="py-2.5 rounded-xl text-sm font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10 hover:text-white/90"
            >
              👤 Mon profil
            </button>
            <button
              type="button"
              onClick={onOpenTournaments}
              disabled={!ready}
              className="py-2.5 rounded-xl text-sm font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10 hover:text-white/90 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              🏆 Tournois
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            disabled={!ready}
            className="mt-3 w-full py-2.5 rounded-xl text-sm font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10 hover:text-white/90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            🏅 Classement
          </button>

          <div className="mt-5 flex items-center justify-center gap-2 text-xs text-white/45">
            <span
              className={[
                'w-2 h-2 rounded-full',
                connected ? 'bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400' : 'bg-amber-400',
              ].join(' ')}
            />
            {connected ? 'Serveur connecté' : 'Connexion au serveur…'}
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-white/35 leading-relaxed">
          2 à 4 joueurs par salon. « Partie rapide » vous place avec d'autres joueurs en ligne ;
          « Jouer contre le robot » pour vous entraîner en solo ; sinon créez un salon privé et
          partagez le code à 4 lettres.
        </p>
      </div>
    </div>
  );
}
