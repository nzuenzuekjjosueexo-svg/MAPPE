import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnimationEvent as ReactAnimationEvent,
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  Ref,
} from 'react';
import type { Card as CardType, Rank, Suit } from '../types';
import { getMessages, useI18n, type Locale } from '../i18n';
import { PIP_LAYOUT, SUIT_PATHS, cardJitter, pipTransform } from '../utils/pips';
import { SkinContext, cardFaceUrl, resolveSkin, skinProps } from '../utils/skins';
import { isAssetReady, markAssetReady, preloadAssetUrl } from '../utils/skinPreloader';

/* ==========================================================================
   Carte réaliste — quatre couches de transform, jamais mélangées :
     .card (slot : placement)          → --tx --ty --rot --scale --card-origin
       .card__lift (élévation, ombre)  → --lift, animations d'entrée / gagnant
         .card__inner (plan 3D)        → rotateY(--face-deg)
           .card__face--front / --back
   Toutes les métriques dérivent de `--card-w` (styles.css, lot C).
   ========================================================================== */

export type CardSize = 'sm' | 'md' | 'lg' | 'xl';

/** Placement absolu (éventail, pli, pile de Banque). */
export interface CardPlacement {
  /** px, translation horizontale. */
  x: number;
  /** px, translation verticale. */
  y: number;
  /** degrés, rotation autour de `origin`. */
  rotate?: number;
  /** facteur d'échelle, défaut 1. */
  scale?: number;
  /** ordre de recouvrement. */
  z?: number;
  /** `transform-origin` CSS ; défaut `50% 118%` (pivot sous la carte). */
  origin?: string;
}

/** Animation ponctuelle demandée à la carte. Exclusives entre elles. */
export type CardMotion =
  | 'none'
  /** apparition en main → `--deal-ms` */
  | 'entering'
  /** dépôt sur la table → `--play-ms` */
  | 'playing'
  /** retournement dos → face → `--flip-ms` */
  | 'flipping'
  /** mise en avant du pli gagnant → `--winner-ms` */
  | 'winner'
  /** glissement vers la Banque → `--collect-ms` */
  | 'collecting'
  /** la carte du meneur claque sur le feutre (squash & stretch) → `--play-ms` */
  | 'slam';

/** Nom du keyframe associé à chaque mouvement (styles.css, section 9). */
const MOTION_KEYFRAME: Record<Exclude<CardMotion, 'none'>, string> = {
  entering: 'card-deal-in',
  playing: 'card-play',
  flipping: 'card-flip-up',
  winner: 'card-winner',
  collecting: 'card-collect',
  slam: 'card-slam',
};

export interface CardProps {
  /** Carte à rendre. Requise même si `faceDown` (retournement et mesure). */
  card: CardType;

  /* — état visuel — */
  /** Dos visible : pilote `--face-deg` (0deg | 180deg). */
  faceDown?: boolean;
  /** Motif de dos de carte équipé par le propriétaire. */
  cardBack?: string;
  /** Skin complet du propriétaire (par défaut : celui du `SkinContext`). */
  skin?: string;
  /** Lance le retournement dos → face. */
  flipping?: boolean;
  size?: CardSize;
  /** Sélectionnée : élévation renforcée + anneau cyan 2 px. */
  selected?: boolean;
  /** Jouable : anneau cyan 1 px. */
  playable?: boolean;
  /** Pulsation discrète sur les cartes jouables. */
  hint?: boolean;
  /** Grisée mais lisible. Défaut : la valeur de `disabled`. */
  dimmed?: boolean;
  /** Gagnante du pli : anneau ambre. */
  winner?: boolean;
  /**
   * Injouable pour l'instant. N'utilise JAMAIS l'attribut `disabled`
   * (qui retirerait la carte du parcours clavier et bloquerait `pointerdown`) :
   * on pose `aria-disabled`, on grise, et on ignore le clic.
   */
  disabled?: boolean;
  /** Carte en cours de glissement (z-index d'exception). */
  dragging?: boolean;

  /* — mouvement — */
  motion?: CardMotion;
  /** ms, retard d'animation (révélation séquentielle, distribution). */
  motionDelayMs?: number;
  /** Deltas px vers la Banque, requis si `motion === 'collecting'`. */
  collectTo?: { dx: number; dy: number; rotate?: number };
  /** Deltas px d'origine (main → table), pour `playing` / `entering`. */
  motionFrom?: { dx: number; dy: number; rotate?: number };
  onMotionEnd?: (motion: CardMotion) => void;

  /* — placement — */
  /** Fourni ⇒ `position:absolute` + transform de placement. Omis ⇒ flux normal. */
  placement?: CardPlacement;

  /* — interaction — */
  /** Rend un `<button>`. Défaut : `Boolean(onClick)`. */
  interactive?: boolean;
  onClick?: (card: CardType) => void;
  onPointerDown?: (e: ReactPointerEvent<HTMLElement>, card: CardType) => void;
  onPointerMove?: (e: ReactPointerEvent<HTMLElement>, card: CardType) => void;
  onPointerUp?: (e: ReactPointerEvent<HTMLElement>, card: CardType) => void;
  onPointerCancel?: (e: ReactPointerEvent<HTMLElement>, card: CardType) => void;
  onLostPointerCapture?: (e: ReactPointerEvent<HTMLElement>, card: CardType) => void;
  onKeyDown?: (e: ReactKeyboardEvent<HTMLElement>, card: CardType) => void;
  onFocus?: (card: CardType) => void;
  onBlur?: (card: CardType) => void;
  tabIndex?: number;

  /* — mesure FLIP / DOM — */
  /** React 19 : `ref` est une prop. Pointe sur le SLOT `.card`, pas sur le bouton. */
  ref?: Ref<HTMLDivElement>;
  /** Valeur de `data-card-id` (sélecteur de mesure FLIP). Défaut : `card.id`. */
  domId?: string;

  /* — divers — */
  className?: string;
  style?: CSSProperties;
  /** Surcharge du nom accessible calculé. */
  ariaLabel?: string;
}

const NO_PIPS: readonly { x: number; y: number; flip: boolean }[] = [];

export function cardLabel(
  card: CardType | null | undefined,
  faceDown = false,
  locale: Locale = 'fr',
): string {
  const m = getMessages(locale);
  if (faceDown || !card) return m.gameplayExtras.card.faceDownAria;
  const suit = m.suits[card.suit] ?? card.suit;
  return `${card.rank} ${m.gameplayExtras.card.ofWord} ${suit}`;
}

/** Pips de la face, en SVG dans le repère carte 630 × 880. */
function CardArt({ suit, rank }: { suit: Suit; rank: Rank }) {
  // Défensif : un rang hors barème ne doit jamais faire tomber la table.
  const pips = PIP_LAYOUT[rank] ?? NO_PIPS;
  const path = SUIT_PATHS[suit];
  if (!path) return null;
  return (
    <svg
      viewBox="0 0 630 880"
      className="card__art"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMid meet"
    >
      {pips.map((p, i) => (
        <path key={i} d={path} fill="currentColor" transform={pipTransform(p)} />
      ))}
    </svg>
  );
}

/** Index de coin : rang + mini enseigne. Texte HTML (netteté + zoom). */
function CornerIndex({
  rank,
  suit,
  corner = 'tl',
}: {
  rank: Rank;
  suit: Suit;
  corner?: 'tl' | 'br';
}) {
  const path = SUIT_PATHS[suit];
  return (
    <div
      className={corner === 'br' ? 'card__index card__index--br' : 'card__index card__index--tl'}
      aria-hidden="true"
    >
      <span>{rank}</span>
      {path ? (
        <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <path d={path} fill="currentColor" />
        </svg>
      ) : null}
    </div>
  );
}

export function Card({
  card,
  faceDown = false,
  cardBack,
  skin,
  flipping = false,
  size = 'md',
  selected = false,
  playable = false,
  hint = false,
  dimmed,
  winner = false,
  disabled = false,
  dragging = false,
  motion = 'none',
  motionDelayMs = 0,
  collectTo,
  motionFrom,
  onMotionEnd,
  placement,
  interactive,
  onClick,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onLostPointerCapture,
  onKeyDown,
  onFocus,
  onBlur,
  tabIndex,
  ref,
  domId,
  className = '',
  style,
  ariaLabel,
}: CardProps) {
  const { locale } = useI18n();
  const isInteractive = interactive ?? Boolean(onClick);
  const isDimmed = dimmed ?? disabled;
  const jitter = useMemo(() => cardJitter(card?.id ?? ''), [card?.id]);
  const [animFlipping, setAnimFlipping] = useState(flipping);
  const slotElRef = useRef<HTMLDivElement | null>(null);
  const setSlotRef = useCallback(
    (node: HTMLDivElement | null) => {
      slotElRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref && 'current' in ref) ref.current = node;
    },
    [ref],
  );

  useEffect(() => {
    setAnimFlipping(flipping);
    if (!flipping) return undefined;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      setAnimFlipping(false);
      return undefined;
    }
    const settle = () => setAnimFlipping(false);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') settle();
    };
    const el = slotElRef.current;
    const onCancel = (ev: AnimationEvent) => {
      if (ev.animationName === MOTION_KEYFRAME.flipping) settle();
    };
    el?.addEventListener('animationcancel', onCancel);
    const timeoutId = window.setTimeout(settle, Math.max(750, 750 + motionDelayMs));
    window.addEventListener('blur', settle);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      el?.removeEventListener('animationcancel', onCancel);
      window.clearTimeout(timeoutId);
      window.removeEventListener('blur', settle);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flipping, motionDelayMs]);

  /**
   * Face illustrée du skin équipé, s'il en fournit une pour CETTE carte.
   *
   * Elle est posée en variable CSS et peinte par `.card__face--front::after`
   * (voir `styles/skins.css`), donc PAR-DESSUS les enseignes SVG. Si le fichier
   * manque ou renvoie 404, rien n'est peint et les enseignes réapparaissent
   * intactes : un asset absent dégrade, il ne casse pas.
   */
  const contextSkinId = useContext(SkinContext);
  const effectiveSkin = useMemo(() => resolveSkin(skin ?? contextSkinId), [skin, contextSkinId]);
  const cardSkinAttrs = useMemo(() => skinProps(effectiveSkin.id), [effectiveSkin.id]);
  const faceImage = useMemo(
    () => (card ? cardFaceUrl(effectiveSkin.id, card.id) : null),
    [effectiveSkin.id, card],
  );
  const [failedFaceUrl, setFailedFaceUrl] = useState<string | null>(null);
  const faceFailed = Boolean(faceImage && failedFaceUrl === faceImage);
  const showFaceImage = Boolean(faceImage && !faceFailed);

  useEffect(() => {
    if (showFaceImage && faceImage && !isAssetReady(faceImage)) {
      void preloadAssetUrl(faceImage);
    }
  }, [showFaceImage, faceImage]);

  const slotStyle = useMemo(() => {
    const s: Record<string, string | number | undefined> = {
      ...(cardSkinAttrs.style as Record<string, string | number | undefined>),
      '--land-rot': `${jitter.rot}deg`,
    };
    if (placement) {
      s['--tx'] = `${placement.x}px`;
      s['--ty'] = `${placement.y}px`;
      s['--rot'] = `${placement.rotate ?? 0}deg`;
      s['--scale'] = `${placement.scale ?? 1}`;
      s['--card-origin'] = placement.origin ?? '50% 118%';
      if (placement.z !== undefined) s.zIndex = placement.z;
    }
    if (motionDelayMs) {
      const d = `${motionDelayMs}ms`;
      s['--enter-delay'] = d;
      s['--flip-delay'] = d;
      s['--collect-delay'] = d;
    }
    if (collectTo) {
      s['--bank-x'] = `${collectTo.dx}px`;
      s['--bank-y'] = `${collectTo.dy}px`;
      s['--bank-rot'] = `${collectTo.rotate ?? 14}deg`;
    }
    if (motionFrom) {
      s['--from-x'] = `${motionFrom.dx}px`;
      s['--from-y'] = `${motionFrom.dy}px`;
      s['--from-rot'] = `${motionFrom.rotate ?? 0}deg`;
    }
    return { ...s, ...style } as CSSProperties;
  }, [cardSkinAttrs.style, jitter.rot, placement, motionDelayMs, collectTo, motionFrom, style]);

  const label = ariaLabel ?? cardLabel(card, faceDown && !animFlipping, locale);

  const handleAnimationEnd = (e: ReactAnimationEvent<HTMLDivElement>) => {
    const name = e.animationName;
    if (name === MOTION_KEYFRAME.flipping) {
      setAnimFlipping(false);
    }
    if (!onMotionEnd) return;
    if (motion !== 'none' && name === MOTION_KEYFRAME[motion]) {
      onMotionEnd(motion);
      return;
    }
    if (flipping && name === MOTION_KEYFRAME.flipping) onMotionEnd('flipping');
  };

  const handleClick = () => {
    if (disabled) return;
    onClick?.(card);
  };

  const hasHoloFoil = effectiveSkin.tier === 2 || effectiveSkin.tier === 3;

  const faces = (
    <div className="card__inner">
      <div className="card__face card__face--front">
        {showFaceImage && faceImage ? (
          <img
            className="card__face-img"
            src={faceImage}
            alt=""
            aria-hidden="true"
            draggable={false}
            decoding="sync"
            loading="eager"
            onLoad={() => markAssetReady(faceImage)}
            onError={() => setFailedFaceUrl(faceImage)}
          />
        ) : card ? (
          <>
            <CardArt suit={card.suit} rank={card.rank} />
            <CornerIndex rank={card.rank} suit={card.suit} />
            <CornerIndex rank={card.rank} suit={card.suit} corner="br" />
          </>
        ) : null}
        {hasHoloFoil && <span className="card__holo" aria-hidden="true" />}
      </div>
      <div className="card__face card__face--back">
        {hasHoloFoil && <span className="card__holo" aria-hidden="true" />}
      </div>
    </div>
  );

  const classes = [
    'card',
    motion !== 'none' ? `card--${motion}` : '',
    animFlipping ? 'card--flipping' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={setSlotRef}
      data-card-id={domId ?? card?.id}
      data-size={size}
      data-suit={card?.suit}
      data-rank={card?.rank}
      data-face={faceDown ? 'down' : 'up'}
      data-skin={cardSkinAttrs['data-skin']}
      data-skin-tone={cardSkinAttrs['data-skin-tone']}
      data-skin-tier={cardSkinAttrs['data-skin-tier']}
      data-has-face={showFaceImage ? 'true' : undefined}
      data-card-back={cardBack || undefined}
      data-absolute={placement ? 'true' : undefined}
      data-interactive={isInteractive ? 'true' : undefined}
      data-selected={selected ? 'true' : undefined}
      data-playable={playable ? 'true' : undefined}
      data-hint={hint ? 'true' : undefined}
      data-dimmed={isDimmed ? 'true' : undefined}
      data-winner={winner ? 'true' : undefined}
      data-dragging={dragging ? 'true' : undefined}
      className={classes}
      style={slotStyle}
      onAnimationEnd={handleAnimationEnd}
    >
      {isInteractive ? (
        <button
          type="button"
          className="card__lift"
          aria-label={label}
          aria-pressed={selected}
          aria-disabled={disabled ? true : undefined}
          tabIndex={tabIndex}
          onClick={handleClick}
          onKeyDown={onKeyDown ? (e) => onKeyDown(e, card) : undefined}
          onFocus={onFocus ? () => onFocus(card) : undefined}
          onBlur={onBlur ? () => onBlur(card) : undefined}
          onPointerDown={onPointerDown ? (e) => onPointerDown(e, card) : undefined}
          onPointerMove={onPointerMove ? (e) => onPointerMove(e, card) : undefined}
          onPointerUp={onPointerUp ? (e) => onPointerUp(e, card) : undefined}
          onPointerCancel={onPointerCancel ? (e) => onPointerCancel(e, card) : undefined}
          onLostPointerCapture={
            onLostPointerCapture ? (e) => onLostPointerCapture(e, card) : undefined
          }
        >
          {faces}
        </button>
      ) : (
        <div className="card__lift" role="img" aria-label={label}>
          {faces}
        </div>
      )}
    </div>
  );
}

export interface CardBackProps {
  size?: CardSize;
  cardBack?: string;
  skin?: string;
  placement?: CardPlacement;
  className?: string;
  style?: CSSProperties;
  /** Défaut : « Carte face cachée ». Passer `null` pour un dos purement décoratif. */
  ariaLabel?: string | null;
  ref?: Ref<HTMLDivElement>;
  domId?: string;
}

/**
 * Dos de carte autonome — aucune donnée de carte requise.
 * Pour les mains adverses, les piles et la distribution.
 */
export function CardBack({
  size = 'md',
  cardBack,
  skin,
  placement,
  className = '',
  style,
  ariaLabel,
  ref,
  domId,
}: CardBackProps) {
  const { t } = useI18n();
  const resolvedAria = ariaLabel === undefined ? t.gameplayExtras.card.faceDownAria : ariaLabel;
  const contextSkinId = useContext(SkinContext);
  const effectiveSkin = useMemo(() => resolveSkin(skin ?? contextSkinId), [skin, contextSkinId]);
  const cardSkinAttrs = useMemo(() => skinProps(effectiveSkin.id), [effectiveSkin.id]);

  const slotStyle = useMemo(() => {
    const s: Record<string, string | number | undefined> = {
      ...(cardSkinAttrs.style as Record<string, string | number | undefined>),
    };
    if (placement) {
      s['--tx'] = `${placement.x}px`;
      s['--ty'] = `${placement.y}px`;
      s['--rot'] = `${placement.rotate ?? 0}deg`;
      s['--scale'] = `${placement.scale ?? 1}`;
      s['--card-origin'] = placement.origin ?? '50% 118%';
      if (placement.z !== undefined) s.zIndex = placement.z;
    }
    return { ...s, ...style } as CSSProperties;
  }, [cardSkinAttrs.style, placement, style]);

  return (
    <div
      ref={ref}
      data-card-id={domId}
      data-size={size}
      data-face="down"
      data-skin={cardSkinAttrs['data-skin']}
      data-skin-tone={cardSkinAttrs['data-skin-tone']}
      data-skin-tier={cardSkinAttrs['data-skin-tier']}
      data-card-back={cardBack || undefined}
      data-absolute={placement ? 'true' : undefined}
      className={['card', className].filter(Boolean).join(' ')}
      style={slotStyle}
      {...(resolvedAria === null
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': resolvedAria })}
    >
      <div className="card__lift">
        <div className="card__inner">
          <div className="card__face card__face--back">
            {(effectiveSkin.tier === 2 || effectiveSkin.tier === 3) && (
              <span className="card__holo" aria-hidden="true" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
