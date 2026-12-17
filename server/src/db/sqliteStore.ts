import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  BotWinRewardResult,
  CoinAward,
  CreateReportInput,
  CreateTournamentInput,
  DailyQuestAward,
  FriendEntry,
  FriendRelationStatus,
  FriendsOverview,
  GameResultInput,
  GameRewards,
  LeaderboardEntry,
  MatchHistoryEntry,
  MatchHistoryParticipant,
  MatchStatus,
  MysteryPackAward,
  OpenMysteryPackResult,
  PersistenceStore,
  PlayerSearchEntry,
  ProfileRestoreInput,
  PublicProfileView,
  PurchaseCosmeticResult,
  PurchaseMysteryPackResult,
  StoredMatch,
  StoredStats,
  StoredTournament,
  StoredTournamentFull,
  StoredTournamentPlayer,
  StoredUser,
  TournamentFormat,
  TournamentStatus,
  TrophyAward,
  UserDataExport,
  XpAward,
} from './types.js';
import {
  normalizePlayerPlayProfile,
  type PlayerPlayProfile,
} from '../bot/playerProfileAnalyzer.js';
import { computeEloUpdates, ELO_DEFAULT } from '../game/elo.js';
import {
  buildDefaultDailyQuests,
  evaluateDailyQuestsForGame,
  normalizeDailyQuests,
} from '../game/quests.js';
import {
  canPurchaseShopPack,
  createEmptyEconomyState,
  evaluateBotWinEconomy,
  evaluateMultiplayerWinEconomy,
  evaluateQuestCompletionBonusPack,
  MAX_PENDING_PACKS,
  normalizeEconomyState,
  rollMysteryPackOutcome,
  unlockedCosmeticPurchaseKey,
  type PackKind,
  type PendingPack,
  type PlayerEconomyState,
} from '../game/economy.js';
import {
  claimPendingSeasonReward,
  createEmptyUserSeasonState,
  evaluateSeasonRollover,
  normalizeUserSeasonState,
  recordSeasonMatchResult,
  type PendingSeasonReward,
  type UserSeasonState,
} from '../game/seasons.js';
import {
  claimDailyGift as computeClaimDailyGift,
  createEmptyDailyRewardsState,
  normalizeDailyRewardsState,
  recordDailyActivePlay as computeDailyActivePlay,
  type ClaimDailyGiftResult,
  type DailyRewardsState,
} from '../game/dailyRewards.js';
import {
  computeGameCoins,
  computeGameXp,
  cosmeticPurchaseKey,
  cosmeticsUnlockedBetween,
  cosmeticsUnlockedByProgress,
  effectiveCosmeticPrice,
  ensureEquippedSkinInPurchased,
  type CosmeticKind,
  type CosmeticUnlockStats,
  evaluateUnlockedAchievements,
  findCosmetic,
  isCosmeticUnlocked,
  isDefinitionUnlocked,
  isValidPurchaseKey,
  levelFromXp,
  progressForXp,
} from '../game/xp.js';
import { validateAvatarUrl } from '../utils/avatar.js';
import type { ServerErrorCode } from '../utils/errors.js';
import {
  generatePlayerTag,
  normalizePlayerTag,
  normalizeTagPrefix,
  parsePlayerLookupInput,
  type PlayerSearchMode,
} from '../utils/playerTag.js';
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
  'user_id, player_tag, display_name, device_token, username, password_hash, firebase_uid, email, created_at, last_seen, card_back, preferred_table_theme, skin, avatar_url, name_style, player_title, avatar_frame, battle_banner, battle_stat, trick_fx, achievements_json, purchased_cosmetics_json, banned_until, ban_reason';
const STATS_COLS =
  'user_id, games_played, wins, losses, triple7_wins, dump_all_wins, elo, xp, level, trophies, win_streak, best_win_streak, kora_wins, daily_quests_json, coins, shards, economy_json, season_state_json, daily_rewards_json';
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
    winStreak: 0,
    bestWinStreak: 0,
    koraWins: 0,
    dailyQuests: buildDefaultDailyQuests(),
    coins: 0,
    shards: 0,
    economy: createEmptyEconomyState(),
    seasonState: createEmptyUserSeasonState(TROPHY_DEFAULT),
    dailyRewards: createEmptyDailyRewardsState(),
  };
}

interface UserRow {
  user_id: string;
  player_tag?: string | null;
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
  purchased_cosmetics_json: string | null;
  banned_until?: number | null;
  ban_reason?: string | null;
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
  win_streak?: number;
  best_win_streak?: number;
  kora_wins?: number;
  daily_quests_json?: string | null;
  coins?: number;
  shards?: number;
  economy_json?: string | null;
  season_state_json?: string | null;
  daily_rewards_json?: string | null;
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

function parsePurchasedCosmetics(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (isValidPurchaseKey(item)) seen.add(item);
    }
    return [...seen];
  } catch {
    return [];
  }
}

function mapUser(row: UserRow): StoredUser {
  const skin = isSkinId(row.skin) ? row.skin : DEFAULT_SKIN;
  const parsedPurchased = parsePurchasedCosmetics(row.purchased_cosmetics_json);
  return {
    userId: row.user_id,
    playerTag: normalizePlayerTag(row.player_tag) ?? '#000000',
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
    skin,
    avatarUrl: row.avatar_url ?? null,
    nameStyle: isNameStyleId(row.name_style) ? row.name_style : DEFAULT_NAME_STYLE,
    playerTitle: isPlayerTitleId(row.player_title) ? row.player_title : DEFAULT_PLAYER_TITLE,
    avatarFrame: isAvatarFrameId(row.avatar_frame) ? row.avatar_frame : DEFAULT_AVATAR_FRAME,
    battleBanner: isBattleBannerId(row.battle_banner) ? row.battle_banner : DEFAULT_BATTLE_BANNER,
    battleStat: isBattleStatId(row.battle_stat) ? row.battle_stat : DEFAULT_BATTLE_STAT,
    trickFx: isTrickFxId(row.trick_fx) ? row.trick_fx : DEFAULT_TRICK_FX,
    achievements: parseAchievements(row.achievements_json),
    purchasedCosmetics: ensureEquippedSkinInPurchased(skin, parsedPurchased),
    bannedUntil: row.banned_until != null ? Number(row.banned_until) : null,
    banReason: row.ban_reason ?? null,
  };
}

function parseDailyQuests(raw: string | null | undefined) {
  if (!raw) return buildDefaultDailyQuests();
  try {
    return normalizeDailyQuests(JSON.parse(raw));
  } catch {
    return buildDefaultDailyQuests();
  }
}

function parseEconomyJson(raw: string | null | undefined): PlayerEconomyState {
  if (!raw) return createEmptyEconomyState();
  try {
    return normalizeEconomyState(JSON.parse(raw));
  } catch {
    return createEmptyEconomyState();
  }
}

function parseSeasonJson(raw: string | null | undefined, trophies: number): UserSeasonState {
  if (!raw) return createEmptyUserSeasonState(trophies);
  try {
    return normalizeUserSeasonState(JSON.parse(raw), trophies);
  } catch {
    return createEmptyUserSeasonState(trophies);
  }
}

function parseDailyRewardsJson(raw: string | null | undefined): DailyRewardsState {
  if (!raw) return createEmptyDailyRewardsState();
  try {
    return normalizeDailyRewardsState(JSON.parse(raw));
  } catch {
    return createEmptyDailyRewardsState();
  }
}

function mapStats(row: StatsRow): StoredStats {
  const trophies = Number(row.trophies);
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
    trophies,
    winStreak: Number(row.win_streak ?? 0),
    bestWinStreak: Number(row.best_win_streak ?? 0),
    koraWins: Number(row.kora_wins ?? 0),
    dailyQuests: parseDailyQuests(row.daily_quests_json),
    coins: Math.max(0, Number(row.coins ?? 0)),
    shards: Math.max(0, Number(row.shards ?? 0)),
    economy: parseEconomyJson(row.economy_json),
    seasonState: parseSeasonJson(row.season_state_json, trophies),
    dailyRewards: parseDailyRewardsJson(row.daily_rewards_json),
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
        player_tag TEXT,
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
        achievements_json TEXT NOT NULL DEFAULT '[]',
        purchased_cosmetics_json TEXT NOT NULL DEFAULT '[]',
        banned_until INTEGER,
        ban_reason TEXT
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
        trophies INTEGER NOT NULL DEFAULT 0,
        win_streak INTEGER NOT NULL DEFAULT 0,
        best_win_streak INTEGER NOT NULL DEFAULT 0,
        kora_wins INTEGER NOT NULL DEFAULT 0,
        daily_quests_json TEXT NOT NULL DEFAULT '{}',
        coins INTEGER NOT NULL DEFAULT 0,
        shards INTEGER NOT NULL DEFAULT 0,
        economy_json TEXT NOT NULL DEFAULT '{}',
        season_state_json TEXT NOT NULL DEFAULT '{}',
        daily_rewards_json TEXT NOT NULL DEFAULT '{}'
      );

      CREATE INDEX IF NOT EXISTS idx_stats_leaderboard
        ON stats(trophies DESC, elo DESC, wins DESC, games_played DESC);

      CREATE TABLE IF NOT EXISTS match_history (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL,
        played_at INTEGER NOT NULL,
        win_reason TEXT,
        winner_user_id TEXT,
        special_move_kind TEXT,
        participants_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_match_history_played ON match_history(played_at DESC);

      CREATE TABLE IF NOT EXISTS match_history_participants (
        match_id TEXT NOT NULL REFERENCES match_history(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        played_at INTEGER NOT NULL,
        PRIMARY KEY (match_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_mhp_user ON match_history_participants(user_id, played_at DESC);

      CREATE TABLE IF NOT EXISTS friendships (
        user_low TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        user_high TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        status TEXT NOT NULL,
        requested_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_low, user_high)
      );

      CREATE INDEX IF NOT EXISTS idx_friendships_high ON friendships(user_high, status);

      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        reporter_id TEXT NOT NULL,
        target_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        room_code TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_reports_recent ON reports(reporter_id, target_id, created_at DESC);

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

      CREATE TABLE IF NOT EXISTS player_ai_profiles (
        user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
        profile_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cloud_friend_links (
        owner_user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        friend_tag TEXT NOT NULL,
        friend_name TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (owner_user_id, friend_tag)
      );

      CREATE INDEX IF NOT EXISTS idx_cloud_friend_links_tag ON cloud_friend_links(friend_tag);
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
    if (!cols.some((c) => c.name === 'purchased_cosmetics_json')) {
      this.db.exec("ALTER TABLE users ADD COLUMN purchased_cosmetics_json TEXT NOT NULL DEFAULT '[]';");
    }
    if (!cols.some((c) => c.name === 'banned_until')) {
      this.db.exec('ALTER TABLE users ADD COLUMN banned_until INTEGER;');
    }
    if (!cols.some((c) => c.name === 'ban_reason')) {
      this.db.exec('ALTER TABLE users ADD COLUMN ban_reason TEXT;');
    }
    if (!cols.some((c) => c.name === 'player_tag')) {
      this.db.exec('ALTER TABLE users ADD COLUMN player_tag TEXT;');
    }

    const statCols = this.db.prepare('PRAGMA table_info(stats)').all() as Array<{ name: string }>;
    if (!statCols.some((c) => c.name === 'win_streak')) {
      this.db.exec('ALTER TABLE stats ADD COLUMN win_streak INTEGER NOT NULL DEFAULT 0;');
    }
    if (!statCols.some((c) => c.name === 'best_win_streak')) {
      this.db.exec('ALTER TABLE stats ADD COLUMN best_win_streak INTEGER NOT NULL DEFAULT 0;');
    }
    if (!statCols.some((c) => c.name === 'kora_wins')) {
      this.db.exec('ALTER TABLE stats ADD COLUMN kora_wins INTEGER NOT NULL DEFAULT 0;');
    }
    if (!statCols.some((c) => c.name === 'daily_quests_json')) {
      this.db.exec("ALTER TABLE stats ADD COLUMN daily_quests_json TEXT NOT NULL DEFAULT '{}';");
    }
    if (!statCols.some((c) => c.name === 'coins')) {
      this.db.exec('ALTER TABLE stats ADD COLUMN coins INTEGER NOT NULL DEFAULT 0;');
    }
    if (!statCols.some((c) => c.name === 'shards')) {
      this.db.exec('ALTER TABLE stats ADD COLUMN shards INTEGER NOT NULL DEFAULT 0;');
    }
    if (!statCols.some((c) => c.name === 'economy_json')) {
      this.db.exec("ALTER TABLE stats ADD COLUMN economy_json TEXT NOT NULL DEFAULT '{}';");
    }
    if (!statCols.some((c) => c.name === 'season_state_json')) {
      this.db.exec("ALTER TABLE stats ADD COLUMN season_state_json TEXT NOT NULL DEFAULT '{}';");
    }
    if (!statCols.some((c) => c.name === 'daily_rewards_json')) {
      this.db.exec("ALTER TABLE stats ADD COLUMN daily_rewards_json TEXT NOT NULL DEFAULT '{}';");
    }

    this.db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_player_tag
        ON users(player_tag)
        WHERE player_tag IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid
        ON users(firebase_uid)
        WHERE firebase_uid IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
        ON users(LOWER(email))
        WHERE email IS NOT NULL;
    `);

    this.backfillMissingPlayerTagsSync();
  }

  private allocateUniquePlayerTagSync(): string {
    const checkStmt = this.db.prepare('SELECT 1 FROM users WHERE player_tag = ? LIMIT 1');
    for (let i = 0; i < 30; i += 1) {
      const candidate = generatePlayerTag();
      if (!checkStmt.get(candidate)) return candidate;
    }
    throw new Error('PLAYER_TAG_ALLOCATION_FAILED');
  }

  private backfillMissingPlayerTagsSync(): void {
    const rows = this.db
      .prepare("SELECT user_id FROM users WHERE player_tag IS NULL OR player_tag = ''")
      .all() as Array<{ user_id: string }>;
    if (rows.length === 0) return;
    const upd = this.db.prepare('UPDATE users SET player_tag = ? WHERE user_id = ?');
    this.runInTransaction(() => {
      for (const row of rows) {
        upd.run(this.allocateUniquePlayerTagSync(), row.user_id);
      }
    });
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

  private getUserByPlayerTagSync(playerTag: string): StoredUser | null {
    const clean = normalizePlayerTag(playerTag);
    if (!clean) return null;
    const row = this.db
      .prepare(`SELECT ${USER_COLS} FROM users WHERE player_tag = ? LIMIT 1`)
      .get(clean) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  async getUserByUsername(username: string): Promise<StoredUser | null> {
    return this.getUserByUsernameSync(username);
  }

  async getUserByPlayerTag(playerTag: string): Promise<StoredUser | null> {
    return this.getUserByPlayerTagSync(playerTag);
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
      const playerTag = this.allocateUniquePlayerTagSync();
      this.db
        .prepare(
          `INSERT INTO users (
            user_id, player_tag, display_name, device_token, username, password_hash,
            firebase_uid, email, created_at, last_seen, card_back, preferred_table_theme, skin,
            avatar_url, name_style, player_title, avatar_frame,
            battle_banner, battle_stat, trick_fx, achievements_json, purchased_cosmetics_json
          ) VALUES (?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, '[]', '[]')`,
        )
        .run(
          input.userId,
          playerTag,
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
        playerTag,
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
        purchasedCosmetics: [],
      };
    });
  }

  async upsertUser(user: Omit<StoredUser, 'playerTag'> & { playerTag?: string }): Promise<StoredUser> {
    return this.runInTransaction(() => {
      const existing = this.getUserByIdSync(user.userId);
      const createdAt = existing ? existing.createdAt : user.createdAt;
      const requestedTag = normalizePlayerTag(user.playerTag);
      const playerTag =
        existing?.playerTag && existing.playerTag !== '#000000'
          ? existing.playerTag
          : requestedTag && !this.getUserByPlayerTagSync(requestedTag)
            ? requestedTag
            : this.allocateUniquePlayerTagSync();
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
      const purchasedCosmetics = existing
        ? (existing.purchasedCosmetics ?? [])
        : (user.purchasedCosmetics ?? []).filter(isValidPurchaseKey);

      this.db
        .prepare(
          `INSERT INTO users (
            user_id, player_tag, display_name, device_token, username, password_hash,
            firebase_uid, email, created_at, last_seen, card_back, preferred_table_theme, skin,
            avatar_url, name_style, player_title, avatar_frame,
            battle_banner, battle_stat, trick_fx, achievements_json, purchased_cosmetics_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
          playerTag,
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
          JSON.stringify(purchasedCosmetics),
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

  async banUser(userId: string, bannedUntil: number | null, reason: string | null): Promise<void> {
    this.db
      .prepare('UPDATE users SET banned_until = ?, ban_reason = ? WHERE user_id = ?')
      .run(bannedUntil, reason, userId);
  }

  async exportUserData(userId: string): Promise<UserDataExport | null> {
    const user = this.getUserByIdSync(userId);
    if (!user) return null;
    const stats = this.getStatsSync(userId);
    const recentMatches = await this.getMatchHistory(userId, 50);
    const friendships = await this.listFriends(userId);
    return {
      exportedAt: new Date().toISOString(),
      profile: {
        userId: user.userId,
        playerTag: user.playerTag,
        displayName: user.displayName,
        username: user.username,
        email: user.email ?? null,
        createdAt: user.createdAt,
        lastSeen: user.lastSeen,
        cardBack: user.cardBack,
        preferredTableTheme: user.preferredTableTheme,
        skin: user.skin,
        nameStyle: user.nameStyle ?? DEFAULT_NAME_STYLE,
        playerTitle: user.playerTitle ?? DEFAULT_PLAYER_TITLE,
        avatarFrame: user.avatarFrame ?? DEFAULT_AVATAR_FRAME,
        battleBanner: user.battleBanner ?? DEFAULT_BATTLE_BANNER,
        battleStat: user.battleStat ?? DEFAULT_BATTLE_STAT,
        trickFx: user.trickFx ?? DEFAULT_TRICK_FX,
        achievements: user.achievements ?? [],
        purchasedCosmetics: user.purchasedCosmetics ?? [],
        bannedUntil: user.bannedUntil ?? null,
        banReason: user.banReason ?? null,
      },
      stats,
      recentMatches,
      friendships,
    };
  }

  async ping(): Promise<boolean> {
    if (this.closed) return false;
    try {
      this.db.prepare('SELECT 1 AS ok').get();
      return true;
    } catch {
      return false;
    }
  }

  async getStats(userId: string): Promise<StoredStats> {
    const raw = this.getStatsSync(userId);
    const rolled = evaluateSeasonRollover(raw.seasonState, raw.trophies);
    if (
      rolled.rolledOver ||
      rolled.nextState.seasonPeakTrophies !== raw.seasonState?.seasonPeakTrophies
    ) {
      const exists = this.db
        .prepare('SELECT 1 FROM stats WHERE user_id = ? LIMIT 1')
        .get(userId);
      if (exists) {
        this.db
          .prepare('UPDATE stats SET trophies = ?, season_state_json = ? WHERE user_id = ?')
          .run(rolled.nextTrophies, JSON.stringify(rolled.nextState), userId);
      }
      return {
        ...raw,
        trophies: rolled.nextTrophies,
        seasonState: rolled.nextState,
      };
    }
    return raw;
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

  async awardCoins(
    userId: string,
    amount: number,
    source: 'win' | 'bot_win' = 'bot_win',
  ): Promise<CoinAward | null> {
    const clean = Math.min(10_000, Math.max(0, Math.floor(amount)));
    if (clean <= 0) return null;
    return this.runInTransaction(() => {
      if (!this.getUserByIdSync(userId)) return null;
      const stats = this.ensureStatsRowSync(userId);
      const previousCoins = Math.max(0, stats.coins ?? 0);
      const nextCoins = previousCoins + clean;
      this.db.prepare('UPDATE stats SET coins = ? WHERE user_id = ?').run(nextCoins, userId);
      return {
        userId,
        coinsGained: clean,
        previousCoins,
        coins: nextCoins,
        source,
      };
    });
  }

  async recordBotWin(userId: string, nowMs: number = Date.now()): Promise<BotWinRewardResult | null> {
    return this.runInTransaction(() => {
      if (!this.getUserByIdSync(userId)) return null;
      const stats = this.ensureStatsRowSync(userId);
      const previousCoins = Math.max(0, stats.coins ?? 0);
      const evalRes = evaluateBotWinEconomy(stats.economy ?? createEmptyEconomyState(nowMs), nowMs);
      const nextCoins = previousCoins + evalRes.coinsGained;
      this.db
        .prepare('UPDATE stats SET coins = ?, economy_json = ? WHERE user_id = ?')
        .run(nextCoins, JSON.stringify(evalRes.nextState), userId);
      const coinAward: CoinAward | null =
        evalRes.coinsGained > 0
          ? {
              userId,
              coinsGained: evalRes.coinsGained,
              previousCoins,
              coins: nextCoins,
              source: 'bot_win',
            }
          : null;
      return {
        coinAward,
        coins: nextCoins,
        economy: evalRes.nextState,
        capReached: evalRes.capReached,
      };
    });
  }

  async purchaseCosmetic(
    userId: string,
    kind: CosmeticKind,
    id: string,
    currency: 'coins' | 'shards' = 'coins',
    nowMs: number = Date.now(),
  ): Promise<PurchaseCosmeticResult> {
    return this.runInTransaction(() => {
      const user = this.getUserByIdSync(userId);
      const stats = this.ensureStatsRowSync(userId);
      const currentCoins = Math.max(0, stats.coins ?? 0);
      const currentShards = Math.max(0, stats.shards ?? 0);
      const purchasedCosmetics = [...(user?.purchasedCosmetics ?? [])];

      if (!user) {
        return {
          ok: false,
          error: 'Compte introuvable.',
          coins: 0,
          shards: 0,
          purchasedCosmetics: [],
        };
      }

      const def = findCosmetic(kind, id);
      const price = def ? effectiveCosmeticPrice(def, currency, nowMs) : null;
      if (!def || price === null || price <= 0) {
        return {
          ok: false,
          error:
            currency === 'shards'
              ? 'Cet élément ne peut pas être forgé avec des Éclats.'
              : 'Cet élément n’est pas disponible à l’achat.',
          coins: currentCoins,
          shards: currentShards,
          purchasedCosmetics,
        };
      }

      if (
        isDefinitionUnlocked(
          def,
          stats.level,
          user.achievements ?? [],
          {
            trophies: stats.trophies,
            wins: stats.wins,
            gamesPlayed: stats.gamesPlayed,
            triple7Wins: stats.triple7Wins,
            dumpAllWins: stats.dumpAllWins,
            bestWinStreak: stats.bestWinStreak,
            koraWins: stats.koraWins,
            activePlayDays: stats.dailyRewards?.activePlayDays ?? 0,
            playStreakDays: stats.dailyRewards?.playStreakDays ?? 0,
          },
          purchasedCosmetics,
        )
      ) {
        return {
          ok: false,
          error: 'Vous possédez déjà ce cosmétique.',
          coins: currentCoins,
          shards: currentShards,
          purchasedCosmetics,
        };
      }

      if (currency === 'shards') {
        if (currentShards < price) {
          return {
            ok: false,
            error: 'Solde d’Éclats insuffisant.',
            coins: currentCoins,
            shards: currentShards,
            purchasedCosmetics,
          };
        }
      } else if (currentCoins < price) {
        return {
          ok: false,
          error: 'Solde de pièces d’or insuffisant.',
          coins: currentCoins,
          shards: currentShards,
          purchasedCosmetics,
        };
      }

      const key = cosmeticPurchaseKey(kind, id);
      const nextCoins = currency === 'coins' ? currentCoins - price : currentCoins;
      const nextShards = currency === 'shards' ? currentShards - price : currentShards;
      const nextPurchased = [...new Set([...purchasedCosmetics, key])];

      this.db
        .prepare('UPDATE stats SET coins = ?, shards = ? WHERE user_id = ?')
        .run(nextCoins, nextShards, userId);
      this.db
        .prepare('UPDATE users SET purchased_cosmetics_json = ?, last_seen = ? WHERE user_id = ?')
        .run(JSON.stringify(nextPurchased), nowMs, userId);

      return {
        ok: true,
        coins: nextCoins,
        shards: nextShards,
        purchasedCosmetics: nextPurchased,
        newlyPurchased: key,
      };
    });
  }

  async purchaseMysteryPack(
    userId: string,
    kind: PackKind,
    nowMs: number = Date.now(),
  ): Promise<PurchaseMysteryPackResult> {
    return this.runInTransaction(() => {
      const user = this.getUserByIdSync(userId);
      const stats = this.ensureStatsRowSync(userId);
      const currentCoins = Math.max(0, stats.coins ?? 0);
      const currentShards = Math.max(0, stats.shards ?? 0);
      const economy = normalizeEconomyState(stats.economy, nowMs);

      if (!user) {
        return { ok: false, error: 'Compte introuvable.', coins: 0, shards: 0 };
      }

      const check = canPurchaseShopPack(economy, kind, currentCoins, nowMs);
      if (!check.ok) {
        return {
          ok: false,
          error: check.error,
          coins: currentCoins,
          shards: currentShards,
          economy,
        };
      }

      const pack: PendingPack = {
        id: randomUUID(),
        kind,
        source: 'shop',
        createdAt: nowMs,
      };
      const nextEconomy: PlayerEconomyState = {
        ...economy,
        dailyShopPacksBought:
          kind === 'standard' ? economy.dailyShopPacksBought + 1 : economy.dailyShopPacksBought,
        weeklyPrestigePacksBought:
          kind === 'epic_plus'
            ? economy.weeklyPrestigePacksBought + 1
            : economy.weeklyPrestigePacksBought,
        pendingPacks: [...economy.pendingPacks, pack].slice(0, MAX_PENDING_PACKS),
      };
      const nextCoins = currentCoins - check.cost;

      this.db
        .prepare('UPDATE stats SET coins = ?, economy_json = ? WHERE user_id = ?')
        .run(nextCoins, JSON.stringify(nextEconomy), userId);

      return {
        ok: true,
        coins: nextCoins,
        shards: currentShards,
        pack,
        economy: nextEconomy,
      };
    });
  }

  async openMysteryPack(
    userId: string,
    packId?: string,
    nowMs: number = Date.now(),
  ): Promise<OpenMysteryPackResult> {
    return this.runInTransaction(() => {
      const user = this.getUserByIdSync(userId);
      const stats = this.ensureStatsRowSync(userId);
      const currentCoins = Math.max(0, stats.coins ?? 0);
      const currentShards = Math.max(0, stats.shards ?? 0);
      const economy = normalizeEconomyState(stats.economy, nowMs);
      const purchasedCosmetics = [...(user?.purchasedCosmetics ?? [])];

      if (!user) {
        return {
          ok: false,
          error: 'Compte introuvable.',
          coins: 0,
          shards: 0,
          xp: 0,
          level: 1,
          purchasedCosmetics: [],
        };
      }

      const pack = packId
        ? economy.pendingPacks.find((p) => p.id === packId)
        : economy.pendingPacks[0];
      if (!pack) {
        return {
          ok: false,
          error: 'Aucun paquet mystère à ouvrir.',
          coins: currentCoins,
          shards: currentShards,
          xp: stats.xp,
          level: stats.level,
          purchasedCosmetics,
          economy,
        };
      }

      const outcome = rollMysteryPackOutcome({
        pack,
        economy,
        ownedPurchasedIds: purchasedCosmetics,
        unlockedLevel: stats.level,
        achievements: user.achievements ?? [],
        stats: {
          trophies: stats.trophies,
          wins: stats.wins,
          gamesPlayed: stats.gamesPlayed,
          triple7Wins: stats.triple7Wins,
          dumpAllWins: stats.dumpAllWins,
          bestWinStreak: stats.bestWinStreak,
          koraWins: stats.koraWins,
          activePlayDays: stats.dailyRewards?.activePlayDays ?? 0,
          playStreakDays: stats.dailyRewards?.playStreakDays ?? 0,
        },
        nowMs,
      });

      const nextCoins = currentCoins + outcome.reward.coinsGained;
      const nextShards = currentShards + outcome.reward.shardsGained;
      const nextXp = stats.xp + outcome.reward.xpGained;
      const nextLevel = levelFromXp(nextXp);
      const unlockedKey = unlockedCosmeticPurchaseKey(outcome.reward.unlockedCosmetic);
      const nextPurchased =
        unlockedKey && !purchasedCosmetics.includes(unlockedKey)
          ? [...purchasedCosmetics, unlockedKey]
          : purchasedCosmetics;

      this.db
        .prepare('UPDATE stats SET coins = ?, shards = ?, xp = ?, level = ?, economy_json = ? WHERE user_id = ?')
        .run(
          nextCoins,
          nextShards,
          nextXp,
          nextLevel,
          JSON.stringify(outcome.nextEconomy),
          userId,
        );

      if (unlockedKey) {
        this.db
          .prepare('UPDATE users SET purchased_cosmetics_json = ?, last_seen = ? WHERE user_id = ?')
          .run(JSON.stringify(nextPurchased), nowMs, userId);
      }

      return {
        ok: true,
        outcome,
        coins: nextCoins,
        shards: nextShards,
        xp: nextXp,
        level: nextLevel,
        purchasedCosmetics: nextPurchased,
        economy: outcome.nextEconomy,
      };
    });
  }

  async claimSeasonReward(
    userId: string,
    nowMs: number = Date.now(),
  ): Promise<
    | {
        ok: true;
        claimedReward: PendingSeasonReward;
        coins: number;
        shards: number;
        economy: PlayerEconomyState;
        seasonState: UserSeasonState;
        awardedPacks: PendingPack[];
      }
    | { ok: false; error: string }
  > {
    return this.runInTransaction(() => {
      const user = this.getUserByIdSync(userId);
      if (!user) return { ok: false as const, error: 'Compte introuvable.' };
      const stats = this.ensureStatsRowSync(userId);
      const claim = claimPendingSeasonReward(
        stats.seasonState,
        stats.economy,
        stats.trophies,
        nowMs,
      );
      if (!claim.ok) return claim;

      const nextCoins = Math.max(0, stats.coins ?? 0) + claim.coinsAdded;
      const nextShards = Math.max(0, stats.shards ?? 0) + claim.shardsAdded;

      this.db
        .prepare(
          'UPDATE stats SET coins = ?, shards = ?, economy_json = ?, season_state_json = ? WHERE user_id = ?',
        )
        .run(
          nextCoins,
          nextShards,
          JSON.stringify(claim.nextEconomy),
          JSON.stringify(claim.nextState),
          userId,
        );

      return {
        ok: true as const,
        claimedReward: claim.claimedReward,
        coins: nextCoins,
        shards: nextShards,
        economy: claim.nextEconomy,
        seasonState: claim.nextState,
        awardedPacks: claim.awardedPacks,
      };
    });
  }

  async claimDailyGift(
    userId: string,
    nowMs: number = Date.now(),
  ): Promise<
    ClaimDailyGiftResult & {
      coins: number;
      shards: number;
    }
  > {
    return this.runInTransaction(() => {
      const user = this.getUserByIdSync(userId);
      if (!user) {
        return {
          ok: false,
          error: 'Compte introuvable.',
          dailyRewards: createEmptyDailyRewardsState(),
          coins: 0,
          shards: 0,
        };
      }
      const stats = this.ensureStatsRowSync(userId);
      const currentCoins = Math.max(0, stats.coins ?? 0);
      const currentShards = Math.max(0, stats.shards ?? 0);
      const result = computeClaimDailyGift({
        dailyRewards: stats.dailyRewards,
        economy: stats.economy,
        nowMs,
      });
      if (!result.ok || !result.reward) {
        return {
          ...result,
          coins: currentCoins,
          shards: currentShards,
        };
      }

      const nextCoins = currentCoins + result.reward.coinsGained;
      const nextShards = currentShards + result.reward.shardsGained;

      this.db
        .prepare(
          'UPDATE stats SET coins = ?, shards = ?, economy_json = ?, daily_rewards_json = ? WHERE user_id = ?',
        )
        .run(
          nextCoins,
          nextShards,
          JSON.stringify(result.economy ?? stats.economy ?? createEmptyEconomyState(nowMs)),
          JSON.stringify(result.dailyRewards),
          userId,
        );

      return {
        ...result,
        coins: nextCoins,
        shards: nextShards,
      };
    });
  }

  async recordDailyActivePlay(
    userId: string,
    nowMs: number = Date.now(),
  ): Promise<DailyRewardsState | null> {
    return this.runInTransaction(() => {
      if (!this.getUserByIdSync(userId)) return null;
      const stats = this.ensureStatsRowSync(userId);
      const evalPlay = computeDailyActivePlay(stats.dailyRewards, nowMs);
      if (evalPlay.incremented) {
        this.db
          .prepare('UPDATE stats SET daily_rewards_json = ? WHERE user_id = ?')
          .run(JSON.stringify(evalPlay.nextState), userId);
      }
      return evalPlay.nextState;
    });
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

      const wins = Math.max(curStats.wins, clamp(input.wins, 0, 1_000_000, 0));
      const losses = Math.max(curStats.losses, clamp(input.losses, 0, 1_000_000, 0));
      const gamesPlayed = Math.max(
        curStats.gamesPlayed,
        clamp(input.gamesPlayed, 0, 1_000_000, 0),
        wins + losses,
      );
      const triple7Wins = Math.min(
        wins,
        Math.max(curStats.triple7Wins, clamp(input.triple7Wins, 0, 1_000_000, 0)),
      );
      const dumpAllWins = Math.min(
        wins,
        Math.max(curStats.dumpAllWins, clamp(input.dumpAllWins, 0, 1_000_000, 0)),
      );

      const baseDaily = normalizeDailyRewardsState(curStats.dailyRewards);
      const cloudDaily = input.dailyRewards
        ? normalizeDailyRewardsState(input.dailyRewards)
        : null;
      const dailyRewards: DailyRewardsState = cloudDaily
        ? {
            lastGiftClaimUtcKey:
              isFreshServerProfile || !baseDaily.lastGiftClaimUtcKey
                ? cloudDaily.lastGiftClaimUtcKey
                : cloudDaily.lastGiftClaimUtcKey &&
                    cloudDaily.lastGiftClaimUtcKey > baseDaily.lastGiftClaimUtcKey
                  ? cloudDaily.lastGiftClaimUtcKey
                  : baseDaily.lastGiftClaimUtcKey,
            giftStreakDays: isFreshServerProfile
              ? cloudDaily.giftStreakDays
              : Math.max(baseDaily.giftStreakDays, cloudDaily.giftStreakDays),
            recentGiftHistory:
              isFreshServerProfile && cloudDaily.recentGiftHistory.length > 0
                ? cloudDaily.recentGiftHistory
                : baseDaily.recentGiftHistory,
            activePlayDays: Math.max(baseDaily.activePlayDays, cloudDaily.activePlayDays),
            playStreakDays: isFreshServerProfile
              ? cloudDaily.playStreakDays
              : Math.max(baseDaily.playStreakDays, cloudDaily.playStreakDays),
            lastPlayUtcKey:
              !baseDaily.lastPlayUtcKey ||
              (cloudDaily.lastPlayUtcKey && cloudDaily.lastPlayUtcKey > baseDaily.lastPlayUtcKey)
                ? cloudDaily.lastPlayUtcKey
                : baseDaily.lastPlayUtcKey,
          }
        : baseDaily;

      const maxPlausibleXp = Math.max(
        curStats.xp,
        gamesPlayed * 3500 +
          8_500 +
          dailyRewards.activePlayDays * 1_500 +
          dailyRewards.giftStreakDays * 1_000,
      );
      const xp = Math.min(
        maxPlausibleXp,
        Math.max(curStats.xp, clamp(input.xp, 0, 100_000_000, 0)),
      );
      const level = levelFromXp(xp);
      const cloudGames = clamp(input.gamesPlayed, 0, 1_000_000, 0);
      const cloudXp = clamp(input.xp, 0, 100_000_000, 0);
      const cloudHasMoreProgress =
        isFreshServerProfile || cloudGames > curStats.gamesPlayed || cloudXp > curStats.xp;

      const maxPlausibleTrophies = Math.max(curStats.trophies, wins * 35 + 250);
      const trophies = isFreshServerProfile
        ? Math.min(maxPlausibleTrophies, clamp(input.trophies, 0, 1_000_000, curStats.trophies))
        : Math.min(maxPlausibleTrophies, Math.max(curStats.trophies, clamp(input.trophies, 0, 1_000_000, 0)));
      const elo =
        isFreshServerProfile && curStats.elo === ELO_DEFAULT && input.elo !== undefined
          ? clamp(input.elo, 100, 3_500, ELO_DEFAULT)
          : curStats.elo;
      const winStreak = Math.min(
        wins,
        Math.max(curStats.winStreak ?? 0, clamp(input.winStreak, 0, 10_000, 0)),
      );
      const bestWinStreak = Math.min(
        wins,
        Math.max(curStats.bestWinStreak ?? 0, winStreak, clamp(input.bestWinStreak, 0, 10_000, 0)),
      );
      const koraWins = Math.min(
        gamesPlayed,
        Math.max(curStats.koraWins ?? 0, clamp(input.koraWins, 0, 100_000, 0)),
      );
      const curCoins = Math.max(0, curStats.coins ?? 0);
      const maxPlausibleCoins = Math.max(
        curCoins,
        wins * 120 +
          gamesPlayed * 15 +
          dailyRewards.activePlayDays * 150 +
          dailyRewards.giftStreakDays * 100 +
          1_000,
      );
      const coins = isFreshServerProfile
        ? Math.min(maxPlausibleCoins, Math.max(curCoins, clamp(input.coins, 0, 100_000_000, curCoins)))
        : Math.min(maxPlausibleCoins, Math.max(curCoins, clamp(input.coins, 0, 100_000_000, 0)));

      const curShards = Math.max(0, curStats.shards ?? 0);
      const maxPlausibleShards = Math.max(
        curShards,
        wins * 50 +
          gamesPlayed * 10 +
          dailyRewards.activePlayDays * 80 +
          dailyRewards.giftStreakDays * 50 +
          500,
      );
      const shards = isFreshServerProfile
        ? Math.min(maxPlausibleShards, Math.max(curShards, clamp(input.shards, 0, 10_000_000, curShards)))
        : Math.min(maxPlausibleShards, Math.max(curShards, clamp(input.shards, 0, 10_000_000, 0)));

      const now = Date.now();
      const serverEcon = normalizeEconomyState(curStats.economy, now);
      let economy = serverEcon;
      if (isFreshServerProfile && input.packMeta) {
        economy = normalizeEconomyState(input.packMeta, now);
      } else if (input.packMeta) {
        const cloudEcon = normalizeEconomyState(input.packMeta, now);
        const mergedPacks = [...serverEcon.pendingPacks];
        if (cloudHasMoreProgress) {
          const seenPackIds = new Set(mergedPacks.map((p) => p.id));
          for (const pack of cloudEcon.pendingPacks) {
            if (!seenPackIds.has(pack.id) && mergedPacks.length < 20) {
              mergedPacks.push(pack);
              seenPackIds.add(pack.id);
            }
          }
        }
        economy = {
          ...serverEcon,
          pityMythic: Math.max(serverEcon.pityMythic, cloudEcon.pityMythic),
          pityLegendary: Math.max(serverEcon.pityLegendary, cloudEcon.pityLegendary),
          pendingPacks: mergedPacks,
        };
      }

      const serverSeason = normalizeUserSeasonState(curStats.seasonState, trophies, now);
      let baseSeason = serverSeason;
      if (isFreshServerProfile && input.seasonMeta) {
        baseSeason = normalizeUserSeasonState(input.seasonMeta, trophies, now);
      } else if (input.seasonMeta) {
        const cloudSeason = normalizeUserSeasonState(input.seasonMeta, trophies, now);
        const badgeBySeason = new Map(serverSeason.badges.map((b) => [b.seasonId, b]));
        for (const badge of cloudSeason.badges) {
          if (!badgeBySeason.has(badge.seasonId)) {
            badgeBySeason.set(badge.seasonId, badge);
          }
        }
        baseSeason = {
          ...serverSeason,
          seasonPeakTrophies:
            cloudSeason.seasonId === serverSeason.seasonId
              ? Math.max(serverSeason.seasonPeakTrophies, cloudSeason.seasonPeakTrophies, trophies)
              : Math.max(serverSeason.seasonPeakTrophies, trophies),
          seasonGamesPlayed:
            cloudSeason.seasonId === serverSeason.seasonId
              ? Math.max(serverSeason.seasonGamesPlayed, cloudSeason.seasonGamesPlayed)
              : serverSeason.seasonGamesPlayed,
          pendingReward:
            serverSeason.pendingReward ??
            (cloudHasMoreProgress ? cloudSeason.pendingReward : null),
          badges: Array.from(badgeBySeason.values()).slice(-24),
        };
      }
      const rolledSeason = evaluateSeasonRollover(baseSeason, trophies, now);
      const seasonState = rolledSeason.nextState;

      const mergedAch = new Set<AchievementId>(existing.achievements ?? []);
      if (Array.isArray(input.achievements)) {
        for (const a of input.achievements) {
          if (a === 'special_move' && (koraWins >= 1 || gamesPlayed >= 1)) {
            mergedAch.add(a);
          } else if (a === 'triple_7_win' && (triple7Wins >= 1 || gamesPlayed >= 1)) {
            mergedAch.add(a);
          } else if (a === 'wins_25' && wins >= 25) {
            mergedAch.add(a);
          } else if (a === 'games_50' && gamesPlayed >= 50) {
            mergedAch.add(a);
          }
        }
      }
      if (triple7Wins >= 1) mergedAch.add('triple_7_win');
      if (dumpAllWins >= 5) mergedAch.add('dump_all_5');
      if (koraWins >= 1) mergedAch.add('special_move');
      if (wins >= 25) mergedAch.add('wins_25');
      if (gamesPlayed >= 50) mergedAch.add('games_50');
      const achievements = Array.from(mergedAch);

      const mergedPurchased = new Set<string>(existing.purchasedCosmetics ?? []);
      if (Array.isArray(input.purchasedCosmetics)) {
        for (const key of input.purchasedCosmetics) {
          if (isValidPurchaseKey(key)) mergedPurchased.add(key);
        }
      }

      const cleanName = input.displayName ? sanitizeDisplayText(input.displayName).slice(0, 20) : '';
      const displayName =
        cleanName && (!existing.displayName || isFreshServerProfile || cloudHasMoreProgress)
          ? cleanName
          : existing.displayName;

      const unlockStats: CosmeticUnlockStats = {
        trophies,
        wins,
        gamesPlayed,
        triple7Wins,
        dumpAllWins,
        bestWinStreak,
        koraWins,
        activePlayDays: dailyRewards.activePlayDays,
        playStreakDays: dailyRewards.playStreakDays,
      };

      const purchasedCosmetics = ensureEquippedSkinInPurchased(
        existing.skin,
        Array.from(mergedPurchased),
      );

      const cardBack: CardBackId =
        isCardBackId(input.cardBack) &&
        (isFreshServerProfile || existing.cardBack === DEFAULT_CARD_BACK || cloudHasMoreProgress) &&
        isCosmeticUnlocked('card_back', input.cardBack, level, achievements, unlockStats, purchasedCosmetics)
          ? input.cardBack
          : existing.cardBack;

      const preferredTableTheme: TableTheme | null =
        isTableTheme(input.preferredTableTheme) &&
        (isFreshServerProfile || existing.preferredTableTheme === null || cloudHasMoreProgress) &&
        isCosmeticUnlocked(
          'table_theme',
          input.preferredTableTheme,
          level,
          achievements,
          unlockStats,
          purchasedCosmetics,
        )
          ? input.preferredTableTheme
          : existing.preferredTableTheme;

      const skin: SkinId =
        isSkinId(input.skin) &&
        (isFreshServerProfile || existing.skin === DEFAULT_SKIN || cloudHasMoreProgress) &&
        isCosmeticUnlocked('skin', input.skin, level, achievements, unlockStats, purchasedCosmetics)
          ? input.skin
          : existing.skin;

      const nameStyle: NameStyleId =
        isNameStyleId(input.nameStyle) &&
        (isFreshServerProfile ||
          (existing.nameStyle ?? DEFAULT_NAME_STYLE) === DEFAULT_NAME_STYLE ||
          cloudHasMoreProgress) &&
        isCosmeticUnlocked('name_style', input.nameStyle, level, achievements, unlockStats, purchasedCosmetics)
          ? input.nameStyle
          : (existing.nameStyle ?? DEFAULT_NAME_STYLE);

      const playerTitle: PlayerTitleId =
        isPlayerTitleId(input.playerTitle) &&
        (isFreshServerProfile ||
          (existing.playerTitle ?? DEFAULT_PLAYER_TITLE) === DEFAULT_PLAYER_TITLE ||
          cloudHasMoreProgress) &&
        isCosmeticUnlocked('player_title', input.playerTitle, level, achievements, unlockStats, purchasedCosmetics)
          ? input.playerTitle
          : (existing.playerTitle ?? DEFAULT_PLAYER_TITLE);

      const avatarFrame: AvatarFrameId =
        isAvatarFrameId(input.avatarFrame) &&
        (isFreshServerProfile ||
          (existing.avatarFrame ?? DEFAULT_AVATAR_FRAME) === DEFAULT_AVATAR_FRAME ||
          cloudHasMoreProgress) &&
        isCosmeticUnlocked('avatar_frame', input.avatarFrame, level, achievements, unlockStats, purchasedCosmetics)
          ? input.avatarFrame
          : (existing.avatarFrame ?? DEFAULT_AVATAR_FRAME);

      const battleBanner: BattleBannerId =
        isBattleBannerId(input.battleBanner) &&
        (isFreshServerProfile ||
          (existing.battleBanner ?? DEFAULT_BATTLE_BANNER) === DEFAULT_BATTLE_BANNER ||
          cloudHasMoreProgress) &&
        isCosmeticUnlocked('battle_banner', input.battleBanner, level, achievements, unlockStats, purchasedCosmetics)
          ? input.battleBanner
          : (existing.battleBanner ?? DEFAULT_BATTLE_BANNER);

      const battleStat: BattleStatId =
        isBattleStatId(input.battleStat) &&
        (isFreshServerProfile ||
          (existing.battleStat ?? DEFAULT_BATTLE_STAT) === DEFAULT_BATTLE_STAT ||
          cloudHasMoreProgress) &&
        isCosmeticUnlocked('battle_stat', input.battleStat, level, achievements, unlockStats, purchasedCosmetics)
          ? input.battleStat
          : (existing.battleStat ?? DEFAULT_BATTLE_STAT);

      const trickFx: TrickFxId =
        isTrickFxId(input.trickFx) &&
        (isFreshServerProfile ||
          (existing.trickFx ?? DEFAULT_TRICK_FX) === DEFAULT_TRICK_FX ||
          cloudHasMoreProgress) &&
        isCosmeticUnlocked('trick_fx', input.trickFx, level, achievements, unlockStats, purchasedCosmetics)
          ? input.trickFx
          : (existing.trickFx ?? DEFAULT_TRICK_FX);

      let avatarUrl = existing.avatarUrl ?? null;
      if (input.avatarUrl && (!avatarUrl || isFreshServerProfile)) {
        const res = validateAvatarUrl(input.avatarUrl);
        if (res.ok && res.value) avatarUrl = res.value;
      }

      let nextPlayerTag = existing.playerTag;
      const requestedTag = normalizePlayerTag(input.playerTag);
      if (
        requestedTag &&
        requestedTag !== existing.playerTag &&
        (isFreshServerProfile || !existing.playerTag || existing.playerTag === '#000000')
      ) {
        const collision = this.db
          .prepare('SELECT 1 FROM users WHERE player_tag = ? AND user_id != ? LIMIT 1')
          .get(requestedTag, userId);
        if (!collision) {
          nextPlayerTag = requestedTag;
        }
      }

      this.db
        .prepare(
          `UPDATE users SET
            player_tag = ?,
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
            purchased_cosmetics_json = ?,
            last_seen = ?
          WHERE user_id = ?`,
        )
        .run(
          nextPlayerTag,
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
          JSON.stringify(purchasedCosmetics),
          now,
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
            trophies = ?,
            win_streak = ?,
            best_win_streak = ?,
            kora_wins = ?,
            coins = ?,
            shards = ?,
            economy_json = ?,
            season_state_json = ?,
            daily_rewards_json = ?
          WHERE user_id = ?`,
        )
        .run(
          gamesPlayed,
          wins,
          losses,
          triple7Wins,
          dumpAllWins,
          elo,
          xp,
          level,
          trophies,
          winStreak,
          bestWinStreak,
          koraWins,
          coins,
          shards,
          JSON.stringify(economy),
          JSON.stringify(seasonState),
          JSON.stringify(dailyRewards),
          userId,
        );

      const upsertAcceptedFriendship = (otherUserId: string) => {
        if (!otherUserId || otherUserId === userId) return;
        const [low, high] = userId < otherUserId ? [userId, otherUserId] : [otherUserId, userId];
        const curRel = this.db
          .prepare('SELECT status FROM friendships WHERE user_low = ? AND user_high = ? LIMIT 1')
          .get(low, high) as { status: string } | undefined;
        if (!curRel) {
          this.db
            .prepare(
              `INSERT INTO friendships (user_low, user_high, status, requested_by, created_at, updated_at)
               VALUES (?, ?, 'accepted', ?, ?, ?)`,
            )
            .run(low, high, userId, now, now);
        } else if (curRel.status !== 'accepted') {
          this.db
            .prepare(
              "UPDATE friendships SET status = 'accepted', updated_at = ? WHERE user_low = ? AND user_high = ?",
            )
            .run(now, low, high);
        }
      };

      if (Array.isArray(input.friends)) {
        const seenTags = new Set<string>();
        for (const rawEntry of input.friends.slice(0, 100)) {
          let rawTag = '';
          let rawFriendName = '';
          if (typeof rawEntry === 'string') {
            const sep = rawEntry.indexOf('|');
            rawTag = sep >= 0 ? rawEntry.slice(0, sep) : rawEntry;
            rawFriendName = sep >= 0 ? rawEntry.slice(sep + 1) : '';
          } else if (rawEntry && typeof rawEntry === 'object') {
            rawTag = typeof rawEntry.playerTag === 'string' ? rawEntry.playerTag : '';
            rawFriendName = typeof rawEntry.displayName === 'string' ? rawEntry.displayName : '';
          }
          const friendTag = normalizePlayerTag(rawTag);
          if (!friendTag || friendTag === nextPlayerTag || seenTags.has(friendTag)) continue;
          seenTags.add(friendTag);

          const friendName = sanitizeDisplayText(rawFriendName).slice(0, 20);
          const friendUser = this.getUserByPlayerTagSync(friendTag);
          if (friendUser && friendUser.userId !== userId) {
            upsertAcceptedFriendship(friendUser.userId);
            this.db
              .prepare('DELETE FROM cloud_friend_links WHERE owner_user_id = ? AND friend_tag = ?')
              .run(userId, friendTag);
          } else {
            this.db
              .prepare(
                `INSERT INTO cloud_friend_links (owner_user_id, friend_tag, friend_name, updated_at)
                 VALUES (?, ?, ?, ?)
                 ON CONFLICT(owner_user_id, friend_tag) DO UPDATE SET
                   friend_name = CASE WHEN excluded.friend_name != '' THEN excluded.friend_name ELSE cloud_friend_links.friend_name END,
                   updated_at = excluded.updated_at`,
              )
              .run(userId, friendTag, friendName, now);
          }
        }
      }

      if (nextPlayerTag && nextPlayerTag !== '#000000') {
        const waitingOwners = this.db
          .prepare('SELECT owner_user_id FROM cloud_friend_links WHERE friend_tag = ?')
          .all(nextPlayerTag) as Array<{ owner_user_id: string }>;
        for (const row of waitingOwners) {
          if (row.owner_user_id && row.owner_user_id !== userId) {
            upsertAcceptedFriendship(row.owner_user_id);
          }
        }
        this.db.prepare('DELETE FROM cloud_friend_links WHERE friend_tag = ?').run(nextPlayerTag);
      }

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

      const playedAt = input.endedAt || Date.now();
      const validParticipantIds: string[] = [];
      const validParticipants: { userId: string; eliminated: boolean }[] = [];
      const beforeCosmeticState = new Map<
        string,
        {
          level: number;
          achievements: string[];
          stats: CosmeticUnlockStats;
          purchasedIds: string[];
        }
      >();

      for (const p of input.participants) {
        const storedBefore = p.userId ? this.getUserByIdSync(p.userId) : null;
        if (!p.userId || !storedBefore) continue;
        const statsBefore = this.getStatsSync(p.userId);
        beforeCosmeticState.set(p.userId, {
          level: statsBefore.level,
          achievements: [...(storedBefore.achievements ?? [])],
          purchasedIds: [...(storedBefore.purchasedCosmetics ?? [])],
          stats: {
            trophies: statsBefore.trophies,
            wins: statsBefore.wins,
            gamesPlayed: statsBefore.gamesPlayed,
            triple7Wins: statsBefore.triple7Wins,
            dumpAllWins: statsBefore.dumpAllWins,
            bestWinStreak: statsBefore.bestWinStreak,
            koraWins: statsBefore.koraWins,
            activePlayDays: statsBefore.dailyRewards?.activePlayDays ?? 0,
            playStreakDays: statsBefore.dailyRewards?.playStreakDays ?? 0,
          },
        });
        validParticipantIds.push(p.userId);
        validParticipants.push({ userId: p.userId, eliminated: !!p.eliminated });
      }

      if (input.roundOnly) {
        const xp: XpAward[] = [];
        if (validParticipants.length >= 2) {
          const tableSize = validParticipants.length;
          const updXp = this.db.prepare('UPDATE stats SET xp = ?, level = ? WHERE user_id = ?');
          const updDaily = this.db.prepare(
            'UPDATE stats SET daily_rewards_json = ? WHERE user_id = ?',
          );

          for (const p of validParticipants) {
            const s = this.ensureStatsRowSync(p.userId);
            const previousXp = s.xp;
            const previousLevel = levelFromXp(previousXp);
            const roundXp = Math.max(
              5,
              Math.round(
                computeGameXp({
                  isWinner: p.userId === winnerUserId,
                  winReason: input.winReason,
                  eliminated: p.eliminated,
                  tableSize,
                }) * 0.5,
              ),
            );
            const nextXp = previousXp + roundXp;
            const nextLevel = levelFromXp(nextXp);
            updXp.run(nextXp, nextLevel, p.userId);

            const dailyEval = computeDailyActivePlay(s.dailyRewards, playedAt);
            if (dailyEval.incremented) {
              updDaily.run(JSON.stringify(dailyEval.nextState), p.userId);
            }

            const award: XpAward = {
              userId: p.userId,
              xpGained: roundXp,
              previousXp,
              xp: nextXp,
              previousLevel,
              level: nextLevel,
              leveledUp: nextLevel > previousLevel,
              progression: progressForXp(nextXp),
              unlocked: cosmeticsUnlockedBetween(previousLevel, nextLevel),
            };
            const beforeState = beforeCosmeticState.get(p.userId);
            if (beforeState) {
              const beforePurchased = new Set(beforeState.purchasedIds);
              const unlockedByProgress = cosmeticsUnlockedByProgress(beforeState, {
                level: nextLevel,
                achievements: beforeState.achievements,
                purchasedIds: beforeState.purchasedIds,
                stats: {
                  ...beforeState.stats,
                  activePlayDays: dailyEval.nextState.activePlayDays,
                  playStreakDays: dailyEval.nextState.playStreakDays,
                },
              });
              for (const c of unlockedByProgress) {
                if (
                  !beforePurchased.has(cosmeticPurchaseKey(c.kind, c.id)) &&
                  !award.unlocked.some((u) => u.kind === c.kind && u.id === c.id)
                ) {
                  award.unlocked.push(c);
                }
              }
            }
            xp.push(award);
          }
        }
        return { xp, trophies: [], dailyQuests: [], coins: [], mysteryPacks: [] };
      }

      for (const p of validParticipants) {
        const isWinner = p.userId === winnerUserId;
        this.incrementStatsSync(p.userId, {
          gamesPlayed: 1,
          wins: isWinner ? 1 : 0,
          losses: isWinner ? 0 : 1,
          triple7Wins: isWinner && input.winReason === 'triple_7' ? 1 : 0,
          dumpAllWins: isWinner && input.winReason === 'dump_all' ? 1 : 0,
        });

        const cur = this.getStatsSync(p.userId);
        const nextStreak = isWinner ? (cur.winStreak ?? 0) + 1 : 0;
        const bestStreak = Math.max(cur.bestWinStreak ?? 0, nextStreak);
        const koraInc = input.specialMove?.authorUserId === p.userId ? 1 : 0;
        this.db
          .prepare(
            'UPDATE stats SET win_streak = ?, best_win_streak = ?, kora_wins = kora_wins + ? WHERE user_id = ?',
          )
          .run(nextStreak, bestStreak, koraInc, p.userId);
      }

      this.applyEloUpdatesSync(validParticipantIds, winnerUserId);
      const xp = this.applyXpAwardsSync(validParticipants, winnerUserId, input.winReason);
      const trophies = this.applyTrophyAwardsSync(
        validParticipantIds,
        winnerUserId,
        input.specialMove ?? null,
      );

      const coins: CoinAward[] = [];
      if (validParticipantIds.length >= 2 && winnerUserId) {
        const winnerStats = this.ensureStatsRowSync(winnerUserId);
        const previousCoins = Math.max(0, winnerStats.coins ?? 0);
        const coinsGained = computeGameCoins({
          isWinner: true,
          winReason: input.winReason,
          didSpecialMove: input.specialMove?.authorUserId === winnerUserId,
          tableSize: validParticipantIds.length,
        });
        if (coinsGained > 0) {
          const nextCoins = previousCoins + coinsGained;
          this.db.prepare('UPDATE stats SET coins = ? WHERE user_id = ?').run(nextCoins, winnerUserId);
          coins.push({
            userId: winnerUserId,
            coinsGained,
            previousCoins,
            coins: nextCoins,
            source: 'win',
          });
        }
      }

      const dailyQuests: DailyQuestAward[] = [];
      const mysteryPacks: MysteryPackAward[] = [];

      for (const userId of validParticipantIds) {
        const storedUser = this.getUserByIdSync(userId);
        if (!storedUser) continue;
        const updatedStats = this.getStatsSync(userId);
        const isWinner = userId === winnerUserId;
        const didSpecialMove = input.specialMove?.authorUserId === userId;

        const qEval = evaluateDailyQuestsForGame({
          currentState: updatedStats.dailyQuests ?? buildDefaultDailyQuests(undefined),
          isWinner,
          winReason: input.winReason,
          didSpecialMove,
          newWinStreak: updatedStats.winStreak ?? 0,
          nowMs: playedAt,
        });

        let finalXp = updatedStats.xp + qEval.bonusXp;
        let finalLevel = levelFromXp(finalXp);
        let finalTrophies = updatedStats.trophies + qEval.bonusTrophies;
        const dailyEval = computeDailyActivePlay(updatedStats.dailyRewards, playedAt);

        this.db
          .prepare(
            'UPDATE stats SET daily_quests_json = ?, xp = ?, level = ?, trophies = ?, daily_rewards_json = ? WHERE user_id = ?',
          )
          .run(
            JSON.stringify(qEval.nextState),
            finalXp,
            finalLevel,
            finalTrophies,
            JSON.stringify(dailyEval.nextState),
            userId,
          );

        const xpAward = xp.find((a) => a.userId === userId);
        if (xpAward && qEval.bonusXp > 0) {
          const prevLevel = xpAward.level;
          xpAward.xpGained += qEval.bonusXp;
          xpAward.xp = finalXp;
          xpAward.level = finalLevel;
          xpAward.leveledUp = finalLevel > xpAward.previousLevel;
          xpAward.progression = progressForXp(finalXp);
          if (finalLevel > prevLevel) {
            const beforePurchased = new Set(beforeCosmeticState.get(userId)?.purchasedIds ?? []);
            for (const c of cosmeticsUnlockedBetween(prevLevel, finalLevel)) {
              if (
                !beforePurchased.has(cosmeticPurchaseKey(c.kind, c.id)) &&
                !xpAward.unlocked.some((u) => u.kind === c.kind && u.id === c.id)
              ) {
                xpAward.unlocked.push(c);
              }
            }
          }
        }
        const trophyAward = trophies.find((t) => t.userId === userId);
        if (trophyAward && qEval.bonusTrophies > 0) {
          trophyAward.trophies = finalTrophies;
          trophyAward.delta += qEval.bonusTrophies;
          trophyAward.rank = rankForTrophies(finalTrophies);
          trophyAward.rankChanged = trophyAward.previousRank.label !== trophyAward.rank.label;
          trophyAward.promoted = finalTrophies > trophyAward.previousTrophies && trophyAward.rankChanged;
        }

        dailyQuests.push({
          userId,
          dailyQuests: qEval.nextState,
          firstWinTriggered: qEval.firstWinTriggered,
          completedQuests: qEval.completedQuests,
          bonusXp: qEval.bonusXp,
          bonusTrophies: qEval.bonusTrophies,
        });

        const evalResult = evaluateUnlockedAchievements(
          updatedStats,
          storedUser.achievements ?? [],
          {
            isWinner,
            winReason: input.winReason,
            didSpecialMove,
          },
        );
        if (evalResult.newlyUnlocked.length > 0) {
          this.db
            .prepare('UPDATE users SET achievements_json = ? WHERE user_id = ?')
            .run(JSON.stringify(evalResult.all), userId);
        }
        const beforeState = beforeCosmeticState.get(userId);
        if (xpAward && beforeState) {
          const unlockedByStats = cosmeticsUnlockedByProgress(beforeState, {
            level: finalLevel,
            achievements: evalResult.all,
            purchasedIds: beforeState.purchasedIds,
            stats: {
              trophies: finalTrophies,
              wins: updatedStats.wins,
              gamesPlayed: updatedStats.gamesPlayed,
              triple7Wins: updatedStats.triple7Wins,
              dumpAllWins: updatedStats.dumpAllWins,
              bestWinStreak: updatedStats.bestWinStreak,
              koraWins: updatedStats.koraWins,
              activePlayDays: dailyEval.nextState.activePlayDays,
              playStreakDays: dailyEval.nextState.playStreakDays,
            },
          });
          const beforePurchased = new Set(beforeState.purchasedIds);
          xpAward.unlocked = xpAward.unlocked.filter(
            (u) => !beforePurchased.has(cosmeticPurchaseKey(u.kind, u.id)),
          );
          for (const c of [...evalResult.newlyUnlockedCosmetics, ...unlockedByStats]) {
            if (
              !beforePurchased.has(cosmeticPurchaseKey(c.kind, c.id)) &&
              !xpAward.unlocked.some((u) => u.kind === c.kind && u.id === c.id)
            ) {
              xpAward.unlocked.push(c);
            }
          }
        }

        let nextEcon = normalizeEconomyState(updatedStats.economy, playedAt);
        const earnedForPlayer: PendingPack[] = [];
        if (validParticipantIds.length >= 2 && isWinner) {
          const winEcon = evaluateMultiplayerWinEconomy(nextEcon, playedAt);
          nextEcon = winEcon.nextState;
          earnedForPlayer.push(...winEcon.awardedPacks);
        }
        const allQuestsCompleted =
          qEval.nextState.quests.length > 0 && qEval.nextState.quests.every((q) => q.completed);
        const questPackEval = evaluateQuestCompletionBonusPack(nextEcon, allQuestsCompleted, playedAt);
        nextEcon = questPackEval.nextState;
        if (questPackEval.awardedPack) {
          earnedForPlayer.push(questPackEval.awardedPack);
        }
        const nextSeason = recordSeasonMatchResult(
          updatedStats.seasonState,
          finalTrophies,
          validParticipantIds.length >= 2,
          playedAt,
        );
        this.db
          .prepare('UPDATE stats SET economy_json = ?, season_state_json = ? WHERE user_id = ?')
          .run(JSON.stringify(nextEcon), JSON.stringify(nextSeason), userId);
        if (earnedForPlayer.length > 0) {
          mysteryPacks.push({
            userId,
            newlyEarned: earnedForPlayer,
            totalPending: nextEcon.pendingPacks.length,
            economy: nextEcon,
          });
        }
      }

      if (validParticipantIds.length >= 2) {
        const matchHistoryId = randomUUID();
        const historyParticipants: MatchHistoryParticipant[] = validParticipants.map((p) => {
          const u = this.getUserByIdSync(p.userId);
          const ta = trophies.find((t) => t.userId === p.userId);
          return {
            userId: p.userId,
            playerTag: u?.playerTag,
            displayName: u?.displayName || 'Invité',
            won: p.userId === winnerUserId,
            eliminated: p.eliminated,
            trophyDelta: ta?.delta ?? 0,
          };
        });
        this.db
          .prepare(
            `INSERT INTO match_history (
              id, room_code, played_at, win_reason, winner_user_id, special_move_kind, participants_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            matchHistoryId,
            input.roomCode,
            playedAt,
            input.winReason,
            winnerUserId,
            input.specialMove?.kind ?? null,
            JSON.stringify(historyParticipants),
          );
        const linkStmt = this.db.prepare(
          'INSERT OR IGNORE INTO match_history_participants (match_id, user_id, played_at) VALUES (?, ?, ?)',
        );
        for (const uid of validParticipantIds) {
          linkStmt.run(matchHistoryId, uid, playedAt);
        }
      }

      return { xp, trophies, dailyQuests, coins, mysteryPacks };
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
          u.player_tag,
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
      player_tag: string | null;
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
        playerTag: normalizePlayerTag(r.player_tag) ?? '#000000',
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

  async getMatchHistory(userId: string, limit = 20): Promise<MatchHistoryEntry[]> {
    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit) || 20));
    const rows = this.db
      .prepare(
        `SELECT mh.id, mh.room_code, mh.played_at, mh.win_reason, mh.winner_user_id, mh.special_move_kind, mh.participants_json
         FROM match_history mh
         JOIN match_history_participants mhp ON mhp.match_id = mh.id
         WHERE mhp.user_id = ?
         ORDER BY mh.played_at DESC
         LIMIT ?`,
      )
      .all(userId, safeLimit) as Array<{
      id: string;
      room_code: string;
      played_at: number;
      win_reason: string | null;
      winner_user_id: string | null;
      special_move_kind: string | null;
      participants_json: string;
    }>;

    return rows.map((r) => {
      let participants: MatchHistoryParticipant[] = [];
      try {
        const parsed = JSON.parse(r.participants_json);
        if (Array.isArray(parsed)) participants = parsed as MatchHistoryParticipant[];
      } catch {
        participants = [];
      }
      return {
        id: r.id,
        roomCode: r.room_code,
        playedAt: Number(r.played_at),
        winReason: (r.win_reason as MatchHistoryEntry['winReason']) ?? null,
        winnerUserId: r.winner_user_id ?? null,
        specialMoveKind: (r.special_move_kind as MatchHistoryEntry['specialMoveKind']) ?? null,
        participants,
      };
    });
  }

  private getFriendRelationStatusSync(viewerId: string, targetId: string): FriendRelationStatus {
    if (!viewerId || viewerId === targetId) return 'none';
    const [low, high] = viewerId < targetId ? [viewerId, targetId] : [targetId, viewerId];
    const row = this.db
      .prepare('SELECT status, requested_by FROM friendships WHERE user_low = ? AND user_high = ? LIMIT 1')
      .get(low, high) as { status: string; requested_by: string } | undefined;
    if (!row) return 'none';
    if (row.status === 'accepted') return 'accepted';
    return row.requested_by === viewerId ? 'pending_out' : 'pending_in';
  }

  async getPublicProfile(targetUserId: string, viewerUserId?: string): Promise<PublicProfileView | null> {
    const user = this.getUserByIdSync(targetUserId);
    if (!user) return null;
    const stats = this.getStatsSync(targetUserId);
    const recentMatches = await this.getMatchHistory(targetUserId, 8);
    const friendStatus = viewerUserId
      ? this.getFriendRelationStatusSync(viewerUserId, targetUserId)
      : 'none';

    return {
      userId: user.userId,
      playerTag: user.playerTag,
      displayName: user.displayName || 'Invité',
      avatarUrl: user.avatarUrl ?? null,
      nameStyle: user.nameStyle ?? DEFAULT_NAME_STYLE,
      playerTitle: user.playerTitle ?? DEFAULT_PLAYER_TITLE,
      avatarFrame: user.avatarFrame ?? DEFAULT_AVATAR_FRAME,
      battleBanner: user.battleBanner ?? DEFAULT_BATTLE_BANNER,
      battleStat: user.battleStat ?? DEFAULT_BATTLE_STAT,
      achievements: user.achievements ?? [],
      stats,
      rank: rankForTrophies(stats.trophies),
      recentMatches,
      friendStatus,
    };
  }

  async searchPlayers(
    query: string,
    viewerUserId: string,
    limit = 12,
    mode: PlayerSearchMode = 'auto',
  ): Promise<PlayerSearchEntry[]> {
    const clean = query.trim();
    if (!clean) return [];
    const safeLimit = Math.max(1, Math.min(20, Math.floor(limit) || 12));

    type SearchRow = {
      user_id: string;
      player_tag: string | null;
      display_name: string;
      avatar_url: string | null;
      name_style: string | null;
      avatar_frame: string | null;
      player_title: string | null;
      trophies: number;
    };

    let rows: SearchRow[] = [];
    if (mode === 'tag') {
      const prefix = normalizeTagPrefix(clean);
      if (!prefix || prefix.length < 3) return [];
      if (prefix.length === 7) {
        rows = this.db
          .prepare(
            `SELECT u.user_id, u.player_tag, u.display_name, u.avatar_url, u.name_style, u.avatar_frame, u.player_title,
                    COALESCE(s.trophies, 0) AS trophies
             FROM users u
             LEFT JOIN stats s ON s.user_id = u.user_id
             WHERE u.player_tag = ? AND u.user_id != ?
             LIMIT 1`,
          )
          .all(prefix, viewerUserId) as SearchRow[];
      } else {
        rows = this.db
          .prepare(
            `SELECT u.user_id, u.player_tag, u.display_name, u.avatar_url, u.name_style, u.avatar_frame, u.player_title,
                    COALESCE(s.trophies, 0) AS trophies
             FROM users u
             LEFT JOIN stats s ON s.user_id = u.user_id
             WHERE u.user_id != ? AND u.player_tag LIKE ?
             ORDER BY COALESCE(s.trophies, 0) DESC, u.last_seen DESC
             LIMIT ?`,
          )
          .all(viewerUserId, `${prefix}%`, safeLimit) as SearchRow[];
      }
    } else if (mode === 'name') {
      if (clean.length < 2) return [];
      const escaped = clean.replace(/[\\%_]/g, '\\$&');
      rows = this.db
        .prepare(
          `SELECT u.user_id, u.player_tag, u.display_name, u.avatar_url, u.name_style, u.avatar_frame, u.player_title,
                  COALESCE(s.trophies, 0) AS trophies
           FROM users u
           LEFT JOIN stats s ON s.user_id = u.user_id
           WHERE u.user_id != ?
             AND (
               LOWER(u.display_name) LIKE LOWER(?) ESCAPE '\\'
               OR LOWER(u.username) = LOWER(?)
             )
           ORDER BY
             CASE WHEN LOWER(u.display_name) = LOWER(?) THEN 0 ELSE 1 END,
             COALESCE(s.trophies, 0) DESC,
             u.last_seen DESC
           LIMIT ?`,
        )
        .all(viewerUserId, `%${escaped}%`, clean, clean, safeLimit) as SearchRow[];
    } else {
      const { tag, namePart, hasHash } = parsePlayerLookupInput(clean);
      if (hasHash && tag) {
        rows = this.db
          .prepare(
            `SELECT u.user_id, u.player_tag, u.display_name, u.avatar_url, u.name_style, u.avatar_frame, u.player_title,
                    COALESCE(s.trophies, 0) AS trophies
             FROM users u
             LEFT JOIN stats s ON s.user_id = u.user_id
             WHERE u.player_tag = ? AND u.user_id != ?
             LIMIT 1`,
          )
          .all(tag, viewerUserId) as SearchRow[];
      } else if (namePart.length >= 2) {
        const escaped = namePart.replace(/[\\%_]/g, '\\$&');
        rows = this.db
          .prepare(
            `SELECT u.user_id, u.player_tag, u.display_name, u.avatar_url, u.name_style, u.avatar_frame, u.player_title,
                    COALESCE(s.trophies, 0) AS trophies
             FROM users u
             LEFT JOIN stats s ON s.user_id = u.user_id
             WHERE u.user_id != ?
               AND (
                 (? IS NOT NULL AND u.player_tag = ?)
                 OR LOWER(u.display_name) LIKE LOWER(?) ESCAPE '\\'
                 OR LOWER(u.username) = LOWER(?)
               )
             ORDER BY
               CASE
                 WHEN (? IS NOT NULL AND u.player_tag = ?) THEN 0
                 WHEN LOWER(u.display_name) = LOWER(?) THEN 1
                 ELSE 2
               END,
               COALESCE(s.trophies, 0) DESC,
               u.last_seen DESC
             LIMIT ?`,
          )
          .all(
            viewerUserId,
            tag,
            tag,
            `%${escaped}%`,
            namePart,
            tag,
            tag,
            namePart,
            safeLimit,
          ) as SearchRow[];
      } else {
        return [];
      }
    }

    return rows.map((r) => {
      const trophies = Number(r.trophies ?? 0);
      return {
        userId: r.user_id,
        playerTag: normalizePlayerTag(r.player_tag) ?? '#000000',
        displayName: r.display_name || 'Invité',
        avatarUrl: r.avatar_url ?? null,
        nameStyle: isNameStyleId(r.name_style) ? r.name_style : DEFAULT_NAME_STYLE,
        avatarFrame: isAvatarFrameId(r.avatar_frame) ? r.avatar_frame : DEFAULT_AVATAR_FRAME,
        playerTitle: isPlayerTitleId(r.player_title) ? r.player_title : DEFAULT_PLAYER_TITLE,
        trophies,
        rank: rankForTrophies(trophies),
        friendStatus: this.getFriendRelationStatusSync(viewerUserId, r.user_id),
      };
    });
  }

  private promoteWaitingCloudFriendLinksSync(userId: string): void {
    const now = Date.now();
    const userRow = this.db
      .prepare('SELECT player_tag FROM users WHERE user_id = ? LIMIT 1')
      .get(userId) as { player_tag: string | null } | undefined;
    const myTag = normalizePlayerTag(userRow?.player_tag);

    const promotePair = (otherUserId: string, requestedBy: string) => {
      if (!otherUserId || otherUserId === userId) return;
      const [low, high] = userId < otherUserId ? [userId, otherUserId] : [otherUserId, userId];
      const existing = this.db
        .prepare('SELECT status FROM friendships WHERE user_low = ? AND user_high = ? LIMIT 1')
        .get(low, high) as { status: string } | undefined;
      if (!existing) {
        this.db
          .prepare(
            `INSERT INTO friendships (user_low, user_high, status, requested_by, created_at, updated_at)
             VALUES (?, ?, 'accepted', ?, ?, ?)`,
          )
          .run(low, high, requestedBy, now, now);
      } else if (existing.status !== 'accepted') {
        this.db
          .prepare(
            "UPDATE friendships SET status = 'accepted', updated_at = ? WHERE user_low = ? AND user_high = ?",
          )
          .run(now, low, high);
      }
    };

    if (myTag && myTag !== '#000000') {
      const incoming = this.db
        .prepare('SELECT owner_user_id FROM cloud_friend_links WHERE friend_tag = ? AND owner_user_id != ?')
        .all(myTag, userId) as Array<{ owner_user_id: string }>;
      if (incoming.length > 0) {
        for (const row of incoming) {
          promotePair(row.owner_user_id, row.owner_user_id);
        }
        this.db.prepare('DELETE FROM cloud_friend_links WHERE friend_tag = ?').run(myTag);
      }
    }

    const outgoing = this.db
      .prepare(
        `SELECT c.friend_tag, u.user_id AS matched_user_id
         FROM cloud_friend_links c
         JOIN users u ON u.player_tag = c.friend_tag
         WHERE c.owner_user_id = ? AND u.user_id != ?`,
      )
      .all(userId, userId) as Array<{ friend_tag: string; matched_user_id: string }>;
    for (const row of outgoing) {
      promotePair(row.matched_user_id, userId);
      this.db
        .prepare('DELETE FROM cloud_friend_links WHERE owner_user_id = ? AND friend_tag = ?')
        .run(userId, row.friend_tag);
    }
  }

  async listFriends(userId: string): Promise<FriendsOverview> {
    this.promoteWaitingCloudFriendLinksSync(userId);
    const rows = this.db
      .prepare(
        `SELECT f.user_low, f.user_high, f.status, f.requested_by, f.created_at,
                u.user_id, u.player_tag, u.display_name, u.avatar_url, u.name_style, u.avatar_frame, u.player_title,
                COALESCE(s.trophies, 0) AS trophies
         FROM friendships f
         JOIN users u ON u.user_id = CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END
         LEFT JOIN stats s ON s.user_id = u.user_id
         WHERE f.user_low = ? OR f.user_high = ?
         ORDER BY f.updated_at DESC
         LIMIT 100`,
      )
      .all(userId, userId, userId) as Array<{
      status: string;
      requested_by: string;
      created_at: number;
      user_id: string;
      player_tag: string | null;
      display_name: string;
      avatar_url: string | null;
      name_style: string | null;
      avatar_frame: string | null;
      player_title: string | null;
      trophies: number;
    }>;

    const friends: FriendEntry[] = [];
    const incoming: FriendEntry[] = [];
    const outgoing: FriendEntry[] = [];
    const acceptedTags = new Set<string>();

    for (const r of rows) {
      const trophies = Number(r.trophies ?? 0);
      const tag = normalizePlayerTag(r.player_tag) ?? '#000000';
      const entry: FriendEntry = {
        userId: r.user_id,
        playerTag: tag,
        displayName: r.display_name || 'Invité',
        avatarUrl: r.avatar_url ?? null,
        nameStyle: isNameStyleId(r.name_style) ? r.name_style : DEFAULT_NAME_STYLE,
        avatarFrame: isAvatarFrameId(r.avatar_frame) ? r.avatar_frame : DEFAULT_AVATAR_FRAME,
        playerTitle: isPlayerTitleId(r.player_title) ? r.player_title : DEFAULT_PLAYER_TITLE,
        trophies,
        rank: rankForTrophies(trophies),
        createdAt: Number(r.created_at),
      };
      if (r.status === 'accepted') {
        friends.push(entry);
        if (tag !== '#000000') acceptedTags.add(tag);
      } else if (r.requested_by === userId) {
        outgoing.push(entry);
      } else {
        incoming.push(entry);
      }
    }

    const cloudLinks = this.db
      .prepare(
        `SELECT friend_tag, friend_name, updated_at
         FROM cloud_friend_links
         WHERE owner_user_id = ?
         ORDER BY updated_at DESC
         LIMIT 100`,
      )
      .all(userId) as Array<{ friend_tag: string; friend_name: string; updated_at: number }>;

    for (const link of cloudLinks) {
      const tag = normalizePlayerTag(link.friend_tag);
      if (!tag || acceptedTags.has(tag)) continue;
      acceptedTags.add(tag);
      friends.push({
        userId: `cloud:${tag}`,
        playerTag: tag,
        displayName: link.friend_name || `Joueur ${tag}`,
        avatarUrl: null,
        nameStyle: DEFAULT_NAME_STYLE,
        avatarFrame: DEFAULT_AVATAR_FRAME,
        playerTitle: DEFAULT_PLAYER_TITLE,
        trophies: 0,
        rank: rankForTrophies(0),
        createdAt: Number(link.updated_at),
        pendingCloud: true,
      });
    }

    return { friends, incoming, outgoing };
  }

  async sendFriendRequest(
    requesterId: string,
    targetIdentifier: string,
    mode: PlayerSearchMode = 'auto',
  ): Promise<{ ok: boolean; code?: ServerErrorCode; error?: string; targetUserId?: string }> {
    const clean = targetIdentifier.trim();
    if (!clean) return { ok: false, code: 'INVALID_ACTION', error: 'Pseudo ou identifiant requis.' };

    let target: StoredUser | null = null;
    if (mode === 'tag') {
      const exactTag = normalizePlayerTag(clean);
      if (!exactTag) {
        return {
          ok: false,
          code: 'INVALID_ACTION',
          error: 'Identifiant invalide (ex. #K7M4P9 ou K7M4P9).',
        };
      }
      target = this.getUserByPlayerTagSync(exactTag);
    } else if (mode === 'name') {
      target = this.getUserByIdSync(clean) ?? this.getUserByUsernameSync(clean);
      if (!target) {
        const byDisplay = this.db
          .prepare(
            `SELECT ${USER_COLS} FROM users WHERE LOWER(display_name) = LOWER(?) AND user_id != ? LIMIT 2`,
          )
          .all(clean, requesterId) as unknown as UserRow[];
        if (byDisplay.length > 1) {
          return {
            ok: false,
            code: 'AMBIGUOUS_PLAYER',
            error:
              'Plusieurs joueurs portent ce pseudo. Choisissez le bon joueur dans la liste ci-dessous.',
          };
        }
        if (byDisplay.length === 1) {
          target = mapUser(byDisplay[0]);
        }
      }
    } else {
      const { tag, hasHash } = parsePlayerLookupInput(clean);
      if (hasHash && tag) {
        target = this.getUserByPlayerTagSync(tag);
      } else {
        target = this.getUserByIdSync(clean) ?? this.getUserByUsernameSync(clean);
        if (!target) {
          const byDisplay = this.db
            .prepare(
              `SELECT ${USER_COLS} FROM users WHERE LOWER(display_name) = LOWER(?) AND user_id != ? LIMIT 2`,
            )
            .all(clean, requesterId) as unknown as UserRow[];
          if (byDisplay.length > 1) {
            return {
              ok: false,
              code: 'AMBIGUOUS_PLAYER',
              error:
                'Plusieurs joueurs portent ce pseudo. Choisissez le joueur dans la liste ou utilisez son identifiant.',
            };
          }
          if (byDisplay.length === 1) {
            target = mapUser(byDisplay[0]);
          }
        }
        if (!target && tag) {
          target = this.getUserByPlayerTagSync(tag);
        }
      }
    }

    if (!target) return { ok: false, code: 'PLAYER_NOT_FOUND', error: 'Joueur introuvable.' };
    if (target.userId === requesterId) {
      return { ok: false, code: 'INVALID_ACTION', error: 'Vous ne pouvez pas vous ajouter vous-même.' };
    }

    const [low, high] =
      requesterId < target.userId ? [requesterId, target.userId] : [target.userId, requesterId];
    const existing = this.db
      .prepare('SELECT status, requested_by FROM friendships WHERE user_low = ? AND user_high = ? LIMIT 1')
      .get(low, high) as { status: string; requested_by: string } | undefined;

    const now = Date.now();
    if (existing) {
      if (existing.status === 'accepted') {
        return { ok: false, code: 'INVALID_ACTION', error: 'Vous êtes déjà amis.' };
      }
      if (existing.requested_by !== requesterId) {
        this.db
          .prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE user_low = ? AND user_high = ?")
          .run(now, low, high);
        return { ok: true, targetUserId: target.userId };
      }
      return { ok: false, code: 'INVALID_ACTION', error: 'Demande déjà envoyée.' };
    }

    this.db
      .prepare(
        `INSERT INTO friendships (user_low, user_high, status, requested_by, created_at, updated_at)
         VALUES (?, ?, 'pending', ?, ?, ?)`,
      )
      .run(low, high, requesterId, now, now);

    return { ok: true, targetUserId: target.userId };
  }

  async respondFriendRequest(
    userId: string,
    otherUserId: string,
    action: 'accept' | 'decline' | 'remove',
  ): Promise<{ ok: boolean; error?: string }> {
    if (!otherUserId || otherUserId === userId) {
      return { ok: false, error: 'Joueur invalide.' };
    }
    if (otherUserId.startsWith('cloud:')) {
      if (action !== 'decline' && action !== 'remove') {
        return { ok: false, error: 'Action invalide.' };
      }
      const tag = normalizePlayerTag(otherUserId.slice('cloud:'.length));
      if (tag) {
        this.db
          .prepare('DELETE FROM cloud_friend_links WHERE owner_user_id = ? AND friend_tag = ?')
          .run(userId, tag);
      }
      return { ok: true };
    }
    const [low, high] = userId < otherUserId ? [userId, otherUserId] : [otherUserId, userId];
    if (action === 'decline' || action === 'remove') {
      this.db
        .prepare('DELETE FROM friendships WHERE user_low = ? AND user_high = ?')
        .run(low, high);
      const self = this.getUserByIdSync(userId);
      const other = this.getUserByIdSync(otherUserId);
      if (other?.playerTag) {
        this.db
          .prepare('DELETE FROM cloud_friend_links WHERE owner_user_id = ? AND friend_tag = ?')
          .run(userId, other.playerTag);
      }
      if (self?.playerTag) {
        this.db
          .prepare('DELETE FROM cloud_friend_links WHERE owner_user_id = ? AND friend_tag = ?')
          .run(otherUserId, self.playerTag);
      }
      return { ok: true };
    }

    const existing = this.db
      .prepare('SELECT status, requested_by FROM friendships WHERE user_low = ? AND user_high = ? LIMIT 1')
      .get(low, high) as { status: string; requested_by: string } | undefined;
    if (!existing) return { ok: false, error: 'Invitation introuvable.' };
    if (existing.requested_by === userId) {
      return { ok: false, error: 'Seul le destinataire peut accepter cette demande.' };
    }

    this.db
      .prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE user_low = ? AND user_high = ?")
      .run(Date.now(), low, high);
    return { ok: true };
  }

  async createReport(
    input: CreateReportInput,
  ): Promise<{ ok: boolean; error?: string; autoSuspended?: boolean }> {
    if (!input.reporterId || !input.targetId || input.reporterId === input.targetId) {
      return { ok: false, error: 'Signalement invalide.' };
    }
    const reason = sanitizeDisplayText(input.reason).slice(0, 120);
    if (!reason) return { ok: false, error: 'Motif requis.' };

    const now = Date.now();
    const cutoff = now - 12 * 60 * 60 * 1000;
    const recent = this.db
      .prepare(
        'SELECT id FROM reports WHERE reporter_id = ? AND target_id = ? AND created_at > ? LIMIT 1',
      )
      .get(input.reporterId, input.targetId, cutoff);
    if (recent) {
      return { ok: false, error: 'Vous avez déjà signalé ce joueur récemment.' };
    }

    this.db
      .prepare(
        'INSERT INTO reports (id, reporter_id, target_id, reason, room_code, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(
        randomUUID(),
        input.reporterId,
        input.targetId,
        reason,
        input.roomCode ?? null,
        now,
      );

    // Auto-suspension 24h si >= 5 joueurs distincts signalent la même cible en 24h.
    const dayCutoff = now - 24 * 60 * 60 * 1000;
    const countRow = this.db
      .prepare(
        'SELECT COUNT(DISTINCT reporter_id) AS cnt FROM reports WHERE target_id = ? AND created_at > ?',
      )
      .get(input.targetId, dayCutoff) as { cnt: number } | undefined;
    let autoSuspended = false;
    if (Number(countRow?.cnt ?? 0) >= 5) {
      const banUntil = now + 24 * 60 * 60 * 1000;
      this.db
        .prepare('UPDATE users SET banned_until = ?, ban_reason = ? WHERE user_id = ? AND (banned_until IS NULL OR banned_until < ?)')
        .run(
          banUntil,
          'Suspension automatique (24h) suite à des signalements répétés.',
          input.targetId,
          banUntil,
        );
      autoSuspended = true;
    }

    return { ok: true, autoSuspended };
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

  async loadRecentCompletedTournaments(limit = 15): Promise<StoredTournamentFull[]> {
    const safeLimit = Math.max(1, Math.min(30, Math.floor(limit) || 15));
    const rows = this.db
      .prepare(
        `SELECT ${TOURNAMENT_COLS} FROM tournaments
        WHERE status = 'completed'
        ORDER BY updated_at DESC
        LIMIT ?`,
      )
      .all(safeLimit) as unknown as TournamentRow[];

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

  async getPlayerPlayProfile(userId: string): Promise<PlayerPlayProfile | null> {
    const row = this.db
      .prepare('SELECT profile_json, updated_at FROM player_ai_profiles WHERE user_id = ?')
      .get(userId) as { profile_json: string; updated_at: number } | undefined;
    if (!row) return null;
    try {
      const parsed = JSON.parse(row.profile_json);
      return normalizePlayerPlayProfile(userId, parsed, Number(row.updated_at) || Date.now());
    } catch {
      return null;
    }
  }

  async upsertPlayerPlayProfile(profile: PlayerPlayProfile): Promise<void> {
    const normalized = normalizePlayerPlayProfile(profile.userId, profile, profile.updatedAt);
    const exists = this.getUserByIdSync(normalized.userId);
    if (!exists) return;
    this.db
      .prepare(
        `INSERT INTO player_ai_profiles (user_id, profile_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          profile_json = excluded.profile_json,
          updated_at = excluded.updated_at`,
      )
      .run(normalized.userId, JSON.stringify(normalized), normalized.updatedAt);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}
