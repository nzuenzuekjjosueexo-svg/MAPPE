import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PostgresStore, resolvePostgresConnectionInput, SqliteStore } from './db/index.js';
import { runSqliteToPostgresMigration } from './db/migrateSqliteToPg.js';

const pgConnection = resolvePostgresConnectionInput();

test('resolvePostgresConnectionInput sélectionne Cloud SQL lorsque SQL_* sont définis', () => {
  const prevHost = process.env.SQL_HOST;
  const prevDb = process.env.SQL_DB_NAME;
  const prevUser = process.env.SQL_USER;
  const prevUrl = process.env.DATABASE_URL;

  try {
    process.env.SQL_HOST = '/app/cloudsql/test:europe-west2:inst';
    process.env.SQL_DB_NAME = 'cloud_sql_development_database';
    process.env.SQL_USER = 'appuser';
    process.env.DATABASE_URL = 'postgresql://fallback:pass@localhost:5432/fallback';

    const resolved = resolvePostgresConnectionInput();
    assert.ok(resolved && typeof resolved === 'object');
    assert.equal(resolved.host, '/app/cloudsql/test:europe-west2:inst');
    assert.equal(resolved.database, 'cloud_sql_development_database');
    assert.equal(resolved.manageSchema, false);
  } finally {
    if (prevHost === undefined) delete process.env.SQL_HOST;
    else process.env.SQL_HOST = prevHost;
    if (prevDb === undefined) delete process.env.SQL_DB_NAME;
    else process.env.SQL_DB_NAME = prevDb;
    if (prevUser === undefined) delete process.env.SQL_USER;
    else process.env.SQL_USER = prevUser;
    if (prevUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevUrl;
  }
});

test(
  'Migration SQLite -> Cloud SQL PostgreSQL : transfert complet et idempotent des profils, stats et skins',
  { skip: !pgConnection },
  async () => {
    const tmpSqlitePath = path.join(os.tmpdir(), `lamappe-mig-${randomUUID()}.db`);
    const testUserId = `pg-mig-${randomUUID()}`;
    const rivalId = `pg-mig-rival-${randomUUID()}`;
    const testToken = `tok-${randomUUID()}`;

    const sqlite = new SqliteStore({ filename: tmpSqlitePath });
    const verifyPg = new PostgresStore(pgConnection!);

    try {
      await sqlite.createGuestUser({
        userId: testUserId,
        deviceToken: testToken,
        displayName: 'MigréTest',
      });
      await sqlite.awardCoins(testUserId, 2000, 'win');
      const buyRes = await sqlite.purchaseCosmetic(testUserId, 'skin', 'magma', 'coins');
      assert.equal(buyRes.ok, true);
      await sqlite.setSkin(testUserId, 'magma');
      await sqlite.setCardBack(testUserId, 'or-royal');
      await sqlite.setPreferredTableTheme(testUserId, 'sable-royal');
      await sqlite.setNameStyle(testUserId, 'chromatique');
      await sqlite.setPlayerTitle(testUserId, 'roi-du-3');
      await sqlite.setAvatarFrame(testUserId, 'or-royal');
      await sqlite.setBattleBanner(testUserId, 'braise');
      await sqlite.setBattleStat(testUserId, 'wins');
      await sqlite.setTrickFx(testUserId, 'pluie-or');
      await sqlite.createGuestUser({
        userId: rivalId,
        deviceToken: `tok-rival-${randomUUID()}`,
        displayName: 'RivalTest',
      });
      await sqlite.recordGameResult({
        roomCode: 'PG01',
        startedAt: Date.now() - 5000,
        endedAt: Date.now(),
        winReason: 'triple_7',
        winnerUserId: testUserId,
        specialMove: null,
        participants: [
          { userId: testUserId, placement: 1, eliminated: false },
          { userId: rivalId, placement: null, eliminated: false },
        ],
      });
      const expectedSqliteStats = await sqlite.getStats(testUserId);
      await sqlite.close();

      const firstRun = await runSqliteToPostgresMigration({
        pgConnection: pgConnection!,
        sqlitePath: tmpSqlitePath,
        requireSqlite: true,
      });
      assert.equal(firstRun.skippedSqlite, false);
      assert.equal(firstRun.verifiedTables, 11);
      assert.equal(firstRun.users, 2);
      assert.equal(firstRun.stats, 2);
      assert.equal(firstRun.matchHistory, 1);
      assert.equal(firstRun.matchHistoryParticipants, 2);

      // Idempotence : une seconde exécution ne doit ni échouer ni dupliquer.
      const secondRun = await runSqliteToPostgresMigration({
        pgConnection: pgConnection!,
        sqlitePath: tmpSqlitePath,
        requireSqlite: true,
      });
      assert.equal(secondRun.users, 2);

      const migratedUser = await verifyPg.getUserById(testUserId);
      assert.ok(migratedUser);
      assert.equal(migratedUser.displayName, 'MigréTest');
      assert.equal(migratedUser.skin, 'magma');
      assert.equal(migratedUser.cardBack, 'or-royal');
      assert.equal(migratedUser.preferredTableTheme, 'sable-royal');
      assert.equal(migratedUser.nameStyle, 'chromatique');
      assert.equal(migratedUser.playerTitle, 'roi-du-3');
      assert.equal(migratedUser.avatarFrame, 'or-royal');
      assert.equal(migratedUser.battleBanner, 'braise');
      assert.equal(migratedUser.battleStat, 'wins');
      assert.equal(migratedUser.trickFx, 'pluie-or');
      assert.ok(migratedUser.purchasedCosmetics?.includes('skin:magma'));

      const migratedStats = await verifyPg.getStats(testUserId);
      assert.equal(migratedStats.gamesPlayed, 1);
      assert.equal(migratedStats.wins, 1);
      assert.equal(migratedStats.xp, expectedSqliteStats.xp);
      assert.equal(migratedStats.level, expectedSqliteStats.level);
      assert.equal(migratedStats.coins, expectedSqliteStats.coins);

      const migratedHistory = await verifyPg.getMatchHistory(testUserId, 5);
      assert.equal(migratedHistory.length, 1);
      assert.equal(migratedHistory[0]?.roomCode, 'PG01');
    } finally {
      await verifyPg.deleteUser(testUserId).catch(() => false);
      await verifyPg.deleteUser(rivalId).catch(() => false);
      await verifyPg.close();
      if (existsSync(tmpSqlitePath)) rmSync(tmpSqlitePath, { force: true });
      if (existsSync(`${tmpSqlitePath}-wal`)) rmSync(`${tmpSqlitePath}-wal`, { force: true });
      if (existsSync(`${tmpSqlitePath}-shm`)) rmSync(`${tmpSqlitePath}-shm`, { force: true });
    }
  },
);

test(
  'Persistance Cloud SQL PostgreSQL : achat et équipement de skin survit à la fermeture et réouverture du pool',
  { skip: !pgConnection },
  async () => {
    const testUserId = `pg-crud-${randomUUID()}`;
    const testToken = `tok-${randomUUID()}`;

    const storeA = new PostgresStore(pgConnection!);
    await storeA.init();

    try {
      const created = await storeA.createGuestUser({
        userId: testUserId,
        deviceToken: testToken,
        displayName: 'JoueurPG',
      });
      assert.equal(created.userId, testUserId);

      await storeA.setDisplayName(testUserId, 'AsDeCoeur');
      await storeA.awardCoins(testUserId, 600, 'win');
      const purchase = await storeA.purchaseCosmetic(testUserId, 'skin', 'pop-comics', 'coins');
      assert.equal(purchase.ok, true);
      assert.ok(purchase.purchasedCosmetics.includes('skin:pop-comics'));

      await storeA.setSkin(testUserId, 'pop-comics');
      await storeA.setCardBack(testUserId, 'or-royal');
      await storeA.setPreferredTableTheme(testUserId, 'emeraude');
      await storeA.close();

      // Nouveau pool / redémarrage simulé
      const storeB = new PostgresStore(pgConnection!);
      try {
        const reloadedUser = await storeB.getUserByToken(testToken);
        assert.ok(reloadedUser);
        assert.equal(reloadedUser.userId, testUserId);
        assert.equal(reloadedUser.displayName, 'AsDeCoeur');
        assert.equal(reloadedUser.skin, 'pop-comics');
        assert.equal(reloadedUser.cardBack, 'or-royal');
        assert.equal(reloadedUser.preferredTableTheme, 'emeraude');
        assert.ok(reloadedUser.purchasedCosmetics?.includes('skin:pop-comics'));

        const reloadedStats = await storeB.getStats(testUserId);
        assert.equal(reloadedStats.coins, purchase.coins);

        // Vérifie aussi achat par éclats (graffiti) + niveau 3 XP + promotion d'amis via listFriends
        await storeB.restoreProfileSnapshot(testUserId, { shards: 60 });
        const shardPurchase = await storeB.purchaseCosmetic(testUserId, 'skin', 'graffiti', 'shards');
        assert.equal(shardPurchase.ok, true);
        await storeB.setSkin(testUserId, 'graffiti');
        await storeB.restoreProfileSnapshot(testUserId, {
          xp: 620,
          gamesPlayed: 5,
          wins: 3,
          friends: ['#PGFRN7|AmiPG'],
        });

        const friendId = `pg-friend-${randomUUID()}`;
        try {
          await storeB.createGuestUser({
            userId: friendId,
            deviceToken: `tok-fr-${randomUUID()}`,
            displayName: 'AmiPG',
          });
          await storeB.restoreProfileSnapshot(friendId, {
            playerTag: '#PGFRN7',
            displayName: 'AmiPG',
          });

          const friendsAfter = await storeB.listFriends(testUserId);
          assert.equal(friendsAfter.friends.length, 1);
          assert.equal(friendsAfter.friends[0]?.playerTag, '#PGFRN7');
          assert.equal(friendsAfter.friends[0]?.pendingCloud, undefined);

          const finalUser = await storeB.getUserById(testUserId);
          const finalStats = await storeB.getStats(testUserId);
          assert.equal(finalUser?.skin, 'graffiti');
          assert.ok(finalUser?.purchasedCosmetics?.includes('skin:graffiti'));
          assert.equal(finalStats.level, 3);
        } finally {
          await storeB.deleteUser(friendId).catch(() => false);
        }
      } finally {
        await storeB.deleteUser(testUserId).catch(() => false);
        await storeB.close();
      }
    } catch (err) {
      await storeA.deleteUser(testUserId).catch(() => false);
      await storeA.close().catch(() => undefined);
      throw err;
    }
  },
);
