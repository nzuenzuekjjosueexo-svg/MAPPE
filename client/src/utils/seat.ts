import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';

/**
 * Géométrie des places autour de la table ovale.
 *
 * Deux responsabilités, volontairement séparées :
 *  1. `rotateSeats` — l'ORDRE (qui est assis où, relativement à moi) ;
 *  2. `seatPositions` — la POSITION (où tombe chaque siège sur le feutre).
 *
 * Rien ici ne touche au DOM : ce sont des fonctions pures, sûres à appeler
 * pendant le rendu ou dans un `useMemo`.
 */

// ── Types ────────────────────────────────────────────────────────────────────

/** Direction du siège, vue depuis le centre de la table. */
export type SeatAnchor = 'bottom' | 'left' | 'top' | 'right' | 'top-left' | 'top-right';

/** Deux familles de gabarits seulement : le paysage mobile réutilise `desktop`. */
export type LayoutMode = 'desktop' | 'mobile';

/** Nombre de sièges réellement couvert par les tables de coordonnées. */
export type SeatCount = 2 | 3 | 4;

export interface SeatPos {
  /** % de la largeur de `.table-surface` (ou `'auto'` si ancré à droite). */
  left: string;
  /** % depuis le bord droit, pour les sièges latéraux droits. */
  right?: string;
  /** % de la hauteur de `.table-surface`. */
  top: string;
  /**
   * Transform complète, à poser en style inline.
   * Elle reprend `scale(var(--seat-scale))` parce que la règle `.seat` de
   * `styles.css` l'inclut déjà : un transform inline l'écraserait sinon.
   */
  transform: string;
  transformOrigin?: string;
  /** Direction du siège — pilote le décalage de la carte jouée. */
  anchor: SeatAnchor;
  /** Échelle propre à ce siège, à écrire dans `--seat-scale`. */
  scale: number;
  /**
   * Vecteur UNITAIRE pointant du siège vers le centre de la table.
   * Multiplié par une distance il ramène un élément vers le centre ; inversé,
   * il pousse la carte jouée vers son propriétaire.
   */
  toCenter: { x: number; y: number };
  /**
   * true ⇒ ce siège n'est pas posé sur le feutre dans ce gabarit.
   * Seul cas actuel : mon propre siège en mobile portrait, rendu dans la barre
   * de main. `anchor` reste renseigné pour que la zone de pli sache où pousser
   * ma carte.
   */
  hidden: boolean;
}

// ── 1. Rotation de l'ordre d'assise ──────────────────────────────────────────

/**
 * Pivote `playerOrder` pour que `selfId` soit à l'index 0 (= siège du bas).
 *
 * L'ordre relatif est préservé : le joueur suivant dans `playerOrder` reste le
 * siège suivant, donc le sens de rotation visuel est le sens de jeu
 * (horaire depuis le bas : bottom → left → top → right).
 *
 * Invariant : `rotateSeats(order, self)[0] === self` dès que `self` est dans
 * l'ordre. Un spectateur (ou une désynchro) reçoit l'ordre brut, jamais une
 * exception.
 */
export function rotateSeats(playerOrder: string[], selfId: string): string[] {
  const i = playerOrder.indexOf(selfId);
  if (i < 0) return [...playerOrder];
  return [...playerOrder.slice(i), ...playerOrder.slice(0, i)];
}

// ── 2. Tables de coordonnées ─────────────────────────────────────────────────

const DIAG = Math.SQRT1_2; // 0.7071… : composante d'un vecteur unitaire à 45°

/** Vecteur unitaire siège → centre, dérivé de l'ancre. */
const ANCHOR_TO_CENTER: Record<SeatAnchor, { x: number; y: number }> = {
  bottom: { x: 0, y: -1 },
  top: { x: 0, y: 1 },
  left: { x: 1, y: 0 },
  right: { x: -1, y: 0 },
  'top-left': { x: DIAG, y: DIAG },
  'top-right': { x: -DIAG, y: DIAG },
};

const SEAT_TRANSFORM = 'translate(-50%, -50%) scale(var(--seat-scale, 1))';
const SEAT_TRANSFORM_LEFT = 'translate(0, -50%) scale(var(--seat-scale, 1))';
const SEAT_TRANSFORM_RIGHT = 'translate(0, -50%) scale(var(--seat-scale, 1))';

function seat(
  left: number,
  top: number,
  anchor: SeatAnchor,
  scale: number,
  hidden = false,
): SeatPos {
  return {
    left: `${left}%`,
    top: `${top}%`,
    transform: SEAT_TRANSFORM,
    transformOrigin: 'center center',
    anchor,
    scale,
    toCenter: ANCHOR_TO_CENTER[anchor],
    hidden,
  };
}

function edgeSeat(
  edge: 'left' | 'right',
  insetPct: number,
  top: number,
  anchor: SeatAnchor,
  scale: number,
): SeatPos {
  return {
    left: edge === 'left' ? `${insetPct}%` : 'auto',
    right: edge === 'right' ? `${insetPct}%` : undefined,
    top: `${top}%`,
    transform: edge === 'left' ? SEAT_TRANSFORM_LEFT : SEAT_TRANSFORM_RIGHT,
    transformOrigin: edge === 'left' ? 'left center' : 'right center',
    anchor,
    scale,
    toCenter: ANCHOR_TO_CENTER[anchor],
    hidden: false,
  };
}

/**
 * Gabarits figés. L'index k est celui du k-ième siège APRÈS `rotateSeats`,
 * donc k = 0 est toujours le joueur local.
 */
export const SEAT_LAYOUTS: Record<LayoutMode, Record<SeatCount, SeatPos[]>> = {
  desktop: {
    2: [seat(50, 89.5, 'bottom', 1), seat(50, 10.5, 'top', 0.96)],
    3: [
      seat(50, 89.5, 'bottom', 1),
      edgeSeat('left', 2.2, 34, 'left', 0.92),
      edgeSeat('right', 2.2, 34, 'right', 0.92),
    ],
    4: [
      seat(50, 89.5, 'bottom', 1),
      edgeSeat('left', 2, 46, 'left', 0.92),
      seat(50, 10.5, 'top', 0.92),
      edgeSeat('right', 2, 46, 'right', 0.92),
    ],
  },
  // Mobile portrait : mon siège vit dans la barre de main, pas sur le feutre.
  mobile: {
    2: [seat(50, 97, 'bottom', 0.85, true), seat(50, 8, 'top', 0.9)],
    3: [
      seat(50, 97, 'bottom', 0.85, true),
      edgeSeat('left', 3, 15, 'top-left', 0.88),
      edgeSeat('right', 3, 15, 'top-right', 0.88),
    ],
    4: [
      seat(50, 97, 'bottom', 0.85, true),
      edgeSeat('left', 2.5, 24, 'left', 0.88),
      seat(50, 8, 'top', 0.9),
      edgeSeat('right', 2.5, 24, 'right', 0.88),
    ],
  },
};

/**
 * Positions des sièges pour `count` joueurs dans le gabarit `mode`.
 * `count` est borné à [2, 4] : une salle à 1 joueur (attente) réutilise le
 * gabarit 2 et n'en consomme que la première entrée.
 */
export function seatPositions(count: number, mode: LayoutMode): SeatPos[] {
  const n = Math.min(4, Math.max(2, Math.round(count || 0))) as SeatCount;
  return SEAT_LAYOUTS[mode][n];
}

/** Style inline prêt à poser sur l'élément `.seat`. */
export function seatStyle(pos: SeatPos): CSSProperties {
  return {
    left: pos.left,
    ...(pos.right !== undefined ? { right: pos.right } : {}),
    top: pos.top,
    transform: pos.transform,
    ...(pos.transformOrigin ? { transformOrigin: pos.transformOrigin } : {}),
    ['--seat-scale' as string]: String(pos.scale),
  } as CSSProperties;
}

// ── 3. Placement d'une carte dans le pli ─────────────────────────────────────

/**
 * Décalage constant, en px, de la carte jouée vers le siège de son
 * propriétaire. Calibré pour qu'aucune carte ni aucun nom de joueur ne se
 * chevauche dans le pli.
 */
export const TRICK_PUSH: Record<SeatAnchor, { dx: number; dy: number }> = {
  bottom: { dx: 0, dy: 64 },
  top: { dx: 0, dy: -64 },
  left: { dx: -80, dy: 0 },
  right: { dx: 80, dy: 0 },
  'top-left': { dx: -70, dy: -46 },
  'top-right': { dx: 70, dy: -46 },
};

/** FNV-1a 32 bits — pur, stable entre rendus, clients et sessions. */
export function stableHash(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Désordre DÉTERMINISTE léger d'une carte posée : rotation dans [−3°, +3°],
 * décalage dans [−2, +2] px pour conserver l'aspect naturel sans chevauchement.
 */
export function seatJitter(id: string): { rot: number; dx: number; dy: number } {
  const h = stableHash(id);
  return {
    rot: (h % 601) / 100 - 3,
    dx: ((h >>> 11) % 5) - 2,
    dy: ((h >>> 19) % 5) - 2,
  };
}

export interface TrickPlacement {
  tx: number;
  ty: number;
  rot: number;
}

/** Position finale d'une carte du pli : poussée vers son siège + désordre stable. */
export function placeTrickCard(cardId: string, anchor: SeatAnchor, pushScale = 1): TrickPlacement {
  const push = TRICK_PUSH[anchor];
  const j = seatJitter(cardId);
  return {
    tx: Math.round(push.dx * pushScale + j.dx),
    ty: Math.round(push.dy * pushScale + j.dy),
    rot: j.rot,
  };
}

// ── 4. Détection du gabarit ──────────────────────────────────────────────────

/**
 * Une SEULE requête média : le paysage mobile réutilise volontairement le
 * gabarit desktop (simplement réduit par `--seat-scale`), donc seul le portrait
 * étroit bascule en `'mobile'`.
 */
export const MOBILE_LAYOUT_QUERY = '(max-width: 767px) and (orientation: portrait)';

function readLayoutMode(): LayoutMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'desktop';
  try {
    return window.matchMedia(MOBILE_LAYOUT_QUERY).matches ? 'mobile' : 'desktop';
  } catch {
    return 'desktop';
  }
}

/** Suit le gabarit à chaud (rotation de l'appareil, redimensionnement). */
export function useLayoutMode(): LayoutMode {
  const [mode, setMode] = useState<LayoutMode>(readLayoutMode);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(MOBILE_LAYOUT_QUERY);
    const onChange = (e: MediaQueryListEvent) => setMode(e.matches ? 'mobile' : 'desktop');
    setMode(mq.matches ? 'mobile' : 'desktop');
    // Safari < 14 n'expose que addListener ; on privilégie l'API moderne.
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  return mode;
}
