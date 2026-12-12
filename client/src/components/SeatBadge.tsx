import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { PlayerView } from '../types';
import { resolvePlayerTitleLabel } from '../utils/playerCosmetics';
import { skinProps } from '../utils/skins';
import { EmoteBubble } from './EmoteBubble';
import { IconBot, IconCheck, IconCrown } from './Icons';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';

/**
 * Humeur affichée par l'avatar.
 * - `idle` : comportement historique, aucune animation ajoutée ;
 * - `thinking` : bulle « … » pulsée (robot dont on attend le coup) ;
 * - `happy` / `winner` : l'avatar sursaute ;
 * - `sad` : l'avatar s'affaisse légèrement.
 */
export type SeatMood = 'idle' | 'thinking' | 'happy' | 'sad' | 'winner';

/** Emote reçue par ce joueur. `seq` change à CHAQUE emote, même identique. */
export interface SeatEmote {
  glyph: string;
  label: string;
  seq: number;
}

export interface SeatBadgeProps {
  player: PlayerView;
  /** Le joueur mène le pli en cours. */
  isLeader: boolean;
  /** On attend son coup — l'anneau de chrono tourne. */
  awaited: boolean;
  /** Il a déjà déposé sa carte pour ce pli. */
  hasPlayed: boolean;
  /** Nombre de cartes à dessiner en éventail miniature (état AFFICHÉ). */
  handSize: number;
  /** Fraction de chrono restante, 0..1. Ignoré si `awaited` est faux. */
  timerProgress?: number;
  /** true sous les 5 dernières secondes : l'anneau vire au rose. */
  urgent?: boolean;
  /** C'est moi (affiché seulement en paysage / desktop). */
  isSelf?: boolean;
  /** Affiche le #ID joueur (utilisé lorsqu'un homonyme est assis à la table). */
  showTag?: boolean;
  /** Humeur de l'avatar. Omise ⇒ `idle`, rendu strictement identique à avant. */
  mood?: SeatMood;
  /** Emote à afficher près du siège. Omise ⇒ aucune bulle. */
  emote?: SeatEmote | null;
  /**
   * Force le côté de la bulle. Par défaut, il est déduit de la position réelle
   * du siège : un siège collé en haut du feutre reçoit sa bulle en dessous,
   * sinon elle serait rognée par `overflow: hidden` de `.table-surface`.
   */
  emotePlacement?: 'top' | 'bottom';
  /** Clic sur le siège pour consulter le profil public (joueurs humains). */
  onClick?: () => void;
  style?: CSSProperties;
  className?: string;
}

/** Rayon du cercle SVG, calé sur .seat-avatar (44px) + inset -2px du .seat-ring. */
const RING_R = 22;
const RING_C = 2 * Math.PI * RING_R;

/** Hauteur, en px, en dessous de laquelle la bulle bascule sous le siège. */
const BUBBLE_FLIP_TOP = 96;

/** Libellés d'humeur ajoutés au résumé lu par les lecteurs d'écran. */
const MOOD_LABELS: Partial<Record<SeatMood, string>> = {
  thinking: 'réfléchit',
  winner: 'remporte le pli',
};

/** Dos de carte miniature en éventail, purement décoratif. */
function MiniHand({ count, cardBack, skin }: { count: number; cardBack?: string; skin?: string }) {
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
      aria-label={`${n} carte${n > 1 ? 's' : ''}`}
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
 * Pastille d'un joueur autour de la table : avatar, anneau de chrono,
 * pseudo, main miniature et badges d'état.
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
  const offline = !player.connected && !player.eliminated;
  const showRing = awaited && timerProgress > 0;
  const titleLabel = player.isBot ? null : resolvePlayerTitleLabel(player.playerTitle);

  const seatRef = useRef<HTMLDivElement | null>(null);
  const [autoPlace, setAutoPlace] = useState<'top' | 'bottom'>('top');
  const emoteSeq = emote?.seq ?? -1;

  // Mesure ponctuelle, uniquement à l'arrivée d'une emote : un siège du haut
  // de la table verrait sa bulle rognée si elle sortait par le haut.
  useLayoutEffect(() => {
    if (emoteSeq < 0) return;
    const rect = seatRef.current?.getBoundingClientRect();
    if (rect) setAutoPlace(rect.top < BUBBLE_FLIP_TOP ? 'bottom' : 'top');
  }, [emoteSeq]);

  const states: string[] = [];
  if (isLeader) states.push('meneur');
  if (player.eliminated) states.push('éliminé');
  else if (offline) states.push('hors ligne');
  if (hasPlayed) states.push('a joué');
  const moodLabel = MOOD_LABELS[mood];
  if (moodLabel) states.push(moodLabel);

  const CardTag = onClick ? 'button' : 'div';
  const cardExtraProps = onClick
    ? {
        type: 'button' as const,
        onClick,
        'aria-label': `Voir le profil de ${player.name}`,
      }
    : {};

  return (
    <div className={`seat ${className}`} style={style} ref={seatRef}>
      <CardTag
        className={[
          'seat-card',
          onClick ? 'text-left cursor-pointer hover:border-[#00D4FF]/50 transition' : '',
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
                  { '--ring-color': urgent ? '#fb7185' : '#00d4ff' } as CSSProperties
                }
              />
            </svg>
          )}
          {isLeader && (
            <span className="seat-badge badge--leader" title="Meneur" aria-hidden>
              <IconCrown className="w-2.5 h-2.5 text-amber-300" />
            </span>
          )}
          {player.isBot && (
            <span className="seat-badge badge--bot" title="Robot" aria-hidden>
              <IconBot className="w-2.5 h-2.5 text-[#00d4ff]" />
            </span>
          )}
          {hasPlayed && (
            <span className="seat-badge badge--played" title="A joué" aria-hidden>
              <IconCheck className="w-2.5 h-2.5 text-emerald-300" />
            </span>
          )}
          {mood === 'thinking' && (
            <span className="seat-think" title="Réfléchit" aria-hidden>
              <i />
              <i />
              <i />
            </span>
          )}
        </PlayerAvatar>

        <div className="min-w-0">
          <StyledPlayerName
            name={player.name}
            nameStyle={player.nameStyle}
            isBot={player.isBot}
            suffix={
              isSelf ? (
                <span className="text-white/40 font-normal shrink-0">(vous)</span>
              ) : undefined
            }
            nameClassName="seat-name"
          />
          {showTag && !player.isBot && player.playerTag && (
            <div className="font-mono text-[0.6rem] text-[#00D4FF]/85 leading-tight truncate">
              {player.playerTag}
            </div>
          )}
          {titleLabel && <div className="seat-title-tag truncate max-w-[16ch]">{titleLabel}</div>}
          <div className="text-[0.66rem] text-white/45 leading-tight">
            {player.eliminated
              ? 'Éliminé'
              : offline
                ? 'Hors ligne'
                : `${handSize} carte${handSize > 1 ? 's' : ''}`}
          </div>
        </div>

        {!player.eliminated && (
          <MiniHand count={handSize} cardBack={player.cardBack} skin={player.skin} />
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
