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
  levelFromXp,
  progressForXp,
} from '../game/xp.js';
import {
  computeTrophyChanges,
  rankForTrophies,
  TROPHY_DEFAULT,
  type TrophyAdjustment,
} from '../game/trophies.js';
import {
  DEFAULT_CARD_BACK,
  DEFAULT_SKIN,
  isCardBackId,
  isSkinId,
  isTableTheme,
  type CardBackId,
  type SkinId,
  type TableTheme,
} from '../types/game.js';

export interface SqliteStoreOptions {
  /**
   * SQLite file path or `':memory:'` (default: `process.env.DB_PATH` or
   * `./data/la-mappe.db`).
   */
  filename?: string;
}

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
  created_at: number;
  last_seen: number;
  card_back: string;
  preferred_table_theme: string | null;
  skin: string;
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

function mapUser(row: UserRow): StoredUser {
  return {
    userId: row.user_id,
    displayName: row.display_name,
    deviceToken: row.device_token,
    username: row.username,
    passwordHash: row.password_hash,
    createdAt: Number(row.created_at),
    lastSeen: Number(row.last_seen),
    cardBack: isCardBackId(row.card_back) ? row.card_back : DEFAULT_CARD_BACK,
    preferredTableTheme: isTableTheme(row.preferred_table_theme) ? row.preferred_table_theme : null,
    skin: isSkinId(row.skin) ? row.skin : DEFAULT_SKIN,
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
 * Durable SQLite PersistenceStore backed by Node's built-in `node:sqlite`
 * (`DatabaseSync`), requiring zero C++ addons while persisting accounts, stats,
 * ELO, XP, trophies, cosmetics, leaderboards, and tournaments on disk.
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
        created_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
        card_back TEXT NOT NULL DEFAULT 'classique',
        preferred_table_theme TEXT,
        skin TEXT NOT NULL DEFAULT 'aucun'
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
        // Ignore rollback errors if connection already aborted.
      }
      throw err;
    }
  }

  getUserByToken(deviceToken: string): StoredUser | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE device_token = ? LIMIT 1')
      .get(deviceToken) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  getUserById(userId: string): StoredUser | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE user_id = ? LIMIT 1')
      .get(userId) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  getUserByUsername(username: string): StoredUser | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1')
      .get(username) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  createGuestUser(input: {
    userId: string;
    deviceToken: string;
    displayName?: string;
  }): StoredUser {
    const now = Date.now();
    const displayName = input.displayName ?? '';
    return this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO users (
            user_id, display_name, device_token, username, password_hash,
            created_at, last_seen, card_back, preferred_table_theme, skin
          ) VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, NULL, ?)`,
        )
        .run(
          input.userId,
          displayName,
          input.deviceToken,
          now,
          now,
          DEFAULT_CARD_BACK,
          DEFAULT_SKIN,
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
        createdAt: now,
        lastSeen: now,
        cardBack: DEFAULT_CARD_BACK,
        preferredTableTheme: null,
        skin: DEFAULT_SKIN,
      };
    });
  }

  upsertUser(user: StoredUser): StoredUser {
    return this.runInTransaction(() => {
      const existing = this.getUserById(user.userId);
      const createdAt = existing ? existing.createdAt : user.createdAt;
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

      this.db
        .prepare(
          `INSERT INTO users (
            user_id, display_name, device_token, username, password_hash,
            created_at, last_seen, card_back, preferred_table_theme, skin
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            display_name = excluded.display_name,
            device_token = excluded.device_token,
            username = excluded.username,
            password_hash = excluded.password_hash,
            last_seen = excluded.last_seen`,
        )
        .run(
          user.userId,
          user.displayName,
          user.deviceToken,
          user.username,
          user.passwordHash,
          createdAt,
          user.lastSeen,
          cardBack,
          preferredTableTheme,
          skin,
        );

      this.db
        .prepare(
          `INSERT OR IGNORE INTO stats (
            user_id, games_played, wins, losses, triple7_wins, dump_all_wins,
            elo, xp, level, trophies
          ) VALUES (?, 0, 0, 0, 0, 0, ?, 0, 1, ?)`,
        )
        .run(user.userId, ELO_DEFAULT, TROPHY_DEFAULT);

      return this.getUserById(user.userId)!;
    });
  }

  setDisplayName(userId: string, displayName: string): void {
    this.db
      .prepare('UPDATE users SET display_name = ?, last_seen = ? WHERE user_id = ?')
      .run(displayName, Date.now(), userId);
  }

  touchUser(userId: string, lastSeen: number = Date.now()): void {
    this.db
      .prepare('UPDATE users SET last_seen = ? WHERE user_id = ?')
      .run(lastSeen, userId);
  }

  setCredentials(userId: string, username: string, passwordHash: string): void {
    const existing = this.getUserByUsername(username);
    if (existing && existing.userId !== userId) {
      throw new Error('USERNAME_TAKEN');
    }
    this.db
      .prepare(
        'UPDATE users SET username = ?, password_hash = ?, last_seen = ? WHERE user_id = ?',
      )
      .run(username, passwordHash, Date.now(), userId);
  }

  getStats(userId: string): StoredStats {
    const row = this.db
      .prepare('SELECT * FROM stats WHERE user_id = ? LIMIT 1')
      .get(userId) as StatsRow | undefined;
    return row ? mapStats(row) : defaultStats(userId);
  }

  private ensureStatsRow(userId: string): StoredStats {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO stats (
          user_id, games_played, wins, losses, triple7_wins, dump_all_wins,
          elo, xp, level, trophies
        ) VALUES (?, 0, 0, 0, 0, 0, ?, 0, 1, ?)`,
      )
      .run(userId, ELO_DEFAULT, TROPHY_DEFAULT);
    return this.getStats(userId);
  }

  setCardBack(userId: string, cardBack: CardBackId): void {
    this.db
      .prepare('UPDATE users SET card_back = ? WHERE user_id = ?')
      .run(cardBack, userId);
  }

  setSkin(userId: string, skin: SkinId): void {
    this.db
      .prepare('UPDATE users SET skin = ? WHERE user_id = ?')
      .run(skin, userId);
  }

  setPreferredTableTheme(userId: string, theme: TableTheme | null): void {
    this.db
      .prepare('UPDATE users SET preferred_table_theme = ? WHERE user_id = ?')
      .run(theme, userId);
  }

  recordGameResult(input: GameResultInput): GameRewards {
    return this.runInTransaction(() => {
      const winnerExists =
        !!input.winnerUserId && this.getUserById(input.winnerUserId) !== null;
      const winnerUserId = winnerExists ? input.winnerUserId : null;

      const validParticipantIds: string[] = [];
      const validParticipants: { userId: string; eliminated: boolean }[] = [];

      for (const p of input.participants) {
        if (!p.userId || !this.getUserById(p.userId)) continue;
        validParticipantIds.push(p.userId);
        validParticipants.push({ userId: p.userId, eliminated: !!p.eliminated });

        const isWinner = p.userId === winnerUserId;
        this.incrementStats(p.userId, {
          gamesPlayed: 1,
          wins: isWinner ? 1 : 0,
          losses: isWinner ? 0 : 1,
          triple7Wins: isWinner && input.winReason === 'triple_7' ? 1 : 0,
          dumpAllWins: isWinner && input.winReason === 'dump_all' ? 1 : 0,
        });
      }

      this.applyEloUpdates(validParticipantIds, winnerUserId);
      const xp = this.applyXpAwards(validParticipants, winnerUserId, input.winReason);
      const trophies = this.applyTrophyAwards(
        validParticipantIds,
        winnerUserId,
        input.specialMove ?? null,
      );

      return { xp, trophies };
    });
  }

  private applyTrophyAwards(
    participantIds: string[],
    winnerUserId: string | null,
    specialMove: GameResultInput['specialMove'],
  ): TrophyAward[] {
    if (participantIds.length < 2) return [];

    const entries = participantIds.map((userId) => ({
      userId,
      trophies: this.ensureStatsRow(userId).trophies,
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

  private applyXpAwards(
    participants: { userId: string; eliminated: boolean }[],
    winnerUserId: string | null,
    winReason: GameResultInput['winReason'],
  ): XpAward[] {
    if (participants.length < 2) return [];

    const tableSize = participants.length;
    const awards: XpAward[] = [];
    const updateStmt = this.db.prepare('UPDATE stats SET xp = ?, level = ? WHERE user_id = ?');

    for (const p of participants) {
      const s = this.ensureStatsRow(p.userId);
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

  private applyEloUpdates(participantIds: string[], winnerUserId: string | null): void {
    if (participantIds.length < 2) return;

    const entries = participantIds.map((userId) => ({
      userId,
      rating: this.ensureStatsRow(userId).elo,
    }));

    const updates = computeEloUpdates(entries, winnerUserId);
    const updateStmt = this.db.prepare('UPDATE stats SET elo = ? WHERE user_id = ?');
    for (const [userId, rating] of updates) {
      updateStmt.run(rating, userId);
    }
  }

  incrementStats(userId: string, delta: Partial<Omit<StoredStats, 'userId'>>): void {
    if (!this.getUserById(userId)) return;
    this.ensureStatsRow(userId);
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

  getLeaderboard(limit: number): LeaderboardEntry[] {
    const raw = Number.isFinite(limit) ? Math.floor(limit) : 10;
    const n = Math.max(1, Math.min(100, raw || 10));
    const rows = this.db
      .prepare(
        `SELECT
          u.user_id,
          u.display_name,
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
      };
    });
  }

  createTournament(input: CreateTournamentInput): StoredTournament {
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

  getTournament(tournamentId: string): StoredTournament | null {
    const row = this.db
      .prepare('SELECT * FROM tournaments WHERE id = ? LIMIT 1')
      .get(tournamentId) as TournamentRow | undefined;
    return row ? mapTournament(row) : null;
  }

  listOpenTournaments(): StoredTournament[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM tournaments
        WHERE status = 'registration'
        ORDER BY created_at DESC`,
      )
      .all() as unknown as TournamentRow[];
    return rows.map(mapTournament);
  }

  addTournamentPlayer(player: StoredTournamentPlayer): void {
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

  removeTournamentPlayer(tournamentId: string, userId: string): void {
    this.db
      .prepare('DELETE FROM tournament_players WHERE tournament_id = ? AND user_id = ?')
      .run(tournamentId, userId);
  }

  getTournamentPlayers(tournamentId: string): StoredTournamentPlayer[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM tournament_players
        WHERE tournament_id = ?
        ORDER BY seed ASC`,
      )
      .all(tournamentId) as unknown as TournamentPlayerRow[];
    return rows.map(mapTournamentPlayer);
  }

  setTournamentStatus(
    tournamentId: string,
    status: TournamentStatus,
    championUserId?: string | null,
  ): void {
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

  saveMatch(match: StoredMatch): void {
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

  updateMatch(match: StoredMatch): void {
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

  getMatchesForTournament(tournamentId: string): StoredMatch[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM matches
        WHERE tournament_id = ?
        ORDER BY round ASC, slot ASC`,
      )
      .all(tournamentId) as unknown as MatchRow[];
    return rows.map(mapMatch);
  }

  setMatchResult(matchId: string, winnerUserId: string | null, reportedAt: number): void {
    const winner =
      winnerUserId && this.getUserById(winnerUserId) !== null ? winnerUserId : null;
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

  updateStandings(
    tournamentId: string,
    userId: string,
    update: { points?: number; eliminated?: boolean },
  ): void {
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

  loadActiveTournaments(): StoredTournamentFull[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM tournaments
        WHERE status IN ('registration', 'in_progress')
        ORDER BY created_at ASC`,
      )
      .all() as unknown as TournamentRow[];

    return rows.map((row) => {
      const tournament = mapTournament(row);
      return {
        tournament,
        players: this.getTournamentPlayers(tournament.id),
        matches: this.getMatchesForTournament(tournament.id),
      };
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}
