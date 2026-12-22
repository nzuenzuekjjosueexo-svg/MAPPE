import { useState } from 'react';
import {
  BOT_DIFFICULTIES,
  LOBBY_CHAT_PRESETS,
  type BotDifficulty,
  type LobbyChatBroadcast,
  type LobbyChatPresetId,
  type RoomView,
  type TurnDurationSec,
} from '../types';
import { useI18n } from '../i18n';
import { IconBot, IconCrown, IconGlobe, IconLock, IconShare, IconUser } from './Icons';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';
import { isNativePlatform } from '../utils/native';

interface WaitingRoomProps {
  room: RoomView;
  playerId: string;
  error: string | null;
  joinedViaQuickMatch: boolean;
  autoStartSecondsLeft: number | null;
  onStart: () => void;
  onAddBot?: (difficulty?: BotDifficulty) => Promise<boolean>;
  onSetSeriesTarget?: (target: 1 | 2) => Promise<boolean>;
  onSetRoomVariants?: (variants: {
    turnDurationSec?: TurnDurationSec;
    allowQuickWins?: boolean;
  }) => Promise<boolean>;
  onKickPlayer?: (userId: string) => Promise<boolean>;
  onOpenFriends?: () => void;
  lobbyChatMessages?: LobbyChatBroadcast[];
  onSendLobbyChat?: (presetId: LobbyChatPresetId) => Promise<boolean>;
  onInspectPlayer?: (userId: string) => void;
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
  onSetSeriesTarget,
  onSetRoomVariants,
  onKickPlayer,
  onOpenFriends,
  lobbyChatMessages = [],
  onSendLobbyChat,
  onInspectPlayer,
  onLeave,
  onCancelQuickMatch,
  onClearError,
}: WaitingRoomProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<'none' | 'code' | 'link'>('none');
  const [addingBot, setAddingBot] = useState(false);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>(room.botDifficulty ?? 'normal');
  const [chatBusy, setChatBusy] = useState(false);
  const isHost = room.hostId === playerId;
  const isSpectator = Boolean(room.isSpectator);
  const isPublic = room.visibility === 'public';
  const activeTurnDuration: TurnDurationSec = room.turnDurationSec ?? 40;
  const activeQuickWins = room.allowQuickWins !== false;
  const count = room.playerOrder.length;
  const canStart = isHost && count >= 2;
  const canAddBot =
    isHost && !isSpectator && !room.tournamentId && count < room.maxPlayers && Boolean(onAddBot);
  const countdown = room.autoStart?.secondsLeft ?? autoStartSecondsLeft;
  const showCountdown = countdown != null && count >= 2;
  const leave = joinedViaQuickMatch ? onCancelQuickMatch : onLeave;
  const leaveLabel = joinedViaQuickMatch ? t.common.cancel : t.game.leave;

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
    const shareOrigin = isNativePlatform()
      ? 'https://mappe-s1tu.onrender.com'
      : window.location.origin;
    const url = `${shareOrigin}/?join=${encodeURIComponent(room.code)}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({
          title: t.waitingRoom.shareTitle,
          text: `${t.waitingRoom.shareTextPrefix} (${room.code}) :`,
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
    await onAddBot(botDifficulty);
    setAddingBot(false);
  };

  const handleSendChat = async (presetId: LobbyChatPresetId) => {
    if (!onSendLobbyChat || chatBusy) return;
    setChatBusy(true);
    await onSendLobbyChat(presetId);
    setChatBusy(false);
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
              <span>{isPublic ? t.waitingRoom.publicLabel : t.waitingRoom.privateLabel}</span>
              {room.seriesTarget === 2 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-400/30 text-[0.65rem] font-semibold">
                  {t.waitingRoom.bestOf3}
                </span>
              )}
            </p>
            <h1 className="text-xl sm:text-2xl font-display font-extrabold text-slate-50 mt-0.5">
              {t.waitingRoom.title}
            </h1>
          </div>
          <span className="font-mono text-xs text-[#8D98A8]">
            {count}/{room.maxPlayers} {t.waitingRoom.playersWord}
          </span>
        </header>

        {(isSpectator || (room.spectatorCount ?? 0) > 0) && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-[#00D4FF]/10 border border-[#00D4FF]/30 text-xs text-[#C8D1DD] flex items-center justify-between gap-2">
            <span>
              {isSpectator
                ? t.waitingRoom.spectatingNotice
                : t.waitingRoom.spectatorsConnected}
            </span>
            <span className="font-mono font-bold text-[#00D4FF]">
              {room.spectatorCount ?? 1}{' '}
              {(room.spectatorCount ?? 1) > 1
                ? t.waitingRoom.spectatorPlural
                : t.waitingRoom.spectatorSingular}
            </span>
          </div>
        )}

        <div className="studio-card p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2 items-stretch mb-5">
            <button
              type="button"
              onClick={copyCode}
              className="studio-subcard p-4 text-left transition hover:border-[#00D4FF]/50"
            >
              <span className="block text-[0.7rem] uppercase tracking-wider text-[#8D98A8]">
                {t.waitingRoom.codeHint}
              </span>
              <span className="block mt-1 text-3xl sm:text-4xl font-mono font-bold tracking-[0.22em] text-[#00D4FF]">
                {room.code}
              </span>
              <span className="block mt-1 text-xs text-emerald-400 h-4">
                {copied === 'code' ? t.waitingRoom.codeCopied : ''}
              </span>
            </button>

            <div className="flex flex-col justify-between gap-2">
              {!room.tournamentId && !isSpectator && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={shareLink}
                    className="btn-secondary flex-1 min-h-[42px] px-3 py-2 rounded-xl text-xs text-[#00D4FF]"
                  >
                    <IconShare className="w-4 h-4 shrink-0" />
                    <span>{copied === 'link' ? t.waitingRoom.linkCopied : t.waitingRoom.shareLinkBtn}</span>
                  </button>
                  {onOpenFriends && (
                    <button
                      type="button"
                      onClick={onOpenFriends}
                      className="btn-secondary min-h-[42px] px-3 py-2 rounded-xl text-xs text-slate-100 shrink-0"
                    >
                      <IconUser className="w-4 h-4 text-[#00D4FF]" />
                      <span>{t.waitingRoom.inviteFriendBtn}</span>
                    </button>
                  )}
                </div>
              )}

              {showCountdown ? (
                <div className="studio-subcard px-4 py-3 flex items-center justify-between gap-3 border-[#00D4FF]/40">
                  <span className="text-xs text-slate-200">{t.waitingRoom.autoStartLabel}</span>
                  <span className="font-mono text-lg font-bold text-[#00D4FF] tabular-nums">
                    {countdown}s
                  </span>
                </div>
              ) : (
                <div className="studio-subcard px-4 py-3 text-xs text-[#8D98A8] flex items-center">
                  {isSpectator
                    ? t.waitingRoom.waitingStart
                    : isHost
                      ? canStart
                        ? t.waitingRoom.canStartPrompt
                        : t.waitingRoom.min2PlayersPrompt
                      : t.waitingRoom.waitingHostPrompt}
                </div>
              )}
            </div>
          </div>

          {isHost && !isSpectator && !room.tournamentId && onSetSeriesTarget && (
            <div className="mb-4 studio-subcard p-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">{t.waitingRoom.tableFormatLabel}</span>
              <div className="grid grid-cols-2 gap-1 seg-track w-full sm:w-auto sm:min-w-[230px]">
                {([1, 2] as const).map((target) => (
                  <button
                    key={target}
                    type="button"
                    data-active={(room.seriesTarget ?? 1) === target}
                    onClick={() => void onSetSeriesTarget(target)}
                    className="seg-btn py-1.5 px-3 text-xs"
                  >
                    {target === 1 ? t.waitingRoom.singleRound : t.waitingRoom.bestOf3}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!isPublic && !room.tournamentId && (
            <div className="mb-4 studio-subcard p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">{t.waitingRoom.variantsLabel}</span>
                {(!isHost || isSpectator || !onSetRoomVariants) && (
                  <span className="text-[0.7rem] text-[#00D4FF] font-mono">
                    {activeTurnDuration === 15
                      ? t.waitingRoom.pace15
                      : activeTurnDuration === 60
                        ? t.waitingRoom.pace60
                        : t.waitingRoom.pace40}{' '}
                    · {activeQuickWins ? t.waitingRoom.fullRules : t.waitingRoom.pureTricks}
                  </span>
                )}
              </div>

              {isHost && !isSpectator && onSetRoomVariants ? (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <div className="text-[0.68rem] uppercase tracking-wider text-[#8D98A8] mb-1">
                      {t.waitingRoom.turnPaceLabel}
                    </div>
                    <div className="grid grid-cols-3 gap-1 seg-track">
                      {(
                        [
                          [15, t.waitingRoom.pace15],
                          [40, t.waitingRoom.pace40Short],
                          [60, t.waitingRoom.pace60Short],
                        ] as const
                      ).map(([sec, label]) => (
                        <button
                          key={sec}
                          type="button"
                          data-active={activeTurnDuration === sec}
                          onClick={() => void onSetRoomVariants({ turnDurationSec: sec })}
                          className="seg-btn py-1.5 px-2 text-[0.7rem]"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.68rem] uppercase tracking-wider text-[#8D98A8] mb-1">
                      {t.waitingRoom.winRuleLabel}
                    </div>
                    <div className="grid grid-cols-2 gap-1 seg-track">
                      <button
                        type="button"
                        data-active={activeQuickWins}
                        onClick={() => void onSetRoomVariants({ allowQuickWins: true })}
                        className="seg-btn py-1.5 px-2 text-[0.7rem]"
                      >
                        {t.waitingRoom.fullRules}
                      </button>
                      <button
                        type="button"
                        data-active={!activeQuickWins}
                        onClick={() => void onSetRoomVariants({ allowQuickWins: false })}
                        className="seg-btn py-1.5 px-2 text-[0.7rem]"
                      >
                        {t.waitingRoom.pureTricks}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {!activeQuickWins && (
                <p className="text-[0.68rem] text-[#8D98A8]">
                  {t.waitingRoom.pureTricksNotePrefix} <em>{t.waitingRoom.pureTricksNoteMid}</em>{' '}
                  {t.waitingRoom.pureTricksNoteAnd} <em>Triple 7</em> {t.waitingRoom.pureTricksNoteSuffix}
                </p>
              )}
            </div>
          )}

          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8D98A8] mb-2.5">
            {t.waitingRoom.playersAroundTable}
          </h2>

          <ul className="grid gap-2 sm:grid-cols-2">
            {room.playerOrder.map((id) => {
              const p = room.players[id];
              const isMe = id === playerId;
              const host = id === room.hostId;
              const isBot = p.isBot ?? id.startsWith('bot_');
              const canInspect = !isBot && !isMe && Boolean(onInspectPlayer);
              const canKick = isHost && !isMe && !room.tournamentId && Boolean(onKickPlayer);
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
                    {canInspect ? (
                      <button
                        type="button"
                        onClick={() => onInspectPlayer?.(id)}
                        className="text-left max-w-full hover:underline"
                      >
                        <StyledPlayerName
                          name={p.name}
                          nameStyle={p.nameStyle}
                          playerTitle={p.playerTitle}
                          isBot={isBot}
                          showTitle
                          nameClassName="text-sm font-semibold text-slate-100"
                        />
                      </button>
                    ) : (
                      <StyledPlayerName
                        name={p.name}
                        nameStyle={p.nameStyle}
                        playerTitle={p.playerTitle}
                        isBot={isBot}
                        showTitle
                        suffix={
                          isMe ? (
                            <span className="text-[#8D98A8] font-normal shrink-0">{t.common.youParens}</span>
                          ) : undefined
                        }
                        nameClassName="text-sm font-semibold text-slate-100"
                      />
                    )}
                    {(host || isBot || (!isBot && p.playerTag)) && (
                      <div className="text-[0.68rem] text-[#8D98A8] flex flex-wrap items-center gap-2 mt-0.5">
                        {!isBot && p.playerTag && (
                          <span className="font-mono text-[#9AA5B4]">{p.playerTag}</span>
                        )}
                        {host && (
                          <span className="inline-flex items-center gap-1 text-amber-300">
                            <IconCrown className="w-3 h-3" /> {t.waitingRoom.hostTag}
                          </span>
                        )}
                        {isBot && (
                          <span className="inline-flex items-center gap-1 text-[#00D4FF]">
                            <IconBot className="w-3 h-3" /> {t.waitingRoom.botTag}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {canKick && (
                    <button
                      type="button"
                      onClick={() => void onKickPlayer?.(id)}
                      className="btn-secondary min-h-[30px] px-2.5 rounded-lg text-[0.7rem] text-rose-300 shrink-0"
                    >
                      {t.waitingRoom.kickBtn}
                    </button>
                  )}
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
                <span>{t.waitingRoom.emptySeat}</span>
              </li>
            ))}
          </ul>

          {canAddBot && (
            <div className="mt-4 studio-subcard p-3 flex flex-col gap-2.5">
              <div className="grid grid-cols-3 gap-1 seg-track">
                {BOT_DIFFICULTIES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    data-active={botDifficulty === d}
                    onClick={() => setBotDifficulty(d)}
                    className="seg-btn py-1.5 text-xs"
                  >
                    {t.botDifficulty[d]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleAddBot}
                disabled={addingBot}
                className="w-full min-h-[42px] py-2 px-4 rounded-xl text-sm font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-400/30 transition hover:bg-emerald-500/18 disabled:opacity-45 flex items-center justify-center gap-2"
              >
                <IconBot className="w-4 h-4" />
                <span>{addingBot ? t.waitingRoom.addingBot : t.waitingRoom.addBotBtn}</span>
              </button>
              <p className="text-center text-[0.7rem] text-[#8D98A8]">
                {t.waitingRoom.botTrainingHint}
              </p>
            </div>
          )}

          {onSendLobbyChat && (
            <div className="mt-4 studio-subcard p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[0.68rem] uppercase tracking-wider font-semibold text-[#8D98A8]">
                  {t.waitingRoom.quickChatLabel}
                </span>
              </div>
              {lobbyChatMessages.length > 0 && (
                <ul className="max-h-28 overflow-y-auto flex flex-col gap-1 text-xs pr-1">
                  {lobbyChatMessages.map((msg, idx) => (
                    <li key={`${msg.userId}-${msg.at}-${idx}`} className="text-slate-200">
                      <span className="font-semibold text-[#00D4FF]">{msg.displayName} : </span>
                      <span>{t.waitingRoom.chatPresets[msg.presetId]}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-1.5">
                {LOBBY_CHAT_PRESETS.map((presetId) => (
                  <button
                    key={presetId}
                    type="button"
                    disabled={chatBusy}
                    onClick={() => void handleSendChat(presetId)}
                    className="btn-secondary min-h-[32px] px-2.5 py-1 rounded-lg text-[0.7rem]"
                  >
                    {t.waitingRoom.chatPresets[presetId]}
                  </button>
                ))}
              </div>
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
                {t.common.close}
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
            {isSpectator ? (
              <div className="flex-1 min-h-[48px] grid place-items-center py-3 px-3 rounded-xl bg-[#11131B] border border-white/8 text-sm text-[#8D98A8] text-center">
                {t.waitingRoom.spectatorModeBar}
              </div>
            ) : isHost ? (
              <button
                type="button"
                onClick={onStart}
                disabled={!canStart}
                className="btn-primary flex-1 min-h-[48px] py-3 rounded-xl text-sm"
              >
                {canStart ? t.waitingRoom.startMatchBtn : t.waitingRoom.min2PlayersBtn}
              </button>
            ) : (
              <div className="flex-1 min-h-[48px] grid place-items-center py-3 px-3 rounded-xl bg-[#11131B] border border-white/8 text-sm text-[#8D98A8] text-center">
                {showCountdown ? t.waitingRoom.startingSoon : t.waitingRoom.waitingHostShort}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
