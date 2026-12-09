import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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

export interface SqliteStoreOptions {
  /**
   * Chemin SQLite ou `':memory:'` (défaut : `process.env.DB_PATH` ou `./data/la-mappe.db`).
   */
  filename?: string;
}

// [MODIF] Colonnes explicites pour éviter tout SELECT * inutile.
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
  created_at: number;
  last_seen: number;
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
  games_played: number;
  wins: number;
  losses: number;
  triple7_wins: number;
  dump_all_wins: number;
  elo: number;
  xp: number;
  level: number;
  trophies: number;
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
  created_at: number;
  updated_at: number;
}

interface TournamentPlayerRow {
  tournament_id: string;
  user_id: string;
  display_name: string;
  seed: number;
  eliminated: number;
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
  created_at: number;
  reported_at: number | null;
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

/**
 * Stockage SQLite local (mode développement ou secours sans DATABASE_URL).
 */
export class SqliteStore implements PersistenceStore {
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(options: SqliteStoreOptions = {}) {
    const target =
      options.filename ||
      process.env.DB_PATH ||
      path.resolve(process.cwd(), 'data', 'la-mappe.db');

    if (target !== ':memory:') {
      mkdirSync(path.dirname(target), { recursive: true });
    }

    this.db = new DatabaseSync(target);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    if (target !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA synchronous = NORMAL;');
    }

    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL DEFAULT '',
        device_token TEXT NOT NULL UNIQUE,
        username TEXT UNIQUE COLLATE NOCASE,
        password_hash TEXT,
        firebase_uid TEXT,
        email TEXT,
        created_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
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

      CREATE INDEX IF NOT EXISTS idx_users_device_token ON users(device_token);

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
        ON stats(trophies DESC, elo DESC, wins DESC, games_played DESC);

      CREATE TABLE IF NOT EXISTS tournaments (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        format TEXT NOT NULL,
        status TEXT NOT NULL,
        created_by TEXT NOT NULL,
        max_players INTEGER NOT NULL,
        players_per_match INTEGER NOT NULL,
        champion_user_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tournaments_status ON tournaments(status, created_at);

      CREATE TABLE IF NOT EXISTS tournament_players (
        tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        seed INTEGER NOT NULL,
        eliminated INTEGER NOT NULL DEFAULT 0,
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
        created_at INTEGER NOT NULL,
        reported_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_id, round, slot);
    `);

    const cols = this.db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === 'firebase_uid')) {
      this.db.exec('ALTER TABLE users ADD COLUMN firebase_uid TEXT;');
    }
    if (!cols.some((c) => c.name === 'email')) {
      this.db.exec('ALTER TABLE users ADD COLUMN email TEXT;');
    }
    if (!cols.some((c) => c.name === 'avatar_url')) {
      this.db.exec('ALTER TABLE users ADD COLUMN avatar_url TEXT;');
    }
    if (!cols.some((c) => c.name === 'name_style')) {
      this.db.exec("ALTER TABLE users ADD COLUMN name_style TEXT NOT NULL DEFAULT 'classique';");
    }
    if (!cols.some((c) => c.name === 'player_title')) {
      this.db.exec("ALTER TABLE users ADD COLUMN player_title TEXT NOT NULL DEFAULT 'aucun';");
    }
    if (!cols.some((c) => c.name === 'avatar_frame')) {
      this.db.exec("ALTER TABLE users ADD COLUMN avatar_frame TEXT NOT NULL DEFAULT 'aucun';");
    }
    if (!cols.some((c) => c.name === 'battle_banner')) {
      this.db.exec("ALTER TABLE users ADD COLUMN battle_banner TEXT NOT NULL DEFAULT 'classique';");
    }
    if (!cols.some((c) => c.name === 'battle_stat')) {
      this.db.exec("ALTER TABLE users ADD COLUMN battle_stat TEXT NOT NULL DEFAULT 'trophies';");
    }
    if (!cols.some((c) => c.name === 'trick_fx')) {
      this.db.exec("ALTER TABLE users ADD COLUMN trick_fx TEXT NOT NULL DEFAULT 'classique';");
    }
    if (!cols.some((c) => c.name === 'achievements_json')) {
      this.db.exec("ALTER TABLE users ADD COLUMN achievements_json TEXT NOT NULL DEFAULT '[]';");
    }
    this.db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid
        ON users(firebase_uid)
        WHERE firebase_uid IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
        ON users(LOWER(email))
        WHERE email IS NOT NULL;
    `);
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignorer si la connexion est déjà annulée.
      }
      throw err;
    }
  }

  private getUserByIdSync(userId: string): StoredUser | null {
    const row = this.db
      .prepare(`SELECT ${USER_COLS} FROM users WHERE user_id = ? LIMIT 1`)
      .get(userId) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  private getUserByUsernameSync(username: string): StoredUser | null {
    const row = this.db
      .prepare(`SELECT ${USER_COLS} FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1`)
      .get(username) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  private getStatsSync(userId: string): StoredStats {
    const row = this.db
      .prepare(`SELECT ${STATS_COLS} FROM stats WHERE user_id = ? LIMIT 1`)
      .get(userId) as StatsRow | undefined;
    return row ? mapStats(row) : defaultStats(userId);
  }

  private ensureStatsRowSync(userId: string): StoredStats {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO stats (
          user_id, games_played, wins, losses, triple7_wins, dump_all_wins,
          elo, xp, level, trophies
        ) VALUES (?, 0, 0, 0, 0, 0, ?, 0, 1, ?)`,
      )
      .run(userId, ELO_DEFAULT, TROPHY_DEFAULT);
    return this.getStatsSync(userId);
  }

  private incrementStatsSync(
    userId: string,
    delta: Partial<Omit<StoredStats, 'userId'>>,
  ): void {
    if (!this.getUserByIdSync(userId)) return;
    this.ensureStatsRowSync(userId);
    this.db
      .prepare(
        `UPDATE stats SET
          games_played = games_played + ?,
          wins = wins + ?,
          losses = losses + ?,
          triple7_wins = triple7_wins + ?,
          dump_all_wins = dump_all_wins + ?
        WHERE user_id = ?`,
      )
      .run(
        delta.gamesPlayed ?? 0,
        delta.wins ?? 0,
        delta.losses ?? 0,
        delta.triple7Wins ?? 0,
        delta.dumpAllWins ?? 0,
        userId,
      );
  }

  async getUserByToken(deviceToken: string): Promise<StoredUser | null> {
    const row = this.db
      .prepare(`SELECT ${USER_COLS} FROM users WHERE device_token = ? LIMIT 1`)
      .get(deviceToken) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  async getUserById(userId: string): Promise<StoredUser | null> {
    return this.getUserByIdSync(userId);
  }

  private getUserByFirebaseUidSync(firebaseUid: string): StoredUser | null {
    const clean = firebaseUid.trim();
    if (!clean) return null;
    const row = this.db
      .prepare(`SELECT ${USER_COLS} FROM users WHERE firebase_uid = ? LIMIT 1`)
      .get(clean) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  private getUserByEmailSync(email: string): StoredUser | null {
    const clean = email.trim().toLowerCase();
    if (!clean) return null;
    const row = this.db
      .prepare(`SELECT ${USER_COLS} FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`)
      .get(clean) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  async getUserByUsername(username: string): Promise<StoredUser | null> {
    return this.getUserByUsernameSync(username);
  }

  async getUserByFirebaseUid(firebaseUid: string): Promise<StoredUser | null> {
    return this.getUserByFirebaseUidSync(firebaseUid);
  }

  async getUserByEmail(email: string): Promise<StoredUser | null> {
    return this.getUserByEmailSync(email);
  }

  async createGuestUser(input: {
    userId: string;
    deviceToken: string;
    displayName?: string;
  }): Promise<StoredUser> {
    const now = Date.now();
    const displayName = input.displayName ?? '';
    return this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO users (
            user_id, display_name, device_token, username, password_hash,
            firebase_uid, email, created_at, last_seen, card_back, preferred_table_theme, skin,
            avatar_url, name_style, player_title, avatar_frame,
            battle_banner, battle_stat, trick_fx, achievements_json
          ) VALUES (?, ?, ?, NULL, NULL, NULL, NULL, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, '[]')`,
        )
        .run(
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
        );

      this.db
        .prepare(
          `INSERT OR IGNORE INTO stats (
            user_id, games_played, wins, losses, triple7_wins, dump_all_wins,
            elo, xp, level, trophies
          ) VALUES (?, 0, 0, 0, 0, 0, ?, 0, 1, ?)`,
        )
        .run(input.userId, ELO_DEFAULT, TROPHY_DEFAULT);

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
    return this.runInTransaction(() => {
      const existing = this.getUserByIdSync(user.userId);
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

      this.db
        .prepare(
          `INSERT INTO users (
            user_id, display_name, device_token, username, password_hash,
            firebase_uid, email, created_at, last_seen, card_back, preferred_table_theme, skin,
            avatar_url, name_style, player_title, avatar_frame,
            battle_banner, battle_stat, trick_fx, achievements_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            display_name = excluded.display_name,
            device_token = excluded.device_token,
            username = excluded.username,
            password_hash = excluded.password_hash,
            firebase_uid = excluded.firebase_uid,
            email = excluded.email,
            last_seen = excluded.last_seen`,
        )
        .run(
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
        );

      this.db
        .prepare(
          `INSERT OR IGNORE INTO stats (
            user_id, games_played, wins, losses, triple7_wins, dump_all_wins,
            elo, xp, level, trophies
          ) VALUES (?, 0, 0, 0, 0, 0, ?, 0, 1, ?)`,
        )
        .run(user.userId, ELO_DEFAULT, TROPHY_DEFAULT);

      return this.getUserByIdSync(user.userId)!;
    });
  }

  async setDisplayName(userId: string, displayName: string): Promise<void> {
    this.db
      .prepare('UPDATE users SET display_name = ?, last_seen = ? WHERE user_id = ?')
      .run(displayName, Date.now(), userId);
  }

  async touchUser(userId: string, lastSeen: number = Date.now()): Promise<void> {
    this.db.prepare('UPDATE users SET last_seen = ? WHERE user_id = ?').run(lastSeen, userId);
  }

  async setCredentials(userId: string, username: string, passwordHash: string): Promise<void> {
    const existing = this.getUserByUsernameSync(username);
    if (existing && existing.userId !== userId) {
      throw new Error('USERNAME_TAKEN');
    }
    this.db
      .prepare(
        'UPDATE users SET username = ?, password_hash = ?, last_seen = ? WHERE user_id = ?',
      )
      .run(username, passwordHash, Date.now(), userId);
  }

  async setFirebaseIdentity(
    userId: string,
    firebaseUid: string,
    email: string | null,
  ): Promise<void> {
    const cleanUid = firebaseUid.trim();
    const cleanEmail = email ? email.trim().toLowerCase() : null;
    this.runInTransaction(() => {
      const byUid = this.getUserByFirebaseUidSync(cleanUid);
      if (byUid && byUid.userId !== userId) {
        throw new Error('FIREBASE_UID_TAKEN');
      }
      if (cleanEmail) {
        const byEmail = this.getUserByEmailSync(cleanEmail);
        if (byEmail && byEmail.userId !== userId) {
          throw new Error('EMAIL_TAKEN');
        }
      }
      this.db
        .prepare('UPDATE users SET firebase_uid = ?, email = ?, last_seen = ? WHERE user_id = ?')
        .run(cleanUid, cleanEmail, Date.now(), userId);
    });
  }

  // [MODIF] Suppression complète du compte utilisateur (CASCADE supprime les stats liées).
  async deleteUser(userId: string): Promise<boolean> {
    return this.runInTransaction(() => {
      this.db
        .prepare('UPDATE tournaments SET champion_user_id = NULL WHERE champion_user_id = ?')
        .run(userId);
      this.db
        .prepare('UPDATE matches SET winner_user_id = NULL WHERE winner_user_id = ?')
        .run(userId);
      const info = this.db.prepare('DELETE FROM users WHERE user_id = ?').run(userId);
      return Number(info.changes) > 0;
    });
  }

  async getStats(userId: string): Promise<StoredStats> {
    return this.getStatsSync(userId);
  }

  async setCardBack(userId: string, cardBack: CardBackId): Promise<void> {
    this.db.prepare('UPDATE users SET card_back = ? WHERE user_id = ?').run(cardBack, userId);
  }

  async setSkin(userId: string, skin: SkinId): Promise<void> {
    this.db.prepare('UPDATE users SET skin = ? WHERE user_id = ?').run(skin, userId);
  }

  async setPreferredTableTheme(userId: string, theme: TableTheme | null): Promise<void> {
    this.db
      .prepare('UPDATE users SET preferred_table_theme = ? WHERE user_id = ?')
      .run(theme, userId);
  }

  async setAvatarUrl(userId: string, avatarUrl: string | null): Promise<void> {
    this.db
      .prepare('UPDATE users SET avatar_url = ?, last_seen = ? WHERE user_id = ?')
      .run(avatarUrl, Date.now(), userId);
  }

  async setNameStyle(userId: string, nameStyle: NameStyleId): Promise<void> {
    this.db.prepare('UPDATE users SET name_style = ? WHERE user_id = ?').run(nameStyle, userId);
  }

  async setPlayerTitle(userId: string, playerTitle: PlayerTitleId): Promise<void> {
    this.db.prepare('UPDATE users SET player_title = ? WHERE user_id = ?').run(playerTitle, userId);
  }

  async setAvatarFrame(userId: string, avatarFrame: AvatarFrameId): Promise<void> {
    this.db.prepare('UPDATE users SET avatar_frame = ? WHERE user_id = ?').run(avatarFrame, userId);
  }

  async setBattleBanner(userId: string, battleBanner: BattleBannerId): Promise<void> {
    this.db.prepare('UPDATE users SET battle_banner = ? WHERE user_id = ?').run(battleBanner, userId);
  }

  async setBattleStat(userId: string, battleStat: BattleStatId): Promise<void> {
    this.db.prepare('UPDATE users SET battle_stat = ? WHERE user_id = ?').run(battleStat, userId);
  }

  async setTrickFx(userId: string, trickFx: TrickFxId): Promise<void> {
    this.db.prepare('UPDATE users SET trick_fx = ? WHERE user_id = ?').run(trickFx, userId);
  }

  async restoreProfileSnapshot(
    userId: string,
    input: ProfileRestoreInput,
  ): Promise<{ user: StoredUser; stats: StoredStats } | null> {
    const clamp = (v: unknown, min: number, max: number, fb: number): number => {
      const n = typeof v === 'number' ? v : Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : fb;
    };

    return this.runInTransaction(() => {
      const existing = this.getUserByIdSync(userId);
      if (!existing) return null;

      const curStats = this.ensureStatsRowSync(userId);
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

      this.db
        .prepare(
          `UPDATE users SET
            display_name = ?,
            card_back = ?,
            preferred_table_theme = ?,
            skin = ?,
            avatar_url = ?,
            name_style = ?,
            player_title = ?,
            avatar_frame = ?,
            battle_banner = ?,
            battle_stat = ?,
            trick_fx = ?,
            achievements_json = ?,
            last_seen = ?
          WHERE user_id = ?`,
        )
        .run(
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
        );

      this.db
        .prepare(
          `UPDATE stats SET
            games_played = ?,
            wins = ?,
            losses = ?,
            triple7_wins = ?,
            dump_all_wins = ?,
            elo = ?,
            xp = ?,
            level = ?,
            trophies = ?
          WHERE user_id = ?`,
        )
        .run(gamesPlayed, wins, losses, triple7Wins, dumpAllWins, elo, xp, level, trophies, userId);

      const nextUser = this.getUserByIdSync(userId)!;
      const nextStats = this.getStatsSync(userId);
      return { user: nextUser, stats: nextStats };
    });
  }

  async recordGameResult(input: GameResultInput): Promise<GameRewards> {
    return this.runInTransaction(() => {
      const winnerExists =
        !!input.winnerUserId && this.getUserByIdSync(input.winnerUserId) !== null;
      const winnerUserId = winnerExists ? input.winnerUserId : null;

      const validParticipantIds: string[] = [];
      const validParticipants: { userId: string; eliminated: boolean }[] = [];

      for (const p of input.participants) {
        if (!p.userId || !this.getUserByIdSync(p.userId)) continue;
        validParticipantIds.push(p.userId);
        validParticipants.push({ userId: p.userId, eliminated: !!p.eliminated });

        const isWinner = p.userId === winnerUserId;
        this.incrementStatsSync(p.userId, {
          gamesPlayed: 1,
          wins: isWinner ? 1 : 0,
          losses: isWinner ? 0 : 1,
          triple7Wins: isWinner && input.winReason === 'triple_7' ? 1 : 0,
          dumpAllWins: isWinner && input.winReason === 'dump_all' ? 1 : 0,
        });
      }

      this.applyEloUpdatesSync(validParticipantIds, winnerUserId);
      const xp = this.applyXpAwardsSync(validParticipants, winnerUserId, input.winReason);
      const trophies = this.applyTrophyAwardsSync(
        validParticipantIds,
        winnerUserId,
        input.specialMove ?? null,
      );

      for (const userId of validParticipantIds) {
        const storedUser = this.getUserByIdSync(userId);
        if (!storedUser) continue;
        const updatedStats = this.getStatsSync(userId);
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
          this.db
            .prepare('UPDATE users SET achievements_json = ? WHERE user_id = ?')
            .run(JSON.stringify(evalResult.all), userId);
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

  private applyTrophyAwardsSync(
    participantIds: string[],
    winnerUserId: string | null,
    specialMove: GameResultInput['specialMove'],
  ): TrophyAward[] {
    if (participantIds.length < 2) return [];

    const entries = participantIds.map((userId) => ({
      userId,
      trophies: this.ensureStatsRowSync(userId).trophies,
    }));

    const known = new Set(participantIds);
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

    const changes = computeTrophyChanges(entries, winnerUserId, adjustments);
    const updateStmt = this.db.prepare('UPDATE stats SET trophies = ? WHERE user_id = ?');
    for (const change of changes) {
      updateStmt.run(change.trophies, change.userId);
    }

    return changes.map((c) => ({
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
      specialMove: specialMove ?? null,
    }));
  }

  private applyXpAwardsSync(
    participants: { userId: string; eliminated: boolean }[],
    winnerUserId: string | null,
    winReason: GameResultInput['winReason'],
  ): XpAward[] {
    if (participants.length < 2) return [];

    const tableSize = participants.length;
    const awards: XpAward[] = [];
    const updateStmt = this.db.prepare('UPDATE stats SET xp = ?, level = ? WHERE user_id = ?');

    for (const p of participants) {
      const s = this.ensureStatsRowSync(p.userId);
      const previousXp = s.xp;
      const previousLevel = levelFromXp(previousXp);

      const xpGained = computeGameXp({
        isWinner: p.userId === winnerUserId,
        winReason,
        eliminated: p.eliminated,
        tableSize,
      });

      const xp = previousXp + xpGained;
      const level = levelFromXp(xp);
      updateStmt.run(xp, level, p.userId);

      awards.push({
        userId: p.userId,
        xpGained,
        previousXp,
        xp,
        previousLevel,
        level,
        leveledUp: level > previousLevel,
        progression: progressForXp(xp),
        unlocked: cosmeticsUnlockedBetween(previousLevel, level),
      });
    }

    return awards;
  }

  private applyEloUpdatesSync(participantIds: string[], winnerUserId: string | null): void {
    if (participantIds.length < 2) return;

    const entries = participantIds.map((userId) => ({
      userId,
      rating: this.ensureStatsRowSync(userId).elo,
    }));

    const updates = computeEloUpdates(entries, winnerUserId);
    const updateStmt = this.db.prepare('UPDATE stats SET elo = ? WHERE user_id = ?');
    for (const [userId, rating] of updates) {
      updateStmt.run(rating, userId);
    }
  }

  async incrementStats(
    userId: string,
    delta: Partial<Omit<StoredStats, 'userId'>>,
  ): Promise<void> {
    this.incrementStatsSync(userId, delta);
  }

  async getLeaderboard(limit: number): Promise<LeaderboardEntry[]> {
    const raw = Number.isFinite(limit) ? Math.floor(limit) : 10;
    const n = Math.max(1, Math.min(100, raw || 10));
    const rows = this.db
      .prepare(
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
        LIMIT ?`,
      )
      .all(n) as Array<{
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
    }>;

    return rows.map((r) => {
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
    this.db
      .prepare(
        `INSERT INTO tournaments (
          id, name, format, status, created_by, max_players,
          players_per_match, champion_user_id, created_at, updated_at
        ) VALUES (?, ?, ?, 'registration', ?, ?, ?, NULL, ?, ?)`,
      )
      .run(
        input.id,
        input.name,
        input.format,
        input.createdBy,
        input.maxPlayers,
        input.playersPerMatch,
        now,
        now,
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
    const row = this.db
      .prepare(`SELECT ${TOURNAMENT_COLS} FROM tournaments WHERE id = ? LIMIT 1`)
      .get(tournamentId) as TournamentRow | undefined;
    return row ? mapTournament(row) : null;
  }

  // [MODIF] Plafond LIMIT sur la liste des tournois ouverts (anti-scraping).
  async listOpenTournaments(limit = 50): Promise<StoredTournament[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 50));
    const rows = this.db
      .prepare(
        `SELECT ${TOURNAMENT_COLS} FROM tournaments
        WHERE status = 'registration'
        ORDER BY created_at DESC
        LIMIT ?`,
      )
      .all(safeLimit) as unknown as TournamentRow[];
    return rows.map(mapTournament);
  }

  async addTournamentPlayer(player: StoredTournamentPlayer): Promise<void> {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO tournament_players (
          tournament_id, user_id, display_name, seed, eliminated, points
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        player.tournamentId,
        player.userId,
        player.displayName,
        player.seed,
        player.eliminated ? 1 : 0,
        player.points,
      );
  }

  async removeTournamentPlayer(tournamentId: string, userId: string): Promise<void> {
    this.db
      .prepare('DELETE FROM tournament_players WHERE tournament_id = ? AND user_id = ?')
      .run(tournamentId, userId);
  }

  async getTournamentPlayers(tournamentId: string): Promise<StoredTournamentPlayer[]> {
    const rows = this.db
      .prepare(
        `SELECT ${TOURNAMENT_PLAYER_COLS} FROM tournament_players
        WHERE tournament_id = ?
        ORDER BY seed ASC`,
      )
      .all(tournamentId) as unknown as TournamentPlayerRow[];
    return rows.map(mapTournamentPlayer);
  }

  async setTournamentStatus(
    tournamentId: string,
    status: TournamentStatus,
    championUserId?: string | null,
  ): Promise<void> {
    const now = Date.now();
    if (championUserId !== undefined) {
      this.db
        .prepare(
          'UPDATE tournaments SET status = ?, champion_user_id = ?, updated_at = ? WHERE id = ?',
        )
        .run(status, championUserId, now, tournamentId);
    } else {
      this.db
        .prepare('UPDATE tournaments SET status = ?, updated_at = ? WHERE id = ?')
        .run(status, now, tournamentId);
    }
  }

  async saveMatch(match: StoredMatch): Promise<void> {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO matches (
          id, tournament_id, round, slot, status, room_code,
          winner_user_id, players_json, created_at, reported_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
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
      );
  }

  async updateMatch(match: StoredMatch): Promise<void> {
    this.db
      .prepare(
        `UPDATE matches SET
          status = ?,
          room_code = ?,
          winner_user_id = ?,
          reported_at = ?
        WHERE id = ?`,
      )
      .run(
        match.status,
        match.roomCode,
        match.winnerUserId,
        match.reportedAt,
        match.id,
      );
  }

  async getMatchesForTournament(tournamentId: string): Promise<StoredMatch[]> {
    const rows = this.db
      .prepare(
        `SELECT ${MATCH_COLS} FROM matches
        WHERE tournament_id = ?
        ORDER BY round ASC, slot ASC`,
      )
      .all(tournamentId) as unknown as MatchRow[];
    return rows.map(mapMatch);
  }

  async setMatchResult(
    matchId: string,
    winnerUserId: string | null,
    reportedAt: number,
  ): Promise<void> {
    const winner =
      winnerUserId && this.getUserByIdSync(winnerUserId) !== null ? winnerUserId : null;
    this.db
      .prepare(
        `UPDATE matches SET
          status = 'reported',
          winner_user_id = ?,
          reported_at = ?
        WHERE id = ?`,
      )
      .run(winner, reportedAt, matchId);
  }

  async updateStandings(
    tournamentId: string,
    userId: string,
    update: { points?: number; eliminated?: boolean },
  ): Promise<void> {
    this.runInTransaction(() => {
      if (update.points !== undefined) {
        this.db
          .prepare(
            'UPDATE tournament_players SET points = ? WHERE tournament_id = ? AND user_id = ?',
          )
          .run(update.points, tournamentId, userId);
      }
      if (update.eliminated !== undefined) {
        this.db
          .prepare(
            'UPDATE tournament_players SET eliminated = ? WHERE tournament_id = ? AND user_id = ?',
          )
          .run(update.eliminated ? 1 : 0, tournamentId, userId);
      }
    });
  }

  async loadActiveTournaments(): Promise<StoredTournamentFull[]> {
    const rows = this.db
      .prepare(
        `SELECT ${TOURNAMENT_COLS} FROM tournaments
        WHERE status IN ('registration', 'in_progress')
        ORDER BY created_at ASC`,
      )
      .all() as unknown as TournamentRow[];

    const result: StoredTournamentFull[] = [];
    for (const row of rows) {
      const tournament = mapTournament(row);
      result.push({
        tournament,
        players: await this.getTournamentPlayers(tournament.id),
        matches: await this.getMatchesForTournament(tournament.id),
      });
    }
    return result;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}
