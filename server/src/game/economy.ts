import { randomInt, randomUUID } from 'node:crypto';
import {
  BOT_WIN_COINS,
  COSMETIC_CATALOGUE,
  SKIN_CATALOGUE,
  cosmeticPurchaseKey,
  isDefinitionUnlocked,
  utcWeekKey,
  type CosmeticDefinition,
  type CosmeticKind,
  type CosmeticUnlockStats,
} from './xp.js';

export type PackRarity = 'rare' | 'super_rare' | 'epic' | 'mythic' | 'legendary';
export type PackKind = 'standard' | 'epic_plus';
export type PackSource =
  | 'daily_win_1'
  | 'daily_win_3'
  | 'daily_win_6'
  | 'daily_quests'
  | 'daily_gift'
  | 'shop'
  | 'season_reward';

export interface PendingPack {
  id: string;
  kind: PackKind;
  source: PackSource;
  createdAt: number;
}

export interface PlayerEconomyState {
  dailyUtcKey: string;
  dailyWins: number;
  dailyMilestonesClaimed: number[];
  dailyBotCoinWins: number;
  dailyShopPacksBought: number;
  weeklyUtcKey: string;
  weeklyPrestigePacksBought: number;
  questPackUtcKey: string | null;
  pityMythic: number;
  pityLegendary: number;
  pendingPacks: PendingPack[];
}

export interface PackShopInfo {
  dailyUtcKey: string;
  weeklyUtcKey: string;
  standardPrice: number;
  epicPlusPrice: number;
  dailyShopPacksBought: number;
  dailyShopPacksRemaining: number;
  maxDailyShopPacks: number;
  weeklyPrestigePacksBought: number;
  weeklyPrestigePacksRemaining: number;
  maxWeeklyPrestigePacks: number;
  pendingCount: number;
  maxPendingPacks: number;
  dailyWins: number;
  dailyMilestonesClaimed: number[];
  dailyPackMilestones: readonly number[];
  dailyBotCoinWins: number;
  maxDailyBotCoinWins: number;
  questPackClaimedToday: boolean;
  pityMythic: number;
  pityMythicThreshold: number;
  pityLegendary: number;
  pityLegendaryThreshold: number;
}

export interface PackUnlockedCosmetic {
  kind: CosmeticKind;
  id: string;
  label: string;
  tier?: 1 | 2 | 3;
}

export interface PackRewardDrop {
  coinsGained: number;
  xpGained: number;
  shardsGained: number;
  unlockedCosmetic: PackUnlockedCosmetic | null;
  duplicateConverted: boolean;
  duplicateCoins: number;
  duplicateShards: number;
}

export interface PackOpenOutcome {
  packId: string;
  packKind: PackKind;
  rarity: PackRarity;
  steps: PackRarity[];
  pityTriggered: 'mythic' | 'legendary' | null;
  reward: PackRewardDrop;
  nextEconomy: PlayerEconomyState;
}

export const DAILY_PACK_MILESTONES = [1, 3, 6] as const;
export const MAX_DAILY_BOT_COIN_WINS = 5;
export const MAX_DAILY_SHOP_PACKS = 2;
export const MAX_WEEKLY_PRESTIGE_PACKS = 1;
export const MAX_PENDING_PACKS = 20;
export const PITY_MYTHIC_THRESHOLD = 15;
export const PITY_LEGENDARY_THRESHOLD = 40;

export const PACK_SHOP_COSTS: Record<PackKind, number> = {
  standard: 120,
  epic_plus: 340,
};

export const RARITY_ORDER: readonly PackRarity[] = [
  'rare',
  'super_rare',
  'epic',
  'mythic',
  'legendary',
];

export const RARITY_LABELS: Record<PackRarity, string> = {
  rare: 'Rare',
  super_rare: 'Super Rare',
  epic: 'Épique',
  mythic: 'Mythique',
  legendary: 'Légendaire',
};

export const RARITY_PROBABILITIES: Record<PackRarity, number> = {
  rare: 0.50,
  super_rare: 0.28,
  epic: 0.15,
  mythic: 0.05,
  legendary: 0.02,
};

export function utcDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function createEmptyEconomyState(nowMs: number = Date.now()): PlayerEconomyState {
  return {
    dailyUtcKey: utcDayKey(nowMs),
    dailyWins: 0,
    dailyMilestonesClaimed: [],
    dailyBotCoinWins: 0,
    dailyShopPacksBought: 0,
    weeklyUtcKey: utcWeekKey(nowMs),
    weeklyPrestigePacksBought: 0,
    questPackUtcKey: null,
    pityMythic: 0,
    pityLegendary: 0,
    pendingPacks: [],
  };
}

function clampInt(raw: unknown, min: number, max: number): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : min;
  return Math.max(min, Math.min(max, n));
}

function isValidPackKind(raw: unknown): raw is PackKind {
  return raw === 'standard' || raw === 'epic_plus';
}

function isValidPackSource(raw: unknown): raw is PackSource {
  return (
    raw === 'daily_win_1' ||
    raw === 'daily_win_3' ||
    raw === 'daily_win_6' ||
    raw === 'daily_quests' ||
    raw === 'daily_gift' ||
    raw === 'shop' ||
    raw === 'season_reward'
  );
}

export function normalizeEconomyState(
  raw: unknown,
  nowMs: number = Date.now(),
): PlayerEconomyState {
  const today = utcDayKey(nowMs);
  const thisWeek = utcWeekKey(nowMs);
  const base = createEmptyEconomyState(nowMs);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const sameDay = typeof obj.dailyUtcKey === 'string' && obj.dailyUtcKey === today;
  const sameWeek = typeof obj.weeklyUtcKey === 'string' && obj.weeklyUtcKey === thisWeek;

  const milestones =
    sameDay && Array.isArray(obj.dailyMilestonesClaimed)
      ? Array.from(
          new Set(
            obj.dailyMilestonesClaimed
              .map((m) => Number(m))
              .filter((m): m is 1 | 3 | 6 => m === 1 || m === 3 || m === 6),
          ),
        ).sort((a, b) => a - b)
      : [];

  const pendingPacks: PendingPack[] = [];
  if (Array.isArray(obj.pendingPacks)) {
    for (const item of obj.pendingPacks) {
      if (pendingPacks.length >= MAX_PENDING_PACKS) break;
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      if (typeof p.id !== 'string' || !p.id.trim()) continue;
      if (!isValidPackKind(p.kind) || !isValidPackSource(p.source)) continue;
      pendingPacks.push({
        id: p.id.slice(0, 64),
        kind: p.kind,
        source: p.source,
        createdAt:
          typeof p.createdAt === 'number' && Number.isFinite(p.createdAt)
            ? Math.max(0, Math.floor(p.createdAt))
            : nowMs,
      });
    }
  }

  return {
    dailyUtcKey: today,
    dailyWins: sameDay ? clampInt(obj.dailyWins, 0, 500) : 0,
    dailyMilestonesClaimed: milestones,
    dailyBotCoinWins: sameDay ? clampInt(obj.dailyBotCoinWins, 0, MAX_DAILY_BOT_COIN_WINS) : 0,
    dailyShopPacksBought: sameDay ? clampInt(obj.dailyShopPacksBought, 0, MAX_DAILY_SHOP_PACKS) : 0,
    weeklyUtcKey: thisWeek,
    weeklyPrestigePacksBought: sameWeek
      ? clampInt(obj.weeklyPrestigePacksBought, 0, MAX_WEEKLY_PRESTIGE_PACKS)
      : 0,
    questPackUtcKey:
      typeof obj.questPackUtcKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.questPackUtcKey)
        ? obj.questPackUtcKey
        : null,
    pityMythic: clampInt(obj.pityMythic, 0, PITY_MYTHIC_THRESHOLD),
    pityLegendary: clampInt(obj.pityLegendary, 0, PITY_LEGENDARY_THRESHOLD),
    pendingPacks,
  };
}

function sourceForMilestone(m: number): PackSource {
  if (m === 1) return 'daily_win_1';
  if (m === 3) return 'daily_win_3';
  return 'daily_win_6';
}

export function evaluateMultiplayerWinEconomy(
  state: PlayerEconomyState,
  nowMs: number = Date.now(),
  idFactory: () => string = randomUUID,
): { nextState: PlayerEconomyState; awardedPacks: PendingPack[] } {
  const current = normalizeEconomyState(state, nowMs);
  const dailyWins = current.dailyWins + 1;
  const claimed = new Set<number>(current.dailyMilestonesClaimed);
  const pending = [...current.pendingPacks];
  const awardedPacks: PendingPack[] = [];

  for (const milestone of DAILY_PACK_MILESTONES) {
    if (dailyWins >= milestone && !claimed.has(milestone)) {
      claimed.add(milestone);
      if (pending.length < MAX_PENDING_PACKS) {
        const pack: PendingPack = {
          id: idFactory(),
          kind: 'standard',
          source: sourceForMilestone(milestone),
          createdAt: nowMs,
        };
        pending.push(pack);
        awardedPacks.push(pack);
      }
    }
  }

  return {
    nextState: {
      ...current,
      dailyWins,
      dailyMilestonesClaimed: [...claimed].sort((a, b) => a - b),
      pendingPacks: pending,
    },
    awardedPacks,
  };
}

export function evaluateQuestCompletionBonusPack(
  state: PlayerEconomyState,
  allQuestsCompleted: boolean,
  nowMs: number = Date.now(),
  idFactory: () => string = randomUUID,
): { nextState: PlayerEconomyState; awardedPack: PendingPack | null } {
  const current = normalizeEconomyState(state, nowMs);
  const today = current.dailyUtcKey;
  if (!allQuestsCompleted || current.questPackUtcKey === today) {
    return { nextState: current, awardedPack: null };
  }

  const pending = [...current.pendingPacks];
  let awardedPack: PendingPack | null = null;
  if (pending.length < MAX_PENDING_PACKS) {
    awardedPack = {
      id: idFactory(),
      kind: 'standard',
      source: 'daily_quests',
      createdAt: nowMs,
    };
    pending.push(awardedPack);
  }

  return {
    nextState: {
      ...current,
      questPackUtcKey: today,
      pendingPacks: pending,
    },
    awardedPack,
  };
}

export function evaluateBotWinEconomy(
  state: PlayerEconomyState,
  nowMs: number = Date.now(),
): { nextState: PlayerEconomyState; coinsGained: number; capReached: boolean } {
  const current = normalizeEconomyState(state, nowMs);
  if (current.dailyBotCoinWins >= MAX_DAILY_BOT_COIN_WINS) {
    return { nextState: current, coinsGained: 0, capReached: true };
  }
  return {
    nextState: {
      ...current,
      dailyBotCoinWins: current.dailyBotCoinWins + 1,
    },
    coinsGained: BOT_WIN_COINS,
    capReached: false,
  };
}

export function canPurchaseShopPack(
  state: PlayerEconomyState,
  kind: PackKind,
  coins: number,
  nowMs: number = Date.now(),
): { ok: true; cost: number } | { ok: false; error: string } {
  const current = normalizeEconomyState(state, nowMs);
  if (current.pendingPacks.length >= MAX_PENDING_PACKS) {
    return {
      ok: false,
      error: `Vous avez déjà ${MAX_PENDING_PACKS} paquets en attente. Ouvrez-en un d'abord.`,
    };
  }
  if (kind === 'standard' && current.dailyShopPacksBought >= MAX_DAILY_SHOP_PACKS) {
    return {
      ok: false,
      error: `Limite quotidienne atteinte (${MAX_DAILY_SHOP_PACKS} paquets Mystères par jour).`,
    };
  }
  if (kind === 'epic_plus' && current.weeklyPrestigePacksBought >= MAX_WEEKLY_PRESTIGE_PACKS) {
    return {
      ok: false,
      error: 'Limite hebdomadaire atteinte (1 paquet Prestige Épique+ par semaine).',
    };
  }
  const cost = PACK_SHOP_COSTS[kind];
  if (coins < cost) {
    return {
      ok: false,
      error: `Il faut ${cost} pièces d'or (solde : ${coins}).`,
    };
  }
  return { ok: true, cost };
}

export function computePackShopInfo(
  state: PlayerEconomyState,
  nowMs: number = Date.now(),
): PackShopInfo {
  const current = normalizeEconomyState(state, nowMs);
  return {
    dailyUtcKey: current.dailyUtcKey,
    weeklyUtcKey: current.weeklyUtcKey,
    standardPrice: PACK_SHOP_COSTS.standard,
    epicPlusPrice: PACK_SHOP_COSTS.epic_plus,
    dailyShopPacksBought: current.dailyShopPacksBought,
    dailyShopPacksRemaining: Math.max(0, MAX_DAILY_SHOP_PACKS - current.dailyShopPacksBought),
    maxDailyShopPacks: MAX_DAILY_SHOP_PACKS,
    weeklyPrestigePacksBought: current.weeklyPrestigePacksBought,
    weeklyPrestigePacksRemaining: Math.max(
      0,
      MAX_WEEKLY_PRESTIGE_PACKS - current.weeklyPrestigePacksBought,
    ),
    maxWeeklyPrestigePacks: MAX_WEEKLY_PRESTIGE_PACKS,
    pendingCount: current.pendingPacks.length,
    maxPendingPacks: MAX_PENDING_PACKS,
    dailyWins: current.dailyWins,
    dailyMilestonesClaimed: current.dailyMilestonesClaimed,
    dailyPackMilestones: DAILY_PACK_MILESTONES,
    dailyBotCoinWins: current.dailyBotCoinWins,
    maxDailyBotCoinWins: MAX_DAILY_BOT_COIN_WINS,
    questPackClaimedToday: current.questPackUtcKey === current.dailyUtcKey,
    pityMythic: current.pityMythic,
    pityMythicThreshold: PITY_MYTHIC_THRESHOLD,
    pityLegendary: current.pityLegendary,
    pityLegendaryThreshold: PITY_LEGENDARY_THRESHOLD,
  };
}

function rollFromTable(weights: ReadonlyArray<[PackRarity, number]>, r: number): PackRarity {
  let acc = 0;
  for (const [rarity, weight] of weights) {
    acc += weight;
    if (r < acc) return rarity;
  }
  return weights[weights.length - 1]![0];
}

function rarityRank(rarity: PackRarity): number {
  return Math.max(0, RARITY_ORDER.indexOf(rarity));
}

export const TAPS_PER_TIER = 4;

function cryptoRandomFloat(): number {
  return randomInt(0, 0x1_0000_0000) / 0x1_0000_0000;
}

export function buildUpgradeSteps(
  startRarity: PackRarity,
  finalRarity: PackRarity,
  tapsPerTier: number = TAPS_PER_TIER,
  rng: () => number = cryptoRandomFloat,
): PackRarity[] {
  const safeTaps = Math.max(1, Math.floor(tapsPerTier));
  const startIdx = rarityRank(startRarity);
  const finalIdx = Math.max(startIdx, rarityRank(finalRarity));
  const steps: PackRarity[] = [];

  for (let idx = startIdx; idx < finalIdx; idx += 1) {
    const tierRarity = RARITY_ORDER[idx]!;
    const tapsBeforeUpgrade = 1 + Math.min(safeTaps - 1, Math.floor(rng() * safeTaps));
    for (let t = 0; t < tapsBeforeUpgrade; t += 1) {
      steps.push(tierRarity);
    }
  }

  const finalTierRarity = RARITY_ORDER[finalIdx]!;
  for (let t = 0; t < safeTaps; t += 1) {
    steps.push(finalTierRarity);
  }

  return steps;
}

function randInt(min: number, max: number, rng: () => number): number {
  const span = max - min + 1;
  return min + Math.min(span - 1, Math.floor(rng() * span));
}

function pickRandom<T>(items: readonly T[], rng: () => number): T | null {
  if (items.length === 0) return null;
  const idx = Math.min(items.length - 1, Math.floor(rng() * items.length));
  return items[idx] ?? null;
}

function unownedIdentityPool(
  level: number,
  achievements: readonly string[],
  stats: CosmeticUnlockStats | undefined,
  ownedPurchasedIds: readonly string[],
): CosmeticDefinition[] {
  const allowedKinds = new Set<CosmeticKind>([
    'card_back',
    'table_theme',
    'name_style',
    'player_title',
    'avatar_frame',
    'battle_banner',
    'trick_fx',
  ]);
  return COSMETIC_CATALOGUE.filter(
    (def) =>
      allowedKinds.has(def.kind) &&
      !def.achievementId &&
      def.requiredLevel > 1 &&
      !isDefinitionUnlocked(def, level, achievements, stats, ownedPurchasedIds),
  );
}

function unownedSkinsByTier(
  tiers: readonly (1 | 2 | 3)[],
  level: number,
  achievements: readonly string[],
  stats: CosmeticUnlockStats | undefined,
  ownedPurchasedIds: readonly string[],
): CosmeticDefinition[] {
  return SKIN_CATALOGUE.filter(
    (def) =>
      def.tier &&
      tiers.includes(def.tier) &&
      def.altUnlock?.kind !== 'active_days' &&
      !isDefinitionUnlocked(def, level, achievements, stats, ownedPurchasedIds),
  );
}

export function rollMysteryPackOutcome(params: {
  pack: PendingPack;
  economy: PlayerEconomyState;
  ownedPurchasedIds: readonly string[];
  unlockedLevel: number;
  achievements: readonly string[];
  stats?: CosmeticUnlockStats;
  nowMs?: number;
  rng?: () => number;
}): PackOpenOutcome {
  const nowMs = params.nowMs ?? Date.now();
  const rng = params.rng ?? cryptoRandomFloat;
  const current = normalizeEconomyState(params.economy, nowMs);

  const startRarity: PackRarity = params.pack.kind === 'epic_plus' ? 'epic' : 'rare';

  let rarity: PackRarity =
    params.pack.kind === 'epic_plus'
      ? rollFromTable(
          [
            ['epic', 0.68],
            ['mythic', 0.24],
            ['legendary', 0.08],
          ],
          rng(),
        )
      : rollFromTable(
          [
            ['rare', RARITY_PROBABILITIES.rare],
            ['super_rare', RARITY_PROBABILITIES.super_rare],
            ['epic', RARITY_PROBABILITIES.epic],
            ['mythic', RARITY_PROBABILITIES.mythic],
            ['legendary', RARITY_PROBABILITIES.legendary],
          ],
          rng(),
        );

  let pityTriggered: 'mythic' | 'legendary' | null = null;
  const nextMythicCount = current.pityMythic + 1;
  const nextLegendaryCount = current.pityLegendary + 1;

  if (nextLegendaryCount >= PITY_LEGENDARY_THRESHOLD) {
    if (rarity !== 'legendary') pityTriggered = 'legendary';
    rarity = 'legendary';
  } else if (nextMythicCount >= PITY_MYTHIC_THRESHOLD && rarityRank(rarity) < rarityRank('mythic')) {
    rarity = 'mythic';
    pityTriggered = 'mythic';
  }

  const nextPityMythic =
    rarity === 'mythic' || rarity === 'legendary' ? 0 : Math.min(PITY_MYTHIC_THRESHOLD, nextMythicCount);
  const nextPityLegendary =
    rarity === 'legendary' ? 0 : Math.min(PITY_LEGENDARY_THRESHOLD, nextLegendaryCount);

  const steps = buildUpgradeSteps(startRarity, rarity, TAPS_PER_TIER, rng);

  let coinsGained = 0;
  let xpGained = 0;
  let shardsGained = 0;
  let unlockedCosmetic: PackUnlockedCosmetic | null = null;
  let duplicateConverted = false;
  let duplicateCoins = 0;
  let duplicateShards = 0;

  const identityPool = unownedIdentityPool(
    params.unlockedLevel,
    params.achievements,
    params.stats,
    params.ownedPurchasedIds,
  );

  if (rarity === 'rare') {
    const roll = rng();
    if (roll < 0.55) {
      coinsGained = randInt(25, 40, rng);
      xpGained = 20;
    } else {
      shardsGained = randInt(8, 14, rng);
      coinsGained = 15;
    }
  } else if (rarity === 'super_rare') {
    const roll = rng();
    if (roll < 0.40) {
      shardsGained = randInt(18, 28, rng);
      coinsGained = randInt(25, 40, rng);
    } else if (roll < 0.75) {
      coinsGained = randInt(55, 85, rng);
      xpGained = 35;
    } else {
      const picked = pickRandom(identityPool, rng);
      if (picked) {
        unlockedCosmetic = { kind: picked.kind, id: picked.id, label: picked.label };
        coinsGained = 15;
      } else {
        coinsGained = 65;
        shardsGained = 15;
      }
    }
  } else if (rarity === 'epic') {
    const roll = rng();
    if (roll < 0.45 && identityPool.length > 0) {
      const picked = pickRandom(identityPool, rng)!;
      unlockedCosmetic = { kind: picked.kind, id: picked.id, label: picked.label };
      coinsGained = 20;
      shardsGained = 10;
    } else if (roll < 0.80) {
      shardsGained = randInt(30, 45, rng);
      coinsGained = 35;
    } else {
      coinsGained = randInt(95, 135, rng);
      xpGained = 60;
    }
  } else if (rarity === 'mythic') {
    const roll = rng();
    const tier1 = unownedSkinsByTier(
      [1],
      params.unlockedLevel,
      params.achievements,
      params.stats,
      params.ownedPurchasedIds,
    );
    const tier2 = unownedSkinsByTier(
      [2],
      params.unlockedLevel,
      params.achievements,
      params.stats,
      params.ownedPurchasedIds,
    );
    if (roll < 0.65) {
      const pool =
        tier1.length > 0 && tier2.length > 0
          ? rng() < 0.60
            ? tier1
            : tier2
          : tier1.length > 0
            ? tier1
            : tier2;
      const picked = pickRandom(pool, rng);
      if (picked) {
        unlockedCosmetic = {
          kind: picked.kind,
          id: picked.id,
          label: picked.label,
          tier: picked.tier,
        };
      } else {
        duplicateConverted = true;
        duplicateCoins = 120;
        duplicateShards = 50;
        coinsGained += duplicateCoins;
        shardsGained += duplicateShards;
      }
    } else {
      shardsGained = randInt(55, 75, rng);
      coinsGained = randInt(80, 120, rng);
      const picked = pickRandom(identityPool, rng);
      if (picked) {
        unlockedCosmetic = { kind: picked.kind, id: picked.id, label: picked.label };
      }
    }
  } else {
    // Legendary: priorite Tier 2 / Tier 3
    const roll = rng();
    const tier23 = unownedSkinsByTier(
      [2, 3],
      params.unlockedLevel,
      params.achievements,
      params.stats,
      params.ownedPurchasedIds,
    );
    const tier1 = unownedSkinsByTier(
      [1],
      params.unlockedLevel,
      params.achievements,
      params.stats,
      params.ownedPurchasedIds,
    );
    if (roll < 0.85) {
      const picked = pickRandom(tier23.length > 0 ? tier23 : tier1, rng);
      if (picked) {
        unlockedCosmetic = {
          kind: picked.kind,
          id: picked.id,
          label: picked.label,
          tier: picked.tier,
        };
      } else {
        duplicateConverted = true;
        duplicateCoins = 250;
        duplicateShards = 90;
        coinsGained += duplicateCoins;
        shardsGained += duplicateShards;
      }
    } else {
      coinsGained = 160;
      shardsGained = 90;
      xpGained = 100;
      const picked = pickRandom(identityPool, rng);
      if (picked) {
        unlockedCosmetic = { kind: picked.kind, id: picked.id, label: picked.label };
      }
    }
  }

  const remainingPacks = current.pendingPacks.filter((p) => p.id !== params.pack.id);
  const nextEconomy: PlayerEconomyState = {
    ...current,
    pityMythic: nextPityMythic,
    pityLegendary: nextPityLegendary,
    pendingPacks: remainingPacks,
  };

  return {
    packId: params.pack.id,
    packKind: params.pack.kind,
    rarity,
    steps,
    pityTriggered,
    reward: {
      coinsGained,
      xpGained,
      shardsGained,
      unlockedCosmetic,
      duplicateConverted,
      duplicateCoins,
      duplicateShards,
    },
    nextEconomy,
  };
}

export function unlockedCosmeticPurchaseKey(drop: PackUnlockedCosmetic | null): string | null {
  if (!drop) return null;
  return cosmeticPurchaseKey(drop.kind, drop.id);
}
