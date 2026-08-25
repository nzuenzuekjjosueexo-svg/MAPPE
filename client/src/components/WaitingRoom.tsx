import { useState } from 'react';
import type { RoomView } from '../types';

interface WaitingRoomProps {
  room: RoomView;
  playerId: string;
  error: string | null;
  joinedViaQuickMatch: boolean;
  autoStartSecondsLeft: number | null;
  onStart: () => void;
  onLeave: () => void;
  onCancelQuickMatch: () => void;
  onClearError: () => void;
}

const SEAT_ACCENTS = [
  'from-violet-500/30 to-violet-500/5 border-violet-400/40',
  'from-cyan-500/30 to-cyan-500/5 border-cyan-400/40',
  'from-lime-500/30 to-lime-500/5 border-lime-400/40',
  'from-rose-500/30 to-rose-500/5 border-rose-400/40',
];

export function WaitingRoom({
  room,
  playerId,
  error,
  joinedViaQuickMatch,
  autoStartSecondsLeft,
  onStart,
  onLeave,
  onCancelQuickMatch,
  onClearError,
}: WaitingRoomProps) {
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === playerId;
  const isPublic = room.visibility === 'public';
  const count = room.playerOrder.length;
  const canStart = isHost && count >= 2;
  // Prefer the live snapshot value; fall back to the last countdown event.
  const countdown = room.autoStart?.secondsLeft ?? autoStartSecondsLeft;
  const showCountdown = countdown != null && count >= 2;
  const leave = joinedViaQuickMatch ? onCancelQuickMatch : onLeave;
  const leaveLabel = joinedViaQuickMatch ? 'Annuler' : 'Quitter';

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be blocked on http — code is shown anyway */
    }
  };

  return (
    <div className="app-shell flex items-center justify-center">
      <div className="w-full max-w-lg animate-fade-in">
        <div className="text-center mb-6">
          <p className="text-sm text-white/45">Salle d'attente</p>
          <h1 className="text-4xl font-display font-bold text-glow mt-1">La Mappe</h1>
        </div>

        <div className="glass-strong rounded-3xl p-6 shadow-2xl shadow-black/50">
          <div className="flex justify-center mb-3">
            <span
              className={[
                'inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full border',
                isPublic
                  ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                  : 'bg-violet-500/15 border-violet-400/40 text-violet-200',
              ].join(' ')}
            >
              {isPublic ? '🌐 Salon public · partie rapide' : '🔒 Salon privé'}
            </span>
          </div>

          <button
            type="button"
            onClick={copyCode}
            className="w-full group rounded-2xl bg-black/30 border border-white/10 p-5 mb-6 transition hover:border-cyan-400/40"
          >
            <span className="block text-xs uppercase tracking-wider text-white/45">
              Code du salon · cliquez pour copier
            </span>
            <span className="block mt-1 text-5xl font-display font-bold tracking-[0.35em] bg-gradient-to-br from-violet-200 to-cyan-200 bg-clip-text text-transparent">
              {room.code}
            </span>
            <span className="block mt-1 text-xs text-cyan-300/80 h-4">
              {copied ? 'Copié !' : ''}
            </span>
          </button>

          {showCountdown && (
            <div className="mb-6 flex items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-violet-500/20 to-cyan-500/20 border border-cyan-400/40 px-4 py-4 animate-pop-in">
              <span className="grid place-items-center w-11 h-11 rounded-full bg-black/40 border border-cyan-400/50 text-xl font-display font-bold text-cyan-200">
                {countdown}
              </span>
              <span className="text-sm text-white/80">
                Démarrage automatique dans <strong className="text-cyan-200">{countdown}s</strong>
              </span>
            </div>
          )}

          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold">Joueurs</h2>
            <span className="text-sm text-white/50">
              {count} / {room.maxPlayers}
            </span>
          </div>

          <ul className="grid gap-2.5">
            {room.playerOrder.map((id, i) => {
              const p = room.players[id];
              const isMe = id === playerId;
              const host = id === room.hostId;
              const isBot = p.isBot ?? id.startsWith('bot_');
              return (
                <li
                  key={id}
                  className={`flex items-center gap-3 rounded-2xl border bg-gradient-to-r p-3.5 animate-pop-in ${SEAT_ACCENTS[i % SEAT_ACCENTS.length]}`}
                >
                  <span className="grid place-items-center w-9 h-9 rounded-full bg-black/40 border border-white/15 font-display font-bold">
                    {p.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="font-semibold">
                    {p.name}
                    {isMe && <span className="text-white/45 font-normal"> (vous)</span>}
                  </span>
                  <span className="ml-auto flex items-center gap-2">
                    {isBot && (
                      <span className="text-[0.7rem] px-2 py-0.5 rounded-full bg-cyan-400/15 border border-cyan-400/40 text-cyan-200">
                        🤖 Robot
                      </span>
                    )}
                    {host && (
                      <span className="text-[0.7rem] px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200">
                        👑 Hôte
                      </span>
                    )}
                    {!isBot && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px] shadow-emerald-400" />
                    )}
                  </span>
                </li>
              );
            })}
            {Array.from({ length: room.maxPlayers - count }).map((_, i) => (
              <li
                key={`empty-${i}`}
                className="flex items-center gap-3 rounded-2xl border border-dashed border-white/10 p-3.5 text-white/30"
              >
                <span className="grid place-items-center w-9 h-9 rounded-full border border-dashed border-white/15">
                  +
                </span>
                En attente d'un joueur…
              </li>
            ))}
          </ul>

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

          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={leave}
              className="px-5 py-3 rounded-xl font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
            >
              {leaveLabel}
            </button>
            {isHost ? (
              <button
                type="button"
                onClick={onStart}
                disabled={!canStart}
                className="flex-1 py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:shadow-cyan-500/40 hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
              >
                {canStart ? 'Lancer la partie' : 'Min. 2 joueurs'}
              </button>
            ) : (
              <div className="flex-1 grid place-items-center py-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white/55">
                {showCountdown ? 'Démarrage imminent…' : "En attente de l'hôte…"}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
