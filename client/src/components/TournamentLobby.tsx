import { useState } from 'react';
import type { TournamentSnapshot } from '../types';
import { IconArrowLeft, IconCrown } from './Icons';

interface TournamentLobbyProps {
  snapshot: TournamentSnapshot;
  playerId: string;
  error: string | null;
  onStart: (tournamentId: string) => void;
  onLeave: (tournamentId: string) => void;
  onCancel: (tournamentId: string) => Promise<boolean>;
  onBack: () => void;
  onClearError: () => void;
}

const FORMAT_LABELS = {
  single_elim: 'Élimination simple',
  round_robin: 'Championnat',
} as const;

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
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  return (
    <div className="app-shell flex items-start sm:items-center justify-center">
      <div className="w-full max-w-2xl mx-auto px-1 sm:px-4 py-3 sm:py-6 animate-fade-in min-w-0">
        <header className="flex items-center justify-between gap-2 mb-5">
          <button
            type="button"
            onClick={onBack}
            className="btn-secondary min-h-[42px] px-3.5 rounded-xl text-sm shrink-0"
          >
            <IconArrowLeft className="w-4 h-4" />
            <span>Tournois</span>
          </button>
          <span className="text-xs font-semibold text-[#00D4FF]">Inscriptions ouvertes</span>
          <span className="w-20 hidden sm:block" aria-hidden />
        </header>

        <div className="studio-card p-5 sm:p-6">
          <div className="mb-5 pb-4 border-b border-white/8 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1 className="text-2xl font-display font-extrabold text-slate-50">
                {tournament.name}
              </h1>
              <p className="mt-0.5 text-xs text-[#8D98A8]">
                {FORMAT_LABELS[tournament.format]} · {tournament.playersPerMatch} joueurs / table
              </p>
            </div>
            <span className="font-mono text-xs text-[#8D98A8]">
              {count} / {tournament.maxPlayers} inscrits
            </span>
          </div>

          <ul className="grid gap-2 sm:grid-cols-2 max-h-[44vh] overflow-y-auto no-scrollbar">
            {players.map((p) => {
              const isMe = p.userId === playerId;
              const host = p.userId === tournament.createdBy;
              return (
                <li
                  key={p.userId}
                  className="studio-subcard flex items-center gap-3 p-3 animate-pop-in"
                >
                  <span className="grid place-items-center w-8 h-8 rounded-lg bg-[#11131B] border border-white/10 font-display font-bold text-sm text-slate-100 shrink-0">
                    {p.displayName.charAt(0).toUpperCase()}
                  </span>
                  <span className="text-sm font-semibold text-slate-100 truncate flex-1">
                    {p.displayName}
                    {isMe && <span className="text-[#8D98A8] font-normal"> (vous)</span>}
                  </span>
                  {host && (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-300 shrink-0">
                      <IconCrown className="w-3.5 h-3.5" />
                      <span>Hôte</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-xs bg-rose-500/12 border border-rose-500/35 text-rose-200 animate-pop-in"
            >
              <span>{error}</span>
              <button type="button" onClick={onClearError} className="underline hover:text-white">
                Fermer
              </button>
            </div>
          )}

          <div className="mt-5 flex gap-3">
            {!isCreator && (
              <button
                type="button"
                onClick={() => onLeave(tournament.id)}
                className="btn-secondary min-h-[46px] px-5 rounded-xl text-sm"
              >
                Se désinscrire
              </button>
            )}
            {isCreator ? (
              <button
                type="button"
                onClick={() => onStart(tournament.id)}
                disabled={!canStart}
                className="btn-primary flex-1 min-h-[46px] rounded-xl text-sm"
              >
                {canStart ? 'Démarrer le tournoi' : 'Minimum 2 joueurs'}
              </button>
            ) : (
              <div className="flex-1 min-h-[46px] grid place-items-center rounded-xl bg-[#11131B] border border-white/8 text-sm text-[#8D98A8]">
                En attente du lancement par l’organisateur…
              </div>
            )}
          </div>

          {isCreator &&
            (confirmingCancel ? (
              <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 animate-pop-in">
                <p className="text-xs text-rose-200 leading-relaxed">
                  Annuler « {tournament.name} » ? Les {count} joueur{count > 1 ? 's' : ''} inscrit
                  {count > 1 ? 's' : ''} seront renvoyés au menu et le tournoi sera supprimé.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingCancel(false)}
                    className="btn-secondary flex-1 py-2.5 rounded-lg text-xs"
                  >
                    Garder le tournoi
                  </button>
                  <button
                    type="button"
                    onClick={() => void onCancel(tournament.id)}
                    className="flex-1 py-2.5 rounded-lg text-xs font-bold text-rose-50 bg-rose-600 transition hover:bg-rose-500"
                  >
                    Oui, annuler
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingCancel(true)}
                className="mt-3 w-full py-2.5 rounded-xl text-xs font-semibold text-rose-300 bg-rose-500/10 border border-rose-500/25 transition hover:bg-rose-500/20"
              >
                Annuler le tournoi
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
