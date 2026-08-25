import type { Card, RoomState, Suit } from '../types/game.js';
import { compareRanks, handSum } from '../game/cards.js';
import { getValidPlays, findLowestValidCard } from '../game/rules.js';

export type BotAction =
  | { type: 'dump_all' }
  | { type: 'play_card'; card: Card };

/** True when dumping all 5 cards is a reasonable opening (sum ≤ 21). */
export function shouldTryDumpAll(hand: Card[]): boolean {
  return hand.length === 5 && handSum(hand) <= 21;
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function suitCounts(hand: Card[]): Map<Suit, Card[]> {
  const map = new Map<Suit, Card[]>();
  for (const card of hand) {
    const list = map.get(card.suit) ?? [];
    list.push(card);
    map.set(card.suit, list);
  }
  return map;
}

/** Leader opening: medium card from the suit held most often, else random. */
export function pickLeaderCard(hand: Card[]): Card {
  if (hand.length === 0) {
    throw new Error('Main vide — impossible de mener.');
  }

  const bySuit = suitCounts(hand);
  let bestSuit: Suit | null = null;
  let bestCards: Card[] = [];

  for (const [suit, cards] of bySuit) {
    if (cards.length > bestCards.length) {
      bestSuit = suit;
      bestCards = cards;
    }
  }

  if (bestSuit && bestCards.length >= 2) {
    const sorted = [...bestCards].sort((a, b) => compareRanks(a.rank, b.rank));
    return sorted[Math.floor(sorted.length / 2)];
  }

  return pickRandom(hand);
}

function bestPlayedOfSuit(plays: Record<string, Card>, demandedSuit: Suit): Card | null {
  let best: Card | null = null;
  for (const card of Object.values(plays)) {
    if (card.suit !== demandedSuit) continue;
    if (!best || compareRanks(card.rank, best.rank) > 0) {
      best = card;
    }
  }
  return best;
}

function pickHighestOfSuit(cards: Card[]): Card {
  return cards.reduce((best, c) => (compareRanks(c.rank, best.rank) > 0 ? c : best));
}

/**
 * Follower: try to win with the lowest winning card when possible; otherwise dormir
 * (lowest valid). Falls back to AFK-safe lowest valid card.
 */
export function pickFollowerCard(
  hand: Card[],
  demandedSuit: Suit,
  plays: Record<string, Card>,
): Card {
  const valid = getValidPlays(hand, demandedSuit);
  if (valid.length === 0) {
    const fallback = findLowestValidCard(hand, demandedSuit);
    if (!fallback) throw new Error('Aucun coup valide pour le robot.');
    return fallback;
  }

  const currentBest = bestPlayedOfSuit(plays, demandedSuit);
  if (!currentBest) {
    return findLowestValidCard(hand, demandedSuit) ?? valid[0];
  }

  const canWin = valid.filter(
    (c) => c.suit === demandedSuit && compareRanks(c.rank, currentBest.rank) > 0,
  );

  if (canWin.length > 0) {
    return canWin.reduce((lowest, c) =>
      compareRanks(c.rank, lowest.rank) < 0 ? c : lowest,
    );
  }

  return findLowestValidCard(hand, demandedSuit) ?? valid[0];
}

/** Chooses dump_all or a card play for the bot in the current room state. */
export function decideBotAction(room: RoomState, botId: string): BotAction | null {
  const player = room.players[botId];
  if (!player || player.eliminated) return null;

  const turn = room.turn;
  const atGameStart = room.gamePhase === 'playing' && turn === null;

  if (atGameStart && shouldTryDumpAll(player.hand)) {
    return { type: 'dump_all' };
  }

  if (!turn || turn.isResolving) return null;
  if (turn.plays[botId]) return null;

  if (botId === turn.leaderId && turn.phase === 'waiting_leader') {
    if (shouldTryDumpAll(player.hand)) {
      return { type: 'dump_all' };
    }
    return { type: 'play_card', card: pickLeaderCard(player.hand) };
  }

  if (turn.phase === 'others_responding' && turn.demandedSuit && botId !== turn.leaderId) {
    return {
      type: 'play_card',
      card: pickFollowerCard(player.hand, turn.demandedSuit, turn.plays),
    };
  }

  return null;
}
