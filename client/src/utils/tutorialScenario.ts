import type { Card, Suit } from '../types';
import { getValidPlays } from './cards';

export interface TutorialTrickScript {
  turnNumber: 1 | 2 | 3 | 4 | 5;
  leaderId: 'self' | 'lea' | 'nino';
  demandedSuit: Suit;
  winnerId: 'self' | 'lea' | 'nino';
  plays: {
    self: Card;
    lea: Card;
    nino: Card;
  };
  playHint: string;
  playRuleTitle: string;
  recapText: string;
  recapTitle: string;
  nextButtonLabel: string;
  wrongCardHint: string;
}

export const TUTORIAL_PLAYER_IDS = ['self', 'lea', 'nino'] as const;
export type TutorialPlayerId = (typeof TUTORIAL_PLAYER_IDS)[number];

export const TUTORIAL_INITIAL_HANDS: Record<TutorialPlayerId, Card[]> = {
  self: [
    { id: 'tuto-heart-9', suit: 'heart', rank: 9 },
    { id: 'tuto-spade-7', suit: 'spade', rank: 7 },
    { id: 'tuto-spade-5', suit: 'spade', rank: 5 },
    { id: 'tuto-diamond-8', suit: 'diamond', rank: 8 },
    { id: 'tuto-club-3', suit: 'club', rank: 3 },
  ],
  lea: [
    { id: 'tuto-heart-6', suit: 'heart', rank: 6 },
    { id: 'tuto-spade-9', suit: 'spade', rank: 9 },
    { id: 'tuto-heart-7', suit: 'heart', rank: 7 },
    { id: 'tuto-diamond-6', suit: 'diamond', rank: 6 },
    { id: 'tuto-diamond-5', suit: 'diamond', rank: 5 },
  ],
  nino: [
    { id: 'tuto-heart-4', suit: 'heart', rank: 4 },
    { id: 'tuto-spade-4', suit: 'spade', rank: 4 },
    { id: 'tuto-heart-5', suit: 'heart', rank: 5 },
    { id: 'tuto-diamond-4', suit: 'diamond', rank: 4 },
    { id: 'tuto-spade-8', suit: 'spade', rank: 8 },
  ],
};

export const TUTORIAL_TRICKS: readonly TutorialTrickScript[] = [
  {
    turnNumber: 1,
    leaderId: 'lea',
    demandedSuit: 'heart',
    winnerId: 'self',
    plays: {
      lea: { id: 'tuto-heart-6', suit: 'heart', rank: 6 },
      nino: { id: 'tuto-heart-4', suit: 'heart', rank: 4 },
      self: { id: 'tuto-heart-9', suit: 'heart', rank: 9 },
    },
    playRuleTitle: 'Suivre la couleur demandée',
    playHint:
      'Léa demande du Cœur. Comme vous avez du Cœur, vous êtes obligé de suivre : vos autres cartes sont grisées. Jouez le 9 de Cœur.',
    recapTitle: 'Pli remporté !',
    recapText:
      'Votre 9 de Cœur bat le 6 et le 4. Les cartes partent à la Banque et vous devenez meneur pour le 2e pli.',
    nextButtonLabel: 'Pli suivant →',
    wrongCardHint: 'Vous devez suivre la couleur demandée (Cœur) : jouez le 9 de Cœur.',
  },
  {
    turnNumber: 2,
    leaderId: 'self',
    demandedSuit: 'spade',
    winnerId: 'lea',
    plays: {
      self: { id: 'tuto-spade-7', suit: 'spade', rank: 7 },
      lea: { id: 'tuto-spade-9', suit: 'spade', rank: 9 },
      nino: { id: 'tuto-spade-4', suit: 'spade', rank: 4 },
    },
    playRuleTitle: 'Mener un pli (et Tout déposer ≤ 21)',
    playHint:
      'Vous menez : jouez le 7 de Pique pour imposer Pique. (Avec 5 cartes dont la somme vaut ≤ 21, le bouton « Tout déposer » fait gagner tout de suite.)',
    recapTitle: 'Léa reprend la main',
    recapText:
      'Léa possédait le 9 de Pique, plus fort que votre 7. La carte la plus haute de la couleur demandée gagne toujours le pli et mène ensuite.',
    nextButtonLabel: 'Pli suivant →',
    wrongCardHint: 'Pour cette étape, jouez le 7 de Pique afin de voir comment répondent les adversaires.',
  },
  {
    turnNumber: 3,
    leaderId: 'lea',
    demandedSuit: 'heart',
    winnerId: 'lea',
    plays: {
      lea: { id: 'tuto-heart-7', suit: 'heart', rank: 7 },
      nino: { id: 'tuto-heart-5', suit: 'heart', rank: 5 },
      self: { id: 'tuto-spade-5', suit: 'spade', rank: 5 },
    },
    playRuleTitle: '« Dormir » sans la couleur',
    playHint:
      'Léa demande du Cœur mais vous n’en avez plus : vous « dormez » (impossible de gagner ce pli). Défaussez le 5 de Pique et gardez votre 3 de Trèfle !',
    recapTitle: 'Carte défaussée sans risque',
    recapText:
      'Une carte d’une autre couleur ne peut jamais battre la couleur demandée. Vous avez gardé votre 8 de Carreau et votre 3 de Trèfle pour la fin.',
    nextButtonLabel: 'Pli suivant →',
    wrongCardHint: 'Défaussez le 5 de Pique pour garder vos cartes clés pour les deux derniers plis.',
  },
  {
    turnNumber: 4,
    leaderId: 'lea',
    demandedSuit: 'diamond',
    winnerId: 'self',
    plays: {
      lea: { id: 'tuto-diamond-6', suit: 'diamond', rank: 6 },
      nino: { id: 'tuto-diamond-4', suit: 'diamond', rank: 4 },
      self: { id: 'tuto-diamond-8', suit: 'diamond', rank: 8 },
    },
    playRuleTitle: 'Reprendre la main avant la fin',
    playHint:
      'Léa demande du Carreau. Suivez avec votre 8 de Carreau pour battre le 6 et le 4 et mener le tout dernier pli !',
    recapTitle: 'Dernier pli décisif !',
    recapText:
      'Bravo ! Vous menez le 5e et dernier pli — celui qui décide du vainqueur de toute la partie.',
    nextButtonLabel: 'Jouer le dernier pli →',
    wrongCardHint: 'Suivez le Carreau avec votre 8 de Carreau.',
  },
  {
    turnNumber: 5,
    leaderId: 'self',
    demandedSuit: 'club',
    winnerId: 'self',
    plays: {
      self: { id: 'tuto-club-3', suit: 'club', rank: 3 },
      lea: { id: 'tuto-diamond-5', suit: 'diamond', rank: 5 },
      nino: { id: 'tuto-spade-8', suit: 'spade', rank: 8 },
    },
    playRuleTitle: 'Gagner au dernier pli & coup Kora',
    playHint:
      'Jouez votre 3 de Trèfle ! Un 3 est la carte la plus faible, mais si personne n’a de Trèfle, il reste imbattu et déclenche un Kora.',
    recapTitle: 'Victoire et Kora !',
    recapText:
      'Personne n’avait de Trèfle : votre 3 remporte le dernier pli et réalise un Kora (+5 trophées bonus en partie en ligne).',
    nextButtonLabel: 'Terminer →',
    wrongCardHint: 'Jouez votre dernière carte : le 3 de Trèfle.',
  },
] as const;

export interface LocalizedTutorialCopy {
  playRuleTitle: string;
  playHint: string;
  recapTitle: string;
  recapText: string;
  nextButtonLabel: string;
  wrongCardHint: string;
}

const EN_TRICK_COPY: Record<1 | 2 | 3 | 4 | 5, LocalizedTutorialCopy> = {
  1: {
    playRuleTitle: 'Follow the led suit',
    playHint:
      'Léa leads Hearts. Since you hold a Heart, you must follow suit: your other cards are dimmed. Play the 9 of Hearts.',
    recapTitle: 'Trick won!',
    recapText:
      'Your 9 of Hearts beats the 6 and the 4. Played cards go to the Bank and you lead the 2nd trick.',
    nextButtonLabel: 'Next trick →',
    wrongCardHint: 'You must follow the led suit (Hearts): play the 9 of Hearts.',
  },
  2: {
    playRuleTitle: 'Lead a trick (and Dump All ≤ 21)',
    playHint:
      'You lead: play the 7 of Spades to set Spades. (With 5 cards totaling ≤ 21, the "Dump all" button wins instantly.)',
    recapTitle: 'Léa takes the lead',
    recapText:
      'Léa held the 9 of Spades, higher than your 7. The highest card of the led suit always wins the trick and leads next.',
    nextButtonLabel: 'Next trick →',
    wrongCardHint: 'For this step, play the 7 of Spades to see how opponents respond.',
  },
  3: {
    playRuleTitle: '"Sleeping" without the suit',
    playHint:
      'Léa leads Hearts but you have none left: you "sleep" (cannot win this trick). Discard the 5 of Spades and save your 3 of Clubs!',
    recapTitle: 'Safe discard',
    recapText:
      'An off-suit card can never beat the led suit. You kept your 8 of Diamonds and 3 of Clubs for the finish.',
    nextButtonLabel: 'Next trick →',
    wrongCardHint: 'Discard the 5 of Spades to save your key cards for the final two tricks.',
  },
  4: {
    playRuleTitle: 'Retake the lead before the end',
    playHint:
      'Léa leads Diamonds. Follow with your 8 of Diamonds to beat the 6 and the 4 and lead the very last trick!',
    recapTitle: 'Decisive final trick!',
    recapText:
      'Nice! You lead the 5th and final trick — the one that decides the winner of the whole match.',
    nextButtonLabel: 'Play final trick →',
    wrongCardHint: 'Follow Diamonds with your 8 of Diamonds.',
  },
  5: {
    playRuleTitle: 'Win the last trick & Kora',
    playHint:
      'Play your 3 of Clubs! A 3 is the lowest card, but if nobody has Clubs it stays unbeaten and triggers a Kora.',
    recapTitle: 'Victory and Kora!',
    recapText:
      'Nobody held a Club: your 3 wins the final trick and scores a Kora (+5 bonus trophies in online matches).',
    nextButtonLabel: 'Finish →',
    wrongCardHint: 'Play your last card: the 3 of Clubs.',
  },
};

export function getLocalizedTutorialCopy(
  trick: TutorialTrickScript,
  locale: 'fr' | 'en',
): LocalizedTutorialCopy {
  if (locale === 'en') {
    return EN_TRICK_COPY[trick.turnNumber];
  }
  return {
    playRuleTitle: trick.playRuleTitle,
    playHint: trick.playHint,
    recapTitle: trick.recapTitle,
    recapText: trick.recapText,
    nextButtonLabel: trick.nextButtonLabel,
    wrongCardHint: trick.wrongCardHint,
  };
}

export function getTutorialGuidedCards(
  remainingHand: Card[],
  trick: TutorialTrickScript,
): Card[] {
  const target = trick.plays.self;
  const legal =
    trick.leaderId === 'self'
      ? remainingHand
      : getValidPlays(remainingHand, trick.demandedSuit);
  const guided = legal.filter((c) => c.id === target.id);
  return guided.length > 0 ? guided : legal;
}
