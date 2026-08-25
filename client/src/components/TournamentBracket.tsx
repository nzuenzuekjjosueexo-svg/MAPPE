import { useMemo, useState } from 'react';
import type {
  TournamentMatchReadyEvent,
  TournamentMatchView,
  TournamentSnapshot,
} from '../types';

interface TournamentBracketProps {
  snapshot: TournamentSnapshot;
  playerId: string;
  pendingMatch: TournamentMatchReadyEvent | null;
  error: string | null;
  onJoinMatch: (roomCode: string) => void;
  onRestartMatch: (tournamentId: string, matchId: string) => void;
  /** Annulation par l'organisateur, tournoi déjà démarré compris. */
  onCancel: (tournamentId: string) => Promise<boolean>;
  onBack: () => void;
  onClearError: () => void;
}

const STATUS_LABELS: Record<TournamentMatchView['status'], string> = {
  pending: 'À venir',
  active: 'En cours',
  reported: 'Terminé',
};

export function TournamentBracket({
  snapshot,
  playerId,
  pendingMatch,
  error,
  onJoinMatch,
  onRestartMatch,
  onCancel,
  onBack,
  onClearError,
}: TournamentBracketProps) {
  const { tournament, players, matches, standings } = snapshot;
  const isCreator = tournament.createdBy === playerId;
  const completed = tournament.status === 'completed';
  // Confirmation en deux temps : l'annulation interrompt les matchs des autres.
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const nameOf = useMemo(() => {
    const map = new Map(players.map((p) => [p.userId, p.displayName]));
    return (id: string | null) => (id ? map.get(id) ?? '—' : '—');
  }, [players]);

  const rounds = useMemo(() => {
    const byRound = new Map<number, TournamentMatchView[]>();
    for (const m of matches) {
      const list = byRound.get(m.round) ?? [];
      list.push(m);
      byRound.set(m.round, list);
    }
    return [...byRound.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([round, list]) => ({ round, list: list.sort((a, b) => a.slot - b.slot) }));
  }, [matches]);

  // The user's currently joinable match (active, has a room, includes them).
  const myActiveMatch = matches.find(
    (m) => m.status === 'active' && m.roomCode && m.players.includes(playerId),
  );
  const champion = tournament.championUserId;

  const renderMatch = (m: TournamentMatchView) => {
    const mine = m.players.includes(playerId);
    const needsRestart = m.status === 'active' && !m.roomCode;
    return (
      <div
        key={m.id}
        className={[
          'rounded-2xl border p-3 transition',
          mine ? 'border-cyan-400/50 bg-cyan-500/10' : 'border-white/10 bg-white/5',
        ].join(' ')}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-[0.7rem] uppercase tracking-wider text-white/40">
            Table {m.slot + 1}
          </span>
          <span
            className={[
              'text-[0.7rem] px-2 py-0.5 rounded-full',
              m.status === 'active'
                ? 'bg-cyan-500/15 border border-cyan-400/40 text-cyan-200'
                : m.status === 'reported'
                  ? 'bg-emerald-500/15 border border-emerald-400/40 text-emerald-200'
                  : 'bg-white/5 border border-white/10 text-white/50',
            ].join(' ')}
          >
            {STATUS_LABELS[m.status]}
          </span>
        </div>
        <ul className="grid gap-1">
          {m.players.map((id) => {
            const isWinner = id === m.winnerUserId;
            return (
              <li
                key={id}
                className={[
                  'flex items-center gap-2 text-sm px-2 py-1 rounded-lg',
                  isWinner ? 'bg-amber-400/15 text-amber-100 font-semibold' : 'text-white/75',
                ].join(' ')}
              >
                {isWinner && <span>🏆</span>}
                <span className="truncate">{nameOf(id)}</span>
                {id === playerId && <span className="text-white/40 text-xs">(vous)</span>}
              </li>
            );
          })}
        </ul>
        {m.status === 'active' && m.roomCode && mine && (
          <button
            type="button"
            onClick={() => onJoinMatch(m.roomCode!)}
            className="mt-2 w-full py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition hover:-translate-y-0.5"
          >
            Rejoindre ma table
          </button>
        )}
        {needsRestart && (
          <div className="mt-2">
            <p className="text-xs text-amber-200/80 mb-1.5">Match interrompu.</p>
            {isCreator ? (
              <button
                type="button"
                onClick={() => onRestartMatch(tournament.id, m.id)}
                className="w-full py-2 rounded-xl text-sm font-semibold text-amber-100 bg-amber-500/15 border border-amber-400/40 transition hover:bg-amber-500/25"
              >
                Relancer ce match
              </button>
            ) : (
              <p className="text-xs text-white/45">En attente du créateur…</p>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col items-center p-5">
      <div className="w-full max-w-3xl animate-fade-in">
        <div className="flex items-center justify-between mb-5">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-2 rounded-xl text-sm text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
          >
            ← Tournois
          </button>
          <h1 className="text-2xl font-display font-bold text-glow text-center truncate px-2">
            {tournament.name}
          </h1>
          <span className="w-[88px]" />
        </div>

        {/*
          Un tournoi en cours peut se retrouver bloqué (joueur disparu, match
          irrécupérable). L'organisateur doit pouvoir y mettre fin proprement
          plutôt que de laisser des salles tourner dans le vide.
        */}
        {!completed && isCreator && (
          confirmingCancel ? (
            <div className="glass-strong rounded-2xl p-4 mb-5 border border-rose-400/40 animate-pop-in">
              <p className="text-sm text-rose-100/85 leading-relaxed">
                Annuler « {tournament.name} » ? Les matchs en cours seront interrompus et tous les
                participants renvoyés au menu.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmingCancel(false)}
                  className="flex-1 py-2.5 rounded-lg text-sm font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
                >
                  Poursuivre le tournoi
                </button>
                <button
                  type="button"
                  onClick={() => void onCancel(tournament.id)}
                  className="flex-1 py-2.5 rounded-lg text-sm font-semibold text-rose-50 bg-rose-500/30 border border-rose-400/50 transition hover:bg-rose-500/45"
                >
                  Oui, annuler
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingCancel(true)}
              className="w-full mb-5 py-2.5 rounded-xl text-sm font-medium text-rose-200/75 bg-rose-500/10 border border-rose-400/25 transition hover:bg-rose-500/20 hover:text-rose-100"
            >
              Annuler le tournoi
            </button>
          )
        )}

        {completed && (
          <div className="glass-strong rounded-3xl p-6 mb-5 text-center animate-pop-in border border-amber-400/40">
            <div className="text-5xl mb-2">🏆</div>
            <p className="text-sm text-white/60 uppercase tracking-wider">Champion</p>
            <p className="text-2xl font-display font-bold text-amber-200 mt-1">
              {nameOf(champion)}
            </p>
          </div>
        )}

        {!completed && myActiveMatch && (
          <button
            type="button"
            onClick={() => onJoinMatch(myActiveMatch.roomCode!)}
            className="w-full py-4 mb-5 rounded-2xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/30 transition-all hover:-translate-y-0.5 animate-pop-in"
          >
            ⚡ Rejoindre mon match en cours
          </button>
        )}

        {!completed && !myActiveMatch && pendingMatch && (
          <button
            type="button"
            onClick={() => onJoinMatch(pendingMatch.roomCode)}
            className="w-full py-4 mb-5 rounded-2xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/30 transition-all hover:-translate-y-0.5 animate-pop-in"
          >
            ⚡ Rejoindre mon prochain match
          </button>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm bg-rose-500/15 border border-rose-500/40 text-rose-100 animate-pop-in"
          >
            <span>{error}</span>
            <button type="button" onClick={onClearError} className="text-rose-200/70 text-lg leading-none">
              ×
            </button>
          </div>
        )}

        {tournament.format === 'round_robin' && (
          <div className="glass-strong rounded-3xl p-5 mb-5">
            <h2 className="text-lg font-semibold mb-3">Classement</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-white/45 text-xs uppercase tracking-wider">
                    <th className="text-left font-medium py-2 pl-2">#</th>
                    <th className="text-left font-medium py-2">Joueur</th>
                    <th className="text-right font-medium py-2">Pts</th>
                    <th className="text-right font-medium py-2 pr-2">V</th>
                  </tr>
                </thead>
                <tbody>
                  {standings.map((s, i) => (
                    <tr
                      key={s.userId}
                      className={[
                        'border-t border-white/5',
                        s.userId === playerId ? 'bg-cyan-500/10' : '',
                      ].join(' ')}
                    >
                      <td className="py-2 pl-2 text-white/50">{i + 1}</td>
                      <td className="py-2 font-medium">
                        {i === 0 && completed && '👑 '}
                        {s.displayName}
                        {s.userId === playerId && <span className="text-white/40 text-xs"> (vous)</span>}
                      </td>
                      <td className="py-2 text-right font-display font-bold text-cyan-200">
                        {s.points}
                      </td>
                      <td className="py-2 pr-2 text-right text-white/60">{s.wins}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="space-y-5">
          {rounds.map(({ round, list }) => (
            <div key={round} className="glass rounded-3xl p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-white/60 mb-3">
                {tournament.format === 'single_elim'
                  ? `Tour ${round}`
                  : `Manche ${round}`}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">{list.map(renderMatch)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
