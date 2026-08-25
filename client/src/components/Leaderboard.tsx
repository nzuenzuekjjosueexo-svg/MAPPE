import type { LeaderboardEntry } from '../types';
import { rankStyle } from '../utils/rank';

interface LeaderboardProps {
  connected: boolean;
  entries: LeaderboardEntry[];
  currentUserId: string | null;
  onRefresh: () => void;
  onBack: () => void;
}

const MEDALS = ['🥇', '🥈', '🥉'];

export function Leaderboard({
  connected,
  entries,
  currentUserId,
  onRefresh,
  onBack,
}: LeaderboardProps) {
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
          <button
            type="button"
            onClick={onRefresh}
            disabled={!connected}
            className="text-xs text-white/60 hover:text-white/90 underline disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Actualiser
          </button>
        </div>

        <div className="glass-strong rounded-3xl p-6 shadow-2xl shadow-black/50">
          <div className="flex items-center gap-3 mb-5">
            <span className="text-3xl">🏅</span>
            <div>
              <h1 className="text-2xl font-display font-bold text-glow">Classement</h1>
              <p className="text-xs text-white/45">Meilleurs joueurs par trophées</p>
            </div>
          </div>

          {entries.length === 0 ? (
            <p className="py-8 text-center text-sm text-white/45">
              Aucun classement pour l'instant. Jouez une partie pour apparaître ici !
            </p>
          ) : (
            <ol className="flex flex-col gap-2">
              {entries.map((entry, index) => {
                const badge = rankStyle(entry.rank ?? null);
                const isSelf = entry.userId === currentUserId;
                return (
                  <li
                    key={entry.userId}
                    className={[
                      'flex items-center gap-3 px-3 py-2.5 rounded-xl border transition',
                      isSelf
                        ? 'bg-gradient-to-br from-violet-500/25 to-cyan-500/10 border-cyan-400/40'
                        : 'bg-white/5 border-white/10',
                    ].join(' ')}
                  >
                    <span className="w-7 text-center text-sm font-display font-bold text-white/70">
                      {MEDALS[index] ?? index + 1}
                    </span>
                    <span className="grid place-items-center w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500/40 to-cyan-500/30 border border-white/15 text-sm font-display font-bold shrink-0">
                      {(entry.displayName || 'I').charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold truncate">
                        {entry.displayName || 'Invité'}
                        {isSelf && <span className="ml-1.5 text-[0.65rem] text-cyan-200">(vous)</span>}
                      </p>
                      <span
                        className={[
                          'inline-block mt-0.5 text-[0.6rem] uppercase tracking-wider px-1.5 py-0.5 rounded-full border',
                          badge.badgeClass,
                        ].join(' ')}
                      >
                        {badge.icon} {badge.label} · {entry.wins} V / {entry.gamesPlayed} P
                      </span>
                    </div>
                    {/* Les trophées classent ; l'ELO reste en second plan, en
                        gris, pour qui veut suivre sa force réelle. */}
                    <div className="text-right shrink-0">
                      <div className="text-lg font-display font-bold leading-none text-amber-200">
                        {entry.trophies ?? 0}
                      </div>
                      <div className="text-[0.6rem] uppercase tracking-wider text-white/45 mt-0.5">
                        Trophées
                      </div>
                      <div className="text-[0.58rem] text-white/30 mt-0.5">ELO {entry.elo}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
