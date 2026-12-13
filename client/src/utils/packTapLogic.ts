import type { PackRarity } from '../types';

export const PACK_TAPS_PER_TIER = 4;

export const PACK_RARITY_ORDER: readonly PackRarity[] = [
  'rare',
  'super_rare',
  'epic',
  'mythic',
  'legendary',
];

export interface PackTapProgress {
  currentRarity: PackRarity;
  previousRarity: PackRarity | null;
  tapsInCurrentTier: number;
  tapsRemainingInTier: number;
  tapsPerTier: number;
  justUpgraded: boolean;
  isFinalStep: boolean;
  tierLadder: PackRarity[];
  currentTierIndex: number;
}

export function computePackTapProgress(
  rawSteps: readonly PackRarity[],
  rawStepIndex: number,
  fallbackRarity: PackRarity,
  tapsPerTier: number = PACK_TAPS_PER_TIER,
): PackTapProgress {
  const safeTaps = Math.max(1, Math.floor(tapsPerTier));
  const steps = rawSteps.length > 0 ? rawSteps : [fallbackRarity];
  const stepIndex = Math.max(0, Math.min(steps.length - 1, rawStepIndex));
  const currentRarity = steps[stepIndex] ?? fallbackRarity;
  const previousRarity = stepIndex > 0 ? (steps[stepIndex - 1] ?? null) : null;
  const justUpgraded = previousRarity !== null && previousRarity !== currentRarity;

  let tierStartIndex = stepIndex;
  while (tierStartIndex > 0 && steps[tierStartIndex - 1] === currentRarity) {
    tierStartIndex -= 1;
  }

  const tapsInCurrentTier = Math.min(safeTaps - 1, stepIndex - tierStartIndex);
  const tapsRemainingInTier = Math.max(1, safeTaps - tapsInCurrentTier);

  const startRarity = steps[0] ?? fallbackRarity;
  const startOrderIdx = Math.max(0, PACK_RARITY_ORDER.indexOf(startRarity));
  const tierLadder = PACK_RARITY_ORDER.slice(startOrderIdx);
  const currentTierIndex = Math.max(0, tierLadder.indexOf(currentRarity));

  return {
    currentRarity,
    previousRarity,
    tapsInCurrentTier,
    tapsRemainingInTier,
    tapsPerTier: safeTaps,
    justUpgraded,
    isFinalStep: stepIndex >= steps.length - 1,
    tierLadder,
    currentTierIndex,
  };
}
