import { randomInt } from 'node:crypto';
import type { Card, Rank, Suit } from '../types/game.js';
import { RANKS, SUITS } from '../types/game.js';

export function cardId(suit: Suit, rank: Rank): string {
  return `${suit}-${rank}`;
}

export function createCard(suit: Suit, rank: Rank): Card {
  return { suit, rank, id: cardId(suit, rank) };
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(createCard(suit, rank));
    }
  }
  return deck;
}

export function cardsEqual(a: Card, b: Card): boolean {
  return a.suit === b.suit && a.rank === b.rank;
}

export function findCardInHand(hand: Card[], card: Card): number {
  return hand.findIndex((c) => cardsEqual(c, card));
}

export function handSum(hand: Card[]): number {
  return hand.reduce((sum, c) => sum + c.rank, 0);
}

export function countSevens(hand: Card[]): number {
  return hand.filter((c) => c.rank === 7).length;
}

/** Higher rank wins within the same suit */
export function compareRanks(a: Rank, b: Rank): number {
  return a - b;
}

export function compareCardsOfSuit(a: Card, b: Card, demandedSuit: Suit): number {
  const aMatches = a.suit === demandedSuit;
  const bMatches = b.suit === demandedSuit;

  if (aMatches && !bMatches) return 1;
  if (!aMatches && bMatches) return -1;
  if (!aMatches && !bMatches) return 0;
  return compareRanks(a.rank, b.rank);
}

export function shuffleDeck(deck: Card[]): Card[] {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function removeCardFromHand(hand: Card[], card: Card): Card[] {
  const index = findCardInHand(hand, card);
  if (index === -1) return hand;
  return [...hand.slice(0, index), ...hand.slice(index + 1)];
}
