import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { PlayerView } from '../types';
import { resolvePlayerTitleLabel } from '../utils/playerCosmetics';
import { skinProps } from '../utils/skins';
import { useI18n } from '../i18n';
import { EmoteBubble } from './EmoteBubble';
import { IconCheck, IconCrown } from './Icons';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';

export type SeatMood = 'idle' | 'thinking' | 'happy' | 'sad' | 'winner';

export interface SeatEmote {
  glyph: string;
  label: string;
  seq: number;
}

export interface SeatBadgeProps {
  player: PlayerView;
  isLeader: boolean;
  awaited: boolean;
  hasPlayed: boolean;
  handSize: number;
  timerProgress?: number;
  urgent?: boolean;
  isSelf?: boolean;
  showTag?: boolean;
  mood?: SeatMood;
  emote?: SeatEmote | null;
  emotePlacement?: 'top' | 'bottom';
  onClick?: () => void;
  style?: CSSProperties;
  className?: string;
}

const RING_R = 22;
const RING_C = 2 * Math.PI * RING_R;
const BUBBLE_FLIP_TOP = 96;

function MiniHand({
  count,
  cardBack,
  skin,
  ariaLabel,
}: {
  count: number;
  cardBack?: string;
  skin?: string;
  ariaLabel: string;
}) {
  const n = Math.min(Math.max(count, 0), 5);
  const skinAttrs = skinProps(skin);
  if (n === 0) {
    return (
      <div
        className="seat-hand"
        data-card-back={cardBack || undefined}
        {...skinAttrs}
        aria-hidden
      >
        <span className="text-[0.6rem] text-white/30 absolute left-1/2 -translate-x-1/2 bottom-0">
          —
        </span>
      </div>
    );
  }
  const mid = (n - 1) / 2;
  return (
    <div
      className="seat-hand"
      data-card-back={cardBack || undefined}
      {...skinAttrs}
      role="img"
      aria-label={ariaLabel}
    >
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          className="mini-back"
          style={{
            transform: `translateX(${(i - mid) * 7}px) rotate(${(i - mid) * 7}deg)`,
            zIndex: i,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Spacious player seat card:
 * - Leader crown sits cleanly inline next to the name (never covering the avatar).
 * - Bot indicator sits as a quiet inline label next to the card count.
 * - Played check anchors to the top-right outer corner of `.seat-card`.
 */
export function SeatBadge({
  player,
  isLeader,
  awaited,
  hasPlayed,
  handSize,
  timerProgress = 0,
  urgent = false,
  isSelf = false,
  showTag = false,
  mood = 'idle',
  emote = null,
  emotePlacement,
  onClick,
  style,
  className = '',
}: SeatBadgeProps) {
  const { t } = useI18n();
  const offline = !player.connected && !player.eliminated;
  const showRing = awaited && timerProgress > 0;
  const titleLabel = player.isBot ? null : resolvePlayerTitleLabel(player.playerTitle);

  const seatRef = useRef<HTMLDivElement | null>(null);
  const [autoPlace, setAutoPlace] = useState<'top' | 'bottom'>('top');
  const emoteSeq = emote?.seq ?? -1;

  useLayoutEffect(() => {
    if (emoteSeq < 0) return;
    const rect = seatRef.current?.getBoundingClientRect();
    if (rect) setAutoPlace(rect.top < BUBBLE_FLIP_TOP ? 'bottom' : 'top');
  }, [emoteSeq]);

  const states: string[] = [];
  if (isLeader) states.push(t.game.stateLeader);
  if (player.eliminated) states.push(t.game.stateEliminated);
  else if (offline) states.push(t.game.stateOffline);
  if (hasPlayed) states.push(t.game.statePlayed);
  if (mood === 'thinking') states.push(t.game.moodThinking);
  else if (mood === 'winner') states.push(t.game.moodWinner);

  const cardsText = `${handSize} ${handSize > 1 ? t.game.cardsPlural : t.game.cardsSingular}`;

  const CardTag = onClick ? 'button' : 'div';
  const cardExtraProps = onClick
    ? {
        type: 'button' as const,
        onClick,
        'aria-label': `${t.game.viewProfileAria} ${player.name}`,
      }
    : {};

  return (
    <div className={`seat ${className}`} style={style} ref={seatRef}>
      <CardTag
        className={[
          'seat-card',
          onClick ? 'text-left cursor-pointer hover:border-emerald-400/50 transition' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        data-awaited={awaited ? 'true' : undefined}
        data-offline={offline ? 'true' : undefined}
        data-eliminated={player.eliminated ? 'true' : undefined}
        data-mood={mood !== 'idle' ? mood : undefined}
        {...cardExtraProps}
      >
        <PlayerAvatar
          size="match"
          name={player.name}
          avatarUrl={player.avatarUrl}
          avatarFrame={player.avatarFrame}
          isBot={player.isBot}
        >
          {showRing && (
            <svg className="seat-ring" viewBox="0 0 48 48" aria-hidden>
              <circle className="ring-track" cx="24" cy="24" r={RING_R} />
              <circle
                className="ring-progress"
                cx="24"
                cy="24"
                r={RING_R}
                strokeDasharray={RING_C}
                strokeDashoffset={RING_C * (1 - timerProgress)}
                style={
                  { '--ring-color': urgent ? '#fb7185' : '#34d399' } as CSSProperties
                }
              />
            </svg>
          )}
          {mood === 'thinking' && (
            <span className="seat-think" title={t.game.moodThinking} aria-hidden>
              <i />
              <i />
              <i />
            </span>
          )}
        </PlayerAvatar>

        <div className="min-w-0 flex flex-col gap-0.5">
          <div className="flex items-center gap-1 min-w-0">
            {isLeader && (
              <IconCrown
                className="w-3 h-3 text-amber-300 shrink-0"
                aria-hidden
              />
            )}
            <StyledPlayerName
              name={player.name}
              nameStyle={player.nameStyle}
              isBot={player.isBot}
              suffix={
                isSelf ? (
                  <span className="text-white/40 font-normal shrink-0">{t.common.youParens}</span>
                ) : undefined
              }
              nameClassName="seat-name"
            />
          </div>
          {showTag && !player.isBot && player.playerTag && (
            <div className="font-mono text-[0.6rem] text-[#f3dfb0]/85 leading-tight truncate">
              {player.playerTag}
            </div>
          )}
          {titleLabel && <div className="seat-title-tag truncate max-w-[16ch]">{titleLabel}</div>}
          <div className="flex items-center gap-1.5 text-[0.66rem] text-white/50 leading-tight whitespace-nowrap">
            <span>
              {player.eliminated
                ? t.game.eliminated
                : offline
                  ? t.game.offline
                  : cardsText}
            </span>
            {player.isBot && (
              <span className="text-[0.58rem] font-mono font-semibold uppercase tracking-wide text-emerald-300/80">
                · {t.game.botTag}
              </span>
            )}
          </div>
        </div>

        {!player.eliminated && (
          <MiniHand
            count={handSize}
            cardBack={player.cardBack}
            skin={player.skin}
            ariaLabel={cardsText}
          />
        )}

        {hasPlayed && (
          <span
            className="seat-badge badge--played"
            title={t.game.statePlayed}
            aria-hidden
          >
            <IconCheck className="w-2.5 h-2.5 text-emerald-300" />
          </span>
        )}

        {offline && (
          <span
            className="dot-offline w-2 h-2 rounded-full bg-amber-400 shrink-0"
            aria-hidden
          />
        )}

        <span className="sr-only">
          {player.name}
          {states.length > 0 ? ` — ${states.join(', ')}` : ''}
        </span>
      </CardTag>

      {emote && (
        <EmoteBubble
          glyph={emote.glyph}
          label={`${player.name} : ${emote.label}`}
          seq={emote.seq}
          placement={emotePlacement ?? autoPlace}
        />
      )}
    </div>
  );
}
