import test from 'node:test';
import assert from 'node:assert/strict';
import { SqliteStore } from './db/sqliteStore.js';
import {
  BOT_WIN_COINS,
  SKIN_CATALOGUE,
  XP_WIN,
  XP_PARTICIPATION,
  computeGameXp,
  effectiveCosmeticPrice,
  findCosmetic,
  levelFromXp,
  progressForXp,
  xpForLevel,
} from './game/xp.js';
import {
  DAILY_PACK_MILESTONES,
  MAX_DAILY_BOT_COIN_WINS,
  MAX_DAILY_SHOP_PACKS,
  MAX_PENDING_PACKS,
  MAX_WEEKLY_PRESTIGE_PACKS,
  PACK_SHOP_COSTS,
  PITY_LEGENDARY_THRESHOLD,
  PITY_MYTHIC_THRESHOLD,
  RARITY_LABELS,
  RARITY_PROBABILITIES,
  TAPS_PER_TIER,
  buildUpgradeSteps,
  canPurchaseShopPack,
  createEmptyEconomyState,
  evaluateBotWinEconomy,
  evaluateMultiplayerWinEconomy,
  evaluateQuestCompletionBonusPack,
  rollMysteryPackOutcome,
} from './game/economy.js';

test('courbe XP relevée empêche de prendre 4 niveaux en 10 parties et reste inversible', () => {
  assert.equal(xpForLevel(1), 0);
  assert.equal(xpForLevel(2), 225);
  assert.equal(xpForLevel(5), 1800);

  // 10 parties par jour (~350 XP en moyenne) ne dépassent pas le niveau 2 !
  const xpAfter10Games = 5 * computeGameXp({ isWinner: true, winReason: 'last_trick', eliminated: false, tableSize: 2 }) +
    5 * computeGameXp({ isWinner: false, winReason: null, eliminated: false, tableSize: 2 });
  assert.equal(xpAfter10Games, 5 * (XP_PARTICIPATION + XP_WIN) + 5 * (XP_PARTICIPATION + 6));
  assert.equal(levelFromXp(xpAfter10Games), 2);

  for (let lv = 1; lv <= 60; lv += 1) {
    assert.equal(levelFromXp(xpForLevel(lv)), lv);
    const prog = progressForXp(xpForLevel(lv));
    assert.equal(prog.level, lv);
    assert.equal(prog.xpIntoLevel, 0);
  }
});

test('probabilités des Paquets Mystères respectent le barème Brawl Stars (total = 100%)', () => {
  const sum =
    RARITY_PROBABILITIES.rare +
    RARITY_PROBABILITIES.super_rare +
    RARITY_PROBABILITIES.epic +
    RARITY_PROBABILITIES.mythic +
    RARITY_PROBABILITIES.legendary;
  assert.ok(Math.abs(sum - 1) < 1e-9);
  assert.equal(RARITY_PROBABILITIES.rare, 0.50);
  assert.equal(RARITY_PROBABILITIES.super_rare, 0.28);
  assert.equal(RARITY_PROBABILITIES.epic, 0.15);
  assert.equal(RARITY_PROBABILITIES.mythic, 0.05);
  assert.equal(RARITY_PROBABILITIES.legendary, 0.02);
  assert.equal(RARITY_LABELS.rare, 'Rare');
  assert.equal(RARITY_LABELS.super_rare, 'Super Rare');
});

test('paliers quotidiens de paquets (#1, #3, #6), quêtes 3/3 et plafond solo bots', () => {
  const day1 = Date.UTC(2026, 4, 10, 10, 0, 0);
  const day2 = Date.UTC(2026, 4, 11, 10, 0, 0);
  let state = createEmptyEconomyState(day1);

  assert.deepEqual([...DAILY_PACK_MILESTONES], [1, 3, 6]);
  for (let win = 1; win <= 7; win += 1) {
    const res = evaluateMultiplayerWinEconomy(state, day1, () => `p-${win}`);
    state = res.nextState;
    if (win === 1 || win === 3 || win === 6) {
      assert.equal(res.awardedPacks.length, 1);
    } else {
      assert.equal(res.awardedPacks.length, 0);
    }
  }
  assert.equal(state.pendingPacks.length, 3);

  // Bonus 3/3 quêtes : accordé une seule fois par jour
  const q1 = evaluateQuestCompletionBonusPack(state, true, day1, () => 'p-quest');
  assert.ok(q1.awardedPack);
  const q2 = evaluateQuestCompletionBonusPack(q1.nextState, true, day1, () => 'p-quest-2');
  assert.equal(q2.awardedPack, null);

  // Plafond bot : 5 victoires max à 5 pièces
  let botState = q2.nextState;
  for (let i = 1; i <= MAX_DAILY_BOT_COIN_WINS + 2; i += 1) {
    const res = evaluateBotWinEconomy(botState, day1);
    botState = res.nextState;
    assert.equal(res.coinsGained, i <= MAX_DAILY_BOT_COIN_WINS ? BOT_WIN_COINS : 0);
    assert.equal(res.capReached, i > MAX_DAILY_BOT_COIN_WINS);
  }

  // Le lendemain UTC : remise à zéro des compteurs quotidiens, mais pendingPacks conservés
  const nextDayWin = evaluateMultiplayerWinEconomy(botState, day2, () => 'p-day2');
  assert.equal(nextDayWin.awardedPacks.length, 1);
  assert.equal(nextDayWin.nextState.dailyWins, 1);
  assert.equal(nextDayWin.nextState.pendingPacks.length, 5);
});

test('tirage Mystery Pack, paliers d’amélioration et pity Mythique (15) / Légendaire (40)', () => {
  const now = Date.UTC(2026, 4, 10, 12, 0, 0);
  const basePack = {
    id: 'pack-1',
    kind: 'standard' as const,
    source: 'daily_win_1' as const,
    createdAt: now,
  };

  // Tirage Rare (roll = 0.10 -> < 0.50)
  const rareOutcome = rollMysteryPackOutcome({
    pack: basePack,
    economy: { ...createEmptyEconomyState(now), pendingPacks: [basePack] },
    ownedPurchasedIds: [],
    unlockedLevel: 1,
    achievements: [],
    nowMs: now,
    rng: () => 0.10,
  });
  assert.equal(rareOutcome.rarity, 'rare');
  assert.deepEqual(rareOutcome.steps, ['rare', 'rare', 'rare', 'rare']);
  assert.equal(rareOutcome.pityTriggered, null);
  assert.equal(rareOutcome.nextEconomy.pityMythic, 1);
  assert.equal(rareOutcome.nextEconomy.pityLegendary, 1);
  assert.equal(rareOutcome.nextEconomy.pendingPacks.length, 0);

  // Pity Mythique au 15e paquet
  const mythicPity = rollMysteryPackOutcome({
    pack: basePack,
    economy: {
      ...createEmptyEconomyState(now),
      pityMythic: PITY_MYTHIC_THRESHOLD - 1,
      pityLegendary: 10,
      pendingPacks: [basePack],
    },
    ownedPurchasedIds: [],
    unlockedLevel: 1,
    achievements: [],
    nowMs: now,
    rng: () => 0.05,
  });
  assert.equal(mythicPity.rarity, 'mythic');
  assert.equal(mythicPity.pityTriggered, 'mythic');
  assert.equal(mythicPity.nextEconomy.pityMythic, 0);
  assert.equal(mythicPity.nextEconomy.pityLegendary, 11);

  // Pity Légendaire au 40e paquet + conversion doublon si tous les skins sont déjà possédés
  const allSkinKeys = SKIN_CATALOGUE.filter((s) => s.tier).map((s) => `skin:${s.id}`);
  const legPityDup = rollMysteryPackOutcome({
    pack: basePack,
    economy: {
      ...createEmptyEconomyState(now),
      pityMythic: 5,
      pityLegendary: PITY_LEGENDARY_THRESHOLD - 1,
      pendingPacks: [basePack],
    },
    ownedPurchasedIds: allSkinKeys,
    unlockedLevel: 60,
    achievements: [],
    nowMs: now,
    rng: () => 0.01,
  });
  assert.equal(legPityDup.rarity, 'legendary');
  assert.equal(legPityDup.pityTriggered, 'legendary');
  assert.equal(legPityDup.nextEconomy.pityLegendary, 0);
  assert.equal(legPityDup.reward.duplicateConverted, true);
  assert.ok(legPityDup.reward.coinsGained >= 250);
  assert.ok(legPityDup.reward.shardsGained >= 90);

  // Vérifier la mécanique 4 taps par palier avec réinitialisation à chaque montée de rareté
  assert.equal(TAPS_PER_TIER, 4);
  // rng = 0.6 -> Math.floor(0.6 * 4) = 2 -> 3 taps avant montée (1..4)
  assert.deepEqual(
    buildUpgradeSteps('rare', 'super_rare', TAPS_PER_TIER, () => 0.6),
    ['rare', 'rare', 'rare', 'super_rare', 'super_rare', 'super_rare', 'super_rare'],
  );
  // Chaîne complète rare -> legendary : chaque palier intermédiaire prend 1..4 taps, légendaire reste plafonné à 4 taps
  const seqRng = (() => {
    const vals = [0.5, 0.25, 0.99, 0.0]; // 3, 2, 4, 1 taps avant montée
    let i = 0;
    return () => vals[i++ % vals.length]!;
  })();
  const fullClimb = buildUpgradeSteps('rare', 'legendary', TAPS_PER_TIER, seqRng);
  assert.deepEqual(fullClimb, [
    'rare', 'rare', 'rare',
    'super_rare', 'super_rare',
    'epic', 'epic', 'epic', 'epic',
    'mythic',
    'legendary', 'legendary', 'legendary', 'legendary',
  ]);
  // Épique+ jusqu'à Légendaire
  assert.deepEqual(
    buildUpgradeSteps('epic', 'legendary', TAPS_PER_TIER, () => 0.25),
    ['epic', 'epic', 'mythic', 'mythic', 'legendary', 'legendary', 'legendary', 'legendary'],
  );
});

test('canPurchaseShopPack et SqliteStore valident limites boutique, forge aux Éclats et ouverture atomique', async () => {
  const now = Date.UTC(2026, 4, 10, 12, 0, 0);
  const fullState = {
    ...createEmptyEconomyState(now),
    pendingPacks: Array.from({ length: MAX_PENDING_PACKS }, (_, i) => ({
      id: `p-${i}`,
      kind: 'standard' as const,
      source: 'shop' as const,
      createdAt: now,
    })),
  };
  assert.equal(canPurchaseShopPack(fullState, 'standard', 1000, now).ok, false);

  const store = new SqliteStore({ filename: ':memory:' });
  try {
    await store.createGuestUser({ userId: 'u-econ', deviceToken: 'tok-econ', displayName: 'Econ' });
    // Donner des pièces pour acheter 2 paquets standard + 1 epic_plus, puis vérifier les caps
    await store.awardCoins('u-econ', PACK_SHOP_COSTS.standard * (MAX_DAILY_SHOP_PACKS + 1) + PACK_SHOP_COSTS.epic_plus * 2, 'bot_win');

    for (let i = 0; i < MAX_DAILY_SHOP_PACKS; i += 1) {
      const res = await store.purchaseMysteryPack('u-econ', 'standard');
      assert.equal(res.ok, true);
    }
    const overStandard = await store.purchaseMysteryPack('u-econ', 'standard');
    assert.equal(overStandard.ok, false);

    for (let i = 0; i < MAX_WEEKLY_PRESTIGE_PACKS; i += 1) {
      const res = await store.purchaseMysteryPack('u-econ', 'epic_plus');
      assert.equal(res.ok, true);
    }
    const overPrestige = await store.purchaseMysteryPack('u-econ', 'epic_plus');
    assert.equal(overPrestige.ok, false);

    // Ouvrir tous les paquets en attente et vérifier la persistance des gains
    for (let i = 0; i < MAX_DAILY_SHOP_PACKS + MAX_WEEKLY_PRESTIGE_PACKS; i += 1) {
      const opened = await store.openMysteryPack('u-econ');
      assert.equal(opened.ok, true);
      assert.ok(opened.outcome);
    }
    const noMore = await store.openMysteryPack('u-econ');
    assert.equal(noMore.ok, false);

    // Forge aux Éclats : restaurer un solde d'Éclats plausible et forger un skin Tier 1
    await store.createGuestUser({ userId: 'u-forge', deviceToken: 'tok-forge', displayName: 'Forge' });
    const royalDef = findCosmetic('skin', 'royal')!;
    const shardCost = effectiveCosmeticPrice(royalDef, 'shards')!;
    await store.restoreProfileSnapshot('u-forge', {
      gamesPlayed: 20,
      wins: 10,
      shards: shardCost + 20,
    });
    const forged = await store.purchaseCosmetic('u-forge', 'skin', 'royal', 'shards');
    assert.equal(forged.ok, true);
    assert.equal(forged.shards, 20);
    assert.ok(forged.purchasedCosmetics.includes('skin:royal'));
  } finally {
    await store.close();
  }
});
