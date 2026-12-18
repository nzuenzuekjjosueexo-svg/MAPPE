import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCloudSnapshotFromState,
  expandCloudSeasonMetaToServer,
  sanitizeCloudProfileInput,
  shouldRestoreCloudToServer,
} from './cloudProfileLogic';

test('sanitizeCloudProfileInput normalise bornes, slugs et achievements', () => {
  const clean = sanitizeCloudProfileInput('uid-1', {
    displayName: '  Mon   Pseudo Très Long Qui Dépasse 20 ',
    gamesPlayed: -5,
    wins: 12.9,
    elo: 40,
    xp: 999,
    level: 200,
    coins: -25,
    cardBack: 'or-imperial',
    skin: 'not valid!!',
    achievements: ['triple_7_win', 'unknown_ach', 'triple_7_win'],
    purchasedCosmetics: ['skin:royal', 'invalid_key', 'SKIN:Royal', 'bad:slug!'],
  });

  assert.equal(clean.ownerId, 'uid-1');
  assert.equal(clean.displayName, 'Mon Pseudo Très Long');
  assert.equal(clean.gamesPlayed, 0);
  assert.equal(clean.wins, 12);
  assert.equal(clean.elo, 100);
  assert.equal(clean.level, 60);
  assert.equal(clean.coins, 0);
  assert.equal(clean.cardBack, 'or-imperial');
  assert.equal(clean.skin, 'aucun');
  assert.deepEqual(clean.achievements, ['triple_7_win']);
  assert.deepEqual(clean.purchasedCosmetics, ['skin:royal']);
});

test('shouldRestoreCloudToServer restaure stats, pseudo personnalisé, cosmétiques et avatar sur serveur vierge', () => {
  const emptyServer = sanitizeCloudProfileInput('uid-1', {
    displayName: 'alice.dupont',
    gamesPlayed: 0,
    elo: 1000,
    xp: 0,
    level: 1,
    trophies: 0,
    coins: 0,
  });

  const richCloud = sanitizeCloudProfileInput('uid-1', {
    displayName: 'ReineDeLaMappe',
    gamesPlayed: 5,
    wins: 3,
    losses: 2,
    elo: 1048,
    xp: 420,
    level: 4,
    trophies: 75,
    coins: 120,
    purchasedCosmetics: ['skin:royal'],
  });

  assert.equal(shouldRestoreCloudToServer(emptyServer, richCloud, null, null), true);

  // Cas pièces ou cosmétique acheté côté cloud mais absent du serveur
  const coinsCloud = sanitizeCloudProfileInput('uid-1', {
    displayName: 'alice.dupont',
    coins: 40,
  });
  assert.equal(shouldRestoreCloudToServer(emptyServer, coinsCloud, null, null), true);

  const boughtCloud = sanitizeCloudProfileInput('uid-1', {
    displayName: 'alice.dupont',
    purchasedCosmetics: ['skin:royal'],
  });
  assert.equal(shouldRestoreCloudToServer(emptyServer, boughtCloud, null, null), true);

  // Cas critique : aucune partie encore terminée mais pseudo modifié manuellement
  const renamedCloud = sanitizeCloudProfileInput('uid-1', {
    displayName: 'MonPseudoPerso',
    gamesPlayed: 0,
  });
  assert.equal(shouldRestoreCloudToServer(emptyServer, renamedCloud, null, null), true);

  // Cas cosmétique équipé avant la première partie
  const styledCloud = sanitizeCloudProfileInput('uid-1', {
    displayName: 'alice.dupont',
    nameStyle: 'emeraude',
  });
  assert.equal(shouldRestoreCloudToServer(emptyServer, styledCloud, null, null), true);

  // Cas avatar cloud non présent côté serveur
  assert.equal(
    shouldRestoreCloudToServer(emptyServer, emptyServer, null, 'data:image/png;base64,AAAA'),
    true,
  );

  // Cas identique : aucune restauration nécessaire
  assert.equal(shouldRestoreCloudToServer(richCloud, richCloud, 'img', 'img'), false);

  const built = buildCloudSnapshotFromState('uid-1', null, null, null, 'InviteTest');
  assert.equal(built.displayName, 'InviteTest');
  assert.equal(built.elo, 1000);
  assert.equal(built.coins, 0);
  assert.equal(built.shards, 0);
  assert.deepEqual(built.purchasedCosmetics, []);
  assert.deepEqual(built.packMeta.pendingPacks, []);

  // Restauration quand le cloud contient des Éclats ou des Paquets Mystères en attente
  const shardsCloud = sanitizeCloudProfileInput('uid-1', {
    displayName: 'alice.dupont',
    shards: 45,
  });
  assert.equal(shouldRestoreCloudToServer(emptyServer, shardsCloud, null, null), true);

  const packsCloud = sanitizeCloudProfileInput('uid-1', {
    displayName: 'alice.dupont',
    packMeta: {
      dailyUtcKey: built.packMeta.dailyUtcKey,
      dailyWins: 1,
      dailyMilestonesClaimed: [1],
      dailyBotCoinWins: 0,
      dailyShopPacksBought: 0,
      weeklyUtcKey: built.packMeta.weeklyUtcKey,
      weeklyPrestigePacksBought: 0,
      questPackUtcKey: null,
      pityMythic: 99,
      pityLegendary: 99,
      pendingPacks: [
        { id: 'pk-1', kind: 'standard', source: 'daily_win_1', createdAt: 1700000000000 },
      ],
    },
  });
  assert.equal(packsCloud.packMeta.pityMythic, 15);
  assert.equal(packsCloud.packMeta.pityLegendary, 40);
  assert.equal(packsCloud.packMeta.pendingPacks.length, 1);
  assert.equal(shouldRestoreCloudToServer(emptyServer, packsCloud, null, null), true);

  // Restauration de playerTag et amis sauvegardés dans le cloud
  const friendsCloud = sanitizeCloudProfileInput('uid-1', {
    displayName: 'alice.dupont',
    playerTag: ' g7h8j9 ',
    friends: ['#k7m4p9|Syntax Blade', '#K7M4P9|Syntax Blade', 'invalid_tag'],
  });
  assert.equal(friendsCloud.playerTag, '#G7H8J9');
  assert.deepEqual(friendsCloud.friends, ['#K7M4P9|Syntax Blade']);
  assert.equal(shouldRestoreCloudToServer(emptyServer, friendsCloud, null, null), true);
  assert.equal(shouldRestoreCloudToServer(friendsCloud, friendsCloud, null, null), false);

  // Même si l'utilisateur a déjà joué des parties sur un nouveau serveur, des amis cloud manquants déclenchent la restauration
  const activeServerWithoutFriend = sanitizeCloudProfileInput('uid-1', {
    displayName: 'alice.dupont',
    playerTag: '#G7H8J9',
    gamesPlayed: 12,
    wins: 8,
    xp: 2000,
    level: 5,
    trophies: 120,
    friends: [],
  });
  assert.equal(shouldRestoreCloudToServer(activeServerWithoutFriend, friendsCloud, null, null), true);
});

test('seasonMeta normalise badges, récompense en attente et déclenche la restauration cloud', () => {
  const emptyServer = sanitizeCloudProfileInput('uid-2', {
    displayName: 'alice.dupont',
    gamesPlayed: 0,
  });

  const withSeasonCloud = sanitizeCloudProfileInput('uid-2', {
    displayName: 'alice.dupont',
    packMeta: {
      dailyUtcKey: emptyServer.packMeta.dailyUtcKey,
      dailyWins: 0,
      dailyMilestonesClaimed: [],
      dailyBotCoinWins: 0,
      dailyShopPacksBought: 0,
      weeklyUtcKey: emptyServer.packMeta.weeklyUtcKey,
      weeklyPrestigePacksBought: 0,
      questPackUtcKey: null,
      pityMythic: 0,
      pityLegendary: 0,
      pendingPacks: [
        { id: 'pk-s1', kind: 'epic_plus', source: 'season_reward', createdAt: 1700000000000 },
      ],
    },
    seasonMeta: {
      seasonId: '2026-12',
      seasonPeakTrophies: 840,
      seasonGamesPlayed: 9,
      pendingReward: {
        seasonId: '2026-11',
        seasonLabel: 'Saison Novembre 2026',
        tierKey: 'or',
        tierLabel: 'Or',
        peakTrophies: 810,
        coins: 450,
        shards: 90,
        packKinds: ['epic_plus'],
        badgeLabel: 'Saison · Or',
      },
      badges: [
        {
          seasonId: '2026-10',
          seasonLabel: 'Saison Octobre 2026',
          tierKey: 'argent',
          tierLabel: 'Argent',
          peakTrophies: 540,
          claimedAt: 1730419200000,
        },
        'invalid_badge',
      ],
    },
  });

  assert.equal(withSeasonCloud.packMeta.pendingPacks[0]?.source, 'season_reward');
  assert.deepEqual(withSeasonCloud.seasonMeta.badges, ['2026-10|argent|540|1730419200000']);
  assert.equal(withSeasonCloud.seasonMeta.pendingReward?.tierKey, 'or');
  assert.equal(shouldRestoreCloudToServer(emptyServer, withSeasonCloud, null, null), true);

  const expanded = expandCloudSeasonMetaToServer(withSeasonCloud.seasonMeta);
  assert.equal(expanded.badges.length, 1);
  assert.equal(expanded.badges[0]?.tierLabel, 'Argent');
  assert.equal(expanded.badges[0]?.seasonLabel, 'Saison Octobre 2026');
});

test('dailyMeta normalise les récompenses quotidiennes et déclenche la restauration cloud', () => {
  const emptyServer = sanitizeCloudProfileInput('uid-3', {
    displayName: 'alice.dupont',
    gamesPlayed: 0,
  });

  const withDailyCloud = sanitizeCloudProfileInput('uid-3', {
    displayName: 'alice.dupont',
    packMeta: {
      dailyUtcKey: emptyServer.packMeta.dailyUtcKey,
      dailyWins: 0,
      dailyMilestonesClaimed: [],
      dailyBotCoinWins: 0,
      dailyShopPacksBought: 0,
      weeklyUtcKey: emptyServer.packMeta.weeklyUtcKey,
      weeklyPrestigePacksBought: 0,
      questPackUtcKey: null,
      pityMythic: 0,
      pityLegendary: 0,
      pendingPacks: [
        { id: 'pk-dg-7', kind: 'standard', source: 'daily_gift', createdAt: 1700000000000 },
      ],
    },
    dailyMeta: {
      lastGiftClaimUtcKey: '2026-12-14',
      giftStreakDays: 7,
      recentGiftHistory: [
        {
          dayKey: '2026-12-14',
          kind: 'coins',
          amount: 500, // clamped to <= 100
          label: 'Test clamp',
        },
      ],
      activePlayDays: 3,
      playStreakDays: 3,
      lastPlayUtcKey: '2026-12-14',
    },
  });

  assert.equal(withDailyCloud.packMeta.pendingPacks[0]?.source, 'daily_gift');
  assert.equal(withDailyCloud.dailyMeta.activePlayDays, 3);
  assert.equal(withDailyCloud.dailyMeta.recentGiftHistory[0]?.amount, 100);
  assert.equal(shouldRestoreCloudToServer(emptyServer, withDailyCloud, null, null), true);
  assert.equal(shouldRestoreCloudToServer(withDailyCloud, withDailyCloud, null, null), false);
});

test('shouldRestoreCloudToServer détecte achats distincts, slots cosmétiques par défaut et préserve fallbackFriends', () => {
  const serverWithRoyal = sanitizeCloudProfileInput('uid-4', {
    displayName: 'alice.dupont',
    gamesPlayed: 4,
    wins: 2,
    xp: 600,
    level: 3,
    purchasedCosmetics: ['skin:royal'],
    skin: 'royal',
    nameStyle: 'classique',
  });

  // Même longueur de purchasedCosmetics mais contenu différent ('skin:pop-comics' manquant côté serveur)
  const cloudWithPopComics = sanitizeCloudProfileInput('uid-4', {
    displayName: 'alice.dupont',
    gamesPlayed: 4,
    wins: 2,
    xp: 600,
    level: 3,
    purchasedCosmetics: ['skin:pop-comics'],
    skin: 'royal',
    nameStyle: 'cyan-neon',
  });
  assert.equal(shouldRestoreCloudToServer(serverWithRoyal, cloudWithPopComics, null, null), true);

  // Même sans aucun autre diff, un slot équipé côté cloud alors que le serveur est à sa valeur par défaut déclenche la restauration
  const cloudWithNameStyleOnly = sanitizeCloudProfileInput('uid-4', {
    displayName: 'alice.dupont',
    gamesPlayed: 4,
    wins: 2,
    xp: 600,
    level: 3,
    purchasedCosmetics: ['skin:royal'],
    skin: 'royal',
    nameStyle: 'cyan-neon',
  });
  assert.equal(shouldRestoreCloudToServer(serverWithRoyal, cloudWithNameStyleOnly, null, null), true);

  // fallbackFriends empêche l'écrasement par [] quand friendsOverview n'est pas encore chargé
  const snapshot = buildCloudSnapshotFromState(
    'uid-4',
    null,
    null,
    null,
    'Alice',
    null,
    ['#K7M4P9|Syntax Blade'],
  );
  assert.deepEqual(snapshot.friends, ['#K7M4P9|Syntax Blade']);

  // Plafond à 200 cosmétiques achetés et restauration du skin graffiti acheté après niveau 2 (170 XP)
  const manyCosmetics = Array.from({ length: 130 }, (_, i) => `skin:item-${i}`);
  const largeSanitized = sanitizeCloudProfileInput('uid-4', {
    displayName: 'SyntaxBlade',
    purchasedCosmetics: manyCosmetics,
  });
  assert.equal(largeSanitized.purchasedCosmetics.length, 130);

  const serverAtLevel2 = sanitizeCloudProfileInput('uid-4', {
    displayName: 'SyntaxBlade',
    gamesPlayed: 4,
    wins: 2,
    xp: 170,
    level: 2,
    shards: 50,
    skin: 'aucun',
    purchasedCosmetics: [],
  });
  const cloudAtLevel3WithGraffiti = sanitizeCloudProfileInput('uid-4', {
    displayName: 'SyntaxBlade',
    gamesPlayed: 6,
    wins: 3,
    xp: 620,
    level: 3,
    shards: 14,
    skin: 'graffiti',
    purchasedCosmetics: ['skin:graffiti'],
    friends: ['#FRND77|OrdiProfil'],
  });
  assert.equal(
    shouldRestoreCloudToServer(serverAtLevel2, cloudAtLevel3WithGraffiti, null, null),
    true,
  );
});
