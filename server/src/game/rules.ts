import type { Card, RoomState, Suit } from '../types/game.js';
import { compareRanks, countSevens, handSum } from './cards.js';
import { getActivePlayerIds } from './room.js';

/**
 * Triple 7: three 7s at game start — absolute instant win (beats dump-all).
 * Returns the winning player id if any, otherwise null.
 */
export function checkTriple7AtStart(room: RoomState): string | null {
  for (const playerId of getActivePlayerIds(room)) {
    const hand = room.players[playerId].hand;
    if (countSevens(hand) >= 3) {
      return playerId;
    }
  }
  return null;
}

export interface DumpAllOutcome {
  playerId: string;
  won: boolean;
  eliminated: boolean;
  sum: number;
}

/**
 * "Tout déposer" at game start or start of own turn as leader.
 * Sum <= 21 → instant win; sum > 21 → eliminated.
 */
export function evaluateDumpAll(hand: Card[]): DumpAllOutcome | null {
  if (hand.length !== 5) return null;
  const sum = handSum(hand);
  return {
    playerId: '',
    won: sum <= 21,
    eliminated: sum > 21,
    sum,
  };
}

/**
 * Valid plays: must follow demanded suit if held; otherwise any card ("pisser").
 * "Dormir" is allowed — player may voluntarily play a lower card of the suit.
 */
export function getValidPlays(hand: Card[], demandedSuit: Suit): Card[] {
  const ofSuit = hand.filter((c) => c.suit === demandedSuit);
  if (ofSuit.length > 0) return ofSuit;
  return [...hand];
}

/**
 * AFK auto-play: lowest rank among valid plays (tie-break: suit order).
 */
export function findLowestValidCard(hand: Card[], demandedSuit: Suit): Card | null {
  const valid = getValidPlays(hand, demandedSuit);
  if (valid.length === 0) return null;

  return valid.reduce((lowest, card) => {
    const rankCmp = compareRanks(card.rank, lowest.rank);
    if (rankCmp < 0) return card;
    if (rankCmp > 0) return lowest;
    return card.suit < lowest.suit ? card : lowest;
  });
}

export interface TrickWinnerResult {
  winnerId: string;
  winningCard: Card;
}

/**
 * Highest card OF DEMANDED SUIT among played cards wins the trick.
 * Only players who followed suit compete; if only the leader played the suit, leader wins.
 */
export function determineTrickWinner(
  plays: Record<string, Card>,
  demandedSuit: Suit,
  leaderId: string,
): TrickWinnerResult {
  let winnerId = leaderId;
  let winningCard = plays[leaderId];

  for (const [playerId, card] of Object.entries(plays)) {
    if (card.suit !== demandedSuit) continue;
    if (compareRanks(card.rank, winningCard.rank) > 0) {
      winnerId = playerId;
      winningCard = card;
    }
  }

  if (!winningCard) {
    throw new Error('Aucune carte jouée pour déterminer le vainqueur du pli.');
  }

  return { winnerId, winningCard };
}
