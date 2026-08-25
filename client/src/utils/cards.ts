import type { Card, Suit } from '../types';

export { PACE_MULT } from '../prefs/prefs';
export type { Pace } from '../prefs/prefs';

export const SUIT_LABELS: Record<Suit, string> = {
  heart: 'Cœur',
  diamond: 'Carreau',
  club: 'Trèfle',
  spade: 'Pique',
};

export const SUIT_SYMBOLS: Record<Suit, string> = {
  heart: '♥',
  diamond: '♦',
  club: '♣',
  spade: '♠',
};

/** Classic card colors: red for Cœur/Carreau, black for Trèfle/Pique. */
export const SUIT_COLORS: Record<Suit, string> = {
  heart: '#dc2626',
  diamond: '#dc2626',
  club: '#15151f',
  spade: '#15151f',
};

/** Readable suit colors for UI placed on dark backgrounds (not on a white card). */
export const SUIT_COLORS_ON_DARK: Record<Suit, string> = {
  heart: '#f87171',
  diamond: '#f87171',
  club: '#e2e8f0',
  spade: '#e2e8f0',
};

/** Encre des pips sur la face blanche d'une carte réaliste (rouge / noir d'imprimerie). */
export const PIP_RED = '#c1121f';
export const PIP_BLACK = '#14161d';

/** Encre du pip selon la couleur — miroir de PIP_RED / PIP_BLACK. */
export const PIP_INK: Record<Suit, string> = {
  heart: PIP_RED,
  diamond: PIP_RED,
  club: PIP_BLACK,
  spade: PIP_BLACK,
};

/**
 * Réglage système « réduire les animations ».
 * Durée effective côté JS : `prefersReducedMotion() ? 0 : base * PACE_MULT[pace]`.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Fixed neon accent used for selection/playable highlights (suit-independent). */
export const CARD_ACCENT = '#22d3ee';
export const CARD_ACCENT_GLOW = 'rgba(34, 211, 238, 0.6)';

export const WIN_REASON_LABELS: Record<string, string> = {
  dump_all: 'Tout déposer',
  triple_7: 'Triple 7',
  last_trick: 'Dernier pli',
};

export function cardsEqual(a: Card, b: Card): boolean {
  return a.suit === b.suit && a.rank === b.rank;
}

/** Plain card payload for Socket.io — no React/DOM extras */
export function serializeCardForSocket(card: Card): Card {
  return { id: card.id, suit: card.suit, rank: card.rank };
}

export function getValidPlays(hand: Card[], demandedSuit: Suit): Card[] {
  const ofSuit = hand.filter((c) => c.suit === demandedSuit);
  if (ofSuit.length > 0) return ofSuit;
  return hand;
}
