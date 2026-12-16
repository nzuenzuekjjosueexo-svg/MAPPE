import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import {
  PostgresStore,
  buildPgPoolConfig,
  type PgConnectionInput,
} from './postgresStore.js';
import { resolvePostgresConnectionInput } from './index.js';

const { Pool } = pg;

export interface MigrationSummary {
  skippedSqlite: boolean;
  verifiedTables: number;
  users: number;
  stats: number;
  matchHistory: number;
  matchHistoryParticipants: number;
  friendships: number;
  reports: number;
  tournaments: number;
  tournamentPlayers: number;
  matches: number;
  playerAiProfiles: number;
  cloudFriendLinks: number;
}

export const EXPECTED_POSTGRES_TABLES = [
  'users',
  'stats',
  'match_history',
  'match_history_participants',
  'friendships',
  'reports',
  'tournaments',
  'tournament_players',
  'matches',
  'player_ai_profiles',
  'cloud_friend_links',
];

function getSqliteColumns(sqlite: DatabaseSync, tableName: string): Set<string> {
  try {
    const rows = sqlite.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name?: string }>;
    return new Set(rows.map((r) => String(r.name ?? '')).filter(Boolean));
  } catch {
    return new Set();
  }
}

function sqliteTableExists(sqlite: DatabaseSync, tableName: string): boolean {
  const row = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ? LIMIT 1")
    .get(tableName) as { name?: string } | undefined;
  return Boolean(row?.name);
}

function selectAllWithFallback(
  sqlite: DatabaseSync,
  tableName: string,
  cols: Array<{ name: string; defaultSql: string }>,
): Array<Record<string, unknown>> {
  if (!sqliteTableExists(sqlite, tableName)) return [];
  const present = getSqliteColumns(sqlite, tableName);
  const projections = cols.map((c) =>
    present.has(c.name) ? c.name : `${c.defaultSql} AS ${c.name}`,
  );
  return sqlite.prepare(`SELECT ${projections.join(', ')} FROM ${tableName}`).all() as Array<
    Record<string, unknown>
  >;
}

export async function runSqliteToPostgresMigration(options: {
  pgConnection?: PgConnectionInput;
  sqlitePath?: string;
  requireSqlite?: boolean;
} = {}): Promise<MigrationSummary> {
  const pgConnection = options.pgConnection ?? resolvePostgresConnectionInput();
  if (!pgConnection) {
    throw new Error(
      'Aucune configuration PostgreSQL détectée (définissez SQL_HOST/SQL_USER/SQL_DB_NAME ou DATABASE_URL).',
    );
  }

  // En mode DATABASE_URL (admin/owner), initialise le schéma si nécessaire ; en mode Cloud SQL, le schéma est poussé par Drizzle.
  if (typeof pgConnection === 'string') {
    const pgStore = new PostgresStore(pgConnection);
    await pgStore.init();
    await pgStore.close();
  }

  const pool = new Pool(buildPgPoolConfig(pgConnection));

  try {
    const schemaCheck = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [EXPECTED_POSTGRES_TABLES],
    );
    const verifiedTables = schemaCheck.rows.length;
    if (verifiedTables < EXPECTED_POSTGRES_TABLES.length) {
      const found = new Set(schemaCheck.rows.map((r) => r.table_name));
      const missing = EXPECTED_POSTGRES_TABLES.filter((t) => !found.has(t));
      throw new Error(`Tables PostgreSQL manquantes dans public : ${missing.join(', ')}`);
    }

    const sqlitePath =
      options.sqlitePath?.trim() ||
      process.env.DB_PATH?.trim() ||
      path.resolve(process.cwd(), 'data', 'la-mappe.db');

    if (!existsSync(sqlitePath)) {
      if (options.requireSqlite) {
        throw new Error(`Fichier SQLite introuvable : ${sqlitePath}`);
      }
      return {
        skippedSqlite: true,
        verifiedTables,
        users: 0,
        stats: 0,
        matchHistory: 0,
        matchHistoryParticipants: 0,
        friendships: 0,
        reports: 0,
        tournaments: 0,
        tournamentPlayers: 0,
        matches: 0,
        playerAiProfiles: 0,
        cloudFriendLinks: 0,
      };
    }

    const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });

    try {
      const users = selectAllWithFallback(sqlite, 'users', [
        { name: 'user_id', defaultSql: "''" },
        { name: 'player_tag', defaultSql: 'NULL' },
        { name: 'display_name', defaultSql: "''" },
        { name: 'device_token', defaultSql: "''" },
        { name: 'username', defaultSql: 'NULL' },
        { name: 'password_hash', defaultSql: 'NULL' },
        { name: 'firebase_uid', defaultSql: 'NULL' },
        { name: 'email', defaultSql: 'NULL' },
        { name: 'created_at', defaultSql: '0' },
        { name: 'last_seen', defaultSql: '0' },
        { name: 'card_back', defaultSql: "'classique'" },
        { name: 'preferred_table_theme', defaultSql: 'NULL' },
        { name: 'skin', defaultSql: "'aucun'" },
        { name: 'avatar_url', defaultSql: 'NULL' },
        { name: 'name_style', defaultSql: "'classique'" },
        { name: 'player_title', defaultSql: "'aucun'" },
        { name: 'avatar_frame', defaultSql: "'aucun'" },
        { name: 'battle_banner', defaultSql: "'classique'" },
        { name: 'battle_stat', defaultSql: "'trophies'" },
        { name: 'trick_fx', defaultSql: "'classique'" },
        { name: 'achievements_json', defaultSql: "'[]'" },
        { name: 'purchased_cosmetics_json', defaultSql: "'[]'" },
        { name: 'banned_until', defaultSql: 'NULL' },
        { name: 'ban_reason', defaultSql: 'NULL' },
      ]);

      const stats = selectAllWithFallback(sqlite, 'stats', [
        { name: 'user_id', defaultSql: "''" },
        { name: 'games_played', defaultSql: '0' },
        { name: 'wins', defaultSql: '0' },
        { name: 'losses', defaultSql: '0' },
        { name: 'triple7_wins', defaultSql: '0' },
        { name: 'dump_all_wins', defaultSql: '0' },
        { name: 'elo', defaultSql: '1000' },
        { name: 'xp', defaultSql: '0' },
        { name: 'level', defaultSql: '1' },
        { name: 'trophies', defaultSql: '0' },
        { name: 'win_streak', defaultSql: '0' },
        { name: 'best_win_streak', defaultSql: '0' },
        { name: 'kora_wins', defaultSql: '0' },
        { name: 'daily_quests_json', defaultSql: 'NULL' },
        { name: 'coins', defaultSql: '0' },
        { name: 'shards', defaultSql: '0' },
        { name: 'economy_json', defaultSql: "'{}'" },
        { name: 'season_state_json', defaultSql: "'{}'" },
        { name: 'daily_rewards_json', defaultSql: "'{}'" },
      ]);

      const matchHistory = selectAllWithFallback(sqlite, 'match_history', [
        { name: 'id', defaultSql: "''" },
        { name: 'room_code', defaultSql: "''" },
        { name: 'played_at', defaultSql: '0' },
        { name: 'win_reason', defaultSql: 'NULL' },
        { name: 'winner_user_id', defaultSql: 'NULL' },
        { name: 'special_move_kind', defaultSql: 'NULL' },
        { name: 'participants_json', defaultSql: "'[]'" },
      ]);

      const matchHistoryParticipants = selectAllWithFallback(
        sqlite,
        'match_history_participants',
        [
          { name: 'match_id', defaultSql: "''" },
          { name: 'user_id', defaultSql: "''" },
          { name: 'played_at', defaultSql: '0' },
        ],
      );

      const friendships = selectAllWithFallback(sqlite, 'friendships', [
        { name: 'user_low', defaultSql: "''" },
        { name: 'user_high', defaultSql: "''" },
        { name: 'status', defaultSql: "'pending'" },
        { name: 'requested_by', defaultSql: "''" },
        { name: 'created_at', defaultSql: '0' },
        { name: 'updated_at', defaultSql: '0' },
      ]);

      const reports = selectAllWithFallback(sqlite, 'reports', [
        { name: 'id', defaultSql: "''" },
        { name: 'reporter_id', defaultSql: "''" },
        { name: 'target_id', defaultSql: "''" },
        { name: 'reason', defaultSql: "''" },
        { name: 'room_code', defaultSql: 'NULL' },
        { name: 'created_at', defaultSql: '0' },
      ]);

      const tournaments = selectAllWithFallback(sqlite, 'tournaments', [
        { name: 'id', defaultSql: "''" },
        { name: 'name', defaultSql: "''" },
        { name: 'format', defaultSql: "'knockout'" },
        { name: 'status', defaultSql: "'waiting'" },
        { name: 'created_by', defaultSql: "''" },
        { name: 'max_players', defaultSql: '4' },
        { name: 'players_per_match', defaultSql: '2' },
        { name: 'champion_user_id', defaultSql: 'NULL' },
        { name: 'created_at', defaultSql: '0' },
        { name: 'updated_at', defaultSql: '0' },
      ]);

      const tournamentPlayers = selectAllWithFallback(sqlite, 'tournament_players', [
        { name: 'tournament_id', defaultSql: "''" },
        { name: 'user_id', defaultSql: "''" },
        { name: 'display_name', defaultSql: "''" },
        { name: 'seed', defaultSql: '0' },
        { name: 'eliminated', defaultSql: '0' },
        { name: 'points', defaultSql: '0' },
      ]);

      const matches = selectAllWithFallback(sqlite, 'matches', [
        { name: 'id', defaultSql: "''" },
        { name: 'tournament_id', defaultSql: "''" },
        { name: 'round', defaultSql: '1' },
        { name: 'slot', defaultSql: '0' },
        { name: 'status', defaultSql: "'pending'" },
        { name: 'room_code', defaultSql: 'NULL' },
        { name: 'winner_user_id', defaultSql: 'NULL' },
        { name: 'players_json', defaultSql: "'[]'" },
        { name: 'created_at', defaultSql: '0' },
        { name: 'reported_at', defaultSql: 'NULL' },
      ]);

      const playerAiProfiles = selectAllWithFallback(sqlite, 'player_ai_profiles', [
        { name: 'user_id', defaultSql: "''" },
        { name: 'profile_json', defaultSql: "'{}'" },
        { name: 'updated_at', defaultSql: '0' },
      ]);

      const cloudFriendLinks = selectAllWithFallback(sqlite, 'cloud_friend_links', [
        { name: 'owner_user_id', defaultSql: "''" },
        { name: 'friend_tag', defaultSql: "''" },
        { name: 'friend_name', defaultSql: "''" },
        { name: 'updated_at', defaultSql: '0' },
      ]);

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        for (const u of users) {
          await client.query(
            `INSERT INTO users (
              user_id, player_tag, display_name, device_token, username, password_hash,
              firebase_uid, email, created_at, last_seen, card_back, preferred_table_theme,
              skin, avatar_url, name_style, player_title, avatar_frame, battle_banner,
              battle_stat, trick_fx, achievements_json, purchased_cosmetics_json,
              banned_until, ban_reason
            ) VALUES (
              $1, $2, $3, $4, $5, $6,
              $7, $8, $9, $10, $11, $12,
              $13, $14, $15, $16, $17, $18,
              $19, $20, $21, $22,
              $23, $24
            )
            ON CONFLICT (user_id) DO UPDATE SET
              player_tag = COALESCE(EXCLUDED.player_tag, users.player_tag),
              display_name = EXCLUDED.display_name,
              device_token = EXCLUDED.device_token,
              username = EXCLUDED.username,
              password_hash = EXCLUDED.password_hash,
              firebase_uid = COALESCE(EXCLUDED.firebase_uid, users.firebase_uid),
              email = COALESCE(EXCLUDED.email, users.email),
              last_seen = EXCLUDED.last_seen,
              card_back = EXCLUDED.card_back,
              preferred_table_theme = EXCLUDED.preferred_table_theme,
              skin = EXCLUDED.skin,
              avatar_url = EXCLUDED.avatar_url,
              name_style = EXCLUDED.name_style,
              player_title = EXCLUDED.player_title,
              avatar_frame = EXCLUDED.avatar_frame,
              battle_banner = EXCLUDED.battle_banner,
              battle_stat = EXCLUDED.battle_stat,
              trick_fx = EXCLUDED.trick_fx,
              achievements_json = EXCLUDED.achievements_json,
              purchased_cosmetics_json = EXCLUDED.purchased_cosmetics_json,
              banned_until = EXCLUDED.banned_until,
              ban_reason = EXCLUDED.ban_reason`,
            [
              u.user_id,
              u.player_tag ?? null,
              u.display_name ?? '',
              u.device_token,
              u.username ?? null,
              u.password_hash ?? null,
              u.firebase_uid ?? null,
              u.email ?? null,
              Number(u.created_at),
              Number(u.last_seen),
              u.card_back ?? 'classique',
              u.preferred_table_theme ?? null,
              u.skin ?? 'aucun',
              u.avatar_url ?? null,
              u.name_style ?? 'classique',
              u.player_title ?? 'aucun',
              u.avatar_frame ?? 'aucun',
              u.battle_banner ?? 'classique',
              u.battle_stat ?? 'trophies',
              u.trick_fx ?? 'classique',
              u.achievements_json ?? '[]',
              u.purchased_cosmetics_json ?? '[]',
              u.banned_until != null ? Number(u.banned_until) : null,
              u.ban_reason ?? null,
            ],
          );
        }

        for (const s of stats) {
          await client.query(
            `INSERT INTO stats (
              user_id, games_played, wins, losses, triple7_wins, dump_all_wins,
              elo, xp, level, trophies, win_streak, best_win_streak, kora_wins,
              daily_quests_json, coins, shards, economy_json, season_state_json, daily_rewards_json
            ) VALUES (
              $1, $2, $3, $4, $5, $6,
              $7, $8, $9, $10, $11, $12, $13,
              $14, $15, $16, $17, $18, $19
            )
            ON CONFLICT (user_id) DO UPDATE SET
              games_played = EXCLUDED.games_played,
              wins = EXCLUDED.wins,
              losses = EXCLUDED.losses,
              triple7_wins = EXCLUDED.triple7_wins,
              dump_all_wins = EXCLUDED.dump_all_wins,
              elo = EXCLUDED.elo,
              xp = EXCLUDED.xp,
              level = EXCLUDED.level,
              trophies = EXCLUDED.trophies,
              win_streak = EXCLUDED.win_streak,
              best_win_streak = EXCLUDED.best_win_streak,
              kora_wins = EXCLUDED.kora_wins,
              daily_quests_json = EXCLUDED.daily_quests_json,
              coins = EXCLUDED.coins,
              shards = EXCLUDED.shards,
              economy_json = EXCLUDED.economy_json,
              season_state_json = EXCLUDED.season_state_json,
              daily_rewards_json = EXCLUDED.daily_rewards_json`,
            [
              s.user_id,
              Number(s.games_played),
              Number(s.wins),
              Number(s.losses),
              Number(s.triple7_wins),
              Number(s.dump_all_wins),
              Number(s.elo),
              Number(s.xp),
              Number(s.level),
              Number(s.trophies),
              Number(s.win_streak ?? 0),
              Number(s.best_win_streak ?? 0),
              Number(s.kora_wins ?? 0),
              s.daily_quests_json ?? null,
              Number(s.coins ?? 0),
              Number(s.shards ?? 0),
              s.economy_json ?? '{}',
              s.season_state_json ?? '{}',
              s.daily_rewards_json ?? '{}',
            ],
          );
        }

        for (const mh of matchHistory) {
          await client.query(
            `INSERT INTO match_history (
              id, room_code, played_at, win_reason, winner_user_id, special_move_kind, participants_json
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (id) DO UPDATE SET
              win_reason = EXCLUDED.win_reason,
              winner_user_id = EXCLUDED.winner_user_id,
              special_move_kind = EXCLUDED.special_move_kind,
              participants_json = EXCLUDED.participants_json`,
            [
              mh.id,
              mh.room_code,
              Number(mh.played_at),
              mh.win_reason ?? null,
              mh.winner_user_id ?? null,
              mh.special_move_kind ?? null,
              mh.participants_json ?? '[]',
            ],
          );
        }

        for (const mhp of matchHistoryParticipants) {
          await client.query(
            `INSERT INTO match_history_participants (match_id, user_id, played_at)
            VALUES ($1, $2, $3)
            ON CONFLICT (match_id, user_id) DO UPDATE SET
              played_at = EXCLUDED.played_at`,
            [mhp.match_id, mhp.user_id, Number(mhp.played_at)],
          );
        }

        for (const f of friendships) {
          await client.query(
            `INSERT INTO friendships (
              user_low, user_high, status, requested_by, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (user_low, user_high) DO UPDATE SET
              status = EXCLUDED.status,
              requested_by = EXCLUDED.requested_by,
              updated_at = EXCLUDED.updated_at`,
            [
              f.user_low,
              f.user_high,
              f.status,
              f.requested_by,
              Number(f.created_at),
              Number(f.updated_at),
            ],
          );
        }

        for (const r of reports) {
          await client.query(
            `INSERT INTO reports (id, reporter_id, target_id, reason, room_code, created_at)
            VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (id) DO NOTHING`,
            [r.id, r.reporter_id, r.target_id, r.reason, r.room_code ?? null, Number(r.created_at)],
          );
        }

        for (const t of tournaments) {
          await client.query(
            `INSERT INTO tournaments (
              id, name, format, status, created_by, max_players,
              players_per_match, champion_user_id, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            ON CONFLICT (id) DO UPDATE SET
              name = EXCLUDED.name,
              status = EXCLUDED.status,
              champion_user_id = EXCLUDED.champion_user_id,
              updated_at = EXCLUDED.updated_at`,
            [
              t.id,
              t.name,
              t.format,
              t.status,
              t.created_by,
              Number(t.max_players),
              Number(t.players_per_match),
              t.champion_user_id ?? null,
              Number(t.created_at),
              Number(t.updated_at),
            ],
          );
        }

        for (const tp of tournamentPlayers) {
          await client.query(
            `INSERT INTO tournament_players (
              tournament_id, user_id, display_name, seed, eliminated, points
            ) VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (tournament_id, user_id) DO UPDATE SET
              display_name = EXCLUDED.display_name,
              seed = EXCLUDED.seed,
              eliminated = EXCLUDED.eliminated,
              points = EXCLUDED.points`,
            [
              tp.tournament_id,
              tp.user_id,
              tp.display_name,
              Number(tp.seed),
              Boolean(tp.eliminated),
              Number(tp.points),
            ],
          );
        }

        for (const m of matches) {
          await client.query(
            `INSERT INTO matches (
              id, tournament_id, round, slot, status, room_code,
              winner_user_id, players_json, created_at, reported_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            ON CONFLICT (id) DO UPDATE SET
              status = EXCLUDED.status,
              room_code = EXCLUDED.room_code,
              winner_user_id = EXCLUDED.winner_user_id,
              reported_at = EXCLUDED.reported_at`,
            [
              m.id,
              m.tournament_id,
              Number(m.round),
              Number(m.slot),
              m.status,
              m.room_code ?? null,
              m.winner_user_id ?? null,
              m.players_json,
              Number(m.created_at),
              m.reported_at !== null ? Number(m.reported_at) : null,
            ],
          );
        }

        for (const ai of playerAiProfiles) {
          await client.query(
            `INSERT INTO player_ai_profiles (user_id, profile_json, updated_at)
            VALUES ($1, $2, $3)
            ON CONFLICT (user_id) DO UPDATE SET
              profile_json = EXCLUDED.profile_json,
              updated_at = EXCLUDED.updated_at`,
            [ai.user_id, ai.profile_json, Number(ai.updated_at)],
          );
        }

        for (const cfl of cloudFriendLinks) {
          await client.query(
            `INSERT INTO cloud_friend_links (owner_user_id, friend_tag, friend_name, updated_at)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (owner_user_id, friend_tag) DO UPDATE SET
              friend_name = EXCLUDED.friend_name,
              updated_at = EXCLUDED.updated_at`,
            [cfl.owner_user_id, cfl.friend_tag, cfl.friend_name ?? '', Number(cfl.updated_at)],
          );
        }

        await client.query('COMMIT');
        return {
          skippedSqlite: false,
          verifiedTables,
          users: users.length,
          stats: stats.length,
          matchHistory: matchHistory.length,
          matchHistoryParticipants: matchHistoryParticipants.length,
          friendships: friendships.length,
          reports: reports.length,
          tournaments: tournaments.length,
          tournamentPlayers: tournamentPlayers.length,
          matches: matches.length,
          playerAiProfiles: playerAiProfiles.length,
          cloudFriendLinks: cloudFriendLinks.length,
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } finally {
      sqlite.close();
    }
  } finally {
    await pool.end();
  }
}
