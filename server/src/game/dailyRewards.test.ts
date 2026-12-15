import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimDailyGift,
  createEmptyDailyRewardsState,
  MAX_DAILY_GIFT_COINS,
  MAX_DAILY_GIFT_SHARDS,
  recordDailyActivePlay,
} from './dailyRewards.js';
import { createEmptyEconomyState } from './economy.js';

const DAY_MS = 24 * 60 * 60 * 1000;

test('claimDailyGift respects strict coin/shard caps and prevents duplicate same-day claims', () => {
  const day1 = Date.UTC(2026, 5, 1, 10, 0, 0);
  let state = createEmptyDailyRewardsState();
  let economy = createEmptyEconomyState(day1);

  const first = claimDailyGift({ dailyRewards: state, economy, nowMs: day1 });
  assert.equal(first.ok, true);
  assert.ok(first.reward);
  assert.ok(first.reward.coinsGained <= MAX_DAILY_GIFT_COINS);
  assert.ok(first.reward.shardsGained <= MAX_DAILY_GIFT_SHARDS);
  assert.equal(first.dailyRewards.giftStreakDays, 1);

  state = first.dailyRewards;
  economy = first.economy!;

  const secondSameDay = claimDailyGift({ dailyRewards: state, economy, nowMs: day1 + 3_600_000 });
  assert.equal(secondSameDay.ok, false);
});

test('claimDailyGift never repeats identical rewards back-to-back or within 4 non-milestone days', () => {
  let state = createEmptyDailyRewardsState();
  let economy = createEmptyEconomyState(Date.UTC(2026, 5, 1));
  const seenNonMegaSignatures: string[] = [];

  for (let i = 0; i < 6; i += 1) {
    const nowMs = Date.UTC(2026, 5, 1 + i, 12, 0, 0);
    const res = claimDailyGift({ dailyRewards: state, economy, nowMs, rng: () => 0.37 });
    assert.equal(res.ok, true);
    assert.ok(res.reward);
    assert.ok(res.reward.coinsGained <= MAX_DAILY_GIFT_COINS);
    assert.ok(res.reward.shardsGained <= MAX_DAILY_GIFT_SHARDS);

    const last = res.dailyRewards.recentGiftHistory[res.dailyRewards.recentGiftHistory.length - 1]!;
    const sig = `${last.kind}:${last.amount}`;
    if (seenNonMegaSignatures.length > 0) {
      const prevKind = seenNonMegaSignatures[seenNonMegaSignatures.length - 1]!.split(':')[0];
      assert.notEqual(last.kind, prevKind, 'must not repeat reward kind back-to-back');
    }
    assert.equal(
      seenNonMegaSignatures.slice(-4).includes(sig),
      false,
      `reward signature ${sig} repeated within 4 days`,
    );
    seenNonMegaSignatures.push(sig);

    state = res.dailyRewards;
    economy = res.economy!;
  }

  // Jour 7 : méga palier garantit un paquet Mystère (et pièces <= 100)
  const day7 = Date.UTC(2026, 5, 1 + 6, 12, 0, 0);
  const milestone7 = claimDailyGift({ dailyRewards: state, economy, nowMs: day7 });
  assert.equal(milestone7.ok, true);
  assert.equal(milestone7.reward?.megaMilestone, 7);
  assert.equal(milestone7.reward?.awardedPack?.kind, 'standard');
  assert.ok((milestone7.reward?.coinsGained ?? 0) <= MAX_DAILY_GIFT_COINS);
  assert.ok((milestone7.reward?.shardsGained ?? 0) <= MAX_DAILY_GIFT_SHARDS);
});

test('recordDailyActivePlay increments at most +1 per UTC day and tracks consecutive play streak', () => {
  const day1 = Date.UTC(2026, 5, 10, 9, 0, 0);
  let state = createEmptyDailyRewardsState();

  const r1 = recordDailyActivePlay(state, day1);
  assert.equal(r1.incremented, true);
  assert.equal(r1.nextState.activePlayDays, 1);
  assert.equal(r1.nextState.playStreakDays, 1);

  // Même jour UTC -> aucun incrément
  const r1Again = recordDailyActivePlay(r1.nextState, day1 + 5 * 3600_000);
  assert.equal(r1Again.incremented, false);
  assert.equal(r1Again.nextState.activePlayDays, 1);

  // Lendemain UTC -> +1 actif et série = 2
  const r2 = recordDailyActivePlay(r1Again.nextState, day1 + DAY_MS);
  assert.equal(r2.incremented, true);
  assert.equal(r2.nextState.activePlayDays, 2);
  assert.equal(r2.nextState.playStreakDays, 2);

  // Saut d'un jour -> activePlayDays continue d'augmenter, playStreakDays repart à 1
  const r3 = recordDailyActivePlay(r2.nextState, day1 + 3 * DAY_MS);
  assert.equal(r3.incremented, true);
  assert.equal(r3.nextState.activePlayDays, 3);
  assert.equal(r3.nextState.playStreakDays, 1);
});
