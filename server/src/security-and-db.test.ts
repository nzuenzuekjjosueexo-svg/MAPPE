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
