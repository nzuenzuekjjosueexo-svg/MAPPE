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
