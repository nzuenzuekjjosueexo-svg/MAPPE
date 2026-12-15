import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { sfx } from '../audio/sfx';
import type { Card as CardType } from '../types';
import { haptics } from '../utils/haptics';
import { CARD_RATIO, computeFan } from '../utils/fan';
import { computeMobileHandLayout } from '../utils/handLayout';
import { SkinContext, resolveSkin } from '../utils/skins';
import { useCardDrag, type DropZoneRef } from '../hooks/useCardDrag';
import { usePrefs } from '../prefs/PrefsContext';
import { Card } from './Card';

/**
 * La main du joueur, en éventail.
 *
 * Trois chemins d'entrée strictement équivalents pour jouer une carte :
 *  1. tap / clic pour sélectionner, second tap sur la même carte pour jouer ;
 *  2. clavier : flèches pour parcourir, Entrée / Espace pour sélectionner puis jouer ;
 *  3. glisser-déposer sur le plateau central.
 *
 * Les cartes injouables restent VISIBLES, focusables et annoncées : elles sont
 * grisées (`dimmed`) et marquées `aria-disabled`, jamais retirées du parcours.
 */

export interface HandFanProps {
  /** Main du joueur, dans l'ordre d'affichage (index 0 = carte la plus à gauche). */
  hand: CardType[];
  /** Cartes jouables maintenant. `null` / omis ⇒ toutes jouables. */
  playable?: CardType[] | null;
  /** `card.id` de la carte sélectionnée. Omis ⇒ la sélection est gérée en interne. */
  selectedId?: string | null;
  /** Première pression : la carte est sélectionnée. */
  onSelect?: (card: CardType) => void;
  /** Seconde pression, ou dépôt sur le plateau : la carte est jouée. */
  onPlay?: (card: CardType) => void;
  /** Tentative sur une carte injouable (son et vibration sont déjà émis ici). */
  onInvalid?: (card: CardType) => void;
  /** Main figée : ce n'est pas mon tour, ou la partie est terminée. */
  disabled?: boolean;
  /** Profil tactile : cartes plus grandes, arc resserré, pas de survol. */
  compact?: boolean;
  /** Plateau central — zone de dépôt du glisser-déposer. */
  dropZoneRef?: DropZoneRef;
  /** Le plateau doit s'illuminer (carte jouable au-dessus de la zone). */
  onDropActiveChange?: (active: boolean) => void;
  /** Un glissement est en cours (liseré pointillé du plateau). */
  onDraggingChange?: (dragging: boolean) => void;
  /** Indice visuel pulsé sur les cartes jouables. */
  hint?: boolean;
  className?: string;
  /** Texte affiché quand la main est vide. */
  emptyLabel?: string;
  /** Nom accessible du groupe. Défaut : « Votre main, N cartes ». */
  ariaLabel?: string;
}

function cardKey(card: CardType): string {
  return `${card.suit}-${card.rank}`;
}

export function HandFan({
  hand,
  playable,
  selectedId,
  onSelect,
  onPlay,
  onInvalid,
  disabled = false,
  compact = false,
  dropZoneRef,
  onDropActiveChange,
  onDraggingChange,
  hint = false,
  className = '',
  emptyLabel = 'Main vide',
  ariaLabel,
}: HandFanProps) {
  const { reducedMotion } = usePrefs();
  const activeSkinId = useContext(SkinContext);
  const mobileCardRatio = resolveSkin(activeSkinId).id !== 'aucun' ? 1.56 : CARD_RATIO;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const slotRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const [innerSelected, setInnerSelected] = useState<string | null>(null);
  const [cardW, setCardW] = useState<number | null>(null);
  const [maxWidth, setMaxWidth] = useState<number | null>(null);

  const controlled = selectedId !== undefined;
  const activeSelectedId = controlled ? (selectedId ?? null) : innerSelected;

  // La main change (carte jouée, nouveau pli) : la sélection interne retombe.
  useEffect(() => {
    if (controlled) return;
    setInnerSelected((id) => (id && hand.some((c) => c.id === id) ? id : null));
  }, [hand, controlled]);

  const handRef = useRef(hand);
  handRef.current = hand;

  /* — Mesure : les tokens --cw-* changent au point de rupture — */
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === 'undefined') return undefined;

    const measure = () => {
      const raw = window
        .getComputedStyle(el)
        .getPropertyValue(compact ? '--cw-xl' : '--cw-lg')
        .trim();
      const w = Number.parseFloat(raw);
      setCardW((prev) => {
        const next = Number.isFinite(w) && w > 0 ? w : null;
        return prev === next ? prev : next;
      });
      const available = el.clientWidth;
      setMaxWidth((prev) => {
        const next = available > 0 ? available : null;
        return prev === next ? prev : next;
      });
    };

    measure();
    window.addEventListener('resize', measure);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [compact]);

  /* — Jouabilité — */
  const playableKeys = useMemo(() => {
    if (!playable) return null;
    return new Set(playable.map(cardKey));
  }, [playable]);

  const isPlayable = useCallback(
    (card: CardType) => !playableKeys || playableKeys.has(cardKey(card)),
    [playableKeys],
  );

  const rejectCard = useCallback(
    (card: CardType, withSound: boolean) => {
      if (withSound) {
        sfx.play('invalid');
        haptics.buzz('invalid');
      }
      onInvalid?.(card);
    },
    [onInvalid],
  );

  const selectCard = useCallback(
    (card: CardType) => {
      if (!controlled) setInnerSelected(card.id);
      sfx.play('card-flip');
      haptics.buzz('select');
      onSelect?.(card);
    },
    [controlled, onSelect],
  );

  const playCard = useCallback(
    (card: CardType) => {
      if (!controlled) setInnerSelected(null);
      onPlay?.(card);
    },
    [controlled, onPlay],
  );

  /** Pression (tap, clic, clavier) sur une carte. */
  const activate = useCallback(
    (card: CardType) => {
      if (disabled || !isPlayable(card)) {
        rejectCard(card, true);
        return;
      }
      if (activeSelectedId === card.id) playCard(card);
      else selectCard(card);
    },
    [disabled, isPlayable, rejectCard, activeSelectedId, playCard, selectCard],
  );

  /* — Glisser-déposer — */
  const findCard = useCallback((id: string) => handRef.current.find((c) => c.id === id), []);

  const { drag, getCardProps, getCardStyle } = useCardDrag({
    enabled: hand.length > 0,
    dropZoneRef,
    reducedMotion,
    canPlay: useCallback(
      (id: string) => {
        if (disabled) return false;
        const card = findCard(id);
        return Boolean(card && isPlayable(card));
      },
      [disabled, findCard, isPlayable],
    ),
    onDrop: useCallback(
      (id: string) => {
        const card = findCard(id);
        if (card) playCard(card);
      },
      [findCard, playCard],
    ),
    onTap: useCallback(
      (id: string) => {
        const card = findCard(id);
        if (card) activate(card);
      },
      [findCard, activate],
    ),
    onReject: useCallback(
      (id: string, reason: 'outside' | 'unplayable') => {
        if (reason !== 'unplayable') return;
        const card = findCard(id);
        // Le son et la vibration sont déjà émis par le hook.
        if (card) rejectCard(card, false);
      },
      [findCard, rejectCard],
    ),
    onDropActiveChange,
  });

  const isDragging = drag.phase === 'dragging';
  useEffect(() => {
    onDraggingChange?.(isDragging);
  }, [isDragging, onDraggingChange]);

  /* — Géométrie — */
  const selectedIndex = activeSelectedId
    ? hand.findIndex((c) => c.id === activeSelectedId)
    : -1;
  const draggingIndex = drag.cardId ? hand.findIndex((c) => c.id === drag.cardId) : -1;
  // Le clavier écarte les voisines comme la souris : même repère visuel.
  const emphasised = compact ? focused : (hovered ?? focused);

  const slots = useMemo(
    () =>
      compact
        ? []
        : computeFan(hand.length, {
            compact: false,
            hoveredIndex: emphasised,
            selectedIndex: selectedIndex >= 0 ? selectedIndex : null,
            draggingIndex: draggingIndex >= 0 ? draggingIndex : null,
            reducedMotion,
            cardW,
            maxWidth,
          }),
    [hand.length, compact, emphasised, selectedIndex, draggingIndex, reducedMotion, cardW, maxWidth],
  );

  const mobileLayout = useMemo(
    () => (compact ? computeMobileHandLayout(hand.length, maxWidth, mobileCardRatio) : null),
    [compact, hand.length, maxWidth, mobileCardRatio],
  );

  const droop = slots.reduce((m, s) => Math.max(m, s.y), 0);
  const cwVar = 'var(--cw-lg)';
  // Sur PC, l'overflow visible laisse le survol dépasser légèrement du bandeau
  // au lieu de figer une bande vide trop haute sous la table.
  const padFactor = 0.2;
  const topPad = `calc(${cwVar} * ${padFactor})`;
  const fanHeight = mobileLayout
    ? mobileLayout.mode === 'row'
      ? `${Math.ceil(mobileLayout.cardHeight + mobileLayout.topLiftPad + 8)}px`
      : 'auto'
    : `calc(${cwVar} * (var(--card-ratio) + ${padFactor}) + ${Math.round(droop + 4)}px)`;

  /* — Clavier : parcours de la main — */
  const focusIndex = useCallback((index: number) => {
    const slot = slotRefs.current[index];
    const button = slot?.querySelector<HTMLButtonElement>('.card__lift');
    button?.focus();
  }, []);

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLElement>, card: CardType) => {
      const index = handRef.current.findIndex((c) => c.id === card.id);
      const count = handRef.current.length;
      switch (e.key) {
        case 'Enter':
        case ' ':
        case 'Spacebar':
          // On traite nous-mêmes : sans cela le navigateur émettrait aussi un clic.
          e.preventDefault();
          activate(card);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          focusIndex((index - 1 + count) % count);
          break;
        case 'ArrowRight':
          e.preventDefault();
          focusIndex((index + 1) % count);
          break;
        case 'Home':
          e.preventDefault();
          focusIndex(0);
          break;
        case 'End':
          e.preventDefault();
          focusIndex(count - 1);
          break;
        default:
          break;
      }
    },
    [activate, focusIndex],
  );

  if (hand.length === 0) {
    return (
      <div
        ref={rootRef}
        className={['hand-fan', compact ? 'hand-fan--flat' : '', className].filter(Boolean).join(' ')}
        style={{ '--fan-h': compact ? '72px' : fanHeight } as CSSProperties}
      >
        <p className="hand-fan__empty">{emptyLabel}</p>
      </div>
    );
  }

  if (compact && mobileLayout) {
    return (
      <div
        ref={rootRef}
        className={['hand-fan', 'hand-fan--flat', className].filter(Boolean).join(' ')}
        data-mobile-layout={mobileLayout.mode}
        style={
          {
            '--fan-h': fanHeight,
            '--mobile-card-w': `${mobileLayout.cardWidth}px`,
            '--mobile-col-gap': `${mobileLayout.gap}px`,
            '--mobile-row-gap': `${mobileLayout.rowGap}px`,
            '--mobile-top-pad': `${mobileLayout.topLiftPad}px`,
          } as CSSProperties
        }
        role="group"
        aria-label={ariaLabel ?? `Votre main, ${hand.length} carte${hand.length > 1 ? 's' : ''}`}
      >
        {hand.map((card, i) => {
          const cardPlayable = isPlayable(card);
          const blocked = disabled || !cardPlayable;
          const dragStyle = getCardStyle(card.id);
          const pointerProps = getCardProps(card.id);
          const isCardSelected = activeSelectedId === card.id;
          const isCardDragging = drag.cardId === card.id && drag.phase !== 'idle';

          return (
            <div
              key={card.id}
              ref={(el) => {
                slotRefs.current[i] = el;
              }}
              style={{
                position: 'relative',
                flex: '0 0 auto',
                width: `${mobileLayout.cardWidth}px`,
                height: `${mobileLayout.cardHeight}px`,
                zIndex: isCardDragging ? 120 : isCardSelected ? 20 : i,
                touchAction: 'none',
                WebkitTapHighlightColor: 'transparent',
                ...dragStyle,
              }}
            >
              <Card
                card={card}
                size="xl"
                interactive
                disabled={blocked}
                dimmed={blocked}
                playable={cardPlayable && !disabled}
                hint={hint && cardPlayable && !disabled}
                selected={isCardSelected}
                dragging={isCardDragging}
                tabIndex={0}
                onKeyDown={handleKeyDown}
                onFocus={() => setFocused(i)}
                onBlur={() => setFocused((f) => (f === i ? null : f))}
                onPointerDown={pointerProps.onPointerDown}
                onPointerMove={pointerProps.onPointerMove}
                onPointerUp={pointerProps.onPointerUp}
                onPointerCancel={pointerProps.onPointerCancel}
                onLostPointerCapture={pointerProps.onLostPointerCapture}
              />
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={['hand-fan', className].filter(Boolean).join(' ')}
      style={{ '--fan-h': fanHeight } as CSSProperties}
      role="group"
      aria-label={ariaLabel ?? `Votre main, ${hand.length} carte${hand.length > 1 ? 's' : ''}`}
      onPointerLeave={() => setHovered(null)}
    >
      {hand.map((card, i) => {
        const slot = slots[i];
        if (!slot) return null;
        const cardPlayable = isPlayable(card);
        const blocked = disabled || !cardPlayable;
        const dragStyle = getCardStyle(card.id);
        const pointerProps = getCardProps(card.id);

        return (
          <div
            key={card.id}
            ref={(el) => {
              slotRefs.current[i] = el;
            }}
            onPointerEnter={() => setHovered(i)}
            style={{
              position: 'absolute',
              left: '50%',
              top: topPad,
              width: cwVar,
              marginLeft: `calc(${cwVar} / -2)`,
              transform: slot.transform,
              transformOrigin: slot.transformOrigin,
              transition: slot.transition,
              zIndex: slot.zIndex,
              touchAction: 'none',
              WebkitTapHighlightColor: 'transparent',
              ...dragStyle,
            }}
          >
            <Card
              card={card}
              size="lg"
              interactive
              disabled={blocked}
              dimmed={blocked}
              playable={cardPlayable && !disabled}
              hint={hint && cardPlayable && !disabled}
              selected={activeSelectedId === card.id}
              dragging={drag.cardId === card.id && drag.phase !== 'idle'}
              tabIndex={0}
              onKeyDown={handleKeyDown}
              onFocus={() => setFocused(i)}
              onBlur={() => setFocused((f) => (f === i ? null : f))}
              onPointerDown={(e) => {
                setHovered(i);
                pointerProps.onPointerDown(e);
              }}
              onPointerMove={pointerProps.onPointerMove}
              onPointerUp={pointerProps.onPointerUp}
              onPointerCancel={pointerProps.onPointerCancel}
              onLostPointerCapture={pointerProps.onLostPointerCapture}
            />
          </div>
        );
      })}
    </div>
  );
}
