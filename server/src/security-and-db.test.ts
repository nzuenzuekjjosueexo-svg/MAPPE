import test from 'node:test';
import assert from 'node:assert/strict';
import { initStore } from './db/index.js';
import { buildPgPoolConfig } from './db/postgresStore.js';
import {
  authenticate,
  claimAccount,
  deleteAccount,
  getAccountStatus,
  loginAccount,
  loginOrLinkWithFirebase,
  restoreFirebaseProfile,
  setDisplayName,
} from './identity.js';
import {
  HONEYPOT_PATHS,
  IpBlocklist,
  isAllowedOrigin,
  SlidingRateLimiter,
} from './security/guard.js';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  isValidSessionToken,
  parseSessionCookie,
} from './security/sessionCookie.js';
import { validateAvatarUrl } from './utils/avatar.js';
import { findUncataloguedIds } from './game/xp.js';
import { sanitizeDisplayText } from './utils/sanitize.js';
import {
  createTournament,
  joinTournament,
  listTournaments,
  MAX_TOURNAMENTS_LIST,
  removeUserFromOpenTournaments,
  resetTournamentsForTest,
} from './tournament/tournamentManager.js';

test('sanitizeDisplayText nettoie balises, caractères de contrôle et espaces multiples', () => {
  assert.equal(sanitizeDisplayText('  <script>Alice</script>\x00\x07  '), 'scriptAlice/script');
  assert.equal(sanitizeDisplayText('Bob\u202E   Test\n\t '), 'Bob Test');
  assert.equal(sanitizeDisplayText(12345), '');
});

test('SlidingRateLimiter limite au-delà du seuil puis réinitialise après expiration', () => {
  const limiter = new SlidingRateLimiter(100);
  const t0 = 1_000_000;
  assert.equal(limiter.check('ip:1.2.3.4:login', 2, 10_000, t0).allowed, true);
  assert.equal(limiter.check('ip:1.2.3.4:login', 2, 10_000, t0 + 100).allowed, true);
  const blocked = limiter.check('ip:1.2.3.4:login', 2, 10_000, t0 + 200);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0);
  assert.equal(limiter.check('ip:1.2.3.4:login', 2, 10_000, t0 + 10_001).allowed, true);
});

test('IpBlocklist bloque temporairement une IP ayant déclenché un piège', () => {
  const blocklist = new IpBlocklist();
  const t0 = 5_000_000;
  assert.equal(HONEYPOT_PATHS.has('/_trap/catalog'), true);
  assert.equal(blocklist.isBlocked('203.0.113.9', t0), false);
  blocklist.block('203.0.113.9', 30_000, t0);
  assert.equal(blocklist.isBlocked('203.0.113.9', t0 + 5_000), true);
  assert.equal(blocklist.isBlocked('203.0.113.9', t0 + 30_001), false);
});

test('isAllowedOrigin refuse les sous-domaines PaaS tiers arbitraires', () => {
  assert.equal(isAllowedOrigin('https://evil.onrender.com', 'la-mappe.onrender.com', {}), false);
  assert.equal(isAllowedOrigin('https://evil.run.app', 'la-mappe.onrender.com', {}), false);
  assert.equal(
    isAllowedOrigin('https://la-mappe.onrender.com', 'la-mappe.onrender.com', {}),
    true,
  );
  assert.equal(
    isAllowedOrigin('https://la-mappe.onrender.com', undefined, {
      RENDER_EXTERNAL_URL: 'https://la-mappe.onrender.com',
    }),
    true,
  );
  assert.equal(
    isAllowedOrigin('https://mon-domaine.fr', undefined, {
      CORS_ORIGIN: 'https://mon-domaine.fr,https://autre.fr',
    }),
    true,
  );
  assert.equal(
    isAllowedOrigin('http://localhost:3000', undefined, {
      CORS_ORIGIN: 'https://mon-domaine.fr',
    }),
    false,
  );
  assert.equal(isAllowedOrigin('http://192.168.1.42:3000', undefined, {}), true);
});

test('buildPgPoolConfig active SSL pour Postgres distant et le désactive en local', () => {
  const remoteCfg = buildPgPoolConfig('postgresql://user:pass@db.supabase.co:5432/postgres');
  assert.deepEqual(remoteCfg.ssl, { rejectUnauthorized: false });

  const localCfg = buildPgPoolConfig('postgresql://user:pass@localhost:5432/lamappe');
  assert.equal(localCfg.ssl, false);

  const disabledQueryCfg = buildPgPoolConfig(
    'postgresql://user:pass@db.internal:5432/lamappe?sslmode=disable',
  );
  assert.equal(disabledQueryCfg.ssl, false);

  const neonRequireCfg = buildPgPoolConfig(
    'postgresql://user:pass@ep-cool-123.eu-west-2.aws.neon.tech/neondb?sslmode=require',
  );
  assert.deepEqual(neonRequireCfg.ssl, { rejectUnauthorized: false });
  assert.equal(
    neonRequireCfg.connectionString,
    'postgresql://user:pass@ep-cool-123.eu-west-2.aws.neon.tech/neondb',
  );
});

test('Identity & SqliteStore : création, revendication, connexion et suppression complète', async () => {
  const store = initStore({ filename: ':memory:' });
  try {
    const auth = await authenticate(undefined);
    assert.equal(auth.isNew, true);

    await setDisplayName(auth.user.userId, '<b>Testeur</b>');
    const status = await getAccountStatus(auth.user.userId);
    assert.equal(status?.displayName, 'bTesteur/b');

    const claimed = await claimAccount(auth.user.userId, 'testeur_pg', 'MotDePasseFort123');
    assert.equal(claimed.ok, true);

    const badLogin = await loginAccount('testeur_pg', 'MauvaisMotDePasse');
    assert.equal(badLogin.ok, false);

    const goodLogin = await loginAccount('testeur_pg', 'MotDePasseFort123');
    assert.equal(goodLogin.ok, true);
    assert.equal(goodLogin.userId, auth.user.userId);

    const deleted = await deleteAccount(auth.user.userId);
    assert.equal(deleted, true);
    assert.equal(await store.getUserById(auth.user.userId), null);
    assert.equal(await store.getUserByUsername('testeur_pg'), null);
  } finally {
    await store.close();
  }
});

test('Tournois : assainissement, plafond de liste et nettoyage à la suppression de compte', async () => {
  const store = initStore({ filename: ':memory:' });
  resetTournamentsForTest();
  try {
    const host = await authenticate(undefined);
    for (let i = 0; i < MAX_TOURNAMENTS_LIST + 5; i++) {
      const res = await createTournament({
        name: `<Tournoi ${i}>`,
        format: 'single_elim',
        maxPlayers: 4,
        playersPerMatch: 2,
        createdBy: host.user.userId,
      });
      assert.equal(res.ok, true);
      assert.equal(res.tournament?.tournament.name.includes('<'), false);
    }

    const listed = listTournaments(host.user.userId);
    assert.equal(listed.length, MAX_TOURNAMENTS_LIST);

    const guest = await authenticate(undefined);
    const joined = await joinTournament(listed[0].id, guest.user.userId, 'Invite');
    assert.equal(joined.ok, true);

    await removeUserFromOpenTournaments(guest.user.userId);
    assert.equal(listTournaments(host.user.userId).length, MAX_TOURNAMENTS_LIST);

    await removeUserFromOpenTournaments(host.user.userId);
    assert.equal(listTournaments(host.user.userId).length, 0);
  } finally {
    resetTournamentsForTest();
    await store.close();
  }
});

test('Identity Firebase : liaison invité, restauration et séparation entre deux comptes', async () => {
  const store = initStore({ filename: ':memory:' });
  try {
    const guest = await authenticate(undefined);
    await setDisplayName(guest.user.userId, 'Aventurier');
    await store.incrementStats(guest.user.userId, { gamesPlayed: 5, wins: 3 });

    const linked = await loginOrLinkWithFirebase(guest.user.userId, {
      uid: 'firebase-uid-alpha',
      email: 'Joueur@Exemple.com',
      emailVerified: true,
      name: 'Alice Google',
    });
    assert.equal(linked.ok, true);
    assert.equal(linked.userId, guest.user.userId);
    assert.equal(linked.account?.claimed, true);
    assert.equal(linked.account?.hasFirebase, true);
    assert.equal(linked.account?.email, 'joueur@exemple.com');

    const statsAfterLink = await store.getStats(guest.user.userId);
    assert.equal(statsAfterLink.gamesPlayed, 5);
    assert.equal(statsAfterLink.wins, 3);

    const byUid = await store.getUserByFirebaseUid('firebase-uid-alpha');
    assert.equal(byUid?.userId, guest.user.userId);
    const byEmail = await store.getUserByEmail('JOUEUR@EXEMPLE.COM');
    assert.equal(byEmail?.userId, guest.user.userId);

    const otherGuest = await authenticate(undefined);
    const restored = await loginOrLinkWithFirebase(otherGuest.user.userId, {
      uid: 'firebase-uid-alpha',
      email: 'joueur@exemple.com',
      emailVerified: true,
      name: 'Alice Google',
    });
    assert.equal(restored.ok, true);
    assert.equal(restored.userId, guest.user.userId);

    const secondAccount = await loginOrLinkWithFirebase(guest.user.userId, {
      uid: 'firebase-uid-beta',
      email: 'autre@exemple.com',
      emailVerified: true,
      name: 'Bob Email',
    });
    assert.equal(secondAccount.ok, true);
    assert.notEqual(secondAccount.userId, guest.user.userId);
    assert.equal(secondAccount.displayName, 'Bob Email');
    assert.equal(secondAccount.account?.email, 'autre@exemple.com');

    const firstStillIntact = await store.getUserByFirebaseUid('firebase-uid-alpha');
    assert.equal(firstStillIntact?.userId, guest.user.userId);
  } finally {
    await store.close();
  }
});

test('Session cookie : validation, parsing, attributs HttpOnly et restauration via authenticate', async () => {
  assert.equal(isValidSessionToken('short'), false);
  assert.equal(isValidSessionToken('valid_session_token_123456'), true);
  assert.equal(isValidSessionToken('bad token with spaces!'), false);

  assert.equal(
    parseSessionCookie('foo=bar; lamappe_session=valid_session_token_123456; other=1'),
    'valid_session_token_123456',
  );
  assert.equal(parseSessionCookie('lamappe_session=invalid!'), undefined);
  assert.equal(parseSessionCookie(undefined), undefined);

  const localCookie = buildSessionCookieHeader('valid_session_token_123456', {
    secure: false,
    crossSite: false,
  });
  assert.ok(localCookie.includes('HttpOnly'));
  assert.ok(localCookie.includes('SameSite=Lax'));
  assert.equal(localCookie.includes('Secure'), false);

  const crossSiteCookie = buildSessionCookieHeader('valid_session_token_123456', {
    secure: true,
    crossSite: true,
  });
  assert.ok(crossSiteCookie.includes('SameSite=None'));
  assert.ok(crossSiteCookie.includes('Secure'));

  const cleared = buildClearSessionCookieHeader({ secure: true, crossSite: false });
  assert.ok(cleared.includes('Max-Age=0'));
  assert.ok(cleared.includes('HttpOnly'));

  const store = initStore({ filename: ':memory:' });
  try {
    const claimedUser = await authenticate(undefined);
    await claimAccount(claimedUser.user.userId, 'cookie_hero', 'MotDePasseFort123');
    const guestUser = await authenticate(undefined);

    const restoredFromFallback = await authenticate(
      guestUser.user.deviceToken,
      claimedUser.user.deviceToken,
    );
    assert.equal(restoredFromFallback.user.userId, claimedUser.user.userId);

    const restoredMissingToken = await authenticate(undefined, claimedUser.user.deviceToken);
    assert.equal(restoredMissingToken.user.userId, claimedUser.user.userId);
  } finally {
    await store.close();
  }
});

test('Avatar validation : magic bytes PNG/JPEG/WebP, Google URL, rejet SVG/XSS et taille max', () => {
  const validPng = `data:image/png;base64,${Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]).toString('base64')}`;
  const validJpeg = `data:image/jpeg;base64,${Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ]).toString('base64')}`;
  const validWebp = `data:image/webp;base64,${Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1').toString('base64')}`;

  assert.deepEqual(validateAvatarUrl(null), { ok: true, value: null });
  assert.deepEqual(validateAvatarUrl(''), { ok: true, value: null });
  assert.deepEqual(validateAvatarUrl(validPng), { ok: true, value: validPng });
  assert.deepEqual(validateAvatarUrl(validJpeg), { ok: true, value: validJpeg });
  assert.deepEqual(validateAvatarUrl(validWebp), { ok: true, value: validWebp });

  const googleUrl = 'https://lh3.googleusercontent.com/a/ACg8ocSamplePhoto=s96-c';
  assert.deepEqual(validateAvatarUrl(googleUrl), { ok: true, value: googleUrl });

  const svgPayload = `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"/>').toString('base64')}`;
  assert.equal(validateAvatarUrl(svgPayload).ok, false);

  const spoofedPng = `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`;
  assert.equal(validateAvatarUrl(spoofedPng).ok, false);

  assert.equal(validateAvatarUrl('https://evil.example.com/avatar.png').ok, false);
  assert.equal(validateAvatarUrl(`data:image/png;base64,${'A'.repeat(85_000)}`).ok, false);
});

test('Cosmétiques identité & avatar : persistance SQLite, classement et intégrité du catalogue', async () => {
  assert.deepEqual(findUncataloguedIds(), []);

  const store = initStore({ filename: ':memory:' });
  try {
    const { user } = await authenticate(undefined);
    await setDisplayName(user.userId, 'Brawler');
    const validPng = `data:image/png;base64,${Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]).toString('base64')}`;

    await store.setAvatarUrl(user.userId, validPng);
    await store.setNameStyle(user.userId, 'chromatique');
    await store.setPlayerTitle(user.userId, 'roi-du-3');
    await store.setAvatarFrame(user.userId, 'or-royal');
    await store.setBattleBanner(user.userId, 'braise');
    await store.setBattleStat(user.userId, 'triple7');
    await store.setTrickFx(user.userId, 'pluie-or');

    const stored = await store.getUserById(user.userId);
    assert.equal(stored?.avatarUrl, validPng);
    assert.equal(stored?.nameStyle, 'chromatique');
    assert.equal(stored?.playerTitle, 'roi-du-3');
    assert.equal(stored?.avatarFrame, 'or-royal');
    assert.equal(stored?.battleBanner, 'braise');
    assert.equal(stored?.battleStat, 'triple7');
    assert.equal(stored?.trickFx, 'pluie-or');

    const status = await getAccountStatus(user.userId);
    assert.equal(status?.avatarUrl, validPng);
    assert.equal(status?.nameStyle, 'chromatique');
    assert.equal(status?.playerTitle, 'roi-du-3');
    assert.equal(status?.avatarFrame, 'or-royal');
    assert.equal(status?.battleBanner, 'braise');
    assert.equal(status?.battleStat, 'triple7');
    assert.equal(status?.trickFx, 'pluie-or');
    assert.deepEqual(status?.achievements, []);

    const { user: rival } = await authenticate(undefined);
    const koraAward = await store.recordGameResult({
      roomCode: 'FX01',
      startedAt: Date.now() - 1000,
      endedAt: Date.now(),
      winReason: 'last_trick',
      winnerUserId: user.userId,
      specialMove: {
        kind: 'kora',
        label: 'KORA',
        penalties: 1,
        authorBonus: 5,
        targetPenalty: -5,
        hint: '',
        authorUserId: user.userId,
        targetUserIds: [rival.userId],
        turns: [5],
      },
      participants: [
        { userId: user.userId, placement: 1, eliminated: false },
        { userId: rival.userId, placement: null, eliminated: false },
      ],
    });
    assert.ok(
      koraAward.xp
        .find((a) => a.userId === user.userId)
        ?.unlocked.some((u) => u.kind === 'player_title' && u.id === 'dompteur-kora'),
      'kora win unlocks dompteur-kora title',
    );
    const afterKora = await store.getUserById(user.userId);
    assert.ok(afterKora?.achievements?.includes('special_move'));

    const triple7Award = await store.recordGameResult({
      roomCode: 'FX02',
      startedAt: Date.now() - 1000,
      endedAt: Date.now(),
      winReason: 'triple_7',
      winnerUserId: user.userId,
      specialMove: null,
      participants: [
        { userId: user.userId, placement: 1, eliminated: false },
        { userId: rival.userId, placement: null, eliminated: false },
      ],
    });
    assert.ok(
      triple7Award.xp
        .find((a) => a.userId === user.userId)
        ?.unlocked.some((u) => u.kind === 'player_title' && u.id === 'vainqueur-777'),
      'triple_7 win unlocks vainqueur-777 title',
    );
    const statusAfter = await getAccountStatus(user.userId);
    assert.ok(statusAfter?.achievements.includes('special_move'));
    assert.ok(statusAfter?.achievements.includes('triple_7_win'));

    const lb = await store.getLeaderboard(10);
    const row = lb.find((r) => r.userId === user.userId);
    assert.equal(row?.avatarUrl, validPng);
    assert.equal(row?.nameStyle, 'chromatique');
    assert.equal(row?.playerTitle, 'roi-du-3');
    assert.equal(row?.avatarFrame, 'or-royal');

    await store.setAvatarUrl(user.userId, null);
    const cleared = await store.getUserById(user.userId);
    assert.equal(cleared?.avatarUrl, null);
  } finally {
    await store.close();
  }
});

test('Cloud sync hydration : restoreFirebaseProfile restaure stats, ELO, trophées, pseudo, cosmétiques et rejette les valeurs non débloquées', async () => {
  const store = initStore({ filename: ':memory:' });
  try {
    const freshGuest = await authenticate(undefined);
    const linked = await loginOrLinkWithFirebase(freshGuest.user.userId, {
      uid: 'firebase-cloud-uid-1',
      email: 'joueur.cloud@exemple.com',
      emailVerified: true,
      name: 'joueur.cloud',
    });
    assert.equal(linked.ok, true);
    const userId = linked.userId!;

    const validPng = `data:image/png;base64,${Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]).toString('base64')}`;

    const mismatch = await restoreFirebaseProfile(
      userId,
      { uid: 'wrong-uid', email: null, name: null, emailVerified: true },
      { displayName: 'Pirate', wins: 999 },
    );
    assert.equal(mismatch, null);

    const restored = await restoreFirebaseProfile(
      userId,
      {
        uid: 'firebase-cloud-uid-1',
        email: 'joueur.cloud@exemple.com',
        name: null,
        emailVerified: true,
      },
      {
        displayName: 'MonVraiPseudo',
        gamesPlayed: 50,
        wins: 30,
        losses: 20,
        triple7Wins: 1,
        dumpAllWins: 0,
        elo: 1142,
        xp: 100000,
        trophies: 120,
        nameStyle: 'or-royal',
        playerTitle: 'vainqueur-777',
        avatarFrame: 'or-royal',
        battleBanner: 'braise',
        battleStat: 'wins',
        trickFx: 'pluie-or',
        skin: 'minimaliste',
        cardBack: 'or-royal',
        preferredTableTheme: 'sable-royal',
        achievements: ['triple_7_win'],
        avatarUrl: validPng,
      },
    );

    assert.ok(restored);
    assert.equal(restored.user.displayName, 'MonVraiPseudo');
    assert.equal(restored.stats.gamesPlayed, 50);
    assert.equal(restored.stats.wins, 30);
    assert.equal(restored.stats.losses, 20);
    assert.equal(restored.stats.triple7Wins, 1);
    assert.equal(restored.stats.elo, 1142);
    assert.equal(restored.stats.xp, 100000);
    assert.equal(restored.stats.trophies, 120);
    assert.ok(restored.stats.level > 1);
    assert.ok(restored.user.achievements?.includes('triple_7_win'));
    assert.equal(restored.user.playerTitle, 'vainqueur-777');
    assert.equal(restored.user.avatarUrl, validPng);
    assert.equal(restored.user.skin, 'minimaliste');
    assert.equal(restored.user.cardBack, 'or-royal');
    assert.equal(restored.user.preferredTableTheme, 'sable-royal');

    // Vérifie qu'une tentative avec cosmétique ou skin payant non débloqué est rejetée sans auto-octroi
    const guest2 = await authenticate(undefined);
    const linked2 = await loginOrLinkWithFirebase(guest2.user.userId, {
      uid: 'firebase-cloud-uid-2',
      email: 'novice@exemple.com',
      name: null,
      emailVerified: true,
    });
    const clamped = await restoreFirebaseProfile(
      linked2.userId!,
      { uid: 'firebase-cloud-uid-2', email: null, name: null, emailVerified: true },
      {
        displayName: 'Novice',
        gamesPlayed: 0,
        xp: 0,
        playerTitle: 'legende', // niveau élevé requis
        nameStyle: 'chromatique',
        skin: 'magma', // skin payant non acheté : ne doit jamais être auto-octroyé
        purchasedCosmetics: [],
      },
    );
    assert.ok(clamped);
    assert.equal(clamped.user.displayName, 'Novice');
    assert.equal(clamped.user.playerTitle, 'aucun');
    assert.equal(clamped.user.skin, 'aucun');
    assert.equal(clamped.user.purchasedCosmetics?.includes('skin:magma'), false);
  } finally {
    await store.close();
  }
});

test('Persistance promo graffiti (éclats), niveau 3 XP et promotion cloud_friend_links via listFriends', async () => {
  const store = initStore({ filename: ':memory:' });
  try {
    // 1. Profil A (téléphone) atteint le niveau 3 (XP >= 240) et restaure un ami (#TAG_PC) avant même que B soit lié
    const phoneGuest = await authenticate(undefined);
    const phoneLinked = await loginOrLinkWithFirebase(phoneGuest.user.userId, {
      uid: 'uid-syntaxblade-phone',
      email: 'phone@exemple.com',
      emailVerified: true,
      name: 'SyntaxBlade',
    });
    const phoneId = phoneLinked.userId!;

    const pcGuest = await authenticate(undefined);
    const pcLinked = await loginOrLinkWithFirebase(pcGuest.user.userId, {
      uid: 'uid-pc-ordi',
      email: 'pc@exemple.com',
      emailVerified: true,
      name: 'OrdiProfil',
    });
    const pcId = pcLinked.userId!;
    const pcStatus = await store.getUserById(pcId);
    assert.ok(pcStatus?.playerTag);

    // 2. Achat du skin graffiti via éclats
    await store.restoreProfileSnapshot(pcId, { shards: 50 });
    const graffitiBuy = await store.purchaseCosmetic(pcId, 'skin', 'graffiti', 'shards');
    assert.equal(graffitiBuy.ok, true);
    assert.ok(graffitiBuy.purchasedCosmetics.includes('skin:graffiti'));
    await store.setSkin(pcId, 'graffiti');

    // 3. Restauration sur un serveur où A a été lié et possède B en ami cloud par son tag
    await restoreFirebaseProfile(
      phoneId,
      { uid: 'uid-syntaxblade-phone', email: 'phone@exemple.com', name: 'SyntaxBlade', emailVerified: true },
      {
        displayName: 'SyntaxBlade',
        gamesPlayed: 6,
        wins: 3,
        xp: 620,
        friends: [`${pcStatus.playerTag}|OrdiProfil`],
      },
    );

    const restoredPhone = await store.getStats(phoneId);
    assert.equal(restoredPhone.level, 3);
    assert.equal(restoredPhone.xp, 620);

    // Vérifie qu'un serveur vierge gardant un cloud_friend_link le promeut dès que listFriends est appelé côté ami
    const orphanGuest = await authenticate(undefined);
    const orphanLinked = await loginOrLinkWithFirebase(orphanGuest.user.userId, {
      uid: 'uid-orphan-friend',
      email: 'orphan@exemple.com',
      emailVerified: true,
      name: 'Orphan',
    });
    const orphanId = orphanLinked.userId!;
    await restoreFirebaseProfile(
      orphanId,
      { uid: 'uid-orphan-friend', email: null, name: 'Orphan', emailVerified: true },
      {
        displayName: 'Orphan',
        friends: ['#FUTUR7|FutureFriend'],
      },
    );
    const beforeFriendExists = await store.listFriends(orphanId);
    assert.equal(beforeFriendExists.friends[0]?.pendingCloud, true);

    const futureGuest = await authenticate(undefined);
    await restoreFirebaseProfile(
      futureGuest.user.userId,
      { uid: 'uid-syntaxblade-phone', email: null, name: null, emailVerified: true },
      { displayName: 'Ignore' },
    );
    // Crée directement l'utilisateur cible portant #FUTUR7 et vérifie que listFriends promeut cloud_friend_links -> accepted
    const futureUser = await store.restoreProfileSnapshot(futureGuest.user.userId, {
      playerTag: '#FUTUR7',
      displayName: 'FutureFriend',
    });
    assert.equal(futureUser?.user.playerTag, '#FUTUR7');
    const afterFriendExists = await store.listFriends(orphanId);
    assert.equal(afterFriendExists.friends.length, 1);
    assert.equal(afterFriendExists.friends[0]?.pendingCloud, undefined);
    assert.equal(afterFriendExists.friends[0]?.playerTag, '#FUTUR7');

    // Vérifie aussi que le skin graffiti acheté côté PC survit à restoreFirebaseProfile
    const pcCheck = await store.getUserById(pcId);
    assert.equal(pcCheck?.skin, 'graffiti');
    assert.ok(pcCheck?.purchasedCosmetics?.includes('skin:graffiti'));
  } finally {
    await store.close();
  }
});
