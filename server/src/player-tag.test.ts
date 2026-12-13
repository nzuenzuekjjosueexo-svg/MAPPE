import assert from 'node:assert/strict';
import test from 'node:test';
import { initStore } from './db/index.js';
import {
  generatePlayerTag,
  normalizePlayerTag,
  parsePlayerLookupInput,
} from './utils/playerTag.js';

test('PlayerTag utils: generation, normalization, and lookup parsing', () => {
  for (let i = 0; i < 30; i += 1) {
    const tag = generatePlayerTag();
    assert.match(tag, /^#[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    assert.equal(normalizePlayerTag(tag), tag);
  }

  assert.equal(normalizePlayerTag(' k7m4p9 '), '#K7M4P9');
  assert.equal(normalizePlayerTag('# k7m4p9'), '#K7M4P9');
  assert.equal(normalizePlayerTag('01OIAB'), null); // ambiguous 0/1/O/I disallowed
  assert.equal(normalizePlayerTag('SHORT'), null);

  assert.deepEqual(parsePlayerLookupInput('Simon#k7m4p9'), {
    tag: '#K7M4P9',
    namePart: 'Simon',
    hasHash: true,
  });
  assert.deepEqual(parsePlayerLookupInput('#K7M4P9'), {
    tag: '#K7M4P9',
    namePart: '',
    hasHash: true,
  });
  assert.deepEqual(parsePlayerLookupInput('Arthur'), {
    tag: '#ARTHUR',
    namePart: 'Arthur',
    hasHash: false,
  });
  assert.deepEqual(parsePlayerLookupInput('Simon'), {
    tag: null,
    namePart: 'Simon',
    hasHash: false,
  });
});

test('PlayerTag DB: unique tags for homonyms, collision rejection, exact #TAG friend add, and export', async () => {
  const store = initStore({ filename: ':memory:' });
  try {
    const simon1 = await store.createGuestUser({
      userId: 'user-simon-1',
      deviceToken: 'tok-1',
      displayName: 'Simon',
    });
    const simon2 = await store.createGuestUser({
      userId: 'user-simon-2',
      deviceToken: 'tok-2',
      displayName: 'Simon',
    });
    const viewer = await store.createGuestUser({
      userId: 'user-viewer',
      deviceToken: 'tok-3',
      displayName: 'Arthur',
    });
    const arthur2 = await store.createGuestUser({
      userId: 'user-arthur-2',
      deviceToken: 'tok-4',
      displayName: 'Arthur',
    });

    assert.match(simon1.playerTag, /^#[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    assert.match(simon2.playerTag, /^#[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    assert.notEqual(simon1.playerTag, simon2.playerTag);

    // Search by bare name returns both homonyms with distinct playerTags
    const results = await store.searchPlayers('Simon', viewer.userId);
    assert.equal(results.length, 2);
    assert.notEqual(results[0].playerTag, results[1].playerTag);

    // Bare friend request for ambiguous displayName is rejected with AMBIGUOUS_PLAYER
    const ambiguousRes = await store.sendFriendRequest(viewer.userId, 'Simon');
    assert.equal(ambiguousRes.ok, false);
    assert.equal(ambiguousRes.code, 'AMBIGUOUS_PLAYER');

    // Exact Pseudo#TAG resolves deterministically to simon2
    const exactRes = await store.sendFriendRequest(viewer.userId, `Simon${simon2.playerTag}`);
    assert.equal(exactRes.ok, true);
    assert.equal(exactRes.targetUserId, simon2.userId);

    // Exact #TAG without displayName resolves deterministically to simon1
    const tagOnlyRes = await store.sendFriendRequest(viewer.userId, simon1.playerTag);
    assert.equal(tagOnlyRes.ok, true);
    assert.equal(tagOnlyRes.targetUserId, simon1.userId);

    // 6-letter nickname without # ("Arthur") must still find arthur2 rather than failing on #ARTHUR
    const arthurSearch = await store.searchPlayers('Arthur', simon1.userId);
    assert.equal(arthurSearch.length, 2);
    const arthurReq = await store.sendFriendRequest(simon1.userId, 'Arthur');
    assert.equal(arthurReq.ok, false);
    assert.equal(arthurReq.code, 'AMBIGUOUS_PLAYER');
    const arthurExact = await store.sendFriendRequest(simon1.userId, arthur2.playerTag);
    assert.equal(arthurExact.ok, true);
    assert.equal(arthurExact.targetUserId, arthur2.userId);

    // Backfill guarantees missing player_tag is never left null
    const friendsOverview = await store.listFriends(viewer.userId);
    assert.equal(friendsOverview.outgoing.length, 2);
    assert.ok(friendsOverview.outgoing.every((f) => /^#[A-Z0-9]{6}$/.test(f.playerTag ?? '')));

    const exported = await store.exportUserData(simon1.userId);
    assert.equal(exported?.profile.playerTag, simon1.playerTag);
  } finally {
    await store.close();
  }
});

test('PlayerTag search modes (name vs tag), cloud friend restore, and match history tags', async () => {
  const store = initStore({ filename: ':memory:' });
  try {
    const viewer = await store.createGuestUser({
      userId: 'u-viewer',
      deviceToken: 'tok-v',
      displayName: 'Ghost Player',
    });
    const unicodePlayer = await store.createGuestUser({
      userId: 'u-unicode',
      deviceToken: 'tok-u',
      displayName: '★Ｓｙｎｔａｘ★',
    });
    const tagPrefix = unicodePlayer.playerTag.slice(1, 4); // without leading '#'

    // Mode 'name' searches purely by displayName/username without needing #TAG
    const byName = await store.searchPlayers('Ghost', unicodePlayer.userId, 10, 'name');
    assert.equal(byName.length, 1);
    assert.equal(byName[0].userId, viewer.userId);

    // Mode 'name' must NOT match tag strings
    const tagInNameMode = await store.searchPlayers(unicodePlayer.playerTag, viewer.userId, 10, 'name');
    assert.equal(tagInNameMode.length, 0);

    // Mode 'tag' works with partial prefix without '#' (helpful for foreign/unicode pseudos)
    const byTagNoHash = await store.searchPlayers(tagPrefix, viewer.userId, 10, 'tag');
    assert.ok(byTagNoHash.some((p) => p.userId === unicodePlayer.userId));

    // Mode 'tag' direct friend request accepts ID with or without '#'
    const bareTag = unicodePlayer.playerTag.slice(1);
    const reqByTag = await store.sendFriendRequest(viewer.userId, bareTag, 'tag');
    assert.equal(reqByTag.ok, true);
    assert.equal(reqByTag.targetUserId, unicodePlayer.userId);

    // Match history records playerTag for opponents
    const nowMs = Date.now();
    await store.recordGameResult({
      roomCode: 'ABCD',
      winReason: 'last_trick',
      winnerUserId: viewer.userId,
      specialMove: null,
      participants: [
        { userId: viewer.userId, eliminated: false, placement: 1 },
        { userId: unicodePlayer.userId, eliminated: true, placement: 2 },
      ],
      startedAt: nowMs - 60_000,
      endedAt: nowMs,
    });
    const history = await store.getMatchHistory(viewer.userId, 10);
    assert.equal(history.length, 1);
    const opp = history[0].participants.find((p) => p.userId === unicodePlayer.userId);
    assert.equal(opp?.playerTag, unicodePlayer.playerTag);

    // Simulated server reset: Friend A restores BEFORE Friend B logs in
    const freshA = await store.createGuestUser({
      userId: 'u-ghost-restarted',
      deviceToken: 'tok-ga',
      displayName: 'Ghost Player',
    });
    await store.setFirebaseIdentity(freshA.userId, 'fb-ghost', 'ghost@example.com');
    await store.restoreProfileSnapshot(freshA.userId, {
      playerTag: '#GH2ST7',
      displayName: 'Ghost Player',
      friends: ['#SYNTX7|Syntax Blade'],
    });

    // Friend A immediately sees Syntax Blade as a pendingCloud friend
    const listBeforeB = await store.listFriends(freshA.userId);
    assert.equal(listBeforeB.friends.length, 1);
    assert.equal(listBeforeB.friends[0].playerTag, '#SYNTX7');
    assert.equal(listBeforeB.friends[0].displayName, 'Syntax Blade');
    assert.equal(listBeforeB.friends[0].pendingCloud, true);

    // Friend B logs in later and restores their playerTag (even with empty cloud friends list)
    const freshB = await store.createGuestUser({
      userId: 'u-syntax-restarted',
      deviceToken: 'tok-sb',
      displayName: 'Syntax Blade',
    });
    await store.setFirebaseIdentity(freshB.userId, 'fb-syntax', 'syntax@example.com');
    await store.restoreProfileSnapshot(freshB.userId, {
      playerTag: '#SYNTX7',
      displayName: 'Syntax Blade',
      friends: [],
    });

    // Bidirectional accepted friendship is now live for both!
    const listAfterB_forA = await store.listFriends(freshA.userId);
    const listAfterB_forB = await store.listFriends(freshB.userId);
    assert.equal(listAfterB_forA.friends.length, 1);
    assert.equal(listAfterB_forA.friends[0].userId, freshB.userId);
    assert.equal(listAfterB_forA.friends[0].pendingCloud, undefined);
    assert.equal(listAfterB_forB.friends.length, 1);
    assert.equal(listAfterB_forB.friends[0].userId, freshA.userId);

    // Removing a pendingCloud entry works cleanly
    await store.restoreProfileSnapshot(freshA.userId, {
      friends: ['#ZZZZZ9|TempGhost'],
    });
    const withTemp = await store.listFriends(freshA.userId);
    assert.equal(withTemp.friends.some((f) => f.userId === 'cloud:#ZZZZZ9'), true);
    const removedTemp = await store.respondFriendRequest(freshA.userId, 'cloud:#ZZZZZ9', 'remove');
    assert.equal(removedTemp.ok, true);
    const afterTempRemove = await store.listFriends(freshA.userId);
    assert.equal(afterTempRemove.friends.some((f) => f.userId === 'cloud:#ZZZZZ9'), false);
  } finally {
    await store.close();
  }
});
