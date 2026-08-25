/**
 * Coups spéciaux — Kora, Rafale, Carnage.
 *
 * ── La règle ────────────────────────────────────────────────────────────────
 * Un coup spécial se déclenche quand un joueur MÈNE un pli avec une carte de
 * valeur 3 (n'importe quelle couleur) et que PERSONNE ne le dépasse : le 3 est
 * la carte la plus faible du jeu, donc le remporter signifie qu'aucun adversaire
 * n'a pu suivre la couleur demandée. C'est le coup d'éclat du jeu.
 *
 * Seuls les DERNIERS plis comptent, et la série doit se terminer sur le tout
 * dernier pli — c'est lui qui décide de la partie :
 *
 *   Kora     1 pénalité   3 imbattu au 5ᵉ tour              +5  auteur / −5  cible
 *   Rafale   2 pénalités  3 imbattus aux 4ᵉ et 5ᵉ tours     +12 auteur / −10 cible
 *   Carnage  3 pénalités  3 imbattus aux 3ᵉ, 4ᵉ et 5ᵉ tours +25 auteur / −20 cible
 *
 * Un 3 imbattu au 2ᵉ tour ne vaut rien : il n'ouvre une série que si les tours
 * suivants sont eux aussi remportés au 3, jusqu'au dernier.
 *
 * ── Portée ──────────────────────────────────────────────────────────────────
 * Les transferts sont calculés EN SUS du barème standard (+10 / pénalité de
 * rang) et s'appliquent uniquement à une partie qui va jusqu'au dernier pli
 * (`win_reason = 'last_trick'`). Un « Tout déposer » ou un Triple 7 interrompt
 * la partie avant : aucune série ne peut aboutir.
 *
 * Module PUR : aucun accès base, aucun socket.
 */

import type { Card, RoomState } from '../types/game.js';

/** La valeur qui déclenche un coup spécial. */
export const KORA_RANK = 3;

export type SpecialMoveKind = 'kora' | 'rafale' | 'carnage';

export interface SpecialMoveDefinition {
  kind: SpecialMoveKind;
  label: string;
  /** Nombre de 3 imbattus consécutifs requis. */
  penalties: number;
  /** Trophées ajoutés à l'auteur. */
  authorBonus: number;
  /** Trophées retirés à CHAQUE cible (valeur négative). */
  targetPenalty: number;
  /** Phrase affichée par le client sous le titre. */
  hint: string;
}

/**
 * Indexé par nombre de pénalités. L'ordre est significatif : la détection
 * retient toujours la plus longue série valide.
 */
export const SPECIAL_MOVES: readonly SpecialMoveDefinition[] = [
  {
    kind: 'kora',
    label: 'KORA',
    penalties: 1,
    authorBonus: 5,
    targetPenalty: -5,
    hint: 'Un 3 imbattu au dernier tour.',
  },
  {
    kind: 'rafale',
    label: 'RAFALE',
    penalties: 2,
    authorBonus: 12,
    targetPenalty: -10,
    hint: 'Deux 3 imbattus d’affilée.',
  },
  {
    kind: 'carnage',
    label: 'CARNAGE',
    penalties: 3,
    authorBonus: 25,
    targetPenalty: -20,
    hint: 'Trois 3 imbattus d’affilée.',
  },
];

const BY_PENALTIES = new Map<number, SpecialMoveDefinition>(
  SPECIAL_MOVES.map((m) => [m.penalties, m]),
);

/** Série la plus longue reconnue par le barème (au-delà, on plafonne dessus). */
export const MAX_SPECIAL_PENALTIES = Math.max(...SPECIAL_MOVES.map((m) => m.penalties));

/** Définition d'un coup spécial à partir du nombre de 3 imbattus consécutifs. */
export function specialMoveForStreak(streak: number): SpecialMoveDefinition | null {
  if (streak <= 0) return null;
  return BY_PENALTIES.get(Math.min(streak, MAX_SPECIAL_PENALTIES)) ?? null;
}

/**
 * Le pli qui vient d'être remporté est-il un « 3 imbattu » ?
 * Le gagnant doit être le MENEUR (il a imposé la couleur) et sa carte doit être
 * un 3. Si un adversaire avait pu suivre avec un 4 ou plus, il aurait gagné :
 * remporter le pli avec un 3 prouve donc qu'aucun n'a suivi.
 */
export function isUnbeatenThree(
  winnerId: string,
  leaderId: string,
  winningCard: Card,
): boolean {
  return winnerId === leaderId && winningCard.rank === KORA_RANK;
}

/** Coup spécial abouti, prêt à être diffusé et converti en trophées. */
export interface SpecialMoveResult {
  kind: SpecialMoveKind;
  label: string;
  penalties: number;
  authorBonus: number;
  targetPenalty: number;
  hint: string;
  /** Auteur de la série (c'est aussi le vainqueur de la partie). */
  authorUserId: string;
  /** Joueurs qui subissent la pénalité (tous les autres participants). */
  targetUserIds: string[];
  /** Numéros de plis remportés au 3, dans l'ordre croissant. */
  turns: number[];
}

/**
 * Enregistre un 3 imbattu pour un joueur. Appelé à la résolution de chaque pli.
 * Les tours sont conservés dans l'ordre croissant, sans doublon.
 */
export function recordUnbeatenThree(
  room: RoomState,
  userId: string,
  turnNumber: number,
): void {
  const hits = room.unbeatenThrees[userId] ?? [];
  if (hits.includes(turnNumber)) return;
  hits.push(turnNumber);
  hits.sort((a, b) => a - b);
  room.unbeatenThrees[userId] = hits;
}

/**
 * Longueur de la série de 3 imbattus qui se termine EXACTEMENT au dernier tour.
 * Renvoie 0 si le dernier tour n'a pas été remporté au 3 — sans lui, il n'y a
 * pas de coup spécial, quelle que soit la longueur de la série précédente.
 */
export function streakEndingAtLastTurn(turns: number[], lastTurn: number): number {
  if (!turns.includes(lastTurn)) return 0;
  let streak = 1;
  while (turns.includes(lastTurn - streak)) streak += 1;
  return streak;
}

/**
 * Évalue le coup spécial d'une partie terminée au dernier pli.
 *
 * Renvoie `null` dès qu'une condition manque : partie écourtée (`dump_all`,
 * `triple_7`), vainqueur inconnu, ou dernier pli non remporté au 3.
 * La cible est l'ENSEMBLE des autres participants : un coup spécial se paie à
 * toute la table, c'est ce qui en fait un moment de partie et pas un duel privé.
 */
export function evaluateSpecialMove(
  room: RoomState,
  winnerUserId: string | null,
  winReason: RoomState['winReason'],
): SpecialMoveResult | null {
  if (winReason !== 'last_trick') return null;
  if (!winnerUserId) return null;

  const turns = room.unbeatenThrees[winnerUserId];
  if (!turns || turns.length === 0) return null;

  const streak = streakEndingAtLastTurn(turns, room.totalTurns);
  const move = specialMoveForStreak(streak);
  if (!move) return null;

  const targetUserIds = room.playerOrder.filter((id) => id !== winnerUserId);
  if (targetUserIds.length === 0) return null;

  const kept = move.penalties;
  return {
    kind: move.kind,
    label: move.label,
    penalties: kept,
    authorBonus: move.authorBonus,
    targetPenalty: move.targetPenalty,
    hint: move.hint,
    authorUserId: winnerUserId,
    targetUserIds,
    turns: turns.slice(-kept),
  };
}
