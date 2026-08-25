import { useState } from 'react';
import type { TournamentSnapshot } from '../types';

interface TournamentLobbyProps {
  snapshot: TournamentSnapshot;
  playerId: string;
  error: string | null;
  onStart: (tournamentId: string) => void;
  onLeave: (tournamentId: string) => void;
  /** Annulation par l'organisateur : détruit la session côté serveur. */
  onCancel: (tournamentId: string) => Promise<boolean>;
  onBack: () => void;
  onClearError: () => void;
}

const FORMAT_LABELS = {
  single_elim: 'Élimination simple',
  round_robin: 'Championnat',
} as const;

const SEAT_ACCENTS = [
  'from-violet-500/30 to-violet-500/5 border-violet-400/40',
  'from-cyan-500/30 to-cyan-500/5 border-cyan-400/40',
  'from-lime-500/30 to-lime-500/5 border-lime-400/40',
  'from-rose-500/30 to-rose-500/5 border-rose-400/40',
];

export function TournamentLobby({
  snapshot,
  playerId,
  error,
  onStart,
  onLeave,
  onCancel,
  onBack,
  onClearError,
}: TournamentLobbyProps) {
  const { tournament, players } = snapshot;
  const isCreator = tournament.createdBy === playerId;
  const count = players.length;
  const canStart = isCreator && count >= 2;

  // L'annulation est irréversible et affecte tout le monde : elle passe par une
  // confirmation en deux temps, jamais par un clic unique.
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  return (
    <div className="min-h-screen flex items-center justify-center p-5">
      <div className="w-full max-w-lg animate-fade-in">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-2 rounded-xl text-sm text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
          >
            ← Tournois
          </button>
          <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full border bg-amber-400/15 border-amber-400/40 text-amber-200">
            Inscriptions ouvertes
          </span>
          <span className="w-[88px]" />
        </div>

        <div className="glass-strong rounded-3xl p-6 shadow-2xl shadow-black/50">
          <div className="text-center mb-5">
            <h1 className="text-3xl font-display font-bold text-glow">{tournament.name}</h1>
            <p className="mt-1 text-sm text-white/50">
              {FORMAT_LABELS[tournament.format]} · {tournament.playersPerMatch} joueurs / table
            </p>
          </div>

          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold">Joueurs inscrits</h2>
            <span className="text-sm text-white/50">
              {count} / {tournament.maxPlayers}
            </span>
          </div>

          <ul className="grid gap-2.5 max-h-[40vh] overflow-y-auto no-scrollbar">
            {players.map((p, i) => {
              const isMe = p.userId === playerId;
              const host = p.userId === tournament.createdBy;
              return (
                <li
                  key={p.userId}
                  className={`flex items-center gap-3 rounded-2xl border bg-gradient-to-r p-3 animate-pop-in ${SEAT_ACCENTS[i % SEAT_ACCENTS.length]}`}
                >
                  <span className="grid place-items-center w-8 h-8 rounded-full bg-black/40 border border-white/15 font-display font-bold text-sm">
                    {p.displayName.charAt(0).toUpperCase()}
                  </span>
                  <span className="font-semibold">
                    {p.displayName}
                    {isMe && <span className="text-white/45 font-normal"> (vous)</span>}
                  </span>
                  {host && (
                    <span className="ml-auto text-[0.7rem] px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200">
                      👑 Créateur
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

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

          <div className="mt-6 flex gap-3">
            {!isCreator && (
              <button
                type="button"
                onClick={() => onLeave(tournament.id)}
                className="px-5 py-3 rounded-xl font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
              >
                Se désinscrire
              </button>
            )}
            {isCreator ? (
              <button
                type="button"
                onClick={() => onStart(tournament.id)}
                disabled={!canStart}
                className="flex-1 py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
              >
                {canStart ? 'Démarrer le tournoi' : 'Min. 2 joueurs'}
              </button>
            ) : (
              <div className="flex-1 grid place-items-center py-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white/55">
                En attente du créateur…
              </div>
            )}
          </div>

          {/*
            L'organisateur n'a pas de « se désinscrire » : partir, pour lui,
            c'est abandonner la création. Le bouton dit donc ce qui va vraiment
            se passer — la session est détruite et tout le monde rentre.
          */}
          {isCreator &&
            (confirmingCancel ? (
              <div className="mt-3 flex flex-col gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 animate-pop-in">
                <p className="text-xs text-rose-100/85 leading-relaxed">
                  Annuler « {tournament.name} » ? Les {count} joueur{count > 1 ? 's' : ''} inscrit
                  {count > 1 ? 's' : ''} seront renvoyés au menu et le tournoi sera supprimé.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingCancel(false)}
                    className="flex-1 py-2.5 rounded-lg text-sm font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
                  >
                    Garder le tournoi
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
                className="mt-3 w-full py-2.5 rounded-xl text-sm font-medium text-rose-200/80 bg-rose-500/10 border border-rose-400/25 transition hover:bg-rose-500/20 hover:text-rose-100"
              >
                Annuler le tournoi
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
