import { FormEvent, useEffect, useState } from 'react';
import type { TournamentFormat, TournamentSummary } from '../types';

interface TournamentsProps {
  tournaments: TournamentSummary[];
  error: string | null;
  onRefresh: () => void;
  onCreate: (
    name: string,
    format: TournamentFormat,
    maxPlayers: number,
    playersPerMatch: number,
  ) => Promise<boolean>;
  onJoin: (tournamentId: string) => Promise<boolean>;
  onView: (tournamentId: string) => void;
  onBack: () => void;
  onClearError: () => void;
}

const FORMAT_LABELS: Record<TournamentFormat, string> = {
  single_elim: 'Élimination simple',
  round_robin: 'Championnat',
};

export function Tournaments({
  tournaments,
  error,
  onRefresh,
  onCreate,
  onJoin,
  onView,
  onBack,
  onClearError,
}: TournamentsProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('single_elim');
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [playersPerMatch, setPlayersPerMatch] = useState(4);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    onRefresh();
    // Refresh occasionally while browsing so new tournaments appear.
    const id = setInterval(onRefresh, 5000);
    return () => clearInterval(id);
  }, [onRefresh]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const ok = await onCreate(name.trim(), format, maxPlayers, playersPerMatch);
    setBusy(false);
    if (ok) {
      setShowCreate(false);
      setName('');
    }
  };

  const handleJoin = async (id: string) => {
    if (busy) return;
    setBusy(true);
    await onJoin(id);
    setBusy(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-5">
      <div className="w-full max-w-lg animate-fade-in">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-2 rounded-xl text-sm text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
          >
            ← Accueil
          </button>
          <h1 className="text-3xl font-display font-bold text-glow">🏆 Tournois</h1>
          <span className="w-[72px]" />
        </div>

        <div className="glass-strong rounded-3xl p-6 shadow-2xl shadow-black/50">
          <button
            type="button"
            onClick={() => {
              onClearError();
              setShowCreate((v) => !v);
            }}
            className="w-full py-3.5 rounded-xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5"
          >
            {showCreate ? 'Fermer' : '+ Créer un tournoi'}
          </button>

          {showCreate && (
            <form onSubmit={handleCreate} className="mt-4 flex flex-col gap-4 animate-fade-in">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium uppercase tracking-wider text-white/45">
                  Nom du tournoi
                </span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex. Coupe du salon"
                  maxLength={40}
                  className="px-4 py-3 rounded-xl bg-black/30 border border-white/10 text-white placeholder:text-white/30 outline-none transition focus:border-cyan-400/60"
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium uppercase tracking-wider text-white/45">
                  Format
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-white/5 border border-white/10">
                  {(['single_elim', 'round_robin'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFormat(f)}
                      className={[
                        'py-2.5 rounded-xl text-sm font-semibold transition-all',
                        format === f
                          ? 'bg-gradient-to-br from-violet-500/90 to-cyan-500/80 text-white shadow-lg shadow-violet-500/25'
                          : 'text-white/55 hover:text-white/80',
                      ].join(' ')}
                    >
                      {FORMAT_LABELS[f]}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-white/45 leading-relaxed">
                  {format === 'single_elim'
                    ? 'Bracket à élimination directe : le gagnant de chaque table avance.'
                    : 'Championnat : plusieurs manches, points au vainqueur, classement final.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium uppercase tracking-wider text-white/45">
                    Joueurs max
                  </span>
                  <select
                    value={maxPlayers}
                    onChange={(e) => setMaxPlayers(Number(e.target.value))}
                    className="px-4 py-3 rounded-xl bg-black/30 border border-white/10 text-white outline-none transition focus:border-cyan-400/60"
                  >
                    {[4, 6, 8, 12, 16, 24, 32].map((n) => (
                      <option key={n} value={n} className="bg-slate-900">
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium uppercase tracking-wider text-white/45">
                    Joueurs / table
                  </span>
                  <select
                    value={playersPerMatch}
                    onChange={(e) => setPlayersPerMatch(Number(e.target.value))}
                    className="px-4 py-3 rounded-xl bg-black/30 border border-white/10 text-white outline-none transition focus:border-cyan-400/60"
                  >
                    {[2, 3, 4].map((n) => (
                      <option key={n} value={n} className="bg-slate-900">
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <button
                type="submit"
                disabled={!name.trim() || busy}
                className="py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
              >
                {busy ? 'Création…' : 'Créer et ouvrir les inscriptions'}
              </button>
            </form>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm bg-rose-500/15 border border-rose-500/40 text-rose-100 animate-pop-in"
            >
              <span>{error}</span>
              <button type="button" onClick={onClearError} className="text-rose-200/70 text-lg leading-none">
                ×
              </button>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold">Tournois ouverts</h2>
            <button
              type="button"
              onClick={onRefresh}
              className="text-xs text-cyan-300/80 hover:text-cyan-200 underline"
            >
              Actualiser
            </button>
          </div>

          {tournaments.length === 0 ? (
            <p className="text-sm text-white/40 py-8 text-center">
              Aucun tournoi pour le moment. Créez-en un !
            </p>
          ) : (
            <ul className="grid gap-2.5">
              {tournaments.map((t) => {
                const full = t.playerCount >= t.maxPlayers;
                const open = t.status === 'registration';
                return (
                  <li
                    key={t.id}
                    className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5 animate-pop-in"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold truncate">{t.name}</p>
                      <p className="text-xs text-white/45">
                        {FORMAT_LABELS[t.format]} · {t.playerCount}/{t.maxPlayers} joueurs ·{' '}
                        {t.playersPerMatch}/table
                        {!open && ' · en cours'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => (open ? handleJoin(t.id) : onView(t.id))}
                      disabled={busy || (open && full)}
                      className="shrink-0 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
                    >
                      {open ? (full ? 'Complet' : 'Rejoindre') : 'Voir'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
