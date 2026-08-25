import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

/**
 * SQLite-backed {@link PersistenceStore} using better-sqlite3 (synchronous,
 * single-file, zero-config — perfect for a self-hosted LAN server).
 *
 * The DB is a plain local file (default `server/data/lamappe.db`), so the whole
 * thing is fully offline. Pass `:memory:` for tests/smoke runs.
 */

type UserRow = {
  id: string;
  display_name: string;
  device_token: string;
  username: string | null;
  password_hash: string | null;
  created_at: number;
  last_seen: number;
  card_back: string | null;
  preferred_table_theme: string | null;
  skin: string | null;
};

type StatsRow = {
  user_id: string;
  games_played: number;
  wins: number;
  losses: number;
  triple7_wins: number;
  dump_all_wins: number;
  elo: number;
  xp: number | null;
  level: number | null;
  trophies: number | null;
};

type TournamentRow = {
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
};

type TournamentPlayerRow = {
  tournament_id: string;
  user_id: string;
  display_name: string;
  seed: number;
  eliminated: number;
  points: number;
};

type MatchRow = {
  id: string;
  tournament_id: string;
  round: number;
  slot: number;
  status: string;
  room_code: string | null;
  winner_user_id: string | null;
  created_at: number;
  reported_at: number | null;
};

function rowToTournament(row: TournamentRow): StoredTournament {
  return {
    id: row.id,
    name: row.name,
    format: row.format as TournamentFormat,
    status: row.status as TournamentStatus,
    createdBy: row.created_by,
    maxPlayers: row.max_players,
    playersPerMatch: row.players_per_match,
    championUserId: row.champion_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToTournamentPlayer(row: TournamentPlayerRow): StoredTournamentPlayer {
  return {
    tournamentId: row.tournament_id,
    userId: row.user_id,
    displayName: row.display_name,
    seed: row.seed,
    eliminated: row.eliminated === 1,
    points: row.points,
  };
}

function rowToUser(row: UserRow): StoredUser {
  return {
    userId: row.id,
    displayName: row.display_name,
    deviceToken: row.device_token,
    username: row.username,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
    lastSeen: row.last_seen,
    // Colonnes ajoutées par migration : une base pré-lot H renvoie NULL.
    cardBack: isCardBackId(row.card_back) ? row.card_back : DEFAULT_CARD_BACK,
    preferredTableTheme: isTableTheme(row.preferred_table_theme)
      ? row.preferred_table_theme
      : null,
    skin: isSkinId(row.skin) ? row.skin : DEFAULT_SKIN,
  };
}

function rowToStats(row: StatsRow): StoredStats {
  const xp = row.xp ?? 0;
  return {
    userId: row.user_id,
    gamesPlayed: row.games_played,
    wins: row.wins,
    losses: row.losses,
    triple7Wins: row.triple7_wins,
    dumpAllWins: row.dump_all_wins,
    elo: row.elo ?? ELO_DEFAULT,
    xp,
    // La colonne peut être absente/désynchronisée : la courbe fait autorité.
    level: row.level ?? levelFromXp(xp),
    trophies: row.trophies ?? TROPHY_DEFAULT,
  };
}

/**
 * Aplatit un StoredUser en paramètres nommés pour les INSERT `users`.
 * better-sqlite3 rejette une clé nommée que la requête n'utilise pas : on
 * construit donc explicitement l'objet au lieu de passer l'enregistrement brut.
 */
function userParams(u: StoredUser): Record<string, string | number | null> {
  return {
    userId: u.userId,
    displayName: u.displayName,
    deviceToken: u.deviceToken,
    username: u.username,
    passwordHash: u.passwordHash,
    createdAt: u.createdAt,
    lastSeen: u.lastSeen,
    cardBack: isCardBackId(u.cardBack) ? u.cardBack : DEFAULT_CARD_BACK,
    preferredTableTheme: isTableTheme(u.preferredTableTheme) ? u.preferredTableTheme : null,
    skin: isSkinId(u.skin) ? u.skin : DEFAULT_SKIN,
  };
}

export interface SqliteStoreOptions {
  /** Path to the DB file, or ':memory:' for an ephemeral DB. */
  filename?: string;
}

export class SqliteStore implements PersistenceStore {
  private readonly db: Database.Database;

  constructor(options: SqliteStoreOptions = {}) {
    const filename = options.filename ?? defaultDbPath();

    if (filename !== ':memory:') {
      // Ensure the parent directory exists so a fresh checkout doesn't crash.
      mkdirSync(path.dirname(filename), { recursive: true });
    }

    this.db = new Database(filename);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.migrate();
  }

  /** Creates tables/indexes if they don't exist yet (idempotent). */
  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id            TEXT PRIMARY KEY,
        display_name  TEXT NOT NULL DEFAULT '',
        device_token  TEXT NOT NULL UNIQUE,
        username      TEXT UNIQUE,
        password_hash TEXT,
        created_at    INTEGER NOT NULL,
        last_seen     INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS stats (
        user_id        TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        games_played   INTEGER NOT NULL DEFAULT 0,
        wins           INTEGER NOT NULL DEFAULT 0,
        losses         INTEGER NOT NULL DEFAULT 0,
        triple7_wins   INTEGER NOT NULL DEFAULT 0,
        dump_all_wins  INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS game_results (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        room_code       TEXT NOT NULL,
        started_at      INTEGER,
        ended_at        INTEGER NOT NULL,
        win_reason      TEXT,
        winner_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS game_participants (
        game_result_id  INTEGER NOT NULL REFERENCES game_results(id) ON DELETE CASCADE,
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        placement       INTEGER,
        eliminated      INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (game_result_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_participants_user ON game_participants(user_id);

      CREATE TABLE IF NOT EXISTS tournaments (
        id                TEXT PRIMARY KEY,
        name              TEXT NOT NULL,
        format            TEXT NOT NULL,
        status            TEXT NOT NULL DEFAULT 'registration',
        created_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
        max_players       INTEGER NOT NULL,
        players_per_match INTEGER NOT NULL,
        champion_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at        INTEGER NOT NULL,
        updated_at        INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tournament_players (
        tournament_id  TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
        user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        display_name   TEXT NOT NULL DEFAULT '',
        seed           INTEGER NOT NULL DEFAULT 0,
        eliminated     INTEGER NOT NULL DEFAULT 0,
        points         INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (tournament_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS matches (
        id              TEXT PRIMARY KEY,
        tournament_id   TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
        round           INTEGER NOT NULL,
        slot            INTEGER NOT NULL,
        status          TEXT NOT NULL DEFAULT 'pending',
        room_code       TEXT,
        winner_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at      INTEGER NOT NULL,
        reported_at     INTEGER
      );

      CREATE TABLE IF NOT EXISTS match_players (
        match_id  TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (match_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_id);
      CREATE INDEX IF NOT EXISTS idx_tplayers_tournament ON tournament_players(tournament_id);
    `);

    // Additive migrations for existing databases (Phase 1/3 data is preserved).
    this.ensureColumn('stats', 'elo', `INTEGER NOT NULL DEFAULT ${ELO_DEFAULT}`);
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_stats_elo ON stats(elo DESC)');

    // ── Lot H : progression + cosmétiques ────────────────────────────────────
    // STRICTEMENT ADDITIF. Sur `server/data/lamappe.db` (comptes réels), ces
    // ALTER TABLE ajoutent quatre colonnes avec une valeur par défaut : aucune
    // ligne n'est réécrite, aucune donnée existante n'est touchée. Un
    // redémarrage sur une base déjà migrée est un no-op (ensureColumn teste
    // PRAGMA table_info avant d'agir).
    this.ensureColumn('stats', 'xp', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('stats', 'level', 'INTEGER NOT NULL DEFAULT 1');
    this.ensureColumn(
      'users',
      'card_back',
      `TEXT NOT NULL DEFAULT '${DEFAULT_CARD_BACK}'`,
    );
    // Nullable : NULL = « pas de préférence », la salle tire son décor au sort.
    this.ensureColumn('users', 'preferred_table_theme', 'TEXT');
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_stats_xp ON stats(xp DESC)');

    // ── Trophées + skins ─────────────────────────────────────────────────────
    // Même contrat que ci-dessus : STRICTEMENT ADDITIF. Les comptes existants
    // démarrent à 0 trophée (rang Bois, aucune perte possible) et sans skin,
    // donc leur rendu ne bouge pas tant qu'ils n'en équipent pas un.
    this.ensureColumn('stats', 'trophies', `INTEGER NOT NULL DEFAULT ${TROPHY_DEFAULT}`);
    this.ensureColumn('users', 'skin', `TEXT NOT NULL DEFAULT '${DEFAULT_SKIN}'`);
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_stats_trophies ON stats(trophies DESC)');
  }

  /**
   * Adds a column to a table only if it doesn't already exist (strictly
   * additive). Existing rows take the column DEFAULT, so prior data is intact.
   */
  private ensureColumn(table: string, column: string, definition: string): void {
    const columns = this.db.prepare(`PRAGMA table_info(${table})`).all() as {
      name: string;
    }[];
    if (!columns.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  getUserByToken(deviceToken: string): StoredUser | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE device_token = ?')
      .get(deviceToken) as UserRow | undefined;
    return row ? rowToUser(row) : null;
  }

  getUserById(userId: string): StoredUser | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as UserRow | undefined;
    return row ? rowToUser(row) : null;
  }

  getUserByUsername(username: string): StoredUser | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE')
      .get(username) as UserRow | undefined;
    return row ? rowToUser(row) : null;
  }

  createGuestUser(input: {
    userId: string;
    deviceToken: string;
    displayName?: string;
  }): StoredUser {
    const now = Date.now();
    const user: StoredUser = {
      userId: input.userId,
      displayName: input.displayName ?? '',
      deviceToken: input.deviceToken,
      username: null,
      passwordHash: null,
      createdAt: now,
      lastSeen: now,
      cardBack: DEFAULT_CARD_BACK,
      preferredTableTheme: null,
      skin: DEFAULT_SKIN,
    };
    const insert = this.db.transaction((u: StoredUser) => {
      this.db
        .prepare(
          `INSERT INTO users (id, display_name, device_token, username, password_hash, created_at, last_seen, card_back, preferred_table_theme, skin)
           VALUES (@userId, @displayName, @deviceToken, @username, @passwordHash, @createdAt, @lastSeen, @cardBack, @preferredTableTheme, @skin)`,
        )
        .run(userParams(u));
      this.db.prepare('INSERT INTO stats (user_id) VALUES (?)').run(u.userId);
    });
    insert(user);
    return user;
  }

  upsertUser(user: StoredUser): StoredUser {
    const tx = this.db.transaction((u: StoredUser) => {
      this.db
        .prepare(
          // Les colonnes cosmétiques ne sont PAS réécrites sur conflit : un
          // upsert d'identité ne doit jamais réinitialiser le dos choisi.
          `INSERT INTO users (id, display_name, device_token, username, password_hash, created_at, last_seen, card_back, preferred_table_theme, skin)
           VALUES (@userId, @displayName, @deviceToken, @username, @passwordHash, @createdAt, @lastSeen, @cardBack, @preferredTableTheme, @skin)
           ON CONFLICT(id) DO UPDATE SET
             display_name = excluded.display_name,
             device_token = excluded.device_token,
             username = excluded.username,
             password_hash = excluded.password_hash,
             last_seen = excluded.last_seen`,
        )
        .run(userParams(u));
      this.db
        .prepare('INSERT OR IGNORE INTO stats (user_id) VALUES (?)')
        .run(u.userId);
    });
    tx(user);
    return user;
  }

  setDisplayName(userId: string, displayName: string): void {
    this.db
      .prepare('UPDATE users SET display_name = ?, last_seen = ? WHERE id = ?')
      .run(displayName, Date.now(), userId);
  }

  touchUser(userId: string, lastSeen: number = Date.now()): void {
    this.db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(lastSeen, userId);
  }

  setCredentials(userId: string, username: string, passwordHash: string): void {
    const existing = this.getUserByUsername(username);
    if (existing && existing.userId !== userId) {
      throw new Error('USERNAME_TAKEN');
    }
    this.db
      .prepare('UPDATE users SET username = ?, password_hash = ?, last_seen = ? WHERE id = ?')
      .run(username, passwordHash, Date.now(), userId);
  }

  getStats(userId: string): StoredStats {
    const row = this.db
      .prepare('SELECT * FROM stats WHERE user_id = ?')
      .get(userId) as StatsRow | undefined;
    if (row) return rowToStats(row);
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

  /** Persiste le dos de cartes choisi (le déblocage est vérifié par l'appelant). */
  setCardBack(userId: string, cardBack: CardBackId): void {
    this.db
      .prepare('UPDATE users SET card_back = ? WHERE id = ?')
      .run(cardBack, userId);
  }

  /** Persiste le skin équipé (le déblocage est vérifié par l'appelant). */
  setSkin(userId: string, skin: SkinId): void {
    this.db.prepare('UPDATE users SET skin = ? WHERE id = ?').run(skin, userId);
  }

  /** Persiste le décor préféré (`null` = laisser le tirage au sort décider). */
  setPreferredTableTheme(userId: string, theme: TableTheme | null): void {
    this.db
      .prepare('UPDATE users SET preferred_table_theme = ? WHERE id = ?')
      .run(theme, userId);
  }

  recordGameResult(input: GameResultInput): GameRewards {
    const tx = this.db.transaction((data: GameResultInput): GameRewards => {
      // Coerce an empty/unknown winner to NULL so the FK never trips (e.g. a
      // game where everyone was eliminated yields winnerUserId '').
      const winnerUserId =
        data.winnerUserId && this.getUserById(data.winnerUserId)
          ? data.winnerUserId
          : null;

      const result = this.db
        .prepare(
          `INSERT INTO game_results (room_code, started_at, ended_at, win_reason, winner_user_id)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(
          data.roomCode,
          data.startedAt,
          data.endedAt,
          data.winReason,
          winnerUserId,
        );
      const gameResultId = Number(result.lastInsertRowid);

      const insertParticipant = this.db.prepare(
        `INSERT OR IGNORE INTO game_participants (game_result_id, user_id, placement, eliminated)
         VALUES (?, ?, ?, ?)`,
      );

      // Track the real (existing) participants so ELO is only adjusted for a
      // genuine multiplayer game (>= 2 humans), never a degenerate record.
      const validParticipantIds: string[] = [];
      /** Mêmes joueurs, avec le drapeau « éliminé » requis par le barème d'XP. */
      const validParticipants: { userId: string; eliminated: boolean }[] = [];

      for (const p of data.participants) {
        // Only record participants that actually exist as users (guards against
        // placeholder/empty ids from incomplete game state).
        if (!p.userId || !this.getUserById(p.userId)) continue;

        validParticipantIds.push(p.userId);
        validParticipants.push({ userId: p.userId, eliminated: !!p.eliminated });

        insertParticipant.run(
          gameResultId,
          p.userId,
          p.placement,
          p.eliminated ? 1 : 0,
        );

        const isWinner = p.userId === winnerUserId;
        this.incrementStatsInternal(p.userId, {
          gamesPlayed: 1,
          wins: isWinner ? 1 : 0,
          losses: isWinner ? 0 : 1,
          triple7Wins: isWinner && data.winReason === 'triple_7' ? 1 : 0,
          dumpAllWins: isWinner && data.winReason === 'dump_all' ? 1 : 0,
        });
      }

      this.applyEloUpdates(validParticipantIds, winnerUserId);
      return {
        xp: this.applyXpAwards(validParticipants, winnerUserId, data.winReason),
        trophies: this.applyTrophyAwards(
          validParticipantIds,
          winnerUserId,
          data.specialMove ?? null,
        ),
      };
    });
    return tx(input);
  }

  /**
   * Applique le barème de trophées dans la MÊME transaction que les stats, l'ELO
   * et l'XP. Même garde que l'ELO : une partie dégénérée (< 2 participants
   * réels) n'accorde rien, sinon on pourrait farmer des trophées en solo.
   *
   * Les transferts de coup spécial sont injectés en tant qu'ajustements : le
   * calcul (plancher compris) vit dans `game/trophies.ts`, ce module ne fait
   * que lire, appeler et écrire.
   */
  private applyTrophyAwards(
    participantIds: string[],
    winnerUserId: string | null,
    specialMove: GameResultInput['specialMove'],
  ): TrophyAward[] {
    if (participantIds.length < 2) return [];

    const read = this.db.prepare('SELECT trophies FROM stats WHERE user_id = ?');
    const write = this.db.prepare('UPDATE stats SET trophies = ? WHERE user_id = ?');

    const entries = participantIds.map((userId) => {
      const row = read.get(userId) as { trophies: number | null } | undefined;
      return { userId, trophies: row?.trophies ?? TROPHY_DEFAULT };
    });

    // Une cible qui n'a pas de ligne de stats valide (robot, compte supprimé)
    // est écartée : on ne prélève jamais des trophées à un joueur absent du calcul.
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
    for (const change of changes) {
      write.run(change.trophies, change.userId);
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

  /**
   * Accorde l'XP de fin de partie et met à jour le niveau, dans la MÊME
   * transaction que les stats/ELO. Même garde que l'ELO : une partie
   * dégénérée (< 2 participants réels) n'accorde rien du tout, sinon on
   * pourrait farmer de l'XP en solo.
   */
  private applyXpAwards(
    participants: { userId: string; eliminated: boolean }[],
    winnerUserId: string | null,
    winReason: GameResultInput['winReason'],
  ): XpAward[] {
    if (participants.length < 2) return [];

    const read = this.db.prepare('SELECT xp, level FROM stats WHERE user_id = ?');
    const write = this.db.prepare('UPDATE stats SET xp = ?, level = ? WHERE user_id = ?');
    const tableSize = participants.length;
    const awards: XpAward[] = [];

    for (const p of participants) {
      const row = read.get(p.userId) as { xp: number | null; level: number | null } | undefined;
      const previousXp = row?.xp ?? 0;
      // La courbe fait autorité si la colonne `level` est absente/désynchronisée.
      const previousLevel = row?.level ?? levelFromXp(previousXp);

      const xpGained = computeGameXp({
        isWinner: p.userId === winnerUserId,
        winReason,
        eliminated: p.eliminated,
        tableSize,
      });

      const xp = previousXp + xpGained;
      const level = levelFromXp(xp);
      write.run(xp, level, p.userId);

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

  /**
   * Recomputes and persists ELO for a finished game's participants. Must run
   * inside the recordGameResult transaction (stats rows already exist by now).
   * Skips degenerate games (< 2 real participants) so ELO never moves on a
   * single-player or empty record. See {@link computeEloUpdates} for the math.
   */
  private applyEloUpdates(participantIds: string[], winnerUserId: string | null): void {
    if (participantIds.length < 2) return;

    const eloStmt = this.db.prepare('SELECT elo FROM stats WHERE user_id = ?');
    const entries = participantIds.map((userId) => {
      const row = eloStmt.get(userId) as { elo: number } | undefined;
      return { userId, rating: row?.elo ?? ELO_DEFAULT };
    });

    const updates = computeEloUpdates(entries, winnerUserId);
    const updateStmt = this.db.prepare('UPDATE stats SET elo = ? WHERE user_id = ?');
    for (const [userId, rating] of updates) {
      updateStmt.run(rating, userId);
    }
  }

  incrementStats(userId: string, delta: Partial<Omit<StoredStats, 'userId'>>): void {
    const tx = this.db.transaction(() => this.incrementStatsInternal(userId, delta));
    tx();
  }

  /**
   * Classement par TROPHÉES : c'est la progression que le joueur voit et
   * comprend. L'ELO reste calculé et exposé (mesure de force interne, utile au
   * matchmaking) mais il ne décide plus de l'ordre du tableau.
   */
  getLeaderboard(limit: number): LeaderboardEntry[] {
    const n = Math.max(1, Math.min(100, Math.floor(limit) || 10));
    const rows = this.db
      .prepare(
        `SELECT u.id AS user_id, u.display_name AS display_name,
                s.elo AS elo, s.wins AS wins, s.games_played AS games_played,
                s.trophies AS trophies
         FROM stats s
         JOIN users u ON u.id = s.user_id
         ORDER BY s.trophies DESC, s.elo DESC, s.wins DESC, s.games_played DESC
         LIMIT ?`,
      )
      .all(n) as {
      user_id: string;
      display_name: string;
      elo: number;
      wins: number;
      games_played: number;
      trophies: number | null;
    }[];
    return rows.map((r) => {
      const trophies = r.trophies ?? TROPHY_DEFAULT;
      return {
        userId: r.user_id,
        displayName: r.display_name || 'Invité',
        elo: r.elo ?? ELO_DEFAULT,
        wins: r.wins,
        gamesPlayed: r.games_played,
        trophies,
        rank: rankForTrophies(trophies),
      };
    });
  }

  /**
   * Must be called inside a transaction.
   * NOTE : `elo`, `xp`, `level` et `trophies` du delta sont IGNORÉS ici — ce ne
   * sont pas des compteurs cumulatifs, ils sont recalculés (applyEloUpdates /
   * applyXpAwards / applyTrophyAwards) puis écrits en valeur absolue.
   */
  private incrementStatsInternal(
    userId: string,
    delta: Partial<Omit<StoredStats, 'userId'>>,
  ): void {
    this.db.prepare('INSERT OR IGNORE INTO stats (user_id) VALUES (?)').run(userId);
    this.db
      .prepare(
        `UPDATE stats SET
           games_played  = games_played  + ?,
           wins          = wins          + ?,
           losses        = losses        + ?,
           triple7_wins  = triple7_wins  + ?,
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

  // ── Phase 3: Tournaments ───────────────────────────────────────────────────

  createTournament(input: CreateTournamentInput): StoredTournament {
    const now = Date.now();
    const tournament: StoredTournament = {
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
    this.db
      .prepare(
        `INSERT INTO tournaments
           (id, name, format, status, created_by, max_players, players_per_match, champion_user_id, created_at, updated_at)
         VALUES (@id, @name, @format, @status, @createdBy, @maxPlayers, @playersPerMatch, @championUserId, @createdAt, @updatedAt)`,
      )
      .run(tournament);
    return tournament;
  }

  getTournament(tournamentId: string): StoredTournament | null {
    const row = this.db
      .prepare('SELECT * FROM tournaments WHERE id = ?')
      .get(tournamentId) as TournamentRow | undefined;
    return row ? rowToTournament(row) : null;
  }

  listOpenTournaments(): StoredTournament[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM tournaments WHERE status = 'registration' ORDER BY created_at DESC`,
      )
      .all() as TournamentRow[];
    return rows.map(rowToTournament);
  }

  addTournamentPlayer(player: StoredTournamentPlayer): void {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO tournament_players
           (tournament_id, user_id, display_name, seed, eliminated, points)
         VALUES (@tournamentId, @userId, @displayName, @seed, @eliminated, @points)`,
      )
      .run({
        tournamentId: player.tournamentId,
        userId: player.userId,
        displayName: player.displayName,
        seed: player.seed,
        eliminated: player.eliminated ? 1 : 0,
        points: player.points,
      });
  }

  removeTournamentPlayer(tournamentId: string, userId: string): void {
    this.db
      .prepare('DELETE FROM tournament_players WHERE tournament_id = ? AND user_id = ?')
      .run(tournamentId, userId);
  }

  getTournamentPlayers(tournamentId: string): StoredTournamentPlayer[] {
    const rows = this.db
      .prepare('SELECT * FROM tournament_players WHERE tournament_id = ? ORDER BY seed ASC')
      .all(tournamentId) as TournamentPlayerRow[];
    return rows.map(rowToTournamentPlayer);
  }

  setTournamentStatus(
    tournamentId: string,
    status: TournamentStatus,
    championUserId?: string | null,
  ): void {
    if (championUserId === undefined) {
      this.db
        .prepare('UPDATE tournaments SET status = ?, updated_at = ? WHERE id = ?')
        .run(status, Date.now(), tournamentId);
    } else {
      this.db
        .prepare(
          'UPDATE tournaments SET status = ?, champion_user_id = ?, updated_at = ? WHERE id = ?',
        )
        .run(status, championUserId, Date.now(), tournamentId);
    }
  }

  saveMatch(match: StoredMatch): void {
    const tx = this.db.transaction((m: StoredMatch) => {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO matches
             (id, tournament_id, round, slot, status, room_code, winner_user_id, created_at, reported_at)
           VALUES (@id, @tournamentId, @round, @slot, @status, @roomCode, @winnerUserId, @createdAt, @reportedAt)`,
        )
        .run({
          id: m.id,
          tournamentId: m.tournamentId,
          round: m.round,
          slot: m.slot,
          status: m.status,
          roomCode: m.roomCode,
          winnerUserId: m.winnerUserId,
          createdAt: m.createdAt,
          reportedAt: m.reportedAt,
        });
      const insertPlayer = this.db.prepare(
        'INSERT OR IGNORE INTO match_players (match_id, user_id) VALUES (?, ?)',
      );
      for (const userId of m.players) insertPlayer.run(m.id, userId);
    });
    tx(match);
  }

  updateMatch(match: StoredMatch): void {
    this.db
      .prepare(
        `UPDATE matches SET status = ?, room_code = ?, winner_user_id = ?, reported_at = ? WHERE id = ?`,
      )
      .run(match.status, match.roomCode, match.winnerUserId, match.reportedAt, match.id);
  }

  getMatchesForTournament(tournamentId: string): StoredMatch[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM matches WHERE tournament_id = ? ORDER BY round ASC, slot ASC',
      )
      .all(tournamentId) as MatchRow[];
    const playerStmt = this.db.prepare(
      'SELECT user_id FROM match_players WHERE match_id = ?',
    );
    return rows.map((row) => {
      const players = (playerStmt.all(row.id) as { user_id: string }[]).map(
        (p) => p.user_id,
      );
      return {
        id: row.id,
        tournamentId: row.tournament_id,
        round: row.round,
        slot: row.slot,
        status: row.status as MatchStatus,
        roomCode: row.room_code,
        winnerUserId: row.winner_user_id,
        players,
        createdAt: row.created_at,
        reportedAt: row.reported_at,
      };
    });
  }

  setMatchResult(matchId: string, winnerUserId: string | null, reportedAt: number): void {
    const winner = winnerUserId && this.getUserById(winnerUserId) ? winnerUserId : null;
    this.db
      .prepare(
        `UPDATE matches SET status = 'reported', winner_user_id = ?, reported_at = ? WHERE id = ?`,
      )
      .run(winner, reportedAt, matchId);
  }

  updateStandings(
    tournamentId: string,
    userId: string,
    update: { points?: number; eliminated?: boolean },
  ): void {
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
  }

  loadActiveTournaments(): StoredTournamentFull[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM tournaments WHERE status IN ('registration', 'in_progress') ORDER BY created_at ASC`,
      )
      .all() as TournamentRow[];
    return rows.map((row) => {
      const tournament = rowToTournament(row);
      return {
        tournament,
        players: this.getTournamentPlayers(tournament.id),
        matches: this.getMatchesForTournament(tournament.id),
      };
    });
  }

  close(): void {
    this.db.close();
  }
}

/** Default DB file location: `server/data/lamappe.db`. */
function defaultDbPath(): string {
  // import.meta.url -> .../server/src/db/sqliteStore.ts (dev) or .../server/dist/db/... (prod).
  // fileURLToPath decodes percent-encoding (e.g. spaces in the path) and yields
  // a native OS path on Windows — unlike URL.pathname.
  const here = path.dirname(fileURLToPath(import.meta.url));
  // Walk up to the server/ root (parent of src|dist), then into data/.
  const serverRoot = path.resolve(here, '..', '..');
  return path.join(serverRoot, 'data', 'lamappe.db');
}
