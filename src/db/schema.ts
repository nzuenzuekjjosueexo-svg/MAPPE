import { relations, sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    userId: text('user_id').primaryKey(),
    playerTag: text('player_tag'),
    displayName: text('display_name').notNull().default(''),
    deviceToken: text('device_token').notNull().unique(),
    username: text('username'),
    passwordHash: text('password_hash'),
    firebaseUid: text('firebase_uid'),
    email: text('email'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    lastSeen: bigint('last_seen', { mode: 'number' }).notNull(),
    cardBack: text('card_back').notNull().default('classique'),
    preferredTableTheme: text('preferred_table_theme'),
    skin: text('skin').notNull().default('aucun'),
    avatarUrl: text('avatar_url'),
    nameStyle: text('name_style').notNull().default('classique'),
    playerTitle: text('player_title').notNull().default('aucun'),
    avatarFrame: text('avatar_frame').notNull().default('aucun'),
    battleBanner: text('battle_banner').notNull().default('classique'),
    battleStat: text('battle_stat').notNull().default('trophies'),
    trickFx: text('trick_fx').notNull().default('classique'),
    achievementsJson: text('achievements_json').notNull().default('[]'),
    purchasedCosmeticsJson: text('purchased_cosmetics_json').notNull().default('[]'),
    bannedUntil: bigint('banned_until', { mode: 'number' }),
    banReason: text('ban_reason'),
  },
  (table) => [
    uniqueIndex('idx_users_player_tag')
      .on(table.playerTag)
      .where(sql`${table.playerTag} IS NOT NULL`),
    uniqueIndex('idx_users_username_lower')
      .on(sql`LOWER(${table.username})`)
      .where(sql`${table.username} IS NOT NULL`),
    uniqueIndex('idx_users_firebase_uid')
      .on(table.firebaseUid)
      .where(sql`${table.firebaseUid} IS NOT NULL`),
    uniqueIndex('idx_users_email_lower')
      .on(sql`LOWER(${table.email})`)
      .where(sql`${table.email} IS NOT NULL`),
    index('idx_users_device_token').on(table.deviceToken),
  ],
);

export const stats = pgTable(
  'stats',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => users.userId, { onDelete: 'cascade' }),
    gamesPlayed: integer('games_played').notNull().default(0),
    wins: integer('wins').notNull().default(0),
    losses: integer('losses').notNull().default(0),
    triple7Wins: integer('triple7_wins').notNull().default(0),
    dumpAllWins: integer('dump_all_wins').notNull().default(0),
    elo: integer('elo').notNull().default(1000),
    xp: integer('xp').notNull().default(0),
    level: integer('level').notNull().default(1),
    trophies: integer('trophies').notNull().default(0),
    winStreak: integer('win_streak').notNull().default(0),
    bestWinStreak: integer('best_win_streak').notNull().default(0),
    koraWins: integer('kora_wins').notNull().default(0),
    dailyQuestsJson: text('daily_quests_json'),
    coins: integer('coins').notNull().default(0),
    shards: integer('shards').notNull().default(0),
    economyJson: text('economy_json').notNull().default('{}'),
    seasonStateJson: text('season_state_json').notNull().default('{}'),
    dailyRewardsJson: text('daily_rewards_json').notNull().default('{}'),
  },
  (table) => [
    index('idx_stats_leaderboard').on(
      table.trophies.desc(),
      table.elo.desc(),
      table.wins.desc(),
      table.gamesPlayed.desc(),
    ),
  ],
);

export const matchHistory = pgTable('match_history', {
  id: text('id').primaryKey(),
  roomCode: text('room_code').notNull(),
  playedAt: bigint('played_at', { mode: 'number' }).notNull(),
  winReason: text('win_reason'),
  winnerUserId: text('winner_user_id'),
  specialMoveKind: text('special_move_kind'),
  participantsJson: text('participants_json').notNull(),
});

export const matchHistoryParticipants = pgTable(
  'match_history_participants',
  {
    matchId: text('match_id')
      .notNull()
      .references(() => matchHistory.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.userId, { onDelete: 'cascade' }),
    playedAt: bigint('played_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.matchId, table.userId] }),
    index('idx_mhp_user_played').on(table.userId, table.playedAt.desc()),
  ],
);

export const friendships = pgTable(
  'friendships',
  {
    userLow: text('user_low')
      .notNull()
      .references(() => users.userId, { onDelete: 'cascade' }),
    userHigh: text('user_high')
      .notNull()
      .references(() => users.userId, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    requestedBy: text('requested_by').notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userLow, table.userHigh] }),
    index('idx_friendships_high').on(table.userHigh, table.status),
  ],
);

export const reports = pgTable(
  'reports',
  {
    id: text('id').primaryKey(),
    reporterId: text('reporter_id').notNull(),
    targetId: text('target_id').notNull(),
    reason: text('reason').notNull(),
    roomCode: text('room_code'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('idx_reports_target').on(table.targetId, table.createdAt.desc())],
);

export const tournaments = pgTable(
  'tournaments',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    format: text('format').notNull(),
    status: text('status').notNull(),
    createdBy: text('created_by').notNull(),
    maxPlayers: integer('max_players').notNull(),
    playersPerMatch: integer('players_per_match').notNull(),
    championUserId: text('champion_user_id'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('idx_tournaments_status').on(table.status, table.createdAt)],
);

export const tournamentPlayers = pgTable(
  'tournament_players',
  {
    tournamentId: text('tournament_id')
      .notNull()
      .references(() => tournaments.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    displayName: text('display_name').notNull(),
    seed: integer('seed').notNull(),
    eliminated: boolean('eliminated').notNull().default(false),
    points: integer('points').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.tournamentId, table.userId] })],
);

export const matches = pgTable(
  'matches',
  {
    id: text('id').primaryKey(),
    tournamentId: text('tournament_id')
      .notNull()
      .references(() => tournaments.id, { onDelete: 'cascade' }),
    round: integer('round').notNull(),
    slot: integer('slot').notNull(),
    status: text('status').notNull(),
    roomCode: text('room_code'),
    winnerUserId: text('winner_user_id'),
    playersJson: text('players_json').notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    reportedAt: bigint('reported_at', { mode: 'number' }),
  },
  (table) => [index('idx_matches_tournament').on(table.tournamentId, table.round, table.slot)],
);

export const playerAiProfiles = pgTable('player_ai_profiles', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.userId, { onDelete: 'cascade' }),
  profileJson: text('profile_json').notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const cloudFriendLinks = pgTable(
  'cloud_friend_links',
  {
    ownerUserId: text('owner_user_id')
      .notNull()
      .references(() => users.userId, { onDelete: 'cascade' }),
    friendTag: text('friend_tag').notNull(),
    friendName: text('friend_name').notNull().default(''),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerUserId, table.friendTag] }),
    index('idx_cloud_friend_links_tag').on(table.friendTag),
  ],
);

export const usersRelations = relations(users, ({ one, many }) => ({
  stats: one(stats, {
    fields: [users.userId],
    references: [stats.userId],
  }),
  aiProfile: one(playerAiProfiles, {
    fields: [users.userId],
    references: [playerAiProfiles.userId],
  }),
  cloudFriends: many(cloudFriendLinks),
}));

export const statsRelations = relations(stats, ({ one }) => ({
  user: one(users, {
    fields: [stats.userId],
    references: [users.userId],
  }),
}));

export const tournamentsRelations = relations(tournaments, ({ many }) => ({
  players: many(tournamentPlayers),
  matches: many(matches),
}));
