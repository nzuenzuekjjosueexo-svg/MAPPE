import pg, { type PoolClient, type PoolConfig } from 'pg';
import type {
  CreateTournamentInput,
  GameResultInput,
  GameRewards,
  LeaderboardEntry,
  MatchStatus,
  PersistenceStore,
  ProfileRestoreInput,
  StoredMatch,
  StoredStats,
  StoredTournament,
  StoredTournamentFull,
  StoredTournamentPlayer,
  StoredUser,
  TournamentFormat,
  TournamentStatus,
  TrophyAward,
  XpAward,
} from './types.js';
import { computeEloUpdates, ELO_DEFAULT } from '../game/elo.js';
import {
  computeGameXp,
  cosmeticsUnlockedBetween,
  evaluateUnlockedAchievements,
  isCosmeticUnlocked,
  levelFromXp,
  progressForXp,
} from '../game/xp.js';
import { validateAvatarUrl } from '../utils/avatar.js';
import { sanitizeDisplayText } from '../utils/sanitize.js';
import {
  computeTrophyChanges,
  rankForTrophies,
  TROPHY_DEFAULT,
  type TrophyAdjustment,
} from '../game/trophies.js';
import {
  DEFAULT_AVATAR_FRAME,
  DEFAULT_BATTLE_BANNER,
  DEFAULT_BATTLE_STAT,
  DEFAULT_CARD_BACK,
  DEFAULT_NAME_STYLE,
  DEFAULT_PLAYER_TITLE,
  DEFAULT_SKIN,
  DEFAULT_TRICK_FX,
  isAchievementId,
  isAvatarFrameId,
  isBattleBannerId,
  isBattleStatId,
  isCardBackId,
  isNameStyleId,
  isPlayerTitleId,
  isSkinId,
  isTableTheme,
  isTrickFxId,
  type AchievementId,
  type AvatarFrameId,
  type BattleBannerId,
  type BattleStatId,
  type CardBackId,
  type NameStyleId,
  type PlayerTitleId,
  type SkinId,
  type TableTheme,
  type TrickFxId,
} from '../types/game.js';

const { Pool } = pg;

// [MODIF] Colonnes explicites uniquement (aucun SELECT *) pour sécurité et performance réseau.
const USER_COLS =
  'user_id, display_name, device_token, username, password_hash, firebase_uid, email, created_at, last_seen, card_back, preferred_table_theme, skin, avatar_url, name_style, player_title, avatar_frame, battle_banner, battle_stat, trick_fx, achievements_json';
const STATS_COLS =
  'user_id, games_played, wins, losses, triple7_wins, dump_all_wins, elo, xp, level, trophies';
const TOURNAMENT_COLS =
  'id, name, format, status, created_by, max_players, players_per_match, champion_user_id, created_at, updated_at';
const TOURNAMENT_PLAYER_COLS = 'tournament_id, user_id, display_name, seed, eliminated, points';
const MATCH_COLS =
  'id, tournament_id, round, slot, status, room_code, winner_user_id, players_json, created_at, reported_at';

function defaultStats(userId: string): StoredStats {
  return {
    userId,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    triple7Wins: 0,
    dumpAllWins: 0,
    elo: ELO_DEFAULT,
    xp: 0,
    level: 1,
    trophies: TROPHY_DEFAULT,
  };
}

interface UserRow {
  user_id: string;
  display_name: string;
  device_token: string;
  username: string | null;
  password_hash: string | null;
  firebase_uid: string | null;
  email: string | null;
  created_at: string | number;
  last_seen: string | number;
  card_back: string;
  preferred_table_theme: string | null;
  skin: string;
  avatar_url: string | null;
  name_style: string | null;
  player_title: string | null;
  avatar_frame: string | null;
  battle_banner: string | null;
  battle_stat: string | null;
  trick_fx: string | null;
  achievements_json: string | null;
}

interface StatsRow {
  user_id: string;
  games_played: string | number;
  wins: string | number;
  losses: string | number;
  triple7_wins: string | number;
  dump_all_wins: string | number;
  elo: string | number;
  xp: string | number;
  level: string | number;
  trophies: string | number;
}

interface TournamentRow {
  id: string;
  name: string;
  format: string;
  status: string;
  created_by: string;
  max_players: number;
  players_per_match: number;
  champion_user_id: string | null;
  created_at: string | number;
  updated_at: string | number;
}

interface TournamentPlayerRow {
  tournament_id: string;
  user_id: string;
  display_name: string;
  seed: number;
  eliminated: boolean;
  points: number;
}

interface MatchRow {
  id: string;
  tournament_id: string;
  round: number;
  slot: number;
  status: string;
  room_code: string | null;
  winner_user_id: string | null;
  players_json: string;
  created_at: string | number;
  reported_at: string | number | null;
}

function parseAchievements(raw: string | null | undefined): AchievementId[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<AchievementId>();
    for (const item of parsed) {
      if (isAchievementId(item)) seen.add(item);
    }
    return [...seen];
  } catch {
    return [];
  }
}

function mapUser(row: UserRow): StoredUser {
  return {
    userId: row.user_id,
    displayName: row.display_name,
    deviceToken: row.device_token,
    username: row.username,
    passwordHash: row.password_hash,
    firebaseUid: row.firebase_uid ?? null,
    email: row.email ?? null,
    createdAt: Number(row.created_at),
    lastSeen: Number(row.last_seen),
    cardBack: isCardBackId(row.card_back) ? row.card_back : DEFAULT_CARD_BACK,
    preferredTableTheme: isTableTheme(row.preferred_table_theme) ? row.preferred_table_theme : null,
    skin: isSkinId(row.skin) ? row.skin : DEFAULT_SKIN,
    avatarUrl: row.avatar_url ?? null,
    nameStyle: isNameStyleId(row.name_style) ? row.name_style : DEFAULT_NAME_STYLE,
    playerTitle: isPlayerTitleId(row.player_title) ? row.player_title : DEFAULT_PLAYER_TITLE,
    avatarFrame: isAvatarFrameId(row.avatar_frame) ? row.avatar_frame : DEFAULT_AVATAR_FRAME,
    battleBanner: isBattleBannerId(row.battle_banner) ? row.battle_banner : DEFAULT_BATTLE_BANNER,
    battleStat: isBattleStatId(row.battle_stat) ? row.battle_stat : DEFAULT_BATTLE_STAT,
    trickFx: isTrickFxId(row.trick_fx) ? row.trick_fx : DEFAULT_TRICK_FX,
    achievements: parseAchievements(row.achievements_json),
  };
}

function mapStats(row: StatsRow): StoredStats {
  return {
    userId: row.user_id,
    gamesPlayed: Number(row.games_played),
    wins: Number(row.wins),
    losses: Number(row.losses),
    triple7Wins: Number(row.triple7_wins),
    dumpAllWins: Number(row.dump_all_wins),
    elo: Number(row.elo),
    xp: Number(row.xp),
    level: Number(row.level),
    trophies: Number(row.trophies),
  };
}

function mapTournament(row: TournamentRow): StoredTournament {
  return {
    id: row.id,
    name: row.name,
    format: row.format as TournamentFormat,
    status: row.status as TournamentStatus,
    createdBy: row.created_by,
    maxPlayers: Number(row.max_players),
    playersPerMatch: Number(row.players_per_match),
    championUserId: row.champion_user_id,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function mapTournamentPlayer(row: TournamentPlayerRow): StoredTournamentPlayer {
  return {
    tournamentId: row.tournament_id,
    userId: row.user_id,
    displayName: row.display_name,
    seed: Number(row.seed),
    eliminated: Boolean(row.eliminated),
    points: Number(row.points),
  };
}

function mapMatch(row: MatchRow): StoredMatch {
  let players: string[] = [];
  try {
    const parsed = JSON.parse(row.players_json);
    if (Array.isArray(parsed)) {
      players = parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    players = [];
  }
  return {
    id: row.id,
    tournamentId: row.tournament_id,
    round: Number(row.round),
    slot: Number(row.slot),
    status: row.status as MatchStatus,
    roomCode: row.room_code,
    winnerUserId: row.winner_user_id,
    players,
    createdAt: Number(row.created_at),
    reportedAt: row.reported_at !== null ? Number(row.reported_at) : null,
  };
}

// [MODIF] Configuration SSL adaptée à Supabase / Neon / Render sans exposer de secrets.
export function buildPgPoolConfig(connectionString: string): PoolConfig {
  let useSsl = true;
  try {
    const url = new URL(connectionString);
    const sslMode = url.searchParams.get('sslmode');
    if (sslMode === 'disable' || process.env.PGSSLMODE === 'disable') {
      useSsl = false;
    } else if (
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1') &&
      process.env.PGSSLMODE !== 'require'
    ) {
      useSsl = false;
    }
  } catch {
    useSsl = process.env.PGSSLMODE !== 'disable';
  }

  return {
    connectionString,
    max: Number(process.env.PG_POOL_MAX) || 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  };
}

/**
 * [MODIF] Stockage PostgreSQL distant (Supabase, Neon, Render Postgres) via pg.Pool.
 */
export class PostgresStore implements PersistenceStore {
  private readonly pool: pg.Pool;
  private closed = false;

  constructor(connectionString: string) {
    if (!connectionString.trim()) {
      throw new Error('DATABASE_URL manquante pour PostgresStore.');
    }
    this.pool = new Pool(buildPgPoolConfig(connectionString));
    this.pool.on('error', (err) => {
      console.error('[postgres] erreur sur client inactif :', err.message);
    });
  }

  /** Crée les tables et index si absents (idempotent). */
  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL DEFAULT '',
        device_token TEXT NOT NULL UNIQUE,
        username TEXT,
        password_hash TEXT,
        firebase_uid TEXT,
        email TEXT,
        created_at BIGINT NOT NULL,
        last_seen BIGINT NOT NULL,
        card_back TEXT NOT NULL DEFAULT 'classique',
        preferred_table_theme TEXT,
        skin TEXT NOT NULL DEFAULT 'aucun',
        avatar_url TEXT,
        name_style TEXT NOT NULL DEFAULT 'classique',
        player_title TEXT NOT NULL DEFAULT 'aucun',
        avatar_frame TEXT NOT NULL DEFAULT 'aucun',
        battle_banner TEXT NOT NULL DEFAULT 'classique',
        battle_stat TEXT NOT NULL DEFAULT 'trophies',
        trick_fx TEXT NOT NULL DEFAULT 'classique',
        achievements_json TEXT NOT NULL DEFAULT '[]'
      );

      ALTER TABLE users ADD COLUMN IF NOT EXISTS firebase_uid TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS name_style TEXT NOT NULL DEFAULT 'classique';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS player_title TEXT NOT NULL DEFAULT 'aucun';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_frame TEXT NOT NULL DEFAULT 'aucun';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS battle_banner TEXT NOT NULL DEFAULT 'classique';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS battle_stat TEXT NOT NULL DEFAULT 'trophies';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS trick_fx TEXT NOT NULL DEFAULT 'classique';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS achievements_json TEXT NOT NULL DEFAULT '[]';

      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
        ON users (LOWER(username))
        WHERE username IS NOT NULL;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid
        ON users (firebase_uid)
        WHERE firebase_uid IS NOT NULL;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
        ON users (LOWER(email))
        WHERE email IS NOT NULL;

      CREATE INDEX IF NOT EXISTS idx_users_device_token
        ON users (device_token);

      CREATE TABLE IF NOT EXISTS stats (
        user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
        games_played INTEGER NOT NULL DEFAULT 0,
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        triple7_wins INTEGER NOT NULL DEFAULT 0,
        dump_all_wins INTEGER NOT NULL DEFAULT 0,
        elo INTEGER NOT NULL DEFAULT 1000,
        xp INTEGER NOT NULL DEFAULT 0,
        level INTEGER NOT NULL DEFAULT 1,
        trophies INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_stats_leaderboard
        ON stats (trophies DESC, elo DESC, wins DESC, games_played DESC);

      CREATE TABLE IF NOT EXISTS tournaments (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        format TEXT NOT NULL,
        status TEXT NOT NULL,
        created_by TEXT NOT NULL,
        max_players INTEGER NOT NULL,
        players_per_match INTEGER NOT NULL,
        champion_user_id TEXT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tournaments_status
        ON tournaments (status, created_at);

      CREATE TABLE IF NOT EXISTS tournament_players (
        tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        seed INTEGER NOT NULL,
        eliminated BOOLEAN NOT NULL DEFAULT FALSE,
        points INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (tournament_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
        round INTEGER NOT NULL,
        slot INTEGER NOT NULL,
        status TEXT NOT NULL,
        room_code TEXT,
        winner_user_id TEXT,
        players_json TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        reported_at BIGINT
      );

      CREATE INDEX IF NOT EXISTS idx_matches_tournament
        ON matches (tournament_id, round, slot);
    `);
  }

  private async runInTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignorer une erreur de rollback si la connexion est coupée.
      }
      throw err;
    } finally {
      client.release();
    }
  }

  private async getUserByIdWithClient(
    client: PoolClient,
    userId: string,
  ): Promise<StoredUser | null> {
    const res = await client.query<UserRow>(
      `SELECT ${USER_COLS} FROM users WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  private async getStatsWithClient(
    client: PoolClient,
    userId: string,
  ): Promise<StoredStats> {
    const res = await client.query<StatsRow>(
      `SELECT ${STATS_COLS} FROM stats WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    return res.rows[0] ? mapStats(res.rows[0]) : defaultStats(userId);
  }

  private async ensureStatsRowWithClient(
    client: PoolClient,
    userId: string,
  ): Promise<StoredStats> {
    await client.query(
      `INSERT INTO stats (
        user_id, games_played, wins, losses, triple7_wins, dump_all_wins,
        elo, xp, level, trophies
      ) VALUES ($1, 0, 0, 0, 0, 0, $2, 0, 1, $3)
      ON CONFLICT (user_id) DO NOTHING`,
      [userId, ELO_DEFAULT, TROPHY_DEFAULT],
    );
    return this.getStatsWithClient(client, userId);
  }

  async getUserByToken(deviceToken: string): Promise<StoredUser | null> {
    const res = await this.pool.query<UserRow>(
      `SELECT ${USER_COLS} FROM users WHERE device_token = $1 LIMIT 1`,
      [deviceToken],
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async getUserById(userId: string): Promise<StoredUser | null> {
    const res = await this.pool.query<UserRow>(
      `SELECT ${USER_COLS} FROM users WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async getUserByUsername(username: string): Promise<StoredUser | null> {
    const res = await this.pool.query<UserRow>(
      `SELECT ${USER_COLS} FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
      [username],
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async getUserByFirebaseUid(firebaseUid: string): Promise<StoredUser | null> {
    const clean = firebaseUid.trim();
    if (!clean) return null;
    const res = await this.pool.query<UserRow>(
      `SELECT ${USER_COLS} FROM users WHERE firebase_uid = $1 LIMIT 1`,
      [clean],
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async getUserByEmail(email: string): Promise<StoredUser | null> {
    const clean = email.trim().toLowerCase();
    if (!clean) return null;
    const res = await this.pool.query<UserRow>(
      `SELECT ${USER_COLS} FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [clean],
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async createGuestUser(input: {
    userId: string;
    deviceToken: string;
    displayName?: string;
  }): Promise<StoredUser> {
    const now = Date.now();
    const displayName = input.displayName ?? '';
    return this.runInTransaction(async (client) => {
      await client.query(
        `INSERT INTO users (
          user_id, display_name, device_token, username, password_hash,
          firebase_uid, email, created_at, last_seen, card_back, preferred_table_theme, skin,
          avatar_url, name_style, player_title, avatar_frame,
          battle_banner, battle_stat, trick_fx, achievements_json
        ) VALUES ($1, $2, $3, NULL, NULL, NULL, NULL, $4, $5, $6, NULL, $7, NULL, $8, $9, $10, $11, $12, $13, '[]')`,
        [
          input.userId,
          displayName,
          input.deviceToken,
          now,
          now,
          DEFAULT_CARD_BACK,
          DEFAULT_SKIN,
          DEFAULT_NAME_STYLE,
          DEFAULT_PLAYER_TITLE,
          DEFAULT_AVATAR_FRAME,
          DEFAULT_BATTLE_BANNER,
          DEFAULT_BATTLE_STAT,
          DEFAULT_TRICK_FX,
        ],
      );

      await client.query(
        `INSERT INTO stats (
          user_id, games_played, wins, losses, triple7_wins, dump_all_wins,
          elo, xp, level, trophies
        ) VALUES ($1, 0, 0, 0, 0, 0, $2, 0, 1, $3)
        ON CONFLICT (user_id) DO NOTHING`,
        [input.userId, ELO_DEFAULT, TROPHY_DEFAULT],
      );

      return {
        userId: input.userId,
        displayName,
        deviceToken: input.deviceToken,
        username: null,
        passwordHash: null,
        firebaseUid: null,
        email: null,
        createdAt: now,
        lastSeen: now,
        cardBack: DEFAULT_CARD_BACK,
        preferredTableTheme: null,
        skin: DEFAULT_SKIN,
        avatarUrl: null,
        nameStyle: DEFAULT_NAME_STYLE,
        playerTitle: DEFAULT_PLAYER_TITLE,
        avatarFrame: DEFAULT_AVATAR_FRAME,
        battleBanner: DEFAULT_BATTLE_BANNER,
        battleStat: DEFAULT_BATTLE_STAT,
        trickFx: DEFAULT_TRICK_FX,
        achievements: [],
      };
    });
  }

  async upsertUser(user: StoredUser): Promise<StoredUser> {
    return this.runInTransaction(async (client) => {
      const existing = await this.getUserByIdWithClient(client, user.userId);
      const createdAt = existing ? existing.createdAt : user.createdAt;
      const firebaseUid =
        user.firebaseUid !== undefined ? user.firebaseUid : (existing?.firebaseUid ?? null);
      const normalizedEmail =
        user.email !== undefined
          ? user.email
            ? user.email.trim().toLowerCase()
            : null
          : (existing?.email ?? null);
      const cardBack = existing
        ? existing.cardBack
        : isCardBackId(user.cardBack)
          ? user.cardBack
          : DEFAULT_CARD_BACK;
      const preferredTableTheme = existing
        ? existing.preferredTableTheme
        : isTableTheme(user.preferredTableTheme)
          ? user.preferredTableTheme
          : null;
      const skin = existing
        ? existing.skin
        : isSkinId(user.skin)
          ? user.skin
          : DEFAULT_SKIN;
      const avatarUrl = existing ? (existing.avatarUrl ?? null) : (user.avatarUrl ?? null);
      const nameStyle = existing
        ? (existing.nameStyle ?? DEFAULT_NAME_STYLE)
        : isNameStyleId(user.nameStyle)
          ? user.nameStyle
          : DEFAULT_NAME_STYLE;
      const playerTitle = existing
        ? (existing.playerTitle ?? DEFAULT_PLAYER_TITLE)
        : isPlayerTitleId(user.playerTitle)
          ? user.playerTitle
          : DEFAULT_PLAYER_TITLE;
      const avatarFrame = existing
        ? (existing.avatarFrame ?? DEFAULT_AVATAR_FRAME)
        : isAvatarFrameId(user.avatarFrame)
          ? user.avatarFrame
          : DEFAULT_AVATAR_FRAME;
      const battleBanner = existing
        ? (existing.battleBanner ?? DEFAULT_BATTLE_BANNER)
        : isBattleBannerId(user.battleBanner)
          ? user.battleBanner
          : DEFAULT_BATTLE_BANNER;
      const battleStat = existing
        ? (existing.battleStat ?? DEFAULT_BATTLE_STAT)
        : isBattleStatId(user.battleStat)
          ? user.battleStat
          : DEFAULT_BATTLE_STAT;
      const trickFx = existing
        ? (existing.trickFx ?? DEFAULT_TRICK_FX)
        : isTrickFxId(user.trickFx)
          ? user.trickFx
          : DEFAULT_TRICK_FX;
      const achievements = existing
        ? (existing.achievements ?? [])
        : (user.achievements ?? []).filter(isAchievementId);

      await client.query(
        `INSERT INTO users (
          user_id, display_name, device_token, username, password_hash,
          firebase_uid, email, created_at, last_seen, card_back, preferred_table_theme, skin,
          avatar_url, name_style, player_title, avatar_frame,
          battle_banner, battle_stat, trick_fx, achievements_json
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
        ON CONFLICT (user_id) DO UPDATE SET
          display_name = EXCLUDED.display_name,
          device_token = EXCLUDED.device_token,
          username = EXCLUDED.username,
          password_hash = EXCLUDED.password_hash,
          firebase_uid = EXCLUDED.firebase_uid,
          email = EXCLUDED.email,
          last_seen = EXCLUDED.last_seen`,
        [
          user.userId,
          user.displayName,
          user.deviceToken,
          user.username,
          user.passwordHash,
          firebaseUid,
          normalizedEmail,
          createdAt,
          user.lastSeen,
          cardBack,
          preferredTableTheme,
          skin,
          avatarUrl,
          nameStyle,
          playerTitle,
          avatarFrame,
          battleBanner,
          battleStat,
          trickFx,
          JSON.stringify(achievements),
        ],
      );

      await client.query(
        `INSERT INTO stats (
          user_id, games_played, wins, losses, triple7_wins, dump_all_wins,
          elo, xp, level, trophies
        ) VALUES ($1, 0, 0, 0, 0, 0, $2, 0, 1, $3)
        ON CONFLICT (user_id) DO NOTHING`,
        [user.userId, ELO_DEFAULT, TROPHY_DEFAULT],
      );

      return (await this.getUserByIdWithClient(client, user.userId))!;
    });
  }

  async setDisplayName(userId: string, displayName: string): Promise<void> {
    await this.pool.query(
      'UPDATE users SET display_name = $1, last_seen = $2 WHERE user_id = $3',
      [displayName, Date.now(), userId],
    );
  }

  async touchUser(userId: string, lastSeen: number = Date.now()): Promise<void> {
    await this.pool.query('UPDATE users SET last_seen = $1 WHERE user_id = $2', [
      lastSeen,
      userId,
    ]);
  }

  async setCredentials(userId: string, username: string, passwordHash: string): Promise<void> {
    const existing = await this.getUserByUsername(username);
    if (existing && existing.userId !== userId) {
      throw new Error('USERNAME_TAKEN');
    }
    await this.pool.query(
      'UPDATE users SET username = $1, password_hash = $2, last_seen = $3 WHERE user_id = $4',
      [username, passwordHash, Date.now(), userId],
    );
  }

  async setFirebaseIdentity(
    userId: string,
    firebaseUid: string,
    email: string | null,
  ): Promise<void> {
    const cleanUid = firebaseUid.trim();
    const cleanEmail = email ? email.trim().toLowerCase() : null;
    await this.runInTransaction(async (client) => {
      const uidRes = await client.query<{ user_id: string }>(
        'SELECT user_id FROM users WHERE firebase_uid = $1 LIMIT 1',
        [cleanUid],
      );
      if (uidRes.rows[0] && uidRes.rows[0].user_id !== userId) {
        throw new Error('FIREBASE_UID_TAKEN');
      }
      if (cleanEmail) {
        const emailRes = await client.query<{ user_id: string }>(
          'SELECT user_id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
          [cleanEmail],
        );
        if (emailRes.rows[0] && emailRes.rows[0].user_id !== userId) {
          throw new Error('EMAIL_TAKEN');
        }
      }
      await client.query(
        'UPDATE users SET firebase_uid = $1, email = $2, last_seen = $3 WHERE user_id = $4',
        [cleanUid, cleanEmail, Date.now(), userId],
      );
    });
  }

  async deleteUser(userId: string): Promise<boolean> {
    return this.runInTransaction(async (client) => {
      await client.query(
        'UPDATE tournaments SET champion_user_id = NULL WHERE champion_user_id = $1',
        [userId],
      );
      await client.query(
        'UPDATE matches SET winner_user_id = NULL WHERE winner_user_id = $1',
        [userId],
      );
      const res = await client.query('DELETE FROM users WHERE user_id = $1', [userId]);
      return (res.rowCount ?? 0) > 0;
    });
  }

  async getStats(userId: string): Promise<StoredStats> {
    const res = await this.pool.query<StatsRow>(
      `SELECT ${STATS_COLS} FROM stats WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    return res.rows[0] ? mapStats(res.rows[0]) : defaultStats(userId);
  }

  async setCardBack(userId: string, cardBack: CardBackId): Promise<void> {
    await this.pool.query('UPDATE users SET card_back = $1 WHERE user_id = $2', [
      cardBack,
      userId,
    ]);
  }

  async setSkin(userId: string, skin: SkinId): Promise<void> {
    await this.pool.query('UPDATE users SET skin = $1 WHERE user_id = $2', [skin, userId]);
  }

  async setPreferredTableTheme(userId: string, theme: TableTheme | null): Promise<void> {
    await this.pool.query('UPDATE users SET preferred_table_theme = $1 WHERE user_id = $2', [
      theme,
      userId,
    ]);
  }

  async setAvatarUrl(userId: string, avatarUrl: string | null): Promise<void> {
    await this.pool.query(
      'UPDATE users SET avatar_url = $1, last_seen = $2 WHERE user_id = $3',
      [avatarUrl, Date.now(), userId],
    );
  }

  async setNameStyle(userId: string, nameStyle: NameStyleId): Promise<void> {
    await this.pool.query('UPDATE users SET name_style = $1 WHERE user_id = $2', [
      nameStyle,
      userId,
    ]);
  }

  async setPlayerTitle(userId: string, playerTitle: PlayerTitleId): Promise<void> {
    await this.pool.query('UPDATE users SET player_title = $1 WHERE user_id = $2', [
      playerTitle,
      userId,
    ]);
  }

  async setAvatarFrame(userId: string, avatarFrame: AvatarFrameId): Promise<void> {
    await this.pool.query('UPDATE users SET avatar_frame = $1 WHERE user_id = $2', [
      avatarFrame,
      userId,
    ]);
  }

  async setBattleBanner(userId: string, battleBanner: BattleBannerId): Promise<void> {
    await this.pool.query('UPDATE users SET battle_banner = $1 WHERE user_id = $2', [
      battleBanner,
      userId,
    ]);
  }

  async setBattleStat(userId: string, battleStat: BattleStatId): Promise<void> {
    await this.pool.query('UPDATE users SET battle_stat = $1 WHERE user_id = $2', [
      battleStat,
      userId,
    ]);
  }

  async setTrickFx(userId: string, trickFx: TrickFxId): Promise<void> {
    await this.pool.query('UPDATE users SET trick_fx = $1 WHERE user_id = $2', [
      trickFx,
      userId,
    ]);
  }

  async restoreProfileSnapshot(
    userId: string,
    input: ProfileRestoreInput,
  ): Promise<{ user: StoredUser; stats: StoredStats } | null> {
    const clamp = (v: unknown, min: number, max: number, fb: number): number => {
      const n = typeof v === 'number' ? v : Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : fb;
    };

    return this.runInTransaction(async (client) => {
      const existing = await this.getUserByIdWithClient(client, userId);
      if (!existing) return null;

      const curStats = await this.ensureStatsRowWithClient(client, userId);
      const isFreshServerProfile = curStats.gamesPlayed === 0;

      const gamesPlayed = Math.max(curStats.gamesPlayed, clamp(input.gamesPlayed, 0, 1_000_000, 0));
      const wins = Math.max(curStats.wins, clamp(input.wins, 0, 1_000_000, 0));
      const losses = Math.max(curStats.losses, clamp(input.losses, 0, 1_000_000, 0));
      const triple7Wins = Math.max(curStats.triple7Wins, clamp(input.triple7Wins, 0, 1_000_000, 0));
      const dumpAllWins = Math.max(curStats.dumpAllWins, clamp(input.dumpAllWins, 0, 1_000_000, 0));
      const xp = Math.max(curStats.xp, clamp(input.xp, 0, 100_000_000, 0));
      const level = levelFromXp(xp);
      const trophies = isFreshServerProfile
        ? clamp(input.trophies, 0, 1_000_000, curStats.trophies)
        : Math.max(curStats.trophies, clamp(input.trophies, 0, 1_000_000, 0));
      const elo =
        isFreshServerProfile && curStats.elo === ELO_DEFAULT && input.elo !== undefined
          ? clamp(input.elo, 100, 10_000, ELO_DEFAULT)
          : curStats.elo;

      const mergedAch = new Set<AchievementId>(existing.achievements ?? []);
      if (Array.isArray(input.achievements)) {
        for (const a of input.achievements) {
          if (isAchievementId(a)) mergedAch.add(a);
        }
      }
      if (triple7Wins >= 1) mergedAch.add('triple_7_win');
      if (dumpAllWins >= 1) mergedAch.add('dump_all_5');
      if (wins >= 25) mergedAch.add('wins_25');
      if (gamesPlayed >= 50) mergedAch.add('games_50');
      const achievements = Array.from(mergedAch);

      const cleanName = input.displayName ? sanitizeDisplayText(input.displayName).slice(0, 20) : '';
      const displayName =
        cleanName && (!existing.displayName || isFreshServerProfile)
          ? cleanName
          : existing.displayName;

      const cardBack: CardBackId =
        isCardBackId(input.cardBack) &&
        (isFreshServerProfile || existing.cardBack === DEFAULT_CARD_BACK) &&
        isCosmeticUnlocked('card_back', input.cardBack, level, achievements)
          ? input.cardBack
          : existing.cardBack;

      const preferredTableTheme: TableTheme | null =
        isTableTheme(input.preferredTableTheme) &&
        (isFreshServerProfile || existing.preferredTableTheme === null) &&
        isCosmeticUnlocked('table_theme', input.preferredTableTheme, level, achievements)
          ? input.preferredTableTheme
          : existing.preferredTableTheme;

      const skin: SkinId =
        isSkinId(input.skin) &&
        (isFreshServerProfile || existing.skin === DEFAULT_SKIN) &&
        isCosmeticUnlocked('skin', input.skin, level, achievements)
          ? input.skin
          : existing.skin;

      const nameStyle: NameStyleId =
        isNameStyleId(input.nameStyle) &&
        (isFreshServerProfile || (existing.nameStyle ?? DEFAULT_NAME_STYLE) === DEFAULT_NAME_STYLE) &&
        isCosmeticUnlocked('name_style', input.nameStyle, level, achievements)
          ? input.nameStyle
          : (existing.nameStyle ?? DEFAULT_NAME_STYLE);

      const playerTitle: PlayerTitleId =
        isPlayerTitleId(input.playerTitle) &&
        (isFreshServerProfile ||
          (existing.playerTitle ?? DEFAULT_PLAYER_TITLE) === DEFAULT_PLAYER_TITLE) &&
        isCosmeticUnlocked('player_title', input.playerTitle, level, achievements)
          ? input.playerTitle
          : (existing.playerTitle ?? DEFAULT_PLAYER_TITLE);

      const avatarFrame: AvatarFrameId =
        isAvatarFrameId(input.avatarFrame) &&
        (isFreshServerProfile ||
          (existing.avatarFrame ?? DEFAULT_AVATAR_FRAME) === DEFAULT_AVATAR_FRAME) &&
        isCosmeticUnlocked('avatar_frame', input.avatarFrame, level, achievements)
          ? input.avatarFrame
          : (existing.avatarFrame ?? DEFAULT_AVATAR_FRAME);

      const battleBanner: BattleBannerId =
        isBattleBannerId(input.battleBanner) &&
        (isFreshServerProfile ||
          (existing.battleBanner ?? DEFAULT_BATTLE_BANNER) === DEFAULT_BATTLE_BANNER) &&
        isCosmeticUnlocked('battle_banner', input.battleBanner, level, achievements)
          ? input.battleBanner
          : (existing.battleBanner ?? DEFAULT_BATTLE_BANNER);

      const battleStat: BattleStatId =
        isBattleStatId(input.battleStat) &&
        (isFreshServerProfile ||
          (existing.battleStat ?? DEFAULT_BATTLE_STAT) === DEFAULT_BATTLE_STAT) &&
        isCosmeticUnlocked('battle_stat', input.battleStat, level, achievements)
          ? input.battleStat
          : (existing.battleStat ?? DEFAULT_BATTLE_STAT);

      const trickFx: TrickFxId =
        isTrickFxId(input.trickFx) &&
        (isFreshServerProfile || (existing.trickFx ?? DEFAULT_TRICK_FX) === DEFAULT_TRICK_FX) &&
        isCosmeticUnlocked('trick_fx', input.trickFx, level, achievements)
          ? input.trickFx
          : (existing.trickFx ?? DEFAULT_TRICK_FX);

      let avatarUrl = existing.avatarUrl ?? null;
      if (input.avatarUrl && (!avatarUrl || isFreshServerProfile)) {
        const res = validateAvatarUrl(input.avatarUrl);
        if (res.ok && res.value) avatarUrl = res.value;
      }

      await client.query(
        `UPDATE users SET
          display_name = $1,
          card_back = $2,
          preferred_table_theme = $3,
          skin = $4,
          avatar_url = $5,
          name_style = $6,
          player_title = $7,
          avatar_frame = $8,
          battle_banner = $9,
          battle_stat = $10,
          trick_fx = $11,
          achievements_json = $12,
          last_seen = $13
        WHERE user_id = $14`,
        [
          displayName,
          cardBack,
          preferredTableTheme,
          skin,
          avatarUrl,
          nameStyle,
          playerTitle,
          avatarFrame,
          battleBanner,
          battleStat,
          trickFx,
          JSON.stringify(achievements),
          Date.now(),
          userId,
        ],
      );

      await client.query(
        `UPDATE stats SET
          games_played = $1,
          wins = $2,
          losses = $3,
          triple7_wins = $4,
          dump_all_wins = $5,
          elo = $6,
          xp = $7,
          level = $8,
          trophies = $9
        WHERE user_id = $10`,
        [gamesPlayed, wins, losses, triple7Wins, dumpAllWins, elo, xp, level, trophies, userId],
      );

      const nextUser = (await this.getUserByIdWithClient(client, userId))!;
      const nextStats = await this.getStatsWithClient(client, userId);
      return { user: nextUser, stats: nextStats };
    });
  }

  async recordGameResult(input: GameResultInput): Promise<GameRewards> {
    return this.runInTransaction(async (client) => {
      const winnerExists =
        !!input.winnerUserId &&
        (await this.getUserByIdWithClient(client, input.winnerUserId)) !== null;
      const winnerUserId = winnerExists ? input.winnerUserId : null;

      const validParticipantIds: string[] = [];
      const validParticipants: { userId: string; eliminated: boolean }[] = [];

      for (const p of input.participants) {
        if (!p.userId || !(await this.getUserByIdWithClient(client, p.userId))) continue;
        validParticipantIds.push(p.userId);
        validParticipants.push({ userId: p.userId, eliminated: !!p.eliminated });

        await this.ensureStatsRowWithClient(client, p.userId);
        const isWinner = p.userId === winnerUserId;
        await client.query(
          `UPDATE stats SET
            games_played = games_played + 1,
            wins = wins + $1,
            losses = losses + $2,
            triple7_wins = triple7_wins + $3,
            dump_all_wins = dump_all_wins + $4
          WHERE user_id = $5`,
          [
            isWinner ? 1 : 0,
            isWinner ? 0 : 1,
            isWinner && input.winReason === 'triple_7' ? 1 : 0,
            isWinner && input.winReason === 'dump_all' ? 1 : 0,
            p.userId,
          ],
        );
      }

      if (validParticipantIds.length >= 2) {
        const eloEntries = [];
        for (const userId of validParticipantIds) {
          eloEntries.push({
            userId,
            rating: (await this.ensureStatsRowWithClient(client, userId)).elo,
          });
        }
        const eloUpdates = computeEloUpdates(eloEntries, winnerUserId);
        for (const [userId, rating] of eloUpdates) {
          await client.query('UPDATE stats SET elo = $1 WHERE user_id = $2', [rating, userId]);
        }
      }

      const xp: XpAward[] = [];
      if (validParticipants.length >= 2) {
        const tableSize = validParticipants.length;
        for (const p of validParticipants) {
          const s = await this.ensureStatsRowWithClient(client, p.userId);
          const previousXp = s.xp;
          const previousLevel = levelFromXp(previousXp);
          const xpGained = computeGameXp({
            isWinner: p.userId === winnerUserId,
            winReason: input.winReason,
            eliminated: p.eliminated,
            tableSize,
          });
          const nextXp = previousXp + xpGained;
          const level = levelFromXp(nextXp);
          await client.query('UPDATE stats SET xp = $1, level = $2 WHERE user_id = $3', [
            nextXp,
            level,
            p.userId,
          ]);
          xp.push({
            userId: p.userId,
            xpGained,
            previousXp,
            xp: nextXp,
            previousLevel,
            level,
            leveledUp: level > previousLevel,
            progression: progressForXp(nextXp),
            unlocked: cosmeticsUnlockedBetween(previousLevel, level),
          });
        }
      }

      const trophies: TrophyAward[] = [];
      if (validParticipantIds.length >= 2) {
        const trophyEntries = [];
        for (const userId of validParticipantIds) {
          trophyEntries.push({
            userId,
            trophies: (await this.ensureStatsRowWithClient(client, userId)).trophies,
          });
        }
        const known = new Set(validParticipantIds);
        const specialMove = input.specialMove ?? null;
        const adjustments: TrophyAdjustment[] =
          specialMove && known.has(specialMove.authorUserId)
            ? [
                {
                  authorUserId: specialMove.authorUserId,
                  bonus: specialMove.authorBonus,
                  targetUserIds: specialMove.targetUserIds.filter((id) => known.has(id)),
                  penalty: specialMove.targetPenalty,
                  source: specialMove.kind,
                },
              ]
            : [];

        const changes = computeTrophyChanges(trophyEntries, winnerUserId, adjustments);
        for (const c of changes) {
          await client.query('UPDATE stats SET trophies = $1 WHERE user_id = $2', [
            c.trophies,
            c.userId,
          ]);
          trophies.push({
            userId: c.userId,
            previousTrophies: c.previousTrophies,
            trophies: c.trophies,
            delta: c.delta,
            baseDelta: c.baseDelta,
            specialDelta: c.specialDelta,
            previousRank: c.previousRank,
            rank: c.rank,
            rankChanged: c.rankChanged,
            promoted: c.promoted,
            specialMove,
          });
        }
      }

      for (const userId of validParticipantIds) {
        const storedUser = await this.getUserByIdWithClient(client, userId);
        if (!storedUser) continue;
        const updatedStats = await this.getStatsWithClient(client, userId);
        const evalResult = evaluateUnlockedAchievements(
          updatedStats,
          storedUser.achievements ?? [],
          {
            isWinner: userId === winnerUserId,
            winReason: input.winReason,
            didSpecialMove: input.specialMove?.authorUserId === userId,
          },
        );
        if (evalResult.newlyUnlocked.length > 0) {
          await client.query('UPDATE users SET achievements_json = $1 WHERE user_id = $2', [
            JSON.stringify(evalResult.all),
            userId,
          ]);
          const xpAward = xp.find((a) => a.userId === userId);
          if (xpAward) {
            for (const c of evalResult.newlyUnlockedCosmetics) {
              if (!xpAward.unlocked.some((u) => u.kind === c.kind && u.id === c.id)) {
                xpAward.unlocked.push(c);
              }
            }
          }
        }
      }

      return { xp, trophies };
    });
  }

  async incrementStats(
    userId: string,
    delta: Partial<Omit<StoredStats, 'userId'>>,
  ): Promise<void> {
    await this.runInTransaction(async (client) => {
      if (!(await this.getUserByIdWithClient(client, userId))) return;
      await this.ensureStatsRowWithClient(client, userId);
      await client.query(
        `UPDATE stats SET
          games_played = games_played + $1,
          wins = wins + $2,
          losses = losses + $3,
          triple7_wins = triple7_wins + $4,
          dump_all_wins = dump_all_wins + $5
        WHERE user_id = $6`,
        [
          delta.gamesPlayed ?? 0,
          delta.wins ?? 0,
          delta.losses ?? 0,
          delta.triple7Wins ?? 0,
          delta.dumpAllWins ?? 0,
          userId,
        ],
      );
    });
  }

  async getLeaderboard(limit: number): Promise<LeaderboardEntry[]> {
    const raw = Number.isFinite(limit) ? Math.floor(limit) : 10;
    const n = Math.max(1, Math.min(100, raw || 10));
    const res = await this.pool.query<{
      user_id: string;
      display_name: string;
      avatar_url: string | null;
      name_style: string | null;
      player_title: string | null;
      avatar_frame: string | null;
      elo: number;
      wins: number;
      games_played: number;
      trophies: number;
    }>(
      `SELECT
        u.user_id,
        u.display_name,
        u.avatar_url,
        u.name_style,
        u.player_title,
        u.avatar_frame,
        s.elo,
        s.wins,
        s.games_played,
        s.trophies
      FROM stats s
      JOIN users u ON u.user_id = s.user_id
      ORDER BY s.trophies DESC, s.elo DESC, s.wins DESC, s.games_played DESC
      LIMIT $1`,
      [n],
    );

    return res.rows.map((r) => {
      const trophies = Number(r.trophies ?? TROPHY_DEFAULT);
      return {
        userId: r.user_id,
        displayName: r.display_name || 'Invité',
        elo: Number(r.elo ?? ELO_DEFAULT),
        wins: Number(r.wins),
        gamesPlayed: Number(r.games_played),
        trophies,
        rank: rankForTrophies(trophies),
        avatarUrl: r.avatar_url ?? null,
        nameStyle: isNameStyleId(r.name_style) ? r.name_style : DEFAULT_NAME_STYLE,
        playerTitle: isPlayerTitleId(r.player_title) ? r.player_title : DEFAULT_PLAYER_TITLE,
        avatarFrame: isAvatarFrameId(r.avatar_frame) ? r.avatar_frame : DEFAULT_AVATAR_FRAME,
      };
    });
  }

  async createTournament(input: CreateTournamentInput): Promise<StoredTournament> {
    const now = Date.now();
    await this.pool.query(
      `INSERT INTO tournaments (
        id, name, format, status, created_by, max_players,
        players_per_match, champion_user_id, created_at, updated_at
      ) VALUES ($1, $2, $3, 'registration', $4, $5, $6, NULL, $7, $8)`,
      [
        input.id,
        input.name,
        input.format,
        input.createdBy,
        input.maxPlayers,
        input.playersPerMatch,
        now,
        now,
      ],
    );

    return {
      id: input.id,
      name: input.name,
      format: input.format,
      status: 'registration',
      createdBy: input.createdBy,
      maxPlayers: input.maxPlayers,
      playersPerMatch: input.playersPerMatch,
      championUserId: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  async getTournament(tournamentId: string): Promise<StoredTournament | null> {
    const res = await this.pool.query<TournamentRow>(
      `SELECT ${TOURNAMENT_COLS} FROM tournaments WHERE id = $1 LIMIT 1`,
      [tournamentId],
    );
    return res.rows[0] ? mapTournament(res.rows[0]) : null;
  }

  async listOpenTournaments(limit = 50): Promise<StoredTournament[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 50));
    const res = await this.pool.query<TournamentRow>(
      `SELECT ${TOURNAMENT_COLS} FROM tournaments
      WHERE status = 'registration'
      ORDER BY created_at DESC
      LIMIT $1`,
      [safeLimit],
    );
    return res.rows.map(mapTournament);
  }

  async addTournamentPlayer(player: StoredTournamentPlayer): Promise<void> {
    await this.pool.query(
      `INSERT INTO tournament_players (
        tournament_id, user_id, display_name, seed, eliminated, points
      ) VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (tournament_id, user_id) DO NOTHING`,
      [
        player.tournamentId,
        player.userId,
        player.displayName,
        player.seed,
        Boolean(player.eliminated),
        player.points,
      ],
    );
  }

  async removeTournamentPlayer(tournamentId: string, userId: string): Promise<void> {
    await this.pool.query(
      'DELETE FROM tournament_players WHERE tournament_id = $1 AND user_id = $2',
      [tournamentId, userId],
    );
  }

  async getTournamentPlayers(tournamentId: string): Promise<StoredTournamentPlayer[]> {
    const res = await this.pool.query<TournamentPlayerRow>(
      `SELECT ${TOURNAMENT_PLAYER_COLS} FROM tournament_players
      WHERE tournament_id = $1
      ORDER BY seed ASC`,
      [tournamentId],
    );
    return res.rows.map(mapTournamentPlayer);
  }

  async setTournamentStatus(
    tournamentId: string,
    status: TournamentStatus,
    championUserId?: string | null,
  ): Promise<void> {
    const now = Date.now();
    if (championUserId !== undefined) {
      await this.pool.query(
        'UPDATE tournaments SET status = $1, champion_user_id = $2, updated_at = $3 WHERE id = $4',
        [status, championUserId, now, tournamentId],
      );
    } else {
      await this.pool.query(
        'UPDATE tournaments SET status = $1, updated_at = $2 WHERE id = $3',
        [status, now, tournamentId],
      );
    }
  }

  async saveMatch(match: StoredMatch): Promise<void> {
    await this.pool.query(
      `INSERT INTO matches (
        id, tournament_id, round, slot, status, room_code,
        winner_user_id, players_json, created_at, reported_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (id) DO NOTHING`,
      [
        match.id,
        match.tournamentId,
        match.round,
        match.slot,
        match.status,
        match.roomCode,
        match.winnerUserId,
        JSON.stringify(match.players),
        match.createdAt,
        match.reportedAt,
      ],
    );
  }

  async updateMatch(match: StoredMatch): Promise<void> {
    await this.pool.query(
      `UPDATE matches SET
        status = $1,
        room_code = $2,
        winner_user_id = $3,
        reported_at = $4
      WHERE id = $5`,
      [match.status, match.roomCode, match.winnerUserId, match.reportedAt, match.id],
    );
  }

  async getMatchesForTournament(tournamentId: string): Promise<StoredMatch[]> {
    const res = await this.pool.query<MatchRow>(
      `SELECT ${MATCH_COLS} FROM matches
      WHERE tournament_id = $1
      ORDER BY round ASC, slot ASC`,
      [tournamentId],
    );
    return res.rows.map(mapMatch);
  }

  async setMatchResult(
    matchId: string,
    winnerUserId: string | null,
    reportedAt: number,
  ): Promise<void> {
    let winner: string | null = null;
    if (winnerUserId) {
      const user = await this.getUserById(winnerUserId);
      if (user) winner = winnerUserId;
    }
    await this.pool.query(
      `UPDATE matches SET
        status = 'reported',
        winner_user_id = $1,
        reported_at = $2
      WHERE id = $3`,
      [winner, reportedAt, matchId],
    );
  }

  async updateStandings(
    tournamentId: string,
    userId: string,
    update: { points?: number; eliminated?: boolean },
  ): Promise<void> {
    await this.runInTransaction(async (client) => {
      if (update.points !== undefined) {
        await client.query(
          'UPDATE tournament_players SET points = $1 WHERE tournament_id = $2 AND user_id = $3',
          [update.points, tournamentId, userId],
        );
      }
      if (update.eliminated !== undefined) {
        await client.query(
          'UPDATE tournament_players SET eliminated = $1 WHERE tournament_id = $2 AND user_id = $3',
          [Boolean(update.eliminated), tournamentId, userId],
        );
      }
    });
  }

  async loadActiveTournaments(): Promise<StoredTournamentFull[]> {
    const res = await this.pool.query<TournamentRow>(
      `SELECT ${TOURNAMENT_COLS} FROM tournaments
      WHERE status IN ('registration', 'in_progress')
      ORDER BY created_at ASC`,
    );

    const out: StoredTournamentFull[] = [];
    for (const row of res.rows) {
      const tournament = mapTournament(row);
      const [players, matches] = await Promise.all([
        this.getTournamentPlayers(tournament.id),
        this.getMatchesForTournament(tournament.id),
      ]);
      out.push({ tournament, players, matches });
    }
    return out;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.pool.end();
  }
}
