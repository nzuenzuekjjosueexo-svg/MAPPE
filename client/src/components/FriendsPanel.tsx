import { FormEvent, useEffect, useState } from 'react';
import type { FriendSearchMode, FriendsOverview, PlayerSearchEntry } from '../types';
import { translateRankLabel, useI18n } from '../i18n';
import { rankStyle } from '../utils/rank';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';
import { IconCheck, IconRefresh, IconTrash } from './Icons';

export interface FriendsPanelProps {
  active?: boolean;
  connected: boolean;
  playerTag?: string;
  overview: FriendsOverview | null;
  currentRoomCode: string | null;
  onRefresh: () => Promise<void>;
  onSearchPlayers?: (query: string, mode?: FriendSearchMode) => Promise<PlayerSearchEntry[]>;
  onSendRequest: (target: string, mode?: FriendSearchMode) => Promise<{ ok: boolean; error?: string; code?: string }>;
  onRespondRequest: (targetUserId: string, action: 'accept' | 'decline' | 'remove') => Promise<boolean>;
  onInviteToRoom: (targetUserId: string) => Promise<{ ok: boolean; error?: string }>;
  onSpectateRoom?: (roomCode: string) => Promise<boolean>;
  onInspectProfile: (userId: string) => void;
  onClosePanel?: () => void;
  showInlineRefresh?: boolean;
}

export function FriendsPanel({
  active = true,
  connected,
  playerTag,
  overview,
  currentRoomCode,
  onRefresh,
  onSearchPlayers,
  onSendRequest,
  onRespondRequest,
  onInviteToRoom,
  onSpectateRoom,
  onInspectProfile,
  onClosePanel,
  showInlineRefresh = false,
}: FriendsPanelProps) {
  const { t, locale } = useI18n();
  const [searchMode, setSearchMode] = useState<'name' | 'tag'>('name');
  const [targetInput, setTargetInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<PlayerSearchEntry[]>([]);
  const [idCopied, setIdCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  useEffect(() => {
    if (!active) return;
    setFeedback(null);
    setSearchResults([]);
    if (connected) void onRefresh();
  }, [active, connected, onRefresh]);

  useEffect(() => {
    if (!active || !connected || !onSearchPlayers) return;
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
  }, [active, connected, targetInput, searchMode, onSearchPlayers]);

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
      setFeedback({ text: t.friends.requestSent, tone: 'ok' });
      return;
    }
    if (res.code === 'AMBIGUOUS_PLAYER' && onSearchPlayers) {
      const rows = await onSearchPlayers(q, searchMode);
      setSearchResults(rows);
    }
    setBusy(false);
    setFeedback({ text: res.error ?? t.friends.addError, tone: 'err' });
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
        text: `${t.friends.requestSentTo} ${entry.displayName} ${entry.playerTag}.`,
        tone: 'ok',
      });
      setSearchResults((prev) =>
        prev.map((row) =>
          row.userId === entry.userId ? { ...row, friendStatus: 'pending_out' } : row,
        ),
      );
    } else {
      setFeedback({ text: res.error ?? t.friends.addError, tone: 'err' });
    }
  };

  const handleInvite = async (userId: string, name: string) => {
    setBusy(true);
    const res = await onInviteToRoom(userId);
    setBusy(false);
    if (res.ok) {
      setFeedback({ text: `${t.friends.inviteSentTo} ${name}.`, tone: 'ok' });
    } else {
      setFeedback({ text: res.error ?? t.friends.inviteError, tone: 'err' });
    }
  };

  const copyMyId = () => {
    if (!playerTag) return;
    void navigator.clipboard?.writeText(playerTag).then(() => {
      setIdCopied(true);
      window.setTimeout(() => setIdCopied(false), 1600);
    }).catch(() => {});
  };

  return (
    <div className="space-y-4">
      {showInlineRefresh && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-[#8D98A8]">
            {friends.length} {friends.length > 1 ? t.friends.friendPlural : t.friends.friendSingular}
            {incoming.length > 0 ? ` · ${incoming.length} ${t.friends.requestsSuffix}` : ''}
          </p>
          <button
            type="button"
            disabled={!connected}
            onClick={() => void onRefresh()}
            className="btn-secondary min-h-[34px] px-2.5 rounded-lg text-xs"
          >
            <IconRefresh className="w-3.5 h-3.5" />
            <span>{t.common.refresh}</span>
          </button>
        </div>
      )}

      {playerTag && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[#11131B] border border-white/10 flex items-center justify-between gap-2">
          <div className="text-xs text-[#8D98A8]">
            {t.friends.yourIdLabel}{' '}
            <span className="font-mono font-bold text-slate-100">{playerTag}</span>
          </div>
          <button
            type="button"
            onClick={copyMyId}
            className="btn-secondary min-h-[30px] px-2.5 rounded-lg text-[0.7rem] text-[#00D4FF] shrink-0"
          >
            {idCopied ? t.profile.idCopied : t.profile.copyIdBtn}
          </button>
        </div>
      )}

      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-1 seg-track" role="tablist" aria-label={t.friends.searchModeAria}>
          <button
            type="button"
            role="tab"
            aria-selected={searchMode === 'name'}
            data-active={searchMode === 'name'}
            onClick={() => switchSearchMode('name')}
            className="seg-btn min-h-[36px] py-1.5 px-3 text-xs"
          >
            {t.friends.byNameTab}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={searchMode === 'tag'}
            data-active={searchMode === 'tag'}
            onClick={() => switchSearchMode('tag')}
            className="seg-btn min-h-[36px] py-1.5 px-3 text-xs"
          >
            {t.friends.byTagTab}
          </button>
        </div>

        <form onSubmit={handleAdd} className="flex gap-2">
          <input
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            placeholder={
              searchMode === 'name'
                ? t.friends.namePlaceholder
                : t.friends.tagPlaceholder
            }
            maxLength={searchMode === 'tag' ? 12 : 28}
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#11131B] border border-white/10 text-sm text-slate-50 placeholder:text-slate-500 outline-none focus:border-[#00D4FF]"
          />
          <button
            type="submit"
            disabled={!connected || !targetInput.trim() || busy}
            className="btn-primary min-h-[42px] px-4 rounded-xl text-xs shrink-0"
          >
            {t.friends.addBtn}
          </button>
        </form>
        <p className="text-[0.68rem] text-[#8D98A8]">
          {searchMode === 'name'
            ? t.friends.nameSearchHint
            : t.friends.tagSearchHint}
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
              ? t.friends.searching
              : searchResults.length > 0
                ? `${t.friends.foundPlayers} (${searchResults.length})`
                : t.friends.noPlayerFound}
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
                          <span className={badge.textClass}>{translateRankLabel(badge.label, locale)}</span>
                          <span> · {entry.trophies} {t.friends.trophiesWord}</span>
                        </p>
                      </div>
                    </button>
                    <div className="shrink-0">
                      {entry.friendStatus === 'accepted' ? (
                        <span className="text-[0.7rem] text-emerald-300 font-semibold px-2">
                          {t.friends.alreadyFriend}
                        </span>
                      ) : entry.friendStatus === 'pending_out' ? (
                        <span className="text-[0.7rem] text-[#8D98A8] px-2">{t.friends.pending}</span>
                      ) : entry.friendStatus === 'pending_in' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onRespondRequest(entry.userId, 'accept')}
                          className="btn-primary min-h-[32px] px-2.5 rounded-lg text-xs"
                        >
                          {t.friends.accept}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAddByUserId(entry)}
                          className="btn-primary min-h-[32px] px-3 rounded-lg text-xs"
                        >
                          {t.friends.addBtn}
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
            {t.friends.incomingTitle} ({incoming.length})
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
                    <p className="text-[0.68rem] text-[#8D98A8]">
                      {req.trophies} {t.friends.trophiesWord}
                    </p>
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
                    <span>{t.friends.accept}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRespondRequest(req.userId, 'decline')}
                    className="btn-secondary min-h-[34px] px-2.5 rounded-lg text-xs"
                  >
                    {t.friends.decline}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8D98A8] mb-2">
          {t.friends.yourFriendsTitle}
        </h3>
        {friends.length === 0 ? (
          <p className="text-xs text-[#8D98A8] py-4 text-center studio-subcard px-3">
            {t.friends.noFriendsHint}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {friends.map((f) => {
              const badge = rankStyle(f.rank);
              const presence =
                f.presenceStatus ??
                (f.online
                  ? f.roomCode
                    ? 'in_game'
                    : 'online'
                  : 'offline');
              const dotColor =
                presence === 'in_game'
                  ? 'bg-amber-400'
                  : presence === 'in_lobby'
                    ? 'bg-[#00D4FF]'
                    : presence === 'online'
                      ? 'bg-emerald-400'
                      : 'bg-slate-600';
              const presenceLabel =
                presence === 'in_game'
                  ? f.roomCode
                    ? `${t.friends.inGame} · ${f.roomCode}`
                    : t.friends.inGame
                  : presence === 'in_lobby'
                    ? f.roomCode
                      ? `${t.friends.inLobby} · ${f.roomCode}`
                      : t.friends.inLobby
                    : presence === 'online'
                      ? t.friends.online
                      : t.friends.offline;
              const canInvite = Boolean(
                currentRoomCode && f.online && f.roomCode !== currentRoomCode,
              );
              const canSpectate = Boolean(!currentRoomCode && f.roomCode && onSpectateRoom);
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
                        className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`}
                        aria-label={presenceLabel}
                        title={presenceLabel}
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
                        <span>{t.friends.offlinePendingSync}</span>
                      ) : (
                        <>
                          <span className={badge.textClass}>{translateRankLabel(badge.label, locale)}</span>
                          <span> · {f.trophies} {t.friends.trophiesWord}</span>
                          <span
                            className={
                              presence === 'in_game'
                                ? 'text-amber-300'
                                : presence === 'in_lobby'
                                  ? 'text-[#00D4FF]'
                                  : presence === 'online'
                                    ? 'text-emerald-300'
                                    : 'text-[#8D98A8]'
                            }
                          >
                            {' '}
                            · {presenceLabel}
                          </span>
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
                    {canInvite && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleInvite(f.userId, f.displayName)}
                        className="btn-primary min-h-[34px] px-3 rounded-lg text-xs"
                      >
                        {t.friends.inviteBtn}
                      </button>
                    )}
                    {canSpectate && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const ok = await onSpectateRoom!(f.roomCode!);
                          if (ok) onClosePanel?.();
                        }}
                        className="btn-secondary min-h-[34px] px-3 rounded-lg text-xs text-[#00D4FF]"
                      >
                        {t.friends.spectateBtn}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`${t.friends.removeAria} ${f.displayName}`}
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
            {t.friends.outgoingTitle} ({outgoing.length})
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
                  {t.common.cancel}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
