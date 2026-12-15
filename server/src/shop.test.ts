import test from 'node:test';
import assert from 'node:assert/strict';
import { SqliteStore } from './db/sqliteStore.js';
import {
  BOT_WIN_COINS,
  SKIN_CATALOGUE,
  buildCosmeticEntries,
  computeGameCoins,
  cosmeticPurchaseKey,
  effectiveCosmeticPrice,
  findCosmetic,
  isCosmeticUnlocked,
  isValidPurchaseKey,
  parseCosmeticPurchaseKey,
} from './game/xp.js';

test('computeGameCoins attribue 0 en défaite et additionne les bonus en victoire', () => {
  assert.equal(
    computeGameCoins({ isWinner: false, winReason: 'triple_7', didSpecialMove: true, tableSize: 4 }),
    0,
  );
  assert.equal(
    computeGameCoins({ isWinner: true, winReason: 'last_trick', didSpecialMove: false, tableSize: 2 }),
    20,
  );
  assert.equal(
    computeGameCoins({ isWinner: true, winReason: 'dump_all', didSpecialMove: false, tableSize: 3 }),
    30,
  );
  assert.equal(
    computeGameCoins({ isWinner: true, winReason: 'triple_7', didSpecialMove: true, tableSize: 4 }),
    50,
  );
});

test('SKIN_CATALOGUE tarife les skins achetables, vérifie les skins d’assiduité et valide les clés d’achat', () => {
  const freeIds = new Set(['aucun', 'minimaliste', 'carnet-kraft']);
  const streakOnlyIds = new Set(['aurore-boreale', 'cosmos-dore', 'phoenix-imperial']);
  for (const skin of SKIN_CATALOGUE) {
    if (freeIds.has(skin.id) || streakOnlyIds.has(skin.id)) {
      assert.equal(skin.priceCoins, undefined);
      assert.equal(skin.priceShards, undefined);
      assert.equal(isValidPurchaseKey(cosmeticPurchaseKey('skin', skin.id)), false);
      if (streakOnlyIds.has(skin.id)) {
        assert.equal(skin.altUnlock?.kind, 'active_days');
      }
    } else {
      assert.ok(typeof skin.priceCoins === 'number' && skin.priceCoins >= 300 && skin.priceCoins <= 1300);
      assert.ok(typeof skin.priceShards === 'number' && skin.priceShards >= 45 && skin.priceShards <= 180);
      assert.equal(isValidPurchaseKey(cosmeticPurchaseKey('skin', skin.id)), true);
    }
  }

  assert.deepEqual(parseCosmeticPurchaseKey('skin:royal'), { kind: 'skin', id: 'royal' });
  assert.equal(parseCosmeticPurchaseKey('invalid'), null);
  assert.equal(isValidPurchaseKey('skin:inexistant'), false);
  assert.equal(isValidPurchaseKey('card_back:classique'), false);
});

test('isCosmeticUnlocked et buildCosmeticEntries reconnaissent les achats en boutique', () => {
  assert.equal(isCosmeticUnlocked('skin', 'royal', 1, [], undefined, []), false);
  assert.equal(isCosmeticUnlocked('skin', 'royal', 1, [], undefined, ['skin:royal']), true);

  const entries = buildCosmeticEntries(SKIN_CATALOGUE, 1, 'royal', [], undefined, ['skin:royal']);
  const royal = entries.find((e) => e.id === 'royal');
  const bauhaus = entries.find((e) => e.id === 'bauhaus');
  assert.ok(royal);
  assert.ok(bauhaus);
  assert.equal(royal.unlocked, true);
  assert.equal(royal.purchased, true);
  assert.equal(royal.selected, true);
  assert.equal(bauhaus.unlocked, false);
  assert.equal(bauhaus.purchased, false);
});

test('SqliteStore gère gains de pièces, achats atomiques et restauration cloud', async () => {
  const store = new SqliteStore({ filename: ':memory:' });
  try {
    await store.createGuestUser({
      userId: 'u-winner',
      deviceToken: 'tok-winner',
      displayName: 'Gagnant',
    });
    await store.createGuestUser({
      userId: 'u-loser',
      deviceToken: 'tok-loser',
      displayName: 'Perdant',
    });

    const rewards = await store.recordGameResult({
      roomCode: 'ABCD',
      startedAt: Date.now() - 30_000,
      endedAt: Date.now(),
      winReason: 'dump_all',
      winnerUserId: 'u-winner',
      participants: [
        { userId: 'u-winner', placement: 1, eliminated: false },
        { userId: 'u-loser', placement: 2, eliminated: false },
      ],
      specialMove: {
        kind: 'kora',
        label: 'Kora',
        penalties: 1,
        authorUserId: 'u-winner',
        authorBonus: 15,
        targetUserIds: ['u-loser'],
        targetPenalty: 10,
        hint: 'Pli final remporté au 3.',
        turns: [5],
      },
    });

    assert.equal(rewards.coins?.length, 1);
    assert.equal(rewards.coins?.[0]?.userId, 'u-winner');
    assert.equal(rewards.coins?.[0]?.coinsGained, 35); // 20 base + 5 dump_all + 10 Kora
    assert.equal(rewards.coins?.[0]?.coins, 35);

    const loserStats = await store.getStats('u-loser');
    assert.equal(loserStats.coins ?? 0, 0);

    // Gain solo contre les robots (+5)
    const botAward = await store.awardCoins('u-winner', BOT_WIN_COINS, 'bot_win');
    assert.ok(botAward);
    assert.equal(botAward.coinsGained, 5);
    assert.equal(botAward.coins, 40);
    assert.equal(await store.awardCoins('u-winner', 0, 'bot_win'), null);
    assert.equal(await store.awardCoins('u-winner', -5, 'bot_win'), null);

    // Échec : solde insuffisant pour Pharaon (1300 pièces)
    const tooExpensive = await store.purchaseCosmetic('u-winner', 'skin', 'pharaon');
    assert.equal(tooExpensive.ok, false);
    assert.equal(tooExpensive.coins, 40);

    // Échec : élément gratuit / inconnu non achetable
    const invalidBuy = await store.purchaseCosmetic('u-winner', 'skin', 'minimaliste');
    assert.equal(invalidBuy.ok, false);

    // Achat valide : Estampe Ukiyo-e (prix effectif 300 ou 240 si offre hebdo)
    const ukiyoDef = findCosmetic('skin', 'ukiyo-e')!;
    const ukiyoPrice = effectiveCosmeticPrice(ukiyoDef, 'coins')!;
    await store.awardCoins('u-winner', ukiyoPrice - 40, 'bot_win');
    const bought = await store.purchaseCosmetic('u-winner', 'skin', 'ukiyo-e');
    assert.equal(bought.ok, true);
    assert.equal(bought.coins, 0);
    assert.equal(bought.newlyPurchased, 'skin:ukiyo-e');
    assert.deepEqual(bought.purchasedCosmetics, ['skin:ukiyo-e']);

    // Double achat refusé
    await store.awardCoins('u-winner', ukiyoPrice, 'bot_win');
    const duplicate = await store.purchaseCosmetic('u-winner', 'skin', 'ukiyo-e');
    assert.equal(duplicate.ok, false);
    assert.equal(duplicate.coins, ukiyoPrice);

    // Restauration cloud : fusionne les achats valides, rejette les invalides, borne les pièces
    await store.createGuestUser({
      userId: 'u-cloud',
      deviceToken: 'tok-cloud',
      displayName: 'CloudUser',
    });
    const restored = await store.restoreProfileSnapshot('u-cloud', {
      gamesPlayed: 10,
      wins: 6,
      losses: 4,
      coins: 999_999_999,
      purchasedCosmetics: ['skin:vitrail', 'skin:inexistant', 'card_back:classique'],
      skin: 'vitrail',
    });
    assert.ok(restored);
    assert.deepEqual(restored.user.purchasedCosmetics, ['skin:vitrail']);
    assert.equal(restored.user.skin, 'vitrail');
    assert.equal(restored.stats.coins, 1870); // plafond maxPlausibleCoins = 6*120 + 10*15 + 1000
  } finally {
    store.close();
  }
});
