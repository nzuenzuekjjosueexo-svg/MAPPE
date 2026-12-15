import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimPendingSeasonReward,
  computeSoftSeasonReset,
  createEmptyUserSeasonState,
  evaluateSeasonRollover,
  recordSeasonMatchResult,
  rewardSpecForTrophies,
  SEASON_REWARD_TIERS,
} from './game/seasons.js';
import { createEmptyEconomyState } from './game/economy.js';
import { analyzePostMatchInsights } from './game/postMatchCoach.js';
import type { Card, PlayedTrickSummary } from './types/game.js';

function c(suit: Card['suit'], rank: Card['rank']): Card {
  return { suit, rank, id: `${suit}-${rank}` };
}

test('computeSoftSeasonReset preserves beginners below 200 and softens above 200', () => {
  assert.equal(computeSoftSeasonReset(0), 0);
  assert.equal(computeSoftSeasonReset(150), 150);
  assert.equal(computeSoftSeasonReset(200), 200);
  assert.equal(computeSoftSeasonReset(1000), 640);
  assert.equal(computeSoftSeasonReset(2000), 1190);
});

test('rewardSpecForTrophies maps peak trophies to proper tier rewards', () => {
  assert.equal(rewardSpecForTrophies(0).tierKey, 'bois');
  assert.equal(rewardSpecForTrophies(260).tierKey, 'bronze');
  assert.equal(rewardSpecForTrophies(600).tierKey, 'argent');
  assert.equal(rewardSpecForTrophies(800).tierKey, 'or');
  assert.equal(rewardSpecForTrophies(1200).tierKey, 'prestige_1');
  assert.equal(rewardSpecForTrophies(2400).tierKey, 'prestige_2');
  assert.equal(SEASON_REWARD_TIERS.length, 6);
});

test('season rollover creates pendingReward when previous season had games and soft-resets trophies', () => {
  const jan15 = Date.UTC(2026, 0, 15, 12, 0, 0);
  const feb02 = Date.UTC(2026, 1, 2, 10, 0, 0);

  let state = createEmptyUserSeasonState(780, jan15);
  state = recordSeasonMatchResult(state, 820, true, jan15 + 60_000);
  assert.equal(state.seasonId, '2026-01');
  assert.equal(state.seasonPeakTrophies, 820);
  assert.equal(state.seasonGamesPlayed, 1);

  const rollover = evaluateSeasonRollover(state, 790, feb02);
  assert.equal(rollover.rolledOver, true);
  assert.equal(rollover.nextTrophies, computeSoftSeasonReset(790));
  assert.equal(rollover.nextState.seasonId, '2026-02');
  assert.equal(rollover.nextState.seasonGamesPlayed, 0);
  assert.ok(rollover.nextState.pendingReward);
  assert.equal(rollover.nextState.pendingReward.tierKey, 'or');
  assert.equal(rollover.nextState.pendingReward.peakTrophies, 820);
  assert.equal(rollover.nextState.pendingReward.coins, 450);
  assert.equal(rollover.nextState.pendingReward.shards, 90);
  assert.deepEqual(rollover.nextState.pendingReward.packKinds, ['epic_plus']);

  // Claiming reward grants packs + badge and prevents duplicate claim.
  const eco = createEmptyEconomyState(feb02);
  const claimed = claimPendingSeasonReward(
    rollover.nextState,
    eco,
    rollover.nextTrophies,
    feb02 + 1000,
    () => 'pack-season-1',
  );
  assert.equal(claimed.ok, true);
  if (claimed.ok) {
    assert.equal(claimed.coinsAdded, 450);
    assert.equal(claimed.shardsAdded, 90);
    assert.equal(claimed.awardedPacks.length, 1);
    assert.equal(claimed.awardedPacks[0]?.source, 'season_reward');
    assert.equal(claimed.nextState.pendingReward, null);
    assert.equal(claimed.nextState.badges.length, 1);
    assert.equal(claimed.nextState.badges[0]?.seasonId, '2026-01');
    // Second claim must fail cleanly.
    const second = claimPendingSeasonReward(
      claimed.nextState,
      claimed.nextEconomy,
      rollover.nextTrophies,
      feb02 + 2000,
    );
    assert.equal(second.ok, false);
  }
});

test('season rollover does NOT create reward if player played 0 ranked games in previous season', () => {
  const jan15 = Date.UTC(2026, 0, 15, 12, 0, 0);
  const feb02 = Date.UTC(2026, 1, 2, 10, 0, 0);
  const idleState = createEmptyUserSeasonState(120, jan15);

  const rollover = evaluateSeasonRollover(idleState, 120, feb02);
  assert.equal(rollover.rolledOver, true);
  assert.equal(rollover.nextTrophies, 120);
  assert.equal(rollover.nextState.pendingReward, null);
});

test('postMatchCoach identifies missed Triple 7, missed Dump-All, and avoidable Kora block', () => {
  // Missed Triple 7
  const missed7 = analyzePostMatchInsights({
    playerOrder: ['u1', 'u2'],
    playerNames: { u1: 'Alice', u2: 'Bob' },
    winnerId: 'u2',
    winReason: 'last_trick',
    specialMove: null,
    allowQuickWins: true,
    initialHands: {
      u1: [c('heart', 7), c('diamond', 7), c('club', 7), c('spade', 9), c('heart', 4)],
      u2: [c('heart', 9), c('diamond', 8), c('club', 8), c('spade', 8), c('spade', 4)],
    },
    trickHistory: [],
  });
  assert.equal(missed7.u1?.category, 'triple7');

  // Missed Dump-All (sum <= 21)
  const missedDump = analyzePostMatchInsights({
    playerOrder: ['u1', 'u2'],
    playerNames: { u1: 'Alice', u2: 'Bob' },
    winnerId: 'u2',
    winReason: 'last_trick',
    specialMove: null,
    allowQuickWins: true,
    initialHands: {
      u1: [c('heart', 3), c('diamond', 4), c('club', 4), c('spade', 5), c('heart', 5)], // sum = 21
      u2: [c('heart', 9), c('diamond', 9), c('club', 8), c('spade', 8), c('spade', 7)],
    },
    trickHistory: [],
  });
  assert.equal(missedDump.u1?.category, 'dump_all');

  // Avoidable Kora block: Bob wins trick 5 with 3 of heart, while Alice still held 8 of heart!
  const trick5: PlayedTrickSummary = {
    turnNumber: 5,
    leaderId: 'u2',
    demandedSuit: 'heart',
    winnerId: 'u2',
    winningCard: c('heart', 3),
    plays: {
      u2: c('heart', 3),
      u1: c('heart', 4),
    },
  };
  const koraAvoidable = analyzePostMatchInsights({
    playerOrder: ['u1', 'u2'],
    playerNames: { u1: 'Alice', u2: 'Bob' },
    winnerId: 'u2',
    winReason: 'last_trick',
    specialMove: {
      kind: 'kora',
      label: 'Kora',
      penalties: 1,
      authorBonus: 2,
      targetPenalty: -2,
      hint: '3 imbattu',
      authorUserId: 'u2',
      targetUserIds: ['u1'],
      turns: [5],
    },
    allowQuickWins: false,
    initialHands: {
      u1: [c('heart', 4), c('heart', 8)],
      u2: [c('heart', 3), c('club', 5)],
    },
    trickHistory: [
      {
        turnNumber: 4,
        leaderId: 'u1',
        demandedSuit: 'club',
        winnerId: 'u2',
        winningCard: c('club', 5),
        plays: { u1: c('diamond', 9), u2: c('club', 5) },
      },
      trick5,
    ],
  });
  assert.equal(koraAvoidable.u1?.category, 'special_move');
  assert.match(koraAvoidable.u1?.tip ?? '', /8 de Cœur/);
  assert.equal(koraAvoidable.u2?.category, 'special_move');
});
