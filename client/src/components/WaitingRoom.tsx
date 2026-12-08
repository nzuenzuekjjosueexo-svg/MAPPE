import { useState } from 'react';
import type { RoomView } from '../types';
import { IconBot, IconCrown, IconGlobe, IconLock, IconShare } from './Icons';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';

interface WaitingRoomProps {
  room: RoomView;
  playerId: string;
  error: string | null;
  joinedViaQuickMatch: boolean;
  autoStartSecondsLeft: number | null;
  onStart: () => void;
  onAddBot?: () => Promise<boolean>;
  onLeave: () => void;
  onCancelQuickMatch: () => void;
  onClearError: () => void;
}

export function WaitingRoom({
  room,
  playerId,
  error,
  joinedViaQuickMatch,
  autoStartSecondsLeft,
  onStart,
  onAddBot,
  onLeave,
  onCancelQuickMatch,
  onClearError,
}: WaitingRoomProps) {
  const [copied, setCopied] = useState<'none' | 'code' | 'link'>('none');
  const [addingBot, setAddingBot] = useState(false);
  const isHost = room.hostId === playerId;
  const isPublic = room.visibility === 'public';
  const count = room.playerOrder.length;
  const canStart = isHost && count >= 2;
  const canAddBot = isHost && !room.tournamentId && count < room.maxPlayers && Boolean(onAddBot);
  const countdown = room.autoStart?.secondsLeft ?? autoStartSecondsLeft;
  const showCountdown = countdown != null && count >= 2;
  const leave = joinedViaQuickMatch ? onCancelQuickMatch : onLeave;
  const leaveLabel = joinedViaQuickMatch ? 'Annuler' : 'Quitter';

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied('code');
      setTimeout(() => setCopied('none'), 1600);
    } catch {
      /* clipboard blocked */
    }
  };

  const shareLink = async () => {
    const url = `${window.location.origin}/?join=${encodeURIComponent(room.code)}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({
          title: 'La Mappe — Invitation',
          text: `Rejoins ma table de La Mappe (code ${room.code}) :`,
          url,
        });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied('link');
      setTimeout(() => setCopied('none'), 1800);
    } catch {
      /* cancelled */
    }
  };

  const handleAddBot = async () => {
    if (!onAddBot || addingBot) return;
    setAddingBot(true);
    await onAddBot();
    setAddingBot(false);
  };

  return (
    <div className="app-shell flex items-center justify-center">
      <div className="w-full max-w-2xl mx-auto px-1 sm:px-4 py-3 sm:py-6 animate-fade-in min-w-0">
        <header className="flex items-center justify-between gap-3 mb-5">
          <div>
            <p className="text-xs text-[#8D98A8] flex items-center gap-1.5">
              {isPublic ? (
                <IconGlobe className="w-3.5 h-3.5 text-[#00D4FF]" />
              ) : (
                <IconLock className="w-3.5 h-3.5 text-[#8D98A8]" />
              )}
              <span>{isPublic ? 'Salon public · partie rapide' : 'Salon privé'}</span>
            </p>
            <h1 className="text-xl sm:text-2xl font-display font-extrabold text-slate-50 mt-0.5">
              Salle d’attente
            </h1>
          </div>
          <span className="font-mono text-xs text-[#8D98A8]">
            {count}/{room.maxPlayers} joueurs
          </span>
        </header>

        <div className="studio-card p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2 items-stretch mb-5">
            <button
              type="button"
              onClick={copyCode}
              className="studio-subcard p-4 text-left transition hover:border-[#00D4FF]/50"
            >
              <span className="block text-[0.7rem] uppercase tracking-wider text-[#8D98A8]">
                Code du salon · toucher pour copier
              </span>
              <span className="block mt-1 text-3xl sm:text-4xl font-mono font-bold tracking-[0.22em] text-[#00D4FF]">
                {room.code}
              </span>
              <span className="block mt-1 text-xs text-emerald-400 h-4">
                {copied === 'code' ? 'Code copié' : ''}
              </span>
            </button>

            <div className="flex flex-col justify-between gap-2.5">
              {!room.tournamentId && (
                <button
                  type="button"
                  onClick={shareLink}
                  className="btn-secondary flex-1 min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm text-[#00D4FF]"
                >
                  <IconShare className="w-4 h-4" />
                  <span>{copied === 'link' ? 'Lien copié' : 'Partager le lien d’invitation'}</span>
                </button>
              )}

              {showCountdown ? (
                <div className="studio-subcard px-4 py-3 flex items-center justify-between gap-3 border-[#00D4FF]/40">
                  <span className="text-xs text-slate-200">Démarrage automatique</span>
                  <span className="font-mono text-lg font-bold text-[#00D4FF] tabular-nums">
                    {countdown}s
                  </span>
                </div>
              ) : (
                <div className="studio-subcard px-4 py-3 text-xs text-[#8D98A8] flex items-center">
                  {isHost
                    ? canStart
                      ? 'Vous pouvez lancer la partie.'
                      : 'Minimum 2 joueurs pour démarrer.'
                    : 'En attente du lancement par l’hôte.'}
                </div>
              )}
            </div>
          </div>

          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8D98A8] mb-2.5">
            Joueurs autour de la table
          </h2>

          <ul className="grid gap-2 sm:grid-cols-2">
            {room.playerOrder.map((id) => {
              const p = room.players[id];
              const isMe = id === playerId;
              const host = id === room.hostId;
              const isBot = p.isBot ?? id.startsWith('bot_');
              return (
                <li
                  key={id}
                  className="studio-subcard flex items-center gap-3 p-3 animate-pop-in min-w-0"
                >
                  <PlayerAvatar
                    size="sm"
                    name={p.name}
                    avatarUrl={p.avatarUrl}
                    avatarFrame={p.avatarFrame}
                    isBot={isBot}
                  />
                  <div className="min-w-0 flex-1">
                    <StyledPlayerName
                      name={p.name}
                      nameStyle={p.nameStyle}
                      playerTitle={p.playerTitle}
                      isBot={isBot}
                      showTitle
                      suffix={
                        isMe ? (
                          <span className="text-[#8D98A8] font-normal shrink-0">(vous)</span>
                        ) : undefined
                      }
                      nameClassName="text-sm font-semibold text-slate-100"
                    />
                    {(host || isBot) && (
                      <div className="text-[0.68rem] text-[#8D98A8] flex items-center gap-2 mt-0.5">
                        {host && (
                          <span className="inline-flex items-center gap-1 text-amber-300">
                            <IconCrown className="w-3 h-3" /> Hôte
                          </span>
                        )}
                        {isBot && (
                          <span className="inline-flex items-center gap-1 text-[#00D4FF]">
                            <IconBot className="w-3 h-3" /> Robot
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}

            {Array.from({ length: room.maxPlayers - count }).map((_, i) => (
              <li
                key={`empty-${i}`}
                className="flex items-center gap-3 rounded-xl border border-dashed border-white/10 p-3 text-xs text-[#8D98A8]"
              >
                <span className="grid place-items-center w-9 h-9 rounded-lg border border-dashed border-white/10 shrink-0">
                  +
                </span>
                <span>Place libre</span>
              </li>
            ))}
          </ul>

          {canAddBot && (
            <div className="mt-4">
              <button
                type="button"
                onClick={handleAddBot}
                disabled={addingBot}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-sm font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-400/30 transition hover:bg-emerald-500/18 disabled:opacity-45 flex items-center justify-center gap-2"
              >
                <IconBot className="w-4 h-4" />
                <span>{addingBot ? 'Ajout du robot…' : 'Ajouter un robot'}</span>
              </button>
              <p className="mt-1.5 text-center text-[0.7rem] text-[#8D98A8]">
                Ajouter un robot passe la table en entraînement (sans trophées ni ELO).
              </p>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm bg-rose-500/12 border border-rose-500/35 text-rose-200 animate-pop-in"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={onClearError}
                className="shrink-0 underline text-xs hover:text-white"
              >
                Fermer
              </button>
            </div>
          )}

          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={leave}
              className="btn-secondary min-h-[48px] px-5 py-3 rounded-xl text-sm"
            >
              {leaveLabel}
            </button>
            {isHost ? (
              <button
                type="button"
                onClick={onStart}
                disabled={!canStart}
                className="btn-primary flex-1 min-h-[48px] py-3 rounded-xl text-sm"
              >
                {canStart ? 'Lancer la partie' : 'Minimum 2 joueurs'}
              </button>
            ) : (
              <div className="flex-1 min-h-[48px] grid place-items-center py-3 px-3 rounded-xl bg-[#11131B] border border-white/8 text-sm text-[#8D98A8] text-center">
                {showCountdown ? 'Démarrage imminent…' : 'En attente de l’hôte…'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
