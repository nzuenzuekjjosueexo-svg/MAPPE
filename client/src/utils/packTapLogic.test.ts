import test from 'node:test';
import assert from 'node:assert/strict';
import { PACK_TAPS_PER_TIER, computePackTapProgress } from './packTapLogic';

test('computePackTapProgress réinitialise les 4 taps à chaque montée de rareté et plafonne Légendaire à 4 taps', () => {
  // Exemple exact : Rare -> tap 1 (rien), tap 2 (rien), tap 3 (passe Super Rare -> reset à 0/4)
  // Super Rare -> tap 1 (rien), tap 2 (passe Épique -> reset à 0/4)
  // Épique -> 4 taps pour ouvrir
  const steps = [
    'rare',
    'rare',
    'rare',
    'super_rare',
    'super_rare',
    'epic',
    'epic',
    'epic',
    'epic',
  ] as const;

  const p0 = computePackTapProgress(steps, 0, 'rare');
  assert.equal(p0.currentRarity, 'rare');
  assert.equal(p0.tapsInCurrentTier, 0);
  assert.equal(p0.tapsRemainingInTier, PACK_TAPS_PER_TIER);
  assert.equal(p0.justUpgraded, false);
  assert.deepEqual(p0.tierLadder, ['rare', 'super_rare', 'epic', 'mythic', 'legendary']);

  const p1 = computePackTapProgress(steps, 1, 'rare');
  assert.equal(p1.currentRarity, 'rare');
  assert.equal(p1.tapsInCurrentTier, 1);
  assert.equal(p1.tapsRemainingInTier, 3);
  assert.equal(p1.justUpgraded, false);

  const p2 = computePackTapProgress(steps, 2, 'rare');
  assert.equal(p2.currentRarity, 'rare');
  assert.equal(p2.tapsInCurrentTier, 2);
  assert.equal(p2.tapsRemainingInTier, 2);
  assert.equal(p2.justUpgraded, false);

  // 3e tap -> passe à Super Rare et réinitialise le compteur à 0/4
  const p3 = computePackTapProgress(steps, 3, 'rare');
  assert.equal(p3.currentRarity, 'super_rare');
  assert.equal(p3.previousRarity, 'rare');
  assert.equal(p3.tapsInCurrentTier, 0);
  assert.equal(p3.tapsRemainingInTier, 4);
  assert.equal(p3.justUpgraded, true);
  assert.equal(p3.currentTierIndex, 1);

  // Super Rare tap 1 -> rien (1/4)
  const p4 = computePackTapProgress(steps, 4, 'rare');
  assert.equal(p4.currentRarity, 'super_rare');
  assert.equal(p4.tapsInCurrentTier, 1);
  assert.equal(p4.tapsRemainingInTier, 3);
  assert.equal(p4.justUpgraded, false);

  // Super Rare tap 2 -> passe à Épique et réinitialise le compteur à 0/4
  const p5 = computePackTapProgress(steps, 5, 'rare');
  assert.equal(p5.currentRarity, 'epic');
  assert.equal(p5.previousRarity, 'super_rare');
  assert.equal(p5.tapsInCurrentTier, 0);
  assert.equal(p5.tapsRemainingInTier, 4);
  assert.equal(p5.justUpgraded, true);
  assert.equal(p5.currentTierIndex, 2);

  // Épique taps 1, 2, 3 -> dernier tap avant ouverture
  const p8 = computePackTapProgress(steps, 8, 'rare');
  assert.equal(p8.currentRarity, 'epic');
  assert.equal(p8.tapsInCurrentTier, 3);
  assert.equal(p8.tapsRemainingInTier, 1);
  assert.equal(p8.isFinalStep, true);
});

test('computePackTapProgress gère Épique+ et Légendaire plafonné à 4 taps', () => {
  const steps = [
    'epic',
    'epic',
    'mythic',
    'legendary',
    'legendary',
    'legendary',
    'legendary',
  ] as const;

  const start = computePackTapProgress(steps, 0, 'epic');
  assert.deepEqual(start.tierLadder, ['epic', 'mythic', 'legendary']);
  assert.equal(start.currentTierIndex, 0);

  const legStart = computePackTapProgress(steps, 3, 'epic');
  assert.equal(legStart.currentRarity, 'legendary');
  assert.equal(legStart.justUpgraded, true);
  assert.equal(legStart.tapsInCurrentTier, 0);
  assert.equal(legStart.tapsRemainingInTier, 4);
  assert.equal(legStart.currentTierIndex, 2);

  const legEnd = computePackTapProgress(steps, 6, 'epic');
  assert.equal(legEnd.currentRarity, 'legendary');
  assert.equal(legEnd.tapsInCurrentTier, 3);
  assert.equal(legEnd.tapsRemainingInTier, 1);
  assert.equal(legEnd.isFinalStep, true);
});
