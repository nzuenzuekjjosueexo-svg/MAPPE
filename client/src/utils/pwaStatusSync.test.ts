import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatusFaviconDataUri, derivePwaStatus } from './pwaStatusSync';

test('derivePwaStatus distingue invité, compte connecté, tour actif, tournoi, reconnexion et tutoriel', () => {
  const guestIdle = derivePwaStatus({
    appView: 'home',
    isClaimed: false,
    rankTier: 'bois',
    gamePhase: null,
    isMyTurn: false,
    reconnecting: false,
    hasPendingTournamentMatch: false,
    tutorialOpen: false,
  });
  assert.equal(guestIdle.statusKey, 'guest-home-bois');
  assert.equal(guestIdle.badgeDotColor, null);
  assert.equal(guestIdle.appBadgeCount, 0);

  const authProfile = derivePwaStatus({
    appView: 'profile',
    isClaimed: true,
    rankTier: 'or',
    gamePhase: null,
    isMyTurn: false,
    reconnecting: false,
    hasPendingTournamentMatch: false,
    tutorialOpen: false,
  });
  assert.equal(authProfile.statusKey, 'auth-profile-or');
  assert.equal(authProfile.rimColor, '#FACC15');
  assert.equal(authProfile.badgeDotColor, '#34D399');
  assert.equal(authProfile.appBadgeCount, 0);

  const activeTurn = derivePwaStatus({
    appView: 'game',
    isClaimed: true,
    rankTier: 'prestige',
    gamePhase: 'playing',
    isMyTurn: true,
    reconnecting: false,
    hasPendingTournamentMatch: false,
    tutorialOpen: false,
  });
  assert.equal(activeTurn.statusKey, 'turn-prestige');
  assert.equal(activeTurn.appBadgeCount, 1);
  assert.equal(activeTurn.badgeDotColor, '#00D4FF');

  const pendingMatch = derivePwaStatus({
    appView: 'tournaments',
    isClaimed: true,
    rankTier: 'argent',
    gamePhase: null,
    isMyTurn: false,
    reconnecting: false,
    hasPendingTournamentMatch: true,
    tutorialOpen: false,
  });
  assert.equal(pendingMatch.statusKey, 'tmatch-argent');
  assert.equal(pendingMatch.appBadgeCount, 1);

  const reconnecting = derivePwaStatus({
    appView: 'game',
    isClaimed: true,
    rankTier: 'argent',
    gamePhase: 'playing',
    isMyTurn: true,
    reconnecting: true,
    hasPendingTournamentMatch: true,
    tutorialOpen: true,
  });
  assert.equal(reconnecting.statusKey, 'reconnecting');
  assert.equal(reconnecting.badgeDotColor, '#FB7185');

  const tutorial = derivePwaStatus({
    appView: 'home',
    isClaimed: false,
    rankTier: null,
    gamePhase: null,
    isMyTurn: false,
    reconnecting: false,
    hasPendingTournamentMatch: false,
    tutorialOpen: true,
  });
  assert.equal(tutorial.statusKey, 'tutorial');
  assert.equal(tutorial.rimColor, '#D4AF37');
});

test('buildStatusFaviconDataUri génère un data URI SVG valide avec bordure de rang et pastille éventuelle', () => {
  const withoutDot = buildStatusFaviconDataUri({
    statusKey: 'guest-home-wood',
    rimColor: '#D4AF37',
    badgeDotColor: null,
    appBadgeCount: 0,
  });
  assert.ok(withoutDot.startsWith('data:image/svg+xml,'));
  const decodedNoDot = decodeURIComponent(withoutDot.slice('data:image/svg+xml,'.length));
  assert.ok(decodedNoDot.includes('<svg'));
  assert.ok(decodedNoDot.includes('#D4AF37'));
  assert.equal(decodedNoDot.includes('cx="52"'), false);

  const withDot = buildStatusFaviconDataUri({
    statusKey: 'turn-prestige',
    rimColor: '#38BDF8',
    badgeDotColor: '#00D4FF',
    appBadgeCount: 1,
  });
  const decodedWithDot = decodeURIComponent(withDot.slice('data:image/svg+xml,'.length));
  assert.ok(decodedWithDot.includes('#38BDF8'));
  assert.ok(decodedWithDot.includes('fill="#00D4FF"'));
});
