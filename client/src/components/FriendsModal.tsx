import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { FriendSearchMode, FriendsOverview, PlayerSearchEntry } from '../types';
import { useI18n } from '../i18n';
import { FriendsPanel } from './FriendsPanel';
import { IconRefresh, IconUser } from './Icons';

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
  const { t } = useI18n();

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

  const friendsCount = overview?.friends.length ?? 0;
  const incomingCount = overview?.incoming.length ?? 0;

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
                {t.friends.title}
              </h2>
              <p className="text-xs text-[#8D98A8]">
                {friendsCount} {friendsCount > 1 ? t.friends.friendPlural : t.friends.friendSingular}
                {incomingCount > 0 ? ` · ${incomingCount} ${t.friends.requestsSuffix}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!connected}
              onClick={() => void onRefresh()}
              aria-label={t.friends.refreshAria}
              className="btn-secondary min-h-[34px] px-2.5 rounded-lg text-xs"
            >
              <IconRefresh className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary min-h-[34px] px-3 rounded-lg text-xs"
            >
              {t.common.close}
            </button>
          </div>
        </div>

        <FriendsPanel
          active={open}
          connected={connected}
          playerTag={playerTag}
          overview={overview}
          currentRoomCode={currentRoomCode}
          onRefresh={onRefresh}
          onSearchPlayers={onSearchPlayers}
          onSendRequest={onSendRequest}
          onRespondRequest={onRespondRequest}
          onInviteToRoom={onInviteToRoom}
          onSpectateRoom={onSpectateRoom}
          onInspectProfile={onInspectProfile}
          onClosePanel={onClose}
        />
      </div>
    </div>,
    document.body,
  );
}
