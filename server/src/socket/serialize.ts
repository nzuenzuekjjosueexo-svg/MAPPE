import type { Card, Rank, Suit } from '../types/game.js';
import { RANKS, SUITS } from '../types/game.js';

/** Plain card shape safe for Socket.io JSON serialization */
export interface SerializedCard {
  id: string;
  suit: Suit;
  rank: Rank;
}

export function serializeCard(card: Card): SerializedCard {
  return { id: card.id, suit: card.suit, rank: card.rank };
}

export function serializeCards(cards: Card[]): SerializedCard[] {
  return cards.map(serializeCard);
}

export function serializePlays(plays: Record<string, Card>): Record<string, SerializedCard> {
  return Object.fromEntries(
    Object.entries(plays).map(([playerId, card]) => [playerId, serializeCard(card)]),
  );
}

function isSuit(value: unknown): value is Suit {
  return typeof value === 'string' && (SUITS as readonly string[]).includes(value);
}

function isRank(value: unknown): value is Rank {
  return typeof value === 'number' && (RANKS as readonly number[]).includes(value as Rank);
}

/** Normalize and validate a card received from a client socket payload */
export function parseCard(input: unknown): Card | null {
  if (!input || typeof input !== 'object') return null;

  const raw = input as Record<string, unknown>;
  if (!isSuit(raw.suit) || !isRank(raw.rank)) return null;

  const id =
    typeof raw.id === 'string' && raw.id.length > 0
      ? raw.id
      : `${raw.suit}-${raw.rank}`;

  return { id, suit: raw.suit, rank: raw.rank };
}
