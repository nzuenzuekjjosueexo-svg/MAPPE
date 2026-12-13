import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCloudSnapshotFromState,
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
