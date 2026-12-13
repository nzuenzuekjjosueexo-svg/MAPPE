import { FormEvent, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FriendSearchMode, FriendsOverview, PlayerSearchEntry } from '../types';
import { rankStyle } from '../utils/rank';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';
import { IconCheck, IconRefresh, IconTrash, IconUser } from './Icons';

interface FriendsModalProps {
  open: boolean;
  connected: boolean;
  playerTag?: string;
  overview: FriendsOverview | null;
  currentRoomCode: string | null;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSearchPlayers?: (query: string, mode?: FriendSearchMode) => Promise<PlayerSearchEntry[]>;
  onSendRequest: (target: string, mode?: FriendSearchMode) => Promise<{ ok: boolean; error?: string; code?: string }>;
  onRespondRequest: (targetUserId: string, action: 'accept' | 'decline' | 'remove') => Promise<boolean>;
  onInviteToRoom: (targetUserId: string) => Promise<{ ok: boolean; error?: string }>;
  onSpectateRoom?: (roomCode: string) => Promise<boolean>;
  onInspectProfile: (userId: string) => void;
}

export function FriendsModal({
  open,
  connected,
  playerTag,
  overview,
  currentRoomCode,
  onClose,
  onRefresh,
  onSearchPlayers,
  onSendRequest,
  onRespondRequest,
  onInviteToRoom,
  onSpectateRoom,
  onInspectProfile,
}: FriendsModalProps) {
  const [searchMode, setSearchMode] = useState<'name' | 'tag'>('name');
  const [targetInput, setTargetInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<PlayerSearchEntry[]>([]);
  const [idCopied, setIdCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setSearchResults([]);
    if (connected) void onRefresh();
  }, [open, connected, onRefresh]);

  useEffect(() => {
    if (!open || !connected || !onSearchPlayers) return;
    const q = targetInput.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      const rows = await onSearchPlayers(q, searchMode);
      if (!cancelled) {
        setSearchResults(rows);
        setSearching(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, connected, targetInput, searchMode, onSearchPlayers]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const friends = overview?.friends ?? [];
  const incoming = overview?.incoming ?? [];
  const outgoing = overview?.outgoing ?? [];

  const switchSearchMode = (next: 'name' | 'tag') => {
    if (next === searchMode) return;
    setSearchMode(next);
    setTargetInput('');
    setSearchResults([]);
    setFeedback(null);
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const q = targetInput.trim();
    if (!q || busy) return;
    setBusy(true);
    setFeedback(null);
    const res = await onSendRequest(q, searchMode);
    if (res.ok) {
      setBusy(false);
      setTargetInput('');
      setSearchResults([]);
      setFeedback({ text: 'Demande d’ami envoyée.', tone: 'ok' });
      return;
    }
    if (res.code === 'AMBIGUOUS_PLAYER' && onSearchPlayers) {
      const rows = await onSearchPlayers(q, searchMode);
      setSearchResults(rows);
    }
    setBusy(false);
    setFeedback({ text: res.error ?? 'Impossible d’ajouter ce joueur.', tone: 'err' });
  };

  const handleAddByUserId = async (entry: PlayerSearchEntry) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    const res = await onSendRequest(
      entry.playerTag || entry.userId,
      entry.playerTag ? 'tag' : 'auto',
    );
    setBusy(false);
    if (res.ok) {
      setFeedback({
        text: `Demande envoyée à ${entry.displayName} ${entry.playerTag}.`,
        tone: 'ok',
      });
      setSearchResults((prev) =>
        prev.map((row) =>
          row.userId === entry.userId ? { ...row, friendStatus: 'pending_out' } : row,
        ),
      );
    } else {
      setFeedback({ text: res.error ?? 'Impossible d’ajouter ce joueur.', tone: 'err' });
    }
  };

  const handleInvite = async (userId: string, name: string) => {
    setBusy(true);
    const res = await onInviteToRoom(userId);
    setBusy(false);
    if (res.ok) {
      setFeedback({ text: `Invitation envoyée à ${name}.`, tone: 'ok' });
    } else {
      setFeedback({ text: res.error ?? 'Invitation impossible.', tone: 'err' });
    }
  };

  const copyMyId = () => {
    if (!playerTag) return;
    void navigator.clipboard?.writeText(playerTag).then(() => {
      setIdCopied(true);
      window.setTimeout(() => setIdCopied(false), 1600);
    }).catch(() => {});
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="friends-modal-title"
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#151822] border border-white/12 p-5 sm:p-6 shadow-2xl space-y-4 animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#1E212C] border border-white/10 grid place-items-center text-[#00D4FF] shrink-0">
              <IconUser className="w-4 h-4" />
            </span>
            <div>
              <h2 id="friends-modal-title" className="text-base font-display font-bold text-slate-50">
                Amis
              </h2>
              <p className="text-xs text-[#8D98A8]">
                {friends.length} ami{friends.length > 1 ? 's' : ''}
                {incoming.length > 0 ? ` · ${incoming.length} demande(s)` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!connected}
              onClick={() => void onRefresh()}
              aria-label="Actualiser la liste d’amis"
              className="btn-secondary min-h-[34px] px-2.5 rounded-lg text-xs"
            >
              <IconRefresh className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary min-h-[34px] px-3 rounded-lg text-xs"
            >
              Fermer
            </button>
          </div>
        </div>

        {playerTag && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#11131B] border border-white/10 flex items-center justify-between gap-2">
            <div className="text-xs text-[#8D98A8]">
              Votre ID joueur :{' '}
              <span className="font-mono font-bold text-slate-100">{playerTag}</span>
            </div>
            <button
              type="button"
              onClick={copyMyId}
              className="btn-secondary min-h-[30px] px-2.5 rounded-lg text-[0.7rem] text-[#00D4FF] shrink-0"
            >
              {idCopied ? 'ID copié !' : 'Copier l’ID'}
            </button>
          </div>
        )}

        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-1 seg-track" role="tablist" aria-label="Mode de recherche d'ami">
            <button
              type="button"
              role="tab"
              aria-selected={searchMode === 'name'}
              data-active={searchMode === 'name'}
              onClick={() => switchSearchMode('name')}
              className="seg-btn min-h-[36px] py-1.5 px-3 text-xs"
            >
              Par pseudo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchMode === 'tag'}
              data-active={searchMode === 'tag'}
              onClick={() => switchSearchMode('tag')}
              className="seg-btn min-h-[36px] py-1.5 px-3 text-xs"
            >
              Par identifiant (#ID)
            </button>
          </div>

          <form onSubmit={handleAdd} className="flex gap-2">
            <input
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              placeholder={
                searchMode === 'name'
                  ? 'Pseudo du joueur (ex. Syntax Blade)'
                  : 'Identifiant seul (ex. #K7M4P9 ou K7M4P9)'
              }
              maxLength={searchMode === 'tag' ? 12 : 28}
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#11131B] border border-white/10 text-sm text-slate-50 placeholder:text-slate-500 outline-none focus:border-[#00D4FF]"
            />
            <button
              type="submit"
              disabled={!connected || !targetInput.trim() || busy}
              className="btn-primary min-h-[42px] px-4 rounded-xl text-xs shrink-0"
            >
              Ajouter
            </button>
          </form>
          <p className="text-[0.68rem] text-[#8D98A8]">
            {searchMode === 'name'
              ? 'Recherchez directement par pseudo sans connaître son identifiant.'
              : 'Saisissez uniquement l’identifiant (avec ou sans #), utile si le pseudo est difficile à écrire.'}
          </p>
        </div>

        {feedback && (
          <div
            role="status"
            className={[
              'px-3.5 py-2 rounded-xl text-xs border',
              feedback.tone === 'ok'
                ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200'
                : 'bg-rose-500/12 border-rose-500/35 text-rose-200',
            ].join(' ')}
          >
            {feedback.text}
          </div>
        )}

        {targetInput.trim().length >= 2 && (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#00D4FF] mb-2">
              {searching
                ? 'Recherche en cours…'
                : searchResults.length > 0
                  ? `Joueurs trouvés (${searchResults.length})`
                  : 'Aucun joueur trouvé'}
            </h3>
            {searchResults.length > 0 && (
              <ul className="flex flex-col gap-1.5">
                {searchResults.map((entry) => {
                  const badge = rankStyle(entry.rank);
                  return (
                    <li
                      key={entry.userId}
                      className="studio-subcard p-2.5 flex items-center justify-between gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onInspectProfile(entry.userId)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      >
                        <PlayerAvatar
                          size="sm"
                          name={entry.displayName}
                          avatarUrl={entry.avatarUrl}
                          avatarFrame={entry.avatarFrame}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <StyledPlayerName
                              name={entry.displayName}
                              nameStyle={entry.nameStyle}
                              nameClassName="text-sm font-semibold text-slate-100 truncate"
                            />
                            <span className="font-mono text-[0.68rem] text-[#00D4FF] shrink-0">
                              {entry.playerTag}
                            </span>
                          </div>
                          <p className="text-[0.68rem] text-[#8D98A8] truncate">
                            <span className={badge.textClass}>{badge.label}</span>
                            <span> · {entry.trophies} tr.</span>
                          </p>
                        </div>
                      </button>
                      <div className="shrink-0">
                        {entry.friendStatus === 'accepted' ? (
                          <span className="text-[0.7rem] text-emerald-300 font-semibold px-2">
                            Déjà ami
                          </span>
                        ) : entry.friendStatus === 'pending_out' ? (
                          <span className="text-[0.7rem] text-[#8D98A8] px-2">En attente</span>
                        ) : entry.friendStatus === 'pending_in' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onRespondRequest(entry.userId, 'accept')}
                            className="btn-primary min-h-[32px] px-2.5 rounded-lg text-xs"
                          >
                            Accepter
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAddByUserId(entry)}
                            className="btn-primary min-h-[32px] px-3 rounded-lg text-xs"
                          >
                            Ajouter
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {incoming.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300 mb-2">
              Demandes reçues ({incoming.length})
            </h3>
            <ul className="flex flex-col gap-2">
              {incoming.map((req) => (
                <li
                  key={req.userId}
                  className="studio-subcard p-3 flex items-center justify-between gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => onInspectProfile(req.userId)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                  >
                    <PlayerAvatar
                      size="sm"
                      name={req.displayName}
                      avatarUrl={req.avatarUrl}
                      avatarFrame={req.avatarFrame}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <StyledPlayerName
                          name={req.displayName}
                          nameStyle={req.nameStyle}
                          nameClassName="text-sm font-semibold text-slate-100 truncate"
                        />
                        {req.playerTag && (
                          <span className="font-mono text-[0.68rem] text-[#8D98A8] shrink-0">
                            {req.playerTag}
                          </span>
                        )}
                      </div>
                      <p className="text-[0.68rem] text-[#8D98A8]">{req.trophies} trophées</p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRespondRequest(req.userId, 'accept')}
                      className="btn-primary min-h-[34px] px-3 rounded-lg text-xs"
                    >
                      <IconCheck className="w-3.5 h-3.5" />
                      <span>Accepter</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRespondRequest(req.userId, 'decline')}
                      className="btn-secondary min-h-[34px] px-2.5 rounded-lg text-xs"
                    >
                      Refuser
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8D98A8] mb-2">
            Vos amis
          </h3>
          {friends.length === 0 ? (
            <p className="text-xs text-[#8D98A8] py-4 text-center studio-subcard">
              Aucun ami pour l’instant. Ajoutez un joueur par son pseudo, son #ID ou depuis un match.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {friends.map((f) => {
                const badge = rankStyle(f.rank);
                const identityBody = (
                  <>
                    <PlayerAvatar
                      size="sm"
                      name={f.displayName}
                      avatarUrl={f.avatarUrl}
                      avatarFrame={f.avatarFrame}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            f.online ? 'bg-emerald-400' : 'bg-slate-600'
                          }`}
                          aria-label={f.online ? 'En ligne' : 'Hors ligne'}
                        />
                        <StyledPlayerName
                          name={f.displayName}
                          nameStyle={f.nameStyle}
                          nameClassName="text-sm font-semibold text-slate-100 truncate"
                        />
                        {f.playerTag && (
                          <span className="font-mono text-[0.68rem] text-[#8D98A8] shrink-0">
                            {f.playerTag}
                          </span>
                        )}
                      </div>
                      <p className="text-[0.68rem] text-[#8D98A8] truncate">
                        {f.pendingCloud ? (
                          <span>Hors ligne · Synchronisation en attente</span>
                        ) : (
                          <>
                            <span className={badge.textClass}>{badge.label}</span>
                            <span> · {f.trophies} tr.</span>
                            {f.roomCode && <span> · En partie ({f.roomCode})</span>}
                          </>
                        )}
                      </p>
                    </div>
                  </>
                );
                return (
                  <li
                    key={f.userId}
                    className="studio-subcard p-3 flex items-center justify-between gap-2.5"
                  >
                    {f.pendingCloud ? (
                      <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
                        {identityBody}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onInspectProfile(f.userId)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      >
                        {identityBody}
                      </button>
                    )}

                    <div className="flex items-center gap-1.5 shrink-0">
                      {currentRoomCode && f.online && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleInvite(f.userId, f.displayName)}
                          className="btn-primary min-h-[34px] px-3 rounded-lg text-xs"
                        >
                          Inviter
                        </button>
                      )}
                      {!currentRoomCode && f.roomCode && onSpectateRoom && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            const ok = await onSpectateRoom(f.roomCode!);
                            if (ok) onClose();
                          }}
                          className="btn-secondary min-h-[34px] px-3 rounded-lg text-xs text-[#00D4FF]"
                        >
                          Observer
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Retirer ${f.displayName}`}
                        onClick={() => void onRespondRequest(f.userId, 'remove')}
                        className="btn-secondary min-h-[34px] px-2 rounded-lg text-xs text-rose-300"
                      >
                        <IconTrash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {outgoing.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8D98A8] mb-2">
              En attente ({outgoing.length})
            </h3>
            <ul className="flex flex-col gap-1.5">
              {outgoing.map((o) => (
                <li
                  key={o.userId}
                  className="px-3 py-2 rounded-xl bg-[#11131B] border border-white/8 flex items-center justify-between gap-2 text-xs text-[#8D98A8]"
                >
                  <span className="truncate text-slate-200">
                    {o.displayName}
                    {o.playerTag && (
                      <span className="ml-1.5 font-mono text-[0.68rem] text-[#8D98A8]">
                        {o.playerTag}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRespondRequest(o.userId, 'decline')}
                    className="text-rose-300 hover:underline shrink-0"
                  >
                    Annuler
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
