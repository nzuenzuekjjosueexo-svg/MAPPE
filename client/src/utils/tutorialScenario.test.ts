import assert from 'node:assert/strict';
import test from 'node:test';
import { RANKS, SUITS } from '../types';
import { getValidPlays } from './cards';
import {
  TUTORIAL_INITIAL_HANDS,
  TUTORIAL_PLAYER_IDS,
  TUTORIAL_TRICKS,
  getTutorialGuidedCards,
} from './tutorialScenario';

test('Le scénario du tutoriel distribue 15 cartes uniques et valides (3 à 9)', () => {
  const seenKeys = new Set<string>();
  const seenIds = new Set<string>();

  for (const pid of TUTORIAL_PLAYER_IDS) {
    const hand = TUTORIAL_INITIAL_HANDS[pid];
    assert.equal(hand.length, 5);
    for (const card of hand) {
      assert.ok((SUITS as readonly string[]).includes(card.suit));
      assert.ok((RANKS as readonly number[]).includes(card.rank));
      const key = `${card.suit}:${card.rank}`;
      assert.ok(!seenKeys.has(key), `Carte dupliquée : ${key}`);
      assert.ok(!seenIds.has(card.id), `ID dupliqué : ${card.id}`);
      seenKeys.add(key);
      seenIds.add(card.id);
    }
  }
  assert.equal(seenKeys.size, 15);
});

test('Les 5 plis du tutoriel respectent strictement les règles de La Mappe', () => {
  assert.equal(TUTORIAL_TRICKS.length, 5);
  const hands = {
    self: [...TUTORIAL_INITIAL_HANDS.self],
    lea: [...TUTORIAL_INITIAL_HANDS.lea],
    nino: [...TUTORIAL_INITIAL_HANDS.nino],
  };

  for (let idx = 0; idx < TUTORIAL_TRICKS.length; idx += 1) {
    const trick = TUTORIAL_TRICKS[idx];
    assert.equal(trick.turnNumber, idx + 1);
    if (idx > 0) {
      assert.equal(
        trick.leaderId,
        TUTORIAL_TRICKS[idx - 1].winnerId,
        `Le gagnant du pli ${idx} doit mener le pli ${idx + 1}`,
      );
    }

    const ledCard = trick.plays[trick.leaderId];
    assert.equal(ledCard.suit, trick.demandedSuit);

    if (trick.leaderId === 'self') {
      const guided = getTutorialGuidedCards(hands.self, trick);
      assert.equal(guided.length, 1);
      assert.equal(guided[0].id, trick.plays.self.id);
    } else {
      const guided = getTutorialGuidedCards(hands.self, trick);
      assert.equal(guided.length, 1);
      assert.equal(guided[0].id, trick.plays.self.id);
    }

    let bestRank = -1;
    let computedWinner: string | null = null;
    for (const pid of TUTORIAL_PLAYER_IDS) {
      const played = trick.plays[pid];
      const idxInHand = hands[pid].findIndex((c) => c.id === played.id);
      assert.ok(idxInHand >= 0, `${pid} doit posséder ${played.id} au pli ${trick.turnNumber}`);

      if (pid !== trick.leaderId) {
        const legal = getValidPlays(hands[pid], trick.demandedSuit);
        assert.ok(
          legal.some((c) => c.id === played.id),
          `${pid} doit suivre la couleur ${trick.demandedSuit} au pli ${trick.turnNumber}`,
        );
      }

      if (played.suit === trick.demandedSuit && played.rank > bestRank) {
        bestRank = played.rank;
        computedWinner = pid;
      }

      hands[pid].splice(idxInHand, 1);
    }

    assert.equal(computedWinner, trick.winnerId);
  }

  for (const pid of TUTORIAL_PLAYER_IDS) {
    assert.equal(hands[pid].length, 0);
  }
  assert.equal(TUTORIAL_TRICKS[4].leaderId, 'self');
  assert.equal(TUTORIAL_TRICKS[4].plays.self.rank, 3);
  assert.equal(TUTORIAL_TRICKS[4].winnerId, 'self');
});
