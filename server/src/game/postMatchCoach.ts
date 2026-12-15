import type {
  Card,
  PlayedTrickSummary,
  PostMatchInsight,
  SpecialMoveSummary,
  Suit,
  WinReason,
} from '../types/game.js';

export type { PostMatchInsight };

const SUIT_LABEL_FR: Record<Suit, string> = {
  heart: 'Cœur',
  diamond: 'Carreau',
  club: 'Trèfle',
  spade: 'Pique',
};

const SPECIAL_LABELS: Record<SpecialMoveSummary['kind'], string> = {
  kora: 'Kora',
  rafale: 'Rafale',
  carnage: 'Carnage',
};

function formatCardFr(card: Card): string {
  return `${card.rank} de ${SUIT_LABEL_FR[card.suit]}`;
}

function handSum(hand: readonly Card[]): number {
  return hand.reduce((acc, c) => acc + c.rank, 0);
}

function findAvoidableTrickBeat(
  playerId: string,
  initialHand: readonly Card[],
  trickHistory: readonly PlayedTrickSummary[],
  targetWinnerId: string,
): { turnNumber: number; winningCard: Card; strongerCard: Card; demandedSuit: Suit } | null {
  if (initialHand.length === 0 || trickHistory.length === 0) return null;

  const remaining = [...initialHand];
  const snapshots: Array<{ trick: PlayedTrickSummary; handBefore: Card[] }> = [];
  for (const trick of trickHistory) {
    snapshots.push({ trick, handBefore: [...remaining] });
    const played = trick.plays[playerId];
    if (played) {
      const idx = remaining.findIndex(
        (c) => c.suit === played.suit && c.rank === played.rank,
      );
      if (idx >= 0) remaining.splice(idx, 1);
    }
  }

  for (let i = snapshots.length - 1; i >= 0; i -= 1) {
    const { trick, handBefore } = snapshots[i]!;
    if (trick.winnerId !== targetWinnerId) continue;
    const played = trick.plays[playerId];
    if (!played) continue;

    const stronger = handBefore
      .filter(
        (c) =>
          c.suit === trick.demandedSuit &&
          c.rank > trick.winningCard.rank &&
          !(c.suit === played.suit && c.rank === played.rank),
      )
      .sort((a, b) => a.rank - b.rank)[0];

    if (stronger) {
      return {
        turnNumber: trick.turnNumber,
        winningCard: trick.winningCard,
        strongerCard: stronger,
        demandedSuit: trick.demandedSuit,
      };
    }
  }

  return null;
}

export interface AnalyzePostMatchParams {
  playerOrder: readonly string[];
  playerNames: Record<string, string>;
  winnerId: string;
  winReason: WinReason | null;
  specialMove: SpecialMoveSummary | null;
  allowQuickWins: boolean;
  initialHands: Record<string, Card[]>;
  trickHistory: readonly PlayedTrickSummary[];
}

export function analyzePostMatchInsights(
  params: AnalyzePostMatchParams,
): Record<string, PostMatchInsight> {
  const {
    playerOrder,
    playerNames,
    winnerId,
    winReason,
    specialMove,
    allowQuickWins,
    initialHands,
    trickHistory,
  } = params;

  const out: Record<string, PostMatchInsight> = {};
  const winnerName = (winnerId && playerNames[winnerId]) || 'le vainqueur';
  const lastTrick = trickHistory.length > 0 ? trickHistory[trickHistory.length - 1]! : null;

  for (const pid of playerOrder) {
    if (pid.startsWith('bot_')) continue;
    const initHand = initialHands[pid] ?? [];
    const isWinner = pid === winnerId;
    const sevensCount = initHand.filter((c) => c.rank === 7).length;
    const initialTotal = handSum(initHand);

    if (winReason === 'triple_7') {
      if (isWinner) {
        out[pid] = {
          category: 'triple7',
          headline: 'Triple 7 saisi à temps',
          tip: 'Annoncer vos trois 7 avant de devoir les jouer a scellé la victoire instantanément.',
        };
      } else {
        out[pid] = {
          category: 'triple7',
          headline: `Triple 7 de ${winnerName}`,
          tip: `${winnerName} détenait trois 7 dès le début : seule la variante « Plis purs » désactive cette victoire éclair.`,
        };
      }
      continue;
    }

    if (allowQuickWins && sevensCount >= 3 && !isWinner) {
      out[pid] = {
        category: 'triple7',
        headline: 'Triple 7 manqué en main',
        tip: 'Vous aviez trois 7 dès la donne : pensez à cliquer sur « Annoncer Triple 7 » avant d’entamer un pli.',
      };
      continue;
    }

    if (winReason === 'dump_all') {
      if (isWinner) {
        out[pid] = {
          category: 'dump_all',
          headline: 'Tout déposer décisif',
          tip: 'Vous avez profité de votre somme ≤ 21 dès que vous aviez la main, sans laisser d’ouverture à la table.',
        };
      } else {
        out[pid] = {
          category: 'dump_all',
          headline: 'Main légère chez l’adversaire',
          tip: `${winnerName} a déposé ses 5 cartes (≤ 21) : surveillez les adversaires qui mènent vite pour garder l’initiative.`,
        };
      }
      continue;
    }

    if (allowQuickWins && initHand.length === 5 && initialTotal <= 21 && !isWinner) {
      out[pid] = {
        category: 'dump_all',
        headline: `Main à ${initialTotal} pts (≤ 21)`,
        tip: `Votre main de départ totalisait ${initialTotal} points : dès que vous menez avec 5 cartes, tentez « Tout déposer ».`,
      };
      continue;
    }

    if (specialMove) {
      const moveLabel = SPECIAL_LABELS[specialMove.kind];
      if (isWinner) {
        out[pid] = {
          category: 'special_move',
          headline: `${moveLabel} maîtrisé`,
          tip: 'Conserver un 3 de la couleur gagnante tout en gardant la main jusqu’au dernier pli a amplifié votre victoire.',
        };
      } else {
        const missedBlock = findAvoidableTrickBeat(pid, initHand, trickHistory, winnerId);
        if (missedBlock) {
          out[pid] = {
            category: 'special_move',
            headline: `Pli ${missedBlock.turnNumber} décisif (${moveLabel})`,
            tip: `Au pli ${missedBlock.turnNumber}, jouer votre ${formatCardFr(missedBlock.strongerCard)} aurait battu le ${formatCardFr(missedBlock.winningCard)} et cassé la série de ${winnerName}.`,
          };
        } else {
          out[pid] = {
            category: 'special_move',
            headline: `${moveLabel} subi`,
            tip: `${winnerName} a gardé la main avec ses 3 : forcez-le à fournir dans une autre couleur dès que vous reprenez le pli.`,
          };
        }
      }
      continue;
    }

    if (isWinner) {
      if (lastTrick) {
        out[pid] = {
          category: 'last_trick',
          headline: 'Dernier pli verrouillé',
          tip: `Votre ${formatCardFr(lastTrick.winningCard)} au pli ${lastTrick.turnNumber} a conclu la manche au moment exact où vous aviez le contrôle.`,
        };
      } else {
        out[pid] = {
          category: 'tactic',
          headline: 'Victoire par élimination',
          tip: 'Vous avez tenu la table jusqu’au bout en évitant les prises de risque inutiles.',
        };
      }
      continue;
    }

    const missedLastOrControl = findAvoidableTrickBeat(pid, initHand, trickHistory, winnerId);
    if (missedLastOrControl) {
      out[pid] = {
        category: 'last_trick',
        headline: `Tournant au pli ${missedLastOrControl.turnNumber}`,
        tip: `Vous aviez encore le ${formatCardFr(missedLastOrControl.strongerCard)} en main au pli ${missedLastOrControl.turnNumber} : le jouer sur ${SUIT_LABEL_FR[missedLastOrControl.demandedSuit]} reprenait la main.`,
      };
    } else if (lastTrick) {
      const myLastPlay = lastTrick.plays[pid];
      const turn4 = trickHistory.find((t) => t.turnNumber === 4);
      if (myLastPlay && myLastPlay.suit !== lastTrick.demandedSuit) {
        out[pid] = {
          category: 'last_trick',
          headline: `Couleur perdue au pli ${lastTrick.turnNumber}`,
          tip: `Sans ${SUIT_LABEL_FR[lastTrick.demandedSuit]} au dernier pli, vous ne pouviez plus contrer le ${formatCardFr(lastTrick.winningCard)}. Gardez une carte haute pour le tour 5.`,
        };
      } else if (turn4 && turn4.winnerId === winnerId && !allowQuickWins) {
        out[pid] = {
          category: 'tactic',
          headline: 'Variante Plis purs',
          tip: `${winnerName} a pris la main au pli 4 pour imposer sa couleur au pli 5 : en Plis purs, réservez une carte haute pour le tour 4.`,
        };
      } else {
        out[pid] = {
          category: 'last_trick',
          headline: 'Contrôle du 5e pli',
          tip: `Au pli ${lastTrick.turnNumber}, le ${formatCardFr(lastTrick.winningCard)} de ${winnerName} a fait la différence. Essayez de conserver une carte haute (8 ou 9) jusqu’au tour final.`,
        };
      }
    } else {
      out[pid] = {
        category: 'tactic',
        headline: 'Analyse rapide',
        tip: 'En début de manche, économisez vos plus hautes cartes dans la couleur dominante pour disputer le 5e pli.',
      };
    }
  }

  return out;
}
