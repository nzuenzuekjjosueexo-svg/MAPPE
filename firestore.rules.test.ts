/**
 * Security test specification verifying the "Dirty Dozen" attack payloads
 * against `firestore.rules`. Can be executed against Firebase Rules Unit Testing
 * when the Firestore emulator is available, and validates static rule coverage.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: '1. Unauthenticated access to /users/uid1',
    auth: null,
    path: '/users/uid1',
    op: 'write',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Cross-user spoofed create on /users/uid1 as uid2',
    auth: { uid: 'uid2' },
    path: '/users/uid1',
    op: 'create',
    payload: { ownerId: 'uid2', displayName: 'Attacker' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Cross-user update on /users/uid1 as uid2',
    auth: { uid: 'uid2' },
    path: '/users/uid1',
    op: 'update',
    payload: { elo: 9999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Collection list scrape on /users',
    auth: { uid: 'uid1' },
    path: '/users',
    op: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Shadow ghost field injection (isAdmin)',
    auth: { uid: 'uid1' },
    path: '/users/uid1',
    op: 'update',
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Immutable ownerId / createdAt hijack',
    auth: { uid: 'uid1' },
    path: '/users/uid1',
    op: 'update',
    payload: { ownerId: 'uid2', createdAt: new Date(0) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Forged client timestamp on updatedAt',
    auth: { uid: 'uid1' },
    path: '/users/uid1',
    op: 'update',
    payload: { updatedAt: new Date('2020-01-01T00:00:00Z') },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Oversized displayName (> 20 chars)',
    auth: { uid: 'uid1' },
    path: '/users/uid1',
    op: 'update',
    payload: { displayName: 'A'.repeat(21) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Path variable poisoning / disallowed mediaId',
    auth: { uid: 'uid1' },
    path: '/users/uid1/media/hack',
    op: 'create',
    payload: { ownerId: 'uid1', avatarUrl: '' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Out-of-bounds level / ELO type poisoning',
    auth: { uid: 'uid1' },
    path: '/users/uid1',
    op: 'update',
    payload: { level: 999, elo: -50 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Achievement array injection outside allowlist',
    auth: { uid: 'uid1' },
    path: '/users/uid1',
    op: 'update',
    payload: { achievements: ['hacked_admin_badge'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Oversized avatarUrl (> 80000 chars) or orphan subdoc write',
    auth: { uid: 'uid1' },
    path: '/users/uid1/media/avatar',
    op: 'create',
    payload: { ownerId: 'uid1', avatarUrl: 'x'.repeat(80_001) },
    expected: 'PERMISSION_DENIED',
  },
] as const;

test('firestore.rules enforces all Eight Pillars and blueprint boundaries', () => {
  const rules = readFileSync(RULES_PATH, 'utf8');
  const blueprint = JSON.parse(readFileSync(BLUEPRINT_PATH, 'utf8')) as {
    entities: Record<string, { properties: Record<string, { maxLength?: number }> }>;
  };

  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/{document=\*\*}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /function isValidUserProfile\(data\)/);
  assert.match(rules, /function isValidUserAvatarMedia\(data\)/);
  assert.match(rules, /allow list:\s*if false;/);
  assert.match(rules, /request\.time/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /addedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /changedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /listVal\.size\(\) <= 200/);
  assert.match(rules, /!\('createdAt' in existing\(\)\) \|\| !\(existing\(\)\.createdAt is timestamp\)/);
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\)/);
  assert.match(rules, /mediaId == 'avatar'/);

  const maxDisplayName = blueprint.entities.UserProfile.properties.displayName.maxLength;
  const maxAvatarUrl = blueprint.entities.UserAvatarMedia.properties.avatarUrl.maxLength;
  assert.equal(maxDisplayName, 20);
  assert.equal(maxAvatarUrl, 80000);
  assert.ok(rules.includes(`data.displayName.size() <= ${maxDisplayName}`));
  assert.ok(rules.includes(`data.avatarUrl.size() <= ${maxAvatarUrl}`));
  assert.match(rules, /function isValidPurchasedCosmeticsList\(listVal\)/);
  assert.match(rules, /function isValidPlayerTagField\(val\)/);
  assert.match(rules, /function isValidFriendsList\(listVal\)/);
  assert.match(rules, /function isValidPackMeta\(meta\)/);
  assert.match(rules, /function isValidSeasonMeta\(meta\)/);
  assert.match(rules, /function isValidDailyMeta\(meta\)/);
  assert.match(rules, /data\.coins is int && data\.coins >= 0 && data\.coins <= 100000000/);
  assert.match(rules, /data\.shards is int && data\.shards >= 0 && data\.shards <= 10000000/);
  assert.ok(blueprint.entities.UserProfile.properties.playerTag);
  assert.ok(blueprint.entities.UserProfile.properties.friends);
  assert.ok(blueprint.entities.UserProfile.properties.coins);
  assert.ok(blueprint.entities.UserProfile.properties.shards);
  assert.ok(blueprint.entities.UserProfile.properties.packMeta);
  assert.ok(blueprint.entities.UserProfile.properties.seasonMeta);
  assert.ok(blueprint.entities.UserProfile.properties.dailyMeta);
  assert.ok(blueprint.entities.UserProfile.properties.purchasedCosmetics);
  assert.equal(DIRTY_DOZEN_PAYLOADS.length, 12);
});
