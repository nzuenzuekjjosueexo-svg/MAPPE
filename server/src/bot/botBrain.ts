import type { BotDifficulty, Card, RoomState, Suit } from '../types/game.js';
import { RANKS } from '../types/game.js';
import { compareRanks, countSevens, handSum } from '../game/cards.js';
import { getValidPlays, findLowestValidCard } from '../game/rules.js';
import {
  deriveAdaptiveBotTuning,
  type AdaptiveBotTuning,
} from './playerProfileAnalyzer.js';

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

function isNinePlayedOnTable(
  suit: Suit,
  playedHistory: readonly Card[],
  currentPlays: Record<string, Card>,
): boolean {
  return [...playedHistory, ...Object.values(currentPlays)].some(
    (c) => c.suit === suit && c.rank === 9,
  );
}

/** Picks a card to lead the trick depending on bot difficulty, card memory, and player adaptation. */
export function pickLeaderCard(
  hand: Card[],
  difficulty: BotDifficulty = 'normal',
  playedHistory: readonly Card[] = [],
  turnNumber = 1,
  adaptive?: AdaptiveBotTuning,
): Card {
  if (hand.length === 0) {
    throw new Error('Main vide — impossible de mener.');
  }

  const bySuit = suitCounts(hand);

  if (difficulty === 'easy') {
    const mistakeRate = adaptive?.effectiveMistakeRate ?? 0.55;
    if (Math.random() < mistakeRate) {
      return pickRandom(hand);
    }
    const nonThrees = hand.filter((c) => c.rank !== 3);
    const pool = nonThrees.length > 0 ? nonThrees : hand;
    const sorted = [...pool].sort((a, b) => compareRanks(a.rank, b.rank));
    return sorted[Math.floor(sorted.length / 2)];
  }

  if (difficulty === 'hard') {
    const nonThrees = hand.filter((c) => c.rank !== 3);
    const threes = hand.filter((c) => c.rank === 3);
    const counterKora = adaptive?.counterKoraWeight ?? 0;
    const baitHigh = adaptive?.baitHighCardWeight ?? 0;
    const aggPressure = adaptive?.aggressionPressure ?? 0;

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

    // Adaptation contre joueur agressif (qui claque ses 8/9 très tôt) :
    // aux tours 1-2, on appâte avec une carte intermédiaire (5..7) d'une couleur où le 9 n'est pas tombé.
    if (turnNumber <= 2 && baitHigh >= 0.6) {
      const baitCandidates = nonThrees
        .filter(
          (c) =>
            c.rank >= 5 &&
            c.rank <= 7 &&
            !isNinePlayedOnTable(c.suit, playedHistory, {}),
        )
        .sort((a, b) => compareRanks(b.rank, a.rank));
      if (baitCandidates.length > 0) {
        return baitCandidates[0];
      }
    }

    // Jouer une carte maîtresse (hors 3 réservé pour la fin) pour garder l'initiative.
    // Contre un chasseur de Kora au tour 3, prendre le contrôle devient prioritaire.
    const masters = nonThrees
      .filter((c) => isMasterCard(c, hand, playedHistory, {}))
      .sort((a, b) => compareRanks(a.rank, b.rank));
    if (masters.length > 0 && (turnNumber === 3 || counterKora < 0.8 || baitHigh < 0.75)) {
      return masters[0];
    }

    // Contre un joueur passif (`aggressionPressure > 0.35`), forcer les plis tôt avec la plus forte non-3.
    if (aggPressure >= 0.35 && turnNumber <= 3 && nonThrees.length > 0) {
      const strong = [...nonThrees].sort((a, b) => compareRanks(b.rank, a.rank));
      if (strong[0].rank >= 7) {
        return strong[0];
      }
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

  // 'normal' difficulty (évolutive selon l'observation du joueur)
  const mistakeRate = adaptive?.effectiveMistakeRate ?? 0;
  if (mistakeRate > 0 && Math.random() < mistakeRate * 0.5) {
    return pickRandom(hand);
  }

  const counterKora = adaptive?.counterKoraWeight ?? 0;
  if (turnNumber >= 4 && counterKora >= 0.5) {
    const masterThree = hand.find(
      (c) => c.rank === 3 && isMasterCard(c, hand, playedHistory, {}),
    );
    if (masterThree) return masterThree;
  }

  let bestSuit: Suit | null = null;
  let bestCards: Card[] = [];

  for (const [suit, cards] of bySuit) {
    if (cards.length > bestCards.length) {
      bestSuit = suit;
      bestCards = cards;
    }
  }

  if (bestSuit && bestCards.length >= 2) {
    const nonThreeBest = bestCards.filter((c) => c.rank !== 3);
    const pool = nonThreeBest.length > 0 && counterKora >= 0.4 ? nonThreeBest : bestCards;
    const sorted = [...pool].sort((a, b) => compareRanks(a.rank, b.rank));
    return sorted[Math.floor(sorted.length / 2)];
  }

  if ((adaptive?.aggressionPressure ?? 0) >= 0.25) {
    const nonThrees = hand.filter((c) => c.rank !== 3);
    if (nonThrees.length > 0) {
      return [...nonThrees].sort((a, b) => compareRanks(b.rank, a.rank))[0];
    }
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
 * consider card memory + last-player advantage + adaptive opponent counters.
 */
export function pickFollowerCard(
  hand: Card[],
  demandedSuit: Suit,
  plays: Record<string, Card>,
  difficulty: BotDifficulty = 'normal',
  playedHistory: readonly Card[] = [],
  remainingResponders = 1,
  adaptive?: AdaptiveBotTuning,
): Card {
  const valid = getValidPlays(hand, demandedSuit);
  if (valid.length === 0) {
    const fallback = findLowestValidCard(hand, demandedSuit);
    if (!fallback) throw new Error('Aucun coup valide pour le robot.');
    return fallback;
  }

  if (difficulty === 'easy') {
    const mistakeRate = adaptive?.effectiveMistakeRate ?? 0.45;
    if (Math.random() < mistakeRate) {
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
    const counterKora = adaptive?.counterKoraWeight ?? 0;
    const baitHigh = adaptive?.baitHighCardWeight ?? 0;
    const trickHasThree = Object.values(plays).some((c) => c.rank === 3);

    if (canWin.length > 0) {
      // Si dernier à parler OU s'il faut contrer un 3 déjà posé : prendre au plus juste.
      if (remainingResponders <= 1 || trickHasThree) {
        return canWin[0];
      }
      // Contre un joueur qui surjoue ses grosses cartes : gagner juste ce qu'il faut si on a le choix,
      // tout en gardant le plus gros atout pour la fin.
      if (baitHigh >= 0.6 && canWin.length >= 2) {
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

    // Pisser hors-couleur : préserver les 3 et couleurs longues (et garder des stoppeurs moyens contre un chasseur de Kora)
    const nonThrees = valid.filter((c) => c.rank !== 3);
    if (nonThrees.length > 0) {
      const counts = suitCounts(hand);
      return [...nonThrees].sort((a, b) => {
        const aLen = counts.get(a.suit)?.length ?? 1;
        const bLen = counts.get(b.suit)?.length ?? 1;
        if (counterKora >= 0.6 && a.rank !== b.rank) {
          // Garder les 6/7/8 comme coupe-circuit, défausser les petites 4/5 isolées d'abord
          if (a.rank <= 5 && b.rank >= 6) return -1;
          if (b.rank <= 5 && a.rank >= 6) return 1;
        }
        if (aLen !== bLen) return aLen - bLen;
        return compareRanks(a.rank, b.rank);
      })[0];
    }
  }

  // 'normal' difficulty
  if (canWin.length > 0) {
    const mistakeRate = adaptive?.effectiveMistakeRate ?? 0;
    if (mistakeRate > 0 && Math.random() < mistakeRate * 0.6) {
      return findLowestValidCard(hand, demandedSuit) ?? valid[0];
    }
    return canWin[0];
  }

  // En Normal adaptatif, évite de gaspiller un 3 quand il peut dormir dans la couleur avec une autre carte.
  if ((adaptive?.counterKoraWeight ?? 0) >= 0.4) {
    const nonThree = valid
      .filter((c) => c.suit === demandedSuit && c.rank !== 3)
      .sort((a, b) => compareRanks(a.rank, b.rank));
    if (nonThree.length > 0) return nonThree[0];
  }

  return findLowestValidCard(hand, demandedSuit) ?? valid[0];
}

/** Chooses triple_7, dump_all or a card play for the bot in the current room state. */
export function decideBotAction(room: RoomState, botId: string): BotAction | null {
  const player = room.players[botId];
  if (!player || player.eliminated) return null;

  const difficulty = room.botDifficulty ?? 'normal';
  const playedHistory = room.playedCardsHistory ?? [];
  const adaptive = deriveAdaptiveBotTuning(room.adaptiveBotProfile, difficulty);
  const easyPassChance = Math.max(0.25, Math.min(0.65, adaptive.effectiveMistakeRate));

  const turn = room.turn;
  const atGameStart = room.gamePhase === 'playing' && turn === null;

  if (atGameStart && shouldDeclareTriple7(player.hand)) {
    if (difficulty !== 'easy' || Math.random() >= easyPassChance * 0.8) {
      return { type: 'triple_7' };
    }
  }

  if (atGameStart && shouldTryDumpAll(player.hand)) {
    if (difficulty !== 'easy' || Math.random() >= easyPassChance * 0.7) {
      return { type: 'dump_all' };
    }
  }

  if (!turn || turn.isResolving) return null;
  if (turn.plays[botId]) return null;

  if (botId === turn.leaderId && turn.phase === 'waiting_leader') {
    if (shouldDeclareTriple7(player.hand) && (difficulty !== 'easy' || Math.random() >= easyPassChance * 0.8)) {
      return { type: 'triple_7' };
    }
    if (shouldTryDumpAll(player.hand)) {
      if (difficulty !== 'easy' || Math.random() >= easyPassChance * 0.7) {
        return { type: 'dump_all' };
      }
    }
    return {
      type: 'play_card',
      card: pickLeaderCard(player.hand, difficulty, playedHistory, turn.turnNumber, adaptive),
    };
  }

  if (turn.phase === 'others_responding' && turn.demandedSuit && botId !== turn.leaderId) {
    if (shouldDeclareTriple7(player.hand) && (difficulty !== 'easy' || Math.random() >= easyPassChance * 0.8)) {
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
        adaptive,
      ),
    };
  }

  return null;
}
