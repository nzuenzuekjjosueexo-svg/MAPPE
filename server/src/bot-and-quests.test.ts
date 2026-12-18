import test from 'node:test';
import assert from 'node:assert/strict';
import { pickFollowerCard, pickLeaderCard } from './bot/botBrain.js';
import {
  createEmptyMatchTelemetry,
  createEmptyPlayerPlayProfile,
  deriveAdaptiveBotTuning,
  mergeMatchTelemetry,
  recordHumanCardDecision,
} from './bot/playerProfileAnalyzer.js';
import {
  buildDefaultDailyQuests,
  evaluateDailyQuestsForGame,
  FIRST_WIN_OF_DAY_TROPHIES,
  FIRST_WIN_OF_DAY_XP,
} from './game/quests.js';
import { buildBalancedRoundRobinGroups } from './tournament/tournamentManager.js';
import { SqliteStore } from './db/sqliteStore.js';
import type { Card } from './types/game.js';

const c = (suit: Card['suit'], rank: Card['rank']): Card => ({
  suit,
  rank,
  id: `${suit}_${rank}`,
});

test('IA Difficile mémorise les cartes jouées et préserve les 3 au début de partie', () => {
  const hand: Card[] = [c('spade', 3), c('heart', 7), c('club', 5)];
  const playedHistory: Card[] = [c('heart', 9), c('heart', 8)];

  // Comme le 9♥ et le 8♥ sont déjà sortis, le 7♥ est maître et doit être choisi plutôt que le 3♠.
  const lead = pickLeaderCard(hand, 'hard', playedHistory, 2);
  assert.equal(lead.id, 'heart_7');

  // En tour 1 sans carte maîtresse sûre, un robot difficile évite de sacrifier son 3.
  const openingHand: Card[] = [c('heart', 3), c('club', 4), c('club', 6), c('diamond', 5)];
  const openingLead = pickLeaderCard(openingHand, 'hard', [], 1);
  assert.notEqual(openingLead.rank, 3);

  // En défense dans la couleur demandée sans pouvoir gagner, le robot préserve son 3 s'il a une autre carte.
  const followHand: Card[] = [c('heart', 3), c('heart', 6), c('spade', 5)];
  const follow = pickFollowerCard(
    followHand,
    'heart',
    { opponent: c('heart', 9) },
    'hard',
    [],
    1,
  );
  assert.equal(follow.id, 'heart_6');
});

test('buildBalancedRoundRobinGroups équilibre les tables sans groupe solitaire pour perMatch=3', () => {
  for (const playerCount of [5, 6]) {
    const ids = Array.from({ length: playerCount }, (_, i) => `p${i + 1}`);
    const schedule = buildBalancedRoundRobinGroups(ids, 3);
    assert.ok(schedule.length >= 2, `schedule doit contenir plusieurs rondes (${playerCount})`);
    for (const round of schedule) {
      const flat = round.flat();
      assert.equal(flat.length, playerCount);
      assert.equal(new Set(flat).size, playerCount);
      for (const group of round) {
        assert.ok(group.length >= 2, `chaque groupe doit avoir au moins 2 joueurs (obtenu ${group.length})`);
      }
    }
  }
});

test('evaluateDailyQuestsForGame crédite le bonus 1re victoire une fois par jour UTC et réinitialise le lendemain', () => {
  const day1 = Date.UTC(2026, 4, 10, 12, 0, 0);
  const day2 = Date.UTC(2026, 4, 11, 12, 0, 0);

  const initial = buildDefaultDailyQuests('2026-05-10');
  const firstWin = evaluateDailyQuestsForGame({
    currentState: initial,
    isWinner: true,
    winReason: 'last_trick',
    didSpecialMove: false,
    newWinStreak: 1,
    nowMs: day1,
  });

  assert.equal(firstWin.firstWinTriggered, true);
  assert.equal(firstWin.nextState.firstWinClaimed, true);
  assert.equal(firstWin.bonusXp, FIRST_WIN_OF_DAY_XP);
  assert.equal(firstWin.bonusTrophies, FIRST_WIN_OF_DAY_TROPHIES);

  const playQuest = firstWin.nextState.quests.find((q) => q.kind === 'play_games');
  const winQuest = firstWin.nextState.quests.find((q) => q.kind === 'win_games');
  assert.equal(playQuest?.progress, 1);
  assert.equal(winQuest?.progress, 1);

  // Une 2e victoire le même jour ne redéclenche pas le bonus première victoire.
  const secondWin = evaluateDailyQuestsForGame({
    currentState: firstWin.nextState,
    isWinner: true,
    winReason: 'last_trick',
    didSpecialMove: false,
    newWinStreak: 2,
    nowMs: day1 + 60_000,
  });
  assert.equal(secondWin.firstWinTriggered, false);
  const winQuest2 = secondWin.nextState.quests.find((q) => q.kind === 'win_games');
  assert.equal(winQuest2?.completed, true);

  // Le lendemain (nouveau jour UTC), les quêtes et le bonus 1re victoire sont remis à zéro.
  const nextDayWin = evaluateDailyQuestsForGame({
    currentState: secondWin.nextState,
    isWinner: true,
    winReason: 'last_trick',
    didSpecialMove: false,
    newWinStreak: 3,
    nowMs: day2,
  });
  assert.equal(nextDayWin.firstWinTriggered, true);
  assert.equal(nextDayWin.nextState.dateKey, '2026-05-11');
});

test('SqliteStore persiste historique, séries, profils publics, amis, signalements et bornes de restauration', async () => {
  const store = new SqliteStore({ filename: ':memory:' });
  try {
    await store.createGuestUser({ userId: 'u1', deviceToken: 'tok_u1', displayName: 'Alice' });
    await store.createGuestUser({ userId: 'u2', deviceToken: 'tok_u2', displayName: 'Bob' });

    const endedAt = Date.now();
    await store.recordGameResult({
      roomCode: 'ABCD',
      startedAt: endedAt - 30_000,
      endedAt,
      winReason: 'last_trick',
      winnerUserId: 'u1',
      participants: [
        { userId: 'u1', placement: 1, eliminated: false },
        { userId: 'u2', placement: 2, eliminated: false },
      ],
      specialMove: {
        kind: 'kora',
        label: 'Kora',
        penalties: 1,
        authorBonus: 6,
        targetPenalty: 3,
        hint: '3 au dernier pli',
        authorUserId: 'u1',
        targetUserIds: ['u2'],
        turns: [5],
      },
    });

    const u1Stats = await store.getStats('u1');
    assert.equal(u1Stats?.winStreak, 1);
    assert.equal(u1Stats?.bestWinStreak, 1);
    assert.equal(u1Stats?.koraWins, 1);

    const history = await store.getMatchHistory('u1', 10);
    assert.equal(history.length, 1);
    assert.equal(history[0].roomCode, 'ABCD');
    assert.equal(history[0].specialMoveKind, 'kora');
    assert.equal(history[0].participants.length, 2);

    // Amis : demande + acceptation + liste
    const req = await store.sendFriendRequest('u1', 'Bob');
    assert.equal(req.ok, true);
    assert.equal(req.targetUserId, 'u2');

    const acc = await store.respondFriendRequest('u2', 'u1', 'accept');
    assert.equal(acc.ok, true);

    const friendsList = await store.listFriends('u1');
    assert.equal(friendsList.friends.length, 1);
    assert.equal(friendsList.friends[0].userId, 'u2');

    // Profil public & signalement
    const pub = await store.getPublicProfile('u2', 'u1');
    assert.ok(pub);
    assert.equal(pub.friendStatus, 'accepted');
    assert.equal(pub.recentMatches.length, 1);

    const report = await store.createReport({
      reporterId: 'u1',
      targetId: 'u2',
      reason: 'Comportement suspect',
      roomCode: 'ABCD',
    });
    assert.equal(report.ok, true);

    // Restauration : refuse dump_all_5 si dumpAllWins < 5 et borne trophées/XP
    const restored = await store.restoreProfileSnapshot('u1', {
      wins: 10,
      losses: 2,
      gamesPlayed: 12,
      triple7Wins: 0,
      dumpAllWins: 2,
      xp: 999_999_999,
      trophies: 999_999,
      achievements: ['dump_all_5', 'special_move'],
    });
    assert.ok(restored);
    assert.ok(restored.user.achievements?.includes('dump_all_5') === false);
    assert.ok(restored.stats.xp <= 12 * 5000 + 500);
    assert.ok(restored.stats.trophies <= 10 * 35 + 250);
  } finally {
    store.close();
  }
});

test('Skins isolés en boutique/prestige et titres débloqués par exploits', async () => {
  const { isCosmeticUnlocked, cosmeticsUnlockedByProgress } = await import('./game/xp.js');

  // Un joueur niveau 1 sans achat ni prestige n'a pas accès à 'royal', 'magma', 'neon-arcade' ou 'pharaon'.
  assert.equal(isCosmeticUnlocked('skin', 'royal', 60, [], { wins: 500 }), false);
  assert.equal(isCosmeticUnlocked('skin', 'magma', 60, [], { koraWins: 10 }), false);
  assert.equal(isCosmeticUnlocked('skin', 'neon-arcade', 1, [], { wins: 149 }), false);
  assert.equal(isCosmeticUnlocked('skin', 'pharaon', 1, [], { trophies: 749 }), false);

  // Achats/drops en boutique & prestige long terme (150 victoires / 750 trophées) débloquent les skins concernés.
  assert.equal(isCosmeticUnlocked('skin', 'royal', 1, [], {}, ['skin:royal']), true);
  assert.equal(isCosmeticUnlocked('skin', 'magma', 1, [], {}, ['skin:magma']), true);
  assert.equal(isCosmeticUnlocked('skin', 'neon-arcade', 1, [], { wins: 150 }), true);
  assert.equal(isCosmeticUnlocked('skin', 'pharaon', 1, [], { trophies: 750 }), true);

  // Progression post-match détecte les titres d'exploits ET les skins de prestige même sans montée de niveau.
  const newlyUnlocked = cosmeticsUnlockedByProgress(
    { level: 1, achievements: [], stats: { koraWins: 0, wins: 149 } },
    { level: 1, achievements: ['special_move'], stats: { koraWins: 1, wins: 150 } },
  );
  assert.ok(newlyUnlocked.some((c) => c.kind === 'skin' && c.id === 'neon-arcade'));
  assert.ok(newlyUnlocked.some((c) => c.kind === 'player_title' && c.id === 'dompteur-kora'));

  // SqliteStore : un joueur qui gagne avec Kora reçoit 'dompteur-kora' dans rewards.xp[].unlocked (et non un skin gratuit immédiat).
  const store = new SqliteStore({ filename: ':memory:' });
  try {
    await store.createGuestUser({ userId: 's1', deviceToken: 'tok_s1', displayName: 'KoraKid' });
    await store.createGuestUser({ userId: 's2', deviceToken: 'tok_s2', displayName: 'Cible' });
    const rewards = await store.recordGameResult({
      roomCode: 'SKN1',
      startedAt: Date.now() - 10_000,
      endedAt: Date.now(),
      winReason: 'dump_all',
      winnerUserId: 's1',
      participants: [
        { userId: 's1', placement: 1, eliminated: false },
        { userId: 's2', placement: 2, eliminated: false },
      ],
      specialMove: {
        kind: 'kora',
        label: 'Kora',
        penalties: 1,
        authorBonus: 6,
        targetPenalty: 3,
        hint: '3 au dernier pli',
        authorUserId: 's1',
        targetUserIds: ['s2'],
        turns: [5],
      },
    });
    const award = rewards.xp.find((x) => x.userId === 's1');
    assert.ok(award);
    assert.ok(award.unlocked.some((u) => u.kind === 'player_title' && u.id === 'dompteur-kora'));
    assert.equal(award.unlocked.some((u) => u.kind === 'skin'), false);
  } finally {
    store.close();
  }
});

test('IA adaptative ajuste facile, normal et expert selon le style observé du joueur', async () => {
  const struggling = {
    ...createEmptyPlayerPlayProfile('p_low'),
    gamesAnalyzed: 5,
    recentResults: [0, 0, 0, 0, 0],
  };
  const easySoft = deriveAdaptiveBotTuning(struggling, 'easy');
  const normalSoft = deriveAdaptiveBotTuning(struggling, 'normal');
  const hardStaticZeroError = deriveAdaptiveBotTuning(struggling, 'hard');
  assert.ok(easySoft.effectiveMistakeRate > 0.55);
  assert.ok(normalSoft.effectiveMistakeRate > 0.2);
  assert.equal(hardStaticZeroError.effectiveMistakeRate, 0);

  const aggressiveKoraHunter = {
    ...createEmptyPlayerPlayProfile('p_pro'),
    gamesAnalyzed: 8,
    leadCount: 20,
    leadHighCount: 15,
    leadRankSum: 162,
    followOpportunities: 16,
    followWinCount: 15,
    threePlaysCount: 8,
    threeLateCount: 7,
    threeLeadLateCount: 6,
    koraCount: 5,
    recentResults: [1, 1, 1, 1, 1, 1],
  };

  const easyTight = deriveAdaptiveBotTuning(aggressiveKoraHunter, 'easy');
  const normalAdaptive = deriveAdaptiveBotTuning(aggressiveKoraHunter, 'normal');
  const expertAdaptive = deriveAdaptiveBotTuning(aggressiveKoraHunter, 'hard');

  assert.ok(easyTight.effectiveMistakeRate < easySoft.effectiveMistakeRate);
  assert.ok(normalAdaptive.counterKoraWeight > 0.6);
  assert.ok(expertAdaptive.counterKoraWeight >= 0.85);
  assert.ok(expertAdaptive.baitHighCardWeight >= 0.75);

  // Expert appâte au tour 1 avec 6♥ au lieu de sacrifier 9♥ contre un joueur qui surjoue ses grosses cartes
  const baitHand: Card[] = [c('heart', 9), c('heart', 6), c('club', 4)];
  const baitLead = pickLeaderCard(baitHand, 'hard', [], 1, expertAdaptive);
  assert.equal(baitLead.id, 'heart_6');

  // Expert préserve un stoppeur 7♠ plutôt qu'un 4♣ en défausse hors-couleur face à un chasseur de Kora
  const discardHand: Card[] = [c('club', 4), c('spade', 7)];
  const discard = pickFollowerCard(
    discardHand,
    'heart',
    { human: c('heart', 9) },
    'hard',
    [],
    1,
    expertAdaptive,
  );
  assert.equal(discard.id, 'club_4');

  // Persistance SQLite : enregistre la télémétrie d'une partie et la recharge
  const store = new SqliteStore({ filename: ':memory:' });
  try {
    await store.createGuestUser({ userId: 'ai_u1', deviceToken: 'tok_ai_u1', displayName: 'Tacticien' });
    const telemetry = createEmptyMatchTelemetry();
    recordHumanCardDecision(telemetry, {
      card: c('heart', 9),
      isLeader: true,
      turnNumber: 1,
      canBeatCurrentBest: false,
      beatsCurrentBest: false,
    });
    recordHumanCardDecision(telemetry, {
      card: c('spade', 3),
      isLeader: true,
      turnNumber: 5,
      canBeatCurrentBest: false,
      beatsCurrentBest: false,
    });
    const merged = mergeMatchTelemetry(null, telemetry, {
      userId: 'ai_u1',
      won: true,
      isBotMatch: true,
      didSpecialMove: true,
      nowMs: 1_700_000_000_000,
    });
    await store.upsertPlayerPlayProfile(merged);
    const loaded = await store.getPlayerPlayProfile('ai_u1');
    assert.ok(loaded);
    assert.equal(loaded.gamesAnalyzed, 1);
    assert.equal(loaded.botGamesPlayed, 1);
    assert.equal(loaded.botWins, 1);
    assert.equal(loaded.leadHighCount, 1);
    assert.equal(loaded.threeLeadLateCount, 1);
    assert.equal(loaded.koraCount, 1);
  } finally {
    store.close();
  }
});

test('SqliteStore restoreProfileSnapshot préserve niveau 4+, skins achetés, cosmétiques et amis même sans parties PvP', async () => {
  const store = new SqliteStore({ filename: ':memory:' });
  try {
    await store.createGuestUser({ userId: 'u_lvl4', deviceToken: 'tok_lvl4', displayName: 'Joueur4' });
    await store.createGuestUser({ userId: 'u_friend', deviceToken: 'tok_friend', displayName: 'MonAmi' });
    const friendUser = await store.getUserById('u_friend');
    assert.ok(friendUser);

    const restored = await store.restoreProfileSnapshot('u_lvl4', {
      displayName: 'JoueurQuatre',
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      xp: 1200, // Niveau 4 (>= 1125 XP) obtenu via robots / quêtes / bonus quotidiens
      coins: 340,
      shards: 95,
      dailyRewards: {
        lastGiftClaimUtcKey: '2026-12-15',
        giftStreakDays: 2,
        recentGiftHistory: [],
        activePlayDays: 2,
        playStreakDays: 2,
        lastPlayUtcKey: '2026-12-15',
      },
      purchasedCosmetics: ['skin:pop-comics'],
      skin: 'pop-comics',
      nameStyle: 'cyan-neon', // débloqué au niveau 4
      playerTitle: 'apprenti',
      packMeta: {
        dailyUtcKey: '2026-12-15',
        dailyWins: 1,
        dailyMilestonesClaimed: [1],
        dailyBotCoinWins: 1,
        dailyShopPacksBought: 0,
        weeklyUtcKey: '2026-W51',
        weeklyPrestigePacksBought: 0,
        questPackUtcKey: null,
        pityMythic: 3,
        pityLegendary: 8,
        pendingPacks: [{ id: 'pk-persist-1', kind: 'standard', source: 'daily_win_1', createdAt: 1700000000000 }],
      },
      friends: [`${friendUser.playerTag}|MonAmi`],
    });

    assert.ok(restored);
    assert.equal(restored.stats.xp, 1200);
    assert.equal(restored.stats.level, 4);
    assert.equal(restored.stats.coins, 340);
    assert.equal(restored.stats.shards, 95);
    assert.ok(restored.user.purchasedCosmetics?.includes('skin:pop-comics'));
    assert.equal(restored.user.skin, 'pop-comics');
    assert.equal(restored.user.nameStyle, 'cyan-neon');
    assert.equal(restored.user.playerTitle, 'apprenti');
    assert.equal(restored.stats.economy?.pendingPacks.length, 1);

    const friendsList = await store.listFriends('u_lvl4');
    assert.equal(friendsList.friends.length, 1);
    assert.equal(friendsList.friends[0]?.userId, 'u_friend');

    // Une seconde restauration ne doit pas rétrograder le niveau ni effacer les achats
    const secondRestore = await store.restoreProfileSnapshot('u_lvl4', {
      xp: 1200,
      purchasedCosmetics: ['skin:pop-comics'],
      skin: 'pop-comics',
      nameStyle: 'cyan-neon',
    });
    assert.ok(secondRestore);
    assert.equal(secondRestore.stats.level, 4);
    assert.equal(secondRestore.user.skin, 'pop-comics');
    assert.equal(secondRestore.user.nameStyle, 'cyan-neon');
  } finally {
    store.close();
  }
});

