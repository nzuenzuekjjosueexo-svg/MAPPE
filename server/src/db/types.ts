/**
 * Persistence contract for La Mappe (Phase 1).
 *
 * Everything the server needs to durably store is funneled through this
 * interface so the concrete storage engine can be swapped later (e.g. SQLite ->
 * Supabase/Postgres) without touching identity/turn-manager call sites.
 *
 * All methods are synchronous to match the better-sqlite3 driver and keep the
 * existing in-memory game loop simple. A future async backend would wrap these
 * (or change the signatures) but the shapes stay the same.
 */

import type {
  CardBackId,
  SkinId,
  SpecialMoveSummary,
  TableTheme,
  WinReason,
} from '../types/game.js';
import type { CosmeticDefinition, XpProgress } from '../game/xp.js';
import type { RankInfo } from '../game/trophies.js';

/** One persisted account (guest or claimed). Mirrors the `users` table. */
export interface StoredUser {
  userId: string;
  displayName: string;
  deviceToken: string;
  /** Set once the guest claims the account with a username/password. */
  username: string | null;
  /** bcrypt hash; never expose to clients. */
  passwordHash: string | null;
  createdAt: number;
  lastSeen: number;
  /** Dos de cartes choisi (lot H). Toujours renseigné — défaut `classique`. */
  cardBack: CardBackId;
  /**
   * Décor de table préféré, imposé aux salles que ce joueur crée s'il l'a
   * débloqué. `null` = laisser le tirage au sort décider.
   */
  preferredTableTheme: TableTheme | null;
  /**
   * Skin équipé (habillage complet : plateau + dos + face des cartes).
   * `'aucun'` conserve le rendu CSS historique.
   */
  skin: SkinId;
}

/** Aggregated lifetime stats for a user. Mirrors the `stats` table. */
export interface StoredStats {
  userId: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  triple7Wins: number;
  dumpAllWins: number;
  /** ELO rating (Phase 4). Starts at 1000; adjusted when a real game finishes. */
  elo: number;
  /** XP cumulé (lot H). Ne baisse JAMAIS. Démarre à 0. */
  xp: number;
  /** Niveau dérivé de `xp` (dénormalisé pour trier/filtrer). Démarre à 1. */
  level: number;
  /**
   * Trophées : la progression compétitive AFFICHÉE. +10 par victoire, pénalité
   * de rang par défaite, transferts majeurs sur coup spécial. Plancher à 0.
   */
  trophies: number;
}

/**
 * Ce qu'un joueur a gagné ou perdu en trophées sur UNE partie. Poussé au client
 * via l'événement dédié `trophies_awarded`, comme `xp_awarded` : c'est un
 * ÉVÉNEMENT ponctuel, pas un push d'état (une partie = une animation).
 */
export interface TrophyAward {
  userId: string;
  previousTrophies: number;
  trophies: number;
  /** Variation nette. Négative en défaite (0 au rang Bois). */
  delta: number;
  /** Part du barème standard (+10 / pénalité de rang). */
  baseDelta: number;
  /** Part venant du coup spécial (0 s'il n'y en a pas eu). */
  specialDelta: number;
  previousRank: RankInfo;
  rank: RankInfo;
  rankChanged: boolean;
  promoted: boolean;
  /** Coup spécial de la partie, s'il y en a eu un. */
  specialMove: SpecialMoveSummary | null;
}

/** Cosmétique franchi lors d'une montée de niveau (payload client). */
export interface UnlockedCosmetic extends CosmeticDefinition {}

/**
 * Ce qu'un joueur a gagné en XP sur UNE partie. Poussé au client via
 * l'événement dédié `xp_awarded` (voir socket/handlers.ts).
 */
export interface XpAward {
  userId: string;
  /** XP accordé par cette partie (toujours > 0 pour une partie comptabilisée). */
  xpGained: number;
  previousXp: number;
  /** Nouveau total (= previousXp + xpGained). */
  xp: number;
  previousLevel: number;
  level: number;
  /** `level > previousLevel` — le client déclenche sa fanfare là-dessus. */
  leveledUp: boolean;
  /** Progression dans le NOUVEAU niveau (pour la barre d'XP). */
  progression: XpProgress;
  /** Cosmétiques débloqués par cette montée (vide si pas de montée). */
  unlocked: UnlockedCosmetic[];
}

/** One leaderboard row (top players by trophies). Plain JSON for the client. */
export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  elo: number;
  wins: number;
  gamesPlayed: number;
  /** Critère de tri PRINCIPAL depuis l'introduction des trophées. */
  trophies: number;
  /** Rang dérivé des trophées — le client affiche le badge sans recalculer. */
  rank: RankInfo;
}

/** A single participant line for a recorded game. */
export interface GameParticipantInput {
  userId: string;
  /** Final placement (1 = winner). Null when unknown. */
  placement: number | null;
  eliminated: boolean;
}

/** Everything needed to durably record one finished game. */
export interface GameResultInput {
  roomCode: string;
  startedAt: number | null;
  endedAt: number;
  winReason: WinReason | null;
  /** userId of the winner, or null (e.g. everyone eliminated). */
  winnerUserId: string | null;
  participants: GameParticipantInput[];
  /** Coup spécial abouti (Kora / Rafale / Carnage), ou null. */
  specialMove: SpecialMoveSummary | null;
}

/** Ce que `recordGameResult` renvoie : les deux flux de récompense de la partie. */
export interface GameRewards {
  xp: XpAward[];
  trophies: TrophyAward[];
}

// ── Phase 3: Tournaments ─────────────────────────────────────────────────────

/** Bracket (single-elimination) or championship (round-robin by points). */
export type TournamentFormat = 'single_elim' | 'round_robin';

/** Lifecycle of a tournament. */
export type TournamentStatus =
  | 'registration'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

/** Lifecycle of a single match (one table/game). */
export type MatchStatus = 'pending' | 'active' | 'reported';

/** One tournament row. Mirrors the `tournaments` table. */
export interface StoredTournament {
  id: string;
  name: string;
  format: TournamentFormat;
  status: TournamentStatus;
  createdBy: string;
  maxPlayers: number;
  playersPerMatch: number;
  /** Set once a champion is decided. */
  championUserId: string | null;
  createdAt: number;
  updatedAt: number;
}

/** One registered player in a tournament. Mirrors `tournament_players`. */
export interface StoredTournamentPlayer {
  tournamentId: string;
  userId: string;
  displayName: string;
  seed: number;
  eliminated: boolean;
  points: number;
}

/** One match (a single table/game) within a tournament. Mirrors `matches`. */
export interface StoredMatch {
  id: string;
  tournamentId: string;
  round: number;
  slot: number;
  status: MatchStatus;
  /** Code of the live room hosting this match, or null (bye / not yet created). */
  roomCode: string | null;
  winnerUserId: string | null;
  /** userIds assigned to this match (from `match_players`). */
  players: string[];
  createdAt: number;
  reportedAt: number | null;
}

/** Everything needed to durably create a tournament. */
export interface CreateTournamentInput {
  id: string;
  name: string;
  format: TournamentFormat;
  createdBy: string;
  maxPlayers: number;
  playersPerMatch: number;
}

/** Persisted snapshot of a tournament + its players + matches (crash recovery). */
export interface StoredTournamentFull {
  tournament: StoredTournament;
  players: StoredTournamentPlayer[];
  matches: StoredMatch[];
}

export interface PersistenceStore {
  /** Resolve an existing account from its device token, if any. */
  getUserByToken(deviceToken: string): StoredUser | null;
  getUserById(userId: string): StoredUser | null;
  getUserByUsername(username: string): StoredUser | null;

  /** Create a fresh guest account (random userId + deviceToken supplied by caller). */
  createGuestUser(input: {
    userId: string;
    deviceToken: string;
    displayName?: string;
  }): StoredUser;

  /** Insert-or-update a user row (used to persist displayName / lastSeen). */
  upsertUser(user: StoredUser): StoredUser;

  /** Persist a new display name for a user. */
  setDisplayName(userId: string, displayName: string): void;

  /** Bump the lastSeen timestamp. */
  touchUser(userId: string, lastSeen?: number): void;

  /**
   * Attach a username + password hash to an existing (guest) account.
   * Throws if the username is already taken by another user.
   */
  setCredentials(userId: string, username: string, passwordHash: string): void;

  /** Read aggregated stats; always returns a row (zeroed if none yet). */
  getStats(userId: string): StoredStats;

  /**
   * Record a finished game (results + participants) and update every
   * participant's aggregated stats in a single transaction. Idempotency is the
   * caller's responsibility (guard finishGame against double-record).
   *
   * Renvoie les gains d'XP ET de trophées par joueur — vides pour une partie
   * dégénérée (< 2 participants réels), exactement comme l'ELO.
   */
  recordGameResult(input: GameResultInput): GameRewards;

  // ── Lot H : cosmétiques ────────────────────────────────────────────────────

  /** Persiste le dos de cartes choisi. L'appelant vérifie le déblocage. */
  setCardBack(userId: string, cardBack: CardBackId): void;

  /** Persiste le décor préféré (`null` = tirage au sort). Déblocage vérifié en amont. */
  setPreferredTableTheme(userId: string, theme: TableTheme | null): void;

  /** Persiste le skin équipé. Déblocage vérifié en amont. */
  setSkin(userId: string, skin: SkinId): void;

  /** Low-level stat increment (exposed for tests / manual adjustments). */
  incrementStats(userId: string, delta: Partial<Omit<StoredStats, 'userId'>>): void;

  /** Top `limit` players by ELO (joins users for display names). Plain JSON. */
  getLeaderboard(limit: number): LeaderboardEntry[];

  // ── Phase 3: Tournaments ───────────────────────────────────────────────────

  /** Persist a new tournament in 'registration'. */
  createTournament(input: CreateTournamentInput): StoredTournament;

  /** Read a tournament (without players/matches), or null. */
  getTournament(tournamentId: string): StoredTournament | null;

  /** Tournaments open for registration (newest first). */
  listOpenTournaments(): StoredTournament[];

  /** Register a player (idempotent on the PK). */
  addTournamentPlayer(player: StoredTournamentPlayer): void;

  /** Unregister a player (registration phase only — caller enforces). */
  removeTournamentPlayer(tournamentId: string, userId: string): void;

  /** Read all registered players for a tournament (seed order). */
  getTournamentPlayers(tournamentId: string): StoredTournamentPlayer[];

  /** Update lifecycle status (+ optional champion). */
  setTournamentStatus(
    tournamentId: string,
    status: TournamentStatus,
    championUserId?: string | null,
  ): void;

  /** Insert a match row + its player assignments (idempotent). */
  saveMatch(match: StoredMatch): void;

  /** Update a match's status / room / winner / reportedAt. */
  updateMatch(match: StoredMatch): void;

  /** All matches for a tournament (round, then slot). */
  getMatchesForTournament(tournamentId: string): StoredMatch[];

  /** Mark a match reported with its winner. */
  setMatchResult(matchId: string, winnerUserId: string | null, reportedAt: number): void;

  /** Persist a player's standings (points + eliminated flag). */
  updateStandings(
    tournamentId: string,
    userId: string,
    update: { points?: number; eliminated?: boolean },
  ): void;

  /**
   * Crash recovery: load every tournament still in 'registration' or
   * 'in_progress' (with its players + matches) so the manager can rebuild
   * its in-memory state on boot.
   */
  loadActiveTournaments(): StoredTournamentFull[];

  /** Close the underlying handle (tests / shutdown). */
  close(): void;
}
