import type { Rank, Suit } from '../types';

/**
 * Géométrie des pips d'une carte réaliste.
 *
 * Deux repères :
 *  - repère carte : `viewBox="0 0 630 880"` (63 × 88 mm × 10) ;
 *  - repère champ de pips : normalisé 0..1 sur les CENTRES des pips extrêmes.
 */

export interface Pip {
  /** 0 = colonne gauche, 0.5 = colonne centrale, 1 = colonne droite. */
  x: number;
  /** 0 = rangée haute, 1 = rangée basse. */
  y: number;
  /** true ⇔ y > 0.5 : pip imprimé tête-bêche (rotation 180°). */
  flip: boolean;
}

/** Rectangle des CENTRES de pips, en unités du viewBox 630 × 880. */
export const PIP_FIELD = { x: 154, y: 136, w: 322, h: 608 } as const;
// colonnes de centres : 154 | 315 | 476   (0.2444w | 0.5w | 0.7556w)
// rangées de centres  : 136 … 744         (0.1545h … 0.8455h)

/** Diamètre nominal d'un pip (0.1508 × largeur de carte). */
export const PIP_SIZE = 95;

/** Facteur d'échelle à appliquer à un glyphe dessiné dans un viewBox 100 × 100. */
export const PIP_SCALE = PIP_SIZE / 100;

/** Convertit une position normalisée du champ de pips en coordonnées carte. */
export function pipToCard(u: number, v: number): { cx: number; cy: number } {
  return {
    cx: PIP_FIELD.x + u * PIP_FIELD.w,
    cy: PIP_FIELD.y + v * PIP_FIELD.h,
  };
}

const T = 1 / 3;
const S = 2 / 3;

/**
 * Disposition réelle des pips, rangs 3 à 9.
 * Règle de retournement : `flip = y > 0.5` (un pip exactement à 0.5 reste droit).
 * Invariant : `PIP_LAYOUT[r].length === r`.
 */
export const PIP_LAYOUT: Record<Rank, readonly Pip[]> = {
  // 3 — colonne centrale : haut / milieu / bas
  3: [
    { x: 0.5, y: 0, flip: false },
    { x: 0.5, y: 0.5, flip: false },
    { x: 0.5, y: 1, flip: true },
  ],
  // 4 — quatre coins
  4: [
    { x: 0, y: 0, flip: false },
    { x: 1, y: 0, flip: false },
    { x: 0, y: 1, flip: true },
    { x: 1, y: 1, flip: true },
  ],
  // 5 — quatre coins + centre
  5: [
    { x: 0, y: 0, flip: false },
    { x: 1, y: 0, flip: false },
    { x: 0.5, y: 0.5, flip: false },
    { x: 0, y: 1, flip: true },
    { x: 1, y: 1, flip: true },
  ],
  // 6 — deux colonnes de trois
  6: [
    { x: 0, y: 0, flip: false },
    { x: 1, y: 0, flip: false },
    { x: 0, y: 0.5, flip: false },
    { x: 1, y: 0.5, flip: false },
    { x: 0, y: 1, flip: true },
    { x: 1, y: 1, flip: true },
  ],
  // 7 — le 6 + un pip central droit au quart supérieur
  7: [
    { x: 0, y: 0, flip: false },
    { x: 1, y: 0, flip: false },
    { x: 0.5, y: 0.25, flip: false },
    { x: 0, y: 0.5, flip: false },
    { x: 1, y: 0.5, flip: false },
    { x: 0, y: 1, flip: true },
    { x: 1, y: 1, flip: true },
  ],
  // 8 — le 6 + deux pips centraux (quart haut droit, quart bas retourné)
  8: [
    { x: 0, y: 0, flip: false },
    { x: 1, y: 0, flip: false },
    { x: 0.5, y: 0.25, flip: false },
    { x: 0, y: 0.5, flip: false },
    { x: 1, y: 0.5, flip: false },
    { x: 0.5, y: 0.75, flip: true },
    { x: 0, y: 1, flip: true },
    { x: 1, y: 1, flip: true },
  ],
  // 9 — deux colonnes de quatre (tiers) + un centre droit
  9: [
    { x: 0, y: 0, flip: false },
    { x: 1, y: 0, flip: false },
    { x: 0, y: T, flip: false },
    { x: 1, y: T, flip: false },
    { x: 0.5, y: 0.5, flip: false },
    { x: 0, y: S, flip: true },
    { x: 1, y: S, flip: true },
    { x: 0, y: 1, flip: true },
    { x: 1, y: 1, flip: true },
  ],
};

/**
 * Glyphes de couleur — viewBox `0 0 100 100`, centrés sur (50, 50).
 * `fill-rule` par défaut (nonzero) : le trèfle est une union pleine, sans trou.
 */
export const SUIT_PATHS: Record<Suit, string> = {
  heart:
    'M50 90C22 68 6 52 6 34 6 18 18 8 31 8c9 0 15 4 19 12 4-8 10-12 19-12 13 0 25 10 25 26 0 18-16 34-44 56z',
  diamond: 'M50 4 88 50 50 96 12 50z',
  spade:
    'M50 6c0 0-38 30-38 52 0 13 10 21 21 21 7 0 12-3 15-8-1 11-6 18-15 23h34c-9-5-14-12-15-23 3 5 8 8 15 8 11 0 21-8 21-21C88 36 50 6 50 6z',
  club:
    'M31 26a19 19 0 1 0 38 0a19 19 0 1 0-38 0' +
    'M7 58a19 19 0 1 0 38 0a19 19 0 1 0-38 0' +
    'M55 58a19 19 0 1 0 38 0a19 19 0 1 0-38 0' +
    'M46 54c0 19-4 33-13 41h34c-9-8-13-22-13-41z',
};

/**
 * Transform SVG complet d'un pip : `translate(centre) → rotate → scale → recentrage`.
 * Ne JAMAIS inverser l'ordre.
 */
export function pipTransform(p: Pip): string {
  const { cx, cy } = pipToCard(p.x, p.y);
  return `translate(${cx} ${cy}) rotate(${p.flip ? 180 : 0}) scale(${PIP_SCALE}) translate(-50 -50)`;
}

/**
 * Aléa DÉTERMINISTE dérivé de l'identifiant de carte (hash FNV-1a).
 * Indispensable : une valeur tirée au render changerait à chaque re-render.
 *
 * @returns `rot` en degrés (−5 … +5, au dixième) et `dx` en px (−4 … +4).
 */
export function cardJitter(id: string): { rot: number; dx: number } {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const a = ((h >>> 0) % 1000) / 1000;
  const b = ((h >>> 10) % 1000) / 1000;
  return { rot: Math.round((a * 10 - 5) * 10) / 10, dx: Math.round(b * 8 - 4) };
}
