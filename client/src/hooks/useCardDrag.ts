import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { sfx } from '../audio/sfx';
import { usePrefs } from '../prefs/PrefsContext';
import { haptics } from '../utils/haptics';

/**
 * Glisser-déposer d'une carte, en Pointer Events purs.
 *
 * Points durs traités :
 *  - `setPointerCapture` dès le `pointerdown` : le doigt peut sortir du
 *    rectangle de la carte (elle ne fait que ~96 px de large) sans perdre le suivi ;
 *  - seuil de 8 px : en dessous, le geste reste un TAP et n'est jamais interprété
 *    comme un glissement ;
 *  - `touch-action: none` sur la carte ET sur le conteneur, sinon iOS/Android
 *    démarrent un défilement et volent le pointeur (`pointercancel`) ;
 *  - retour élastique si le dépôt est invalide ;
 *  - annulation propre : `pointercancel`, `lostpointercapture`, perte de focus
 *    fenêtre, onglet masqué, `Échap` ;
 *  - `prefers-reduced-motion` : ni rotation ni agrandissement, retour instantané.
 *    Le SUIVI du doigt reste 1:1 — c'est de la manipulation directe, pas une
 *    animation décorative.
 */

/** Distance (px) au-delà de laquelle le geste devient un glissement. */
export const DRAG_THRESHOLD = 8;
/** Tolérance (px) autour de la zone de dépôt. */
export const DROP_PADDING = 16;
/** Durée du retour élastique. */
export const RETURN_MS = 320;
/** Au-delà, un appui long n'est plus considéré comme un tap. */
const TAP_MAX_MS = 700;
const MAX_TILT = 12; // degrés
const TILT_DIVISOR = 14; // px de dx par degré

export type DragPhase = 'idle' | 'pending' | 'dragging' | 'returning';

export interface CardDragState {
  cardId: string | null;
  phase: DragPhase;
  dx: number;
  dy: number;
  /** Le pointeur survole actuellement la zone de dépôt. */
  over: boolean;
}

/** Référence tolérante : accepte `useRef<HTMLDivElement | null>(null)`. */
export type DropZoneRef = { readonly current: HTMLElement | null } | null | undefined;

export type DragRejectReason = 'outside' | 'unplayable';

export interface UseCardDragOptions {
  /** Coupe complètement le geste (partie finie, main verrouillée…). */
  enabled?: boolean;
  /** Plateau central : rectangle de dépôt. */
  dropZoneRef?: DropZoneRef;
  /** La carte peut-elle être jouée maintenant ? */
  canPlay: (cardId: string) => boolean;
  /** Dépôt valide dans la zone. */
  onDrop: (cardId: string) => void;
  /** Tap court (sous le seuil). */
  onTap: (cardId: string) => void;
  /** Dépôt refusé — appelé au DÉBUT du retour élastique. */
  onReject?: (cardId: string, reason: DragRejectReason) => void;
  /** Déclenché une seule fois, au franchissement du seuil. */
  onDragStart?: (cardId: string) => void;
  /** Front montant / descendant du survol de la zone de dépôt. */
  onDropActiveChange?: (active: boolean) => void;
  /** Défaut : le réglage effectif des préférences. */
  reducedMotion?: boolean;
  /** Son + vibration intégrés (prise de carte, entrée dans la zone). Défaut true. */
  feedback?: boolean;
}

export interface CardPointerProps {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
  onLostPointerCapture: (e: ReactPointerEvent<HTMLElement>) => void;
}

export interface UseCardDragResult {
  drag: CardDragState;
  /** Vrai quand la zone doit s'illuminer (carte jouable au-dessus du plateau). */
  dropActive: boolean;
  /** Gestionnaires de pointeur à poser sur la carte. */
  getCardProps: (cardId: string) => CardPointerProps;
  /** Style à poser sur le conteneur positionné de la carte (transform du suivi). */
  getCardStyle: (cardId: string) => CSSProperties;
  /** Annule le geste en cours (retour élastique). */
  cancel: () => void;
}

interface DragOrigin {
  pointerId: number;
  cardId: string;
  x: number;
  y: number;
  t: number;
  el: HTMLElement;
  zone: DOMRect | null;
}

const IDLE: CardDragState = { cardId: null, phase: 'idle', dx: 0, dy: 0, over: false };

function inZone(x: number, y: number, zone: DOMRect | null): boolean {
  if (!zone) return false;
  return (
    x >= zone.left - DROP_PADDING &&
    x <= zone.right + DROP_PADDING &&
    y >= zone.top - DROP_PADDING &&
    y <= zone.bottom + DROP_PADDING
  );
}

export function useCardDrag(options: UseCardDragOptions): UseCardDragResult {
  const { reducedMotion: systemReduced } = usePrefs();
  const reducedMotion = options.reducedMotion ?? systemReduced;
  const enabled = options.enabled ?? true;
  const feedback = options.feedback ?? true;

  const [drag, setDrag] = useState<CardDragState>(IDLE);

  // Les rappels sont lus par référence : les gestionnaires restent stables et
  // les écouteurs globaux ne sont posés qu'une fois.
  const optsRef = useRef(options);
  optsRef.current = options;

  const originRef = useRef<DragOrigin | null>(null);
  const phaseRef = useRef<DragPhase>('idle');
  const overRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const returnTimerRef = useRef<number | null>(null);
  const pendingRef = useRef<{ dx: number; dy: number; over: boolean } | null>(null);

  const setPhase = useCallback((next: CardDragState) => {
    phaseRef.current = next.phase;
    setDrag(next);
  }, []);

  const clearTimers = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (returnTimerRef.current !== null) window.clearTimeout(returnTimerRef.current);
    rafRef.current = null;
    returnTimerRef.current = null;
    pendingRef.current = null;
  }, []);

  /** Notifie le front montant/descendant du survol de la zone. */
  const notifyOver = useCallback(
    (next: boolean, cardId: string) => {
      const active = next && optsRef.current.canPlay(cardId);
      if (active === overRef.current) return;
      overRef.current = active;
      optsRef.current.onDropActiveChange?.(active);
      if (active && feedback) haptics.buzz('drop-ready');
    },
    [feedback],
  );

  const releaseCapture = useCallback(() => {
    const o = originRef.current;
    if (!o) return;
    try {
      if (o.el.hasPointerCapture(o.pointerId)) o.el.releasePointerCapture(o.pointerId);
    } catch {
      /* le pointeur a déjà disparu */
    }
  }, []);

  const reset = useCallback(() => {
    clearTimers();
    originRef.current = null;
    overRef.current = false;
    setPhase(IDLE);
  }, [clearTimers, setPhase]);

  /** Retour élastique : on fige la position courante puis on la ramène à zéro. */
  const springBack = useCallback(() => {
    clearTimers();
    if (overRef.current) {
      overRef.current = false;
      optsRef.current.onDropActiveChange?.(false);
    }
    if (reducedMotion) {
      originRef.current = null;
      setPhase(IDLE);
      return;
    }
    phaseRef.current = 'returning';
    setDrag((s) => ({ ...s, phase: 'returning', over: false }));
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setDrag((s) => (s.phase === 'returning' ? { ...s, dx: 0, dy: 0 } : s));
    });
    returnTimerRef.current = window.setTimeout(() => {
      returnTimerRef.current = null;
      originRef.current = null;
      setPhase(IDLE);
    }, RETURN_MS);
  }, [clearTimers, reducedMotion, setPhase]);

  const cancel = useCallback(() => {
    if (!originRef.current) return;
    releaseCapture();
    springBack();
  }, [releaseCapture, springBack]);

  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;

  // Annulation sur perte de focus fenêtre, onglet masqué ou Échap.
  useEffect(() => {
    const onBlur = () => cancelRef.current();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') cancelRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelRef.current();
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // Nettoyage au démontage : jamais de rAF ni de timer orphelin.
  useEffect(() => clearTimers, [clearTimers]);

  const handleDown = useCallback(
    (cardId: string, e: ReactPointerEvent<HTMLElement>) => {
      if (!enabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (originRef.current) return; // un seul doigt à la fois
      clearTimers();

      const el = e.currentTarget;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* certains navigateurs refusent hors geste direct */
      }

      originRef.current = {
        pointerId: e.pointerId,
        cardId,
        x: e.clientX,
        y: e.clientY,
        t: typeof performance !== 'undefined' ? performance.now() : Date.now(),
        el,
        zone: optsRef.current.dropZoneRef?.current?.getBoundingClientRect() ?? null,
      };
      overRef.current = false;
      setPhase({ cardId, phase: 'pending', dx: 0, dy: 0, over: false });
    },
    [enabled, clearTimers, setPhase],
  );

  const handleMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const o = originRef.current;
      if (!o || o.pointerId !== e.pointerId) return;

      const dx = e.clientX - o.x;
      const dy = e.clientY - o.y;
      const over = inZone(e.clientX, e.clientY, o.zone);

      if (phaseRef.current === 'pending') {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return; // toujours un tap
        optsRef.current.onDragStart?.(o.cardId);
        if (feedback) haptics.buzz('card-pick');
        notifyOver(over, o.cardId);
        setPhase({ cardId: o.cardId, phase: 'dragging', dx, dy, over });
        return;
      }
      if (phaseRef.current !== 'dragging') return;

      notifyOver(over, o.cardId);

      // Coalescence par rAF : un seul rendu par image.
      pendingRef.current = { dx, dy, over };
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const p = pendingRef.current;
        if (!p || !originRef.current) return;
        setDrag((s) => (s.phase === 'dragging' ? { ...s, ...p } : s));
      });
    },
    [feedback, notifyOver, setPhase],
  );

  const handleUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const o = originRef.current;
      if (!o || o.pointerId !== e.pointerId) return;
      releaseCapture();

      const dist = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

      // 1 — tap simple : on ne joue pas, on laisse l'appelant décider.
      if (dist < DRAG_THRESHOLD && nowMs - o.t < TAP_MAX_MS) {
        const id = o.cardId;
        reset();
        optsRef.current.onTap(id);
        return;
      }

      // 2 — dépôt.
      const over = inZone(e.clientX, e.clientY, o.zone);
      if (over && optsRef.current.canPlay(o.cardId)) {
        const id = o.cardId;
        reset(); // la carte quitte la main immédiatement
        optsRef.current.onDrop(id);
        return;
      }

      optsRef.current.onReject?.(o.cardId, over ? 'unplayable' : 'outside');
      if (feedback) {
        sfx.play('invalid');
        haptics.buzz('invalid');
      }
      springBack();
    },
    [releaseCapture, reset, springBack, feedback],
  );

  const handleCancel = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const o = originRef.current;
      if (!o || o.pointerId !== e.pointerId) return;
      if (phaseRef.current === 'returning') return; // déjà en cours de retour
      releaseCapture();
      springBack();
    },
    [releaseCapture, springBack],
  );

  const getCardProps = useCallback(
    (cardId: string): CardPointerProps => ({
      onPointerDown: (e) => handleDown(cardId, e),
      onPointerMove: handleMove,
      onPointerUp: handleUp,
      onPointerCancel: handleCancel,
      onLostPointerCapture: handleCancel,
    }),
    [handleDown, handleMove, handleUp, handleCancel],
  );

  const getCardStyle = useCallback(
    (cardId: string): CSSProperties => {
      if (drag.cardId !== cardId) return {};
      if (drag.phase !== 'dragging' && drag.phase !== 'returning') return {};

      const tilt = reducedMotion
        ? 0
        : Math.max(-MAX_TILT, Math.min(MAX_TILT, drag.dx / TILT_DIVISOR));
      const scale = reducedMotion ? 1 : drag.over ? 1.1 : 1.06;
      return {
        transform: `translate3d(${drag.dx}px, ${drag.dy}px, 0) rotate(${tilt.toFixed(2)}deg) scale(${scale})`,
        transformOrigin: '50% 50%',
        transition:
          drag.phase === 'returning' && !reducedMotion
            ? `transform ${RETURN_MS}ms cubic-bezier(0.34, 1.56, 0.64, 1)`
            : 'none',
        zIndex: 200,
        cursor: 'grabbing',
        filter: 'drop-shadow(0 22px 26px rgba(0, 0, 0, 0.55))',
        willChange: 'transform',
        touchAction: 'none',
      };
    },
    [drag, reducedMotion],
  );

  const dropActive = useMemo(
    () =>
      drag.phase === 'dragging' &&
      drag.over &&
      drag.cardId !== null &&
      optsRef.current.canPlay(drag.cardId),
    [drag],
  );

  return { drag, dropActive, getCardProps, getCardStyle, cancel };
}
