import assert from 'node:assert/strict';
import test from 'node:test';
import { initStore } from './db/index.js';
import { setDisplayName, isUserBanned, formatBanMessage } from './identity.js';
import { containsProfanity, isReservedDisplayName, validateCleanDisplayText } from './utils/profanity.js';
import { isAllowedOrigin } from './security/guard.js';
import {
  addPlayerToRoom,
  createEmptyRoom,
  findBestJoinablePublicRoom,
} from './game/room.js';
import type { RoomState } from './types/game.js';

test('Moderation: profanity filter, leetspeak, and reserved names', () => {
  assert.equal(containsProfanity('Connard42'), true);
  assert.equal(containsProfanity('c0nn@rd'), true);
  assert.equal(containsProfanity('f.u.c.k'), true);
  assert.equal(containsProfanity('KoraKing99'), false);

  assert.equal(isReservedDisplayName('Admin'), true);
  assert.equal(isReservedDisplayName('La Mappe'), true);
  assert.equal(isReservedDisplayName('Modo_1'), true);
  assert.equal(isReservedDisplayName('Simon'), false);

  const bad = validateCleanDisplayText('Salope99');
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.equal(bad.code, 'NAME_PROFANITY');

  const reserved = validateCleanDisplayText('Administrateur');
  assert.equal(reserved.ok, false);
  if (!reserved.ok) assert.equal(reserved.code, 'NAME_RESERVED');

  const ok = validateCleanDisplayText('  <b>RoiDu7</b>  ');
  assert.equal(ok.ok, true);
});

test('Moderation & RGPD: 5 distinct reports auto-suspend 24h & export excludes secrets', async () => {
  const store = initStore({ filename: ':memory:' });
  try {
    const target = await store.createGuestUser({
      userId: 'target-user-1',
      deviceToken: 'secret-device-token-xyz',
      displayName: 'TargetPlayer',
    });
    await store.setCredentials(target.userId, 'targetuser', '$2a$10$hashedsecretvalue');

    for (let i = 1; i <= 4; i += 1) {
      const rep = await store.createReport({
        reporterId: `rep-${i}`,
        targetId: target.userId,
        reason: 'Anti-jeu',
      });
      assert.equal(rep.ok, true);
      assert.equal(rep.autoSuspended, false);
    }

    const fifth = await store.createReport({
      reporterId: 'rep-5',
      targetId: target.userId,
      reason: 'Anti-jeu',
    });
    assert.equal(fifth.ok, true);
    assert.equal(fifth.autoSuspended, true);

    const bannedUser = await store.getUserById(target.userId);
    assert.ok(bannedUser);
    assert.equal(isUserBanned(bannedUser), true);
    assert.match(formatBanMessage(bannedUser), /suspendu/i);

    // Unset display name rejection does not overwrite clean display name
    const rejectedRename = await setDisplayName(target.userId, 'Putain');
    assert.equal(rejectedRename.ok, false);
    const stillClean = await store.getUserById(target.userId);
    assert.equal(stillClean?.displayName, 'TargetPlayer');

    // Export omits passwordHash and deviceToken
    const exported = await store.exportUserData(target.userId);
    assert.ok(exported);
    assert.equal(exported.profile.userId, target.userId);
    assert.equal(exported.profile.username, 'targetuser');
    const serialized = JSON.stringify(exported);
    assert.equal(serialized.includes('secret-device-token-xyz'), false);
    assert.equal(serialized.includes('hashedsecretvalue'), false);

    // Health DB ping works
    assert.equal(await store.ping(), true);
  } finally {
    await store.close();
  }
});

test('Matchmaking: prefers same trophy bracket (±250) and falls back after 10s wait', () => {
  const now = 1_000_000;
  const registry: Record<string, RoomState> = {};

  const highRoom = createEmptyRoom('HIGH', 'public');
  highRoom.createdAt = now - 2_000;
  highRoom.hostTrophies = 1800;
  addPlayerToRoom(highRoom, 'u-high', 'High', 's1');
  registry.HIGH = highRoom;

  const lowRoom = createEmptyRoom('LOWR', 'public');
  lowRoom.createdAt = now - 2_000;
  lowRoom.hostTrophies = 400;
  addPlayerToRoom(lowRoom, 'u-low', 'Low', 's2');
  registry.LOWR = lowRoom;

  // Player with 450 trophies should pick LOWR even though HIGH sorts earlier alphabetically
  const match = findBestJoinablePublicRoom(registry, 450, now);
  assert.equal(match?.code, 'LOWR');

  // If HIGH has waited >= 10s and is fuller, it becomes eligible for progressive fallback
  addPlayerToRoom(highRoom, 'u-high-2', 'High2', 's3');
  highRoom.createdAt = now - 15_000;
  const fallbackMatch = findBestJoinablePublicRoom(registry, 450, now);
  assert.equal(fallbackMatch?.code, 'HIGH');
});

test('CORS: allows Capacitor Android/iOS origins even with strict CORS_ORIGIN', () => {
  const env = { CORS_ORIGIN: 'https://lamappe.example.com' };
  assert.equal(isAllowedOrigin('capacitor://localhost', undefined, env), true);
  assert.equal(isAllowedOrigin('ionic://localhost', undefined, env), true);
  assert.equal(isAllowedOrigin('https://localhost', undefined, env), true);
  assert.equal(isAllowedOrigin('https://lamappe.example.com', undefined, env), true);
  assert.equal(isAllowedOrigin('https://evil.example.org', undefined, env), false);
});
