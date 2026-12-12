import type { BotDifficulty, Card, RoomState, Suit } from '../types/game.js';
import { RANKS } from '../types/game.js';
import { compareRanks, countSevens, handSum } from '../game/cards.js';
import { getValidPlays, findLowestValidCard } from '../game/rules.js';

export type BotAction =
  | { type: 'triple_7' }
  | { type: 'dump_all' }
  | { type: 'play_card'; card: Card };

/** True when holding three 7s in hand. */
export function shouldDeclareTriple7(hand: Card[]): boolean {
  return countSevens(hand) >= 3;
}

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

/** Checks if `card` is currently unbeatable in `suit` given already played cards + own hand. */
function isMasterCard(
  card: Card,
  hand: readonly Card[],
  playedHistory: readonly Card[],
  currentPlays: Record<string, Card>,
): boolean {
  const seenHigher = new Set<number>();
  for (const c of [...hand, ...playedHistory, ...Object.values(currentPlays)]) {
    if (c.suit === card.suit && compareRanks(c.rank, card.rank) > 0) {
      seenHigher.add(c.rank);
    }
  }
  const higherRanksCount = RANKS.filter((r) => r > card.rank).length;
  return seenHigher.size >= higherRanksCount;
}

/** Picks a card to lead the trick depending on bot difficulty and card memory. */
export function pickLeaderCard(
  hand: Card[],
  difficulty: BotDifficulty = 'normal',
  playedHistory: readonly Card[] = [],
  turnNumber = 1,
): Card {
  if (hand.length === 0) {
    throw new Error('Main vide — impossible de mener.');
  }

  if (difficulty === 'easy') {
    return pickRandom(hand);
  }

  const bySuit = suitCounts(hand);

  if (difficulty === 'hard') {
    const nonThrees = hand.filter((c) => c.rank !== 3);
    const threes = hand.filter((c) => c.rank === 3);

    // Fin de manche (plis 4 ou 5) : tenter Kora/Rafale/Carnage au 3 si la voie est libre !
    if (turnNumber >= 4 && threes.length > 0) {
      for (const three of threes) {
        if (isMasterCard(three, hand, playedHistory, {})) {
          return three;
        }
      }
      // Dernier pli avec un 3 qui peut passer si les grosses cartes sont sorties
      if (turnNumber === 5) {
        return threes[0];
      }
    }

    // Jouer une carte maîtresse (autre qu'un 3 qu'on réserve pour la fin) pour garder l'initiative
    const masters = nonThrees
      .filter((c) => isMasterCard(c, hand, playedHistory, {}))
      .sort((a, b) => compareRanks(a.rank, b.rank));
    if (masters.length > 0) {
      return masters[0];
    }

    // Sinon choisir une carte intermédiaire de la couleur la plus longue (hors 3 si possible)
    let bestSuitCards: Card[] = [];
    for (const cards of bySuit.values()) {
      const pool = cards.filter((c) => c.rank !== 3);
      if (pool.length > bestSuitCards.length) {
        bestSuitCards = pool;
      }
    }
    if (bestSuitCards.length > 0) {
      const sorted = [...bestSuitCards].sort((a, b) => compareRanks(a.rank, b.rank));
      return sorted[Math.floor(sorted.length / 2)];
    }

    return nonThrees.length > 0
      ? [...nonThrees].sort((a, b) => compareRanks(a.rank, b.rank))[0]
      : threes[0];
  }

  // 'normal' difficulty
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

/**
 * Follower: try to win with the lowest winning card when possible; otherwise dormir
 * (lowest valid). Hard bots preserve a 3 when losing or discarding off-suit and
 * consider card memory + last-player advantage.
 */
export function pickFollowerCard(
  hand: Card[],
  demandedSuit: Suit,
  plays: Record<string, Card>,
  difficulty: BotDifficulty = 'normal',
  playedHistory: readonly Card[] = [],
  remainingResponders = 1,
): Card {
  const valid = getValidPlays(hand, demandedSuit);
  if (valid.length === 0) {
    const fallback = findLowestValidCard(hand, demandedSuit);
    if (!fallback) throw new Error('Aucun coup valide pour le robot.');
    return fallback;
  }

  if (difficulty === 'easy') {
    if (Math.random() < 0.45) {
      return pickRandom(valid);
    }
    return findLowestValidCard(hand, demandedSuit) ?? valid[0];
  }

  const currentBest = bestPlayedOfSuit(plays, demandedSuit);
  if (!currentBest) {
    return findLowestValidCard(hand, demandedSuit) ?? valid[0];
  }

  const canWin = valid
    .filter((c) => c.suit === demandedSuit && compareRanks(c.rank, currentBest.rank) > 0)
    .sort((a, b) => compareRanks(a.rank, b.rank));

  if (difficulty === 'hard') {
    if (canWin.length > 0) {
      // Si je suis le dernier à parler, je prends au plus juste ; sinon si j'ai une carte maîtresse sûre ou la plus petite gagnante
      if (remainingResponders <= 1) {
        return canWin[0];
      }
      const unbeatable = canWin.find((c) => isMasterCard(c, hand, playedHistory, plays));
      return unbeatable ?? canWin[canWin.length - 1];
    }

    // Je ne peux pas gagner : « dormir » ou « pisser » intelligemment en préservant un 3 s'il y en a un autre
    const hasDemandedSuit = valid.some((c) => c.suit === demandedSuit);
    if (hasDemandedSuit) {
      const nonThree = valid.filter((c) => c.rank !== 3).sort((a, b) => compareRanks(a.rank, b.rank));
      return nonThree[0] ?? valid[0];
    }

    // Pisser hors-couleur : préserver les 3 et couleurs longues, défausser les cartes isolées de faible valeur stratégique
    const nonThrees = valid.filter((c) => c.rank !== 3);
    if (nonThrees.length > 0) {
      const counts = suitCounts(hand);
      return [...nonThrees].sort((a, b) => {
        const aLen = counts.get(a.suit)?.length ?? 1;
        const bLen = counts.get(b.suit)?.length ?? 1;
        if (aLen !== bLen) return aLen - bLen;
        return compareRanks(a.rank, b.rank);
      })[0];
    }
  }

  if (canWin.length > 0) {
    return canWin[0];
  }

  return findLowestValidCard(hand, demandedSuit) ?? valid[0];
}

/** Chooses triple_7, dump_all or a card play for the bot in the current room state. */
export function decideBotAction(room: RoomState, botId: string): BotAction | null {
  const player = room.players[botId];
  if (!player || player.eliminated) return null;

  const difficulty = room.botDifficulty ?? 'normal';
  const playedHistory = room.playedCardsHistory ?? [];

  const turn = room.turn;
  const atGameStart = room.gamePhase === 'playing' && turn === null;

  if (atGameStart && shouldDeclareTriple7(player.hand)) {
    if (difficulty !== 'easy' || Math.random() >= 0.45) {
      return { type: 'triple_7' };
    }
  }

  if (atGameStart && shouldTryDumpAll(player.hand)) {
    if (difficulty !== 'easy' || Math.random() >= 0.35) {
      return { type: 'dump_all' };
    }
  }

  if (!turn || turn.isResolving) return null;
  if (turn.plays[botId]) return null;

  if (botId === turn.leaderId && turn.phase === 'waiting_leader') {
    if (shouldDeclareTriple7(player.hand) && (difficulty !== 'easy' || Math.random() >= 0.45)) {
      return { type: 'triple_7' };
    }
    if (shouldTryDumpAll(player.hand)) {
      if (difficulty !== 'easy' || Math.random() >= 0.35) {
        return { type: 'dump_all' };
      }
    }
    return {
      type: 'play_card',
      card: pickLeaderCard(player.hand, difficulty, playedHistory, turn.turnNumber),
    };
  }

  if (turn.phase === 'others_responding' && turn.demandedSuit && botId !== turn.leaderId) {
    if (shouldDeclareTriple7(player.hand) && (difficulty !== 'easy' || Math.random() >= 0.45)) {
      return { type: 'triple_7' };
    }
    const activePlayers = room.playerOrder.filter((id) => !room.players[id]?.eliminated);
    const remainingResponders = activePlayers.filter(
      (id) => id !== turn.leaderId && !turn.plays[id],
    ).length;

    return {
      type: 'play_card',
      card: pickFollowerCard(
        player.hand,
        turn.demandedSuit,
        turn.plays,
        difficulty,
        playedHistory,
        remainingResponders,
      ),
    };
  }

  return null;
}
