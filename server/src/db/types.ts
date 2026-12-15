/**
 * Contrat de persistance pour La Mappe.
 *
 * Toutes les opérations durables passent par cette interface afin de basculer
 * librement entre SQLite local (dev) et PostgreSQL externe (Supabase / Neon)
 * sans modifier la logique métier.
 */

import type {
  AchievementId,
  AvatarFrameId,
  BattleBannerId,
  BattleStatId,
  CardBackId,
  DailyQuestItem,
  DailyQuestState,
  FriendPresenceStatus,
  NameStyleId,
  PlayerTitleId,
  SkinId,
  SpecialMoveSummary,
  TableTheme,
  TrickFxId,
  WinReason,
} from '../types/game.js';
import type { CosmeticDefinition, CosmeticKind, XpProgress } from '../game/xp.js';
import type { RankInfo } from '../game/trophies.js';
import type { ServerErrorCode } from '../utils/errors.js';
import type {
  PackKind,
  PackOpenOutcome,
  PendingPack,
  PlayerEconomyState,
} from '../game/economy.js';
import type { PendingSeasonReward, UserSeasonState } from '../game/seasons.js';
import type {
  MatchPlayerTelemetry,
  PlayerPlayProfile,
} from '../bot/playerProfileAnalyzer.js';
import type {
  ClaimDailyGiftResult,
  DailyRewardsState,
} from '../game/dailyRewards.js';

/** Compte persisté (invité ou enregistré). Miroir de la table `users`. */
export interface StoredUser {
  userId: string;
  /** Identifiant public unique et immuable (ex. `#K7M4P9`) pour éviter toute collision d'homonymes. */
  playerTag: string;
  displayName: string;
  deviceToken: string;
  /** Renseigné dès que le joueur enregistre un identifiant + mot de passe. */
  username: string | null;
  /** Hash bcrypt ; ne jamais exposer aux clients. */
  passwordHash: string | null;
  /** Identifiant Firebase Auth (Google ou E-mail). */
  firebaseUid?: string | null;
  /** Adresse e-mail normalisée liée au compte. */
  email?: string | null;
  createdAt: number;
  lastSeen: number;
  /** Dos de cartes choisi. Défaut `classique`. */
  cardBack: CardBackId;
  /** Décor de table préféré, imposé aux salles créées si débloqué (`null` = aléatoire). */
  preferredTableTheme: TableTheme | null;
  /** Skin équipé (`'aucun'` conserve le rendu CSS d'origine). */
  skin: SkinId;
  /** Photo de profil (data URI compressée ou URL Google), null si absente. */
  avatarUrl?: string | null;
  /** Style visuel du pseudo façon Brawl Stars. */
  nameStyle?: NameStyleId;
  /** Titre de joueur affiché sous/près du pseudo. */
  playerTitle?: PlayerTitleId;
  /** Cadre autour de l'avatar. */
  avatarFrame?: AvatarFrameId;
  /** Bannière de carte de combat avant match. */
  battleBanner?: BattleBannerId;
  /** Statistique mise en avant sur la carte de combat. */
  battleStat?: BattleStatId;
  /** Effet visuel à la victoire d'un pli. */
  trickFx?: TrickFxId;
  /** Exploits débloqués par le joueur. */
  achievements?: AchievementId[];
  /** Cosmétiques achetés en boutique (`"<kind>:<id>"`). */
  purchasedCosmetics?: string[];
  /** Timestamp (ms) de fin de suspension éventuelle (`null` si non banni). */
  bannedUntil?: number | null;
  /** Motif de suspension éventuel. */
  banReason?: string | null;
}

/** Export RGPD des données personnelles d'un joueur (sans secrets ni jetons). */
export interface UserDataExport {
  exportedAt: string;
  profile: {
    userId: string;
    playerTag: string;
    displayName: string;
    username: string | null;
    email: string | null;
    createdAt: number;
    lastSeen: number;
    cardBack: CardBackId;
    preferredTableTheme: TableTheme | null;
    skin: SkinId;
    nameStyle: NameStyleId;
    playerTitle: PlayerTitleId;
    avatarFrame: AvatarFrameId;
    battleBanner: BattleBannerId;
    battleStat: BattleStatId;
    trickFx: TrickFxId;
    achievements: AchievementId[];
    purchasedCosmetics: string[];
    bannedUntil: number | null;
    banReason: string | null;
  };
  stats: StoredStats;
  recentMatches: MatchHistoryEntry[];
  friendships: FriendsOverview;
}

/** Statistiques cumulées d'un joueur. Miroir de la table `stats`. */
export interface StoredStats {
  userId: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  triple7Wins: number;
  dumpAllWins: number;
  /** Score ELO. Démarre à 1000. */
  elo: number;
  /** XP cumulé. Ne baisse jamais. Démarre à 0. */
  xp: number;
  /** Niveau dérivé de `xp`. Démarre à 1. */
  level: number;
  /** Trophées affichés. Plancher à 0. */
  trophies: number;
  /** Série de victoires actuelle. */
  winStreak?: number;
  /** Meilleure série de victoires historique. */
  bestWinStreak?: number;
  /** Nombre de coups spéciaux réussis (Kora / Rafale / Carnage). */
  koraWins?: number;
  /** Progression des quêtes du jour (UTC). */
  dailyQuests?: DailyQuestState;
  /** Solde de pièces d'or pour la boutique de cosmétiques. */
  coins?: number;
  /** Solde d'Éclats universels pour la forge de skins. */
  shards?: number;
  /** État économique quotidien / hebdomadaire et file de paquets mystères. */
  economy?: PlayerEconomyState;
  /** Progression de saison classée mensuelle (pic de trophées, récompense en attente, badges). */
  seasonState?: UserSeasonState;
  /** Cadeaux quotidiens & série de jours de jeu actifs. */
  dailyRewards?: DailyRewardsState;
}

/** Variation de trophées sur UNE partie (événement `trophies_awarded`). */
export interface TrophyAward {
  userId: string;
  previousTrophies: number;
  trophies: number;
  delta: number;
  baseDelta: number;
  specialDelta: number;
  previousRank: RankInfo;
  rank: RankInfo;
  rankChanged: boolean;
  promoted: boolean;
  specialMove: SpecialMoveSummary | null;
}

/** Cosmétique débloqué lors d'une montée de niveau. */
export interface UnlockedCosmetic extends CosmeticDefinition {}

/** Gain d'XP sur UNE partie (événement `xp_awarded`). */
export interface XpAward {
  userId: string;
  xpGained: number;
  previousXp: number;
  xp: number;
  previousLevel: number;
  level: number;
  leveledUp: boolean;
  progression: XpProgress;
  unlocked: UnlockedCosmetic[];
}

/** Entrée du classement général (trié par trophées). */
export interface LeaderboardEntry {
  userId: string;
  playerTag: string;
  displayName: string;
  elo: number;
  wins: number;
  gamesPlayed: number;
  trophies: number;
  rank: RankInfo;
  avatarUrl?: string | null;
  nameStyle?: NameStyleId;
  playerTitle?: PlayerTitleId;
  avatarFrame?: AvatarFrameId;
}

/** Participant d'une partie enregistrée. */
export interface GameParticipantInput {
  userId: string;
  placement: number | null;
  eliminated: boolean;
}

/** Données d'une partie terminée à persister. */
export interface GameResultInput {
  roomCode: string;
  startedAt: number | null;
  endedAt: number;
  winReason: WinReason | null;
  winnerUserId: string | null;
  participants: GameParticipantInput[];
  specialMove: SpecialMoveSummary | null;
  isBotMatch?: boolean;
  seriesTarget?: 1 | 2;
  seriesRound?: number;
  isSeriesFinished?: boolean;
  seriesWinnerUserId?: string | null;
  roundOnly?: boolean;
  humanTelemetry?: Record<string, MatchPlayerTelemetry>;
}

export interface DailyQuestAward {
  userId: string;
  dailyQuests: DailyQuestState;
  firstWinTriggered: boolean;
  completedQuests: DailyQuestItem[];
  bonusXp: number;
  bonusTrophies: number;
}

/** Pièces d'or gagnées suite à une victoire (événement `coins_awarded`). */
export interface CoinAward {
  userId: string;
  coinsGained: number;
  previousCoins: number;
  coins: number;
  source: 'win' | 'bot_win';
}

export interface PurchaseCosmeticResult {
  ok: boolean;
  error?: string;
  coins: number;
  shards?: number;
  purchasedCosmetics: string[];
  newlyPurchased?: string;
}

export interface MysteryPackAward {
  userId: string;
  newlyEarned: PendingPack[];
  totalPending: number;
  economy: PlayerEconomyState;
}

export interface BotWinRewardResult {
  coinAward: CoinAward | null;
  coins: number;
  economy: PlayerEconomyState;
  capReached: boolean;
}

export interface PurchaseMysteryPackResult {
  ok: boolean;
  error?: string;
  coins: number;
  shards: number;
  pack?: PendingPack;
  economy?: PlayerEconomyState;
}

export interface OpenMysteryPackResult {
  ok: boolean;
  error?: string;
  outcome?: PackOpenOutcome;
  coins: number;
  shards: number;
  xp: number;
  level: number;
  purchasedCosmetics: string[];
  economy?: PlayerEconomyState;
}

/** Récompenses renvoyées par `recordGameResult`. */
export interface GameRewards {
  xp: XpAward[];
  trophies: TrophyAward[];
  dailyQuests?: DailyQuestAward[];
  coins?: CoinAward[];
  mysteryPacks?: MysteryPackAward[];
}

export interface MatchHistoryParticipant {
  userId: string;
  playerTag?: string;
  displayName: string;
  won: boolean;
  eliminated: boolean;
  trophyDelta: number;
}

export interface MatchHistoryEntry {
  id: string;
  roomCode: string;
  playedAt: number;
  winReason: WinReason | null;
  winnerUserId: string | null;
  specialMoveKind: SpecialMoveSummary['kind'] | null;
  participants: MatchHistoryParticipant[];
}

export type FriendRelationStatus = 'none' | 'pending_out' | 'pending_in' | 'accepted';

export interface FriendEntry {
  userId: string;
  playerTag: string;
  displayName: string;
  avatarUrl: string | null;
  nameStyle: NameStyleId;
  avatarFrame: AvatarFrameId;
  playerTitle: PlayerTitleId;
  trophies: number;
  rank: RankInfo;
  createdAt: number;
  /** Vrai lorsque l'ami vient d'une sauvegarde cloud en attente de sa reconnexion après redémarrage. */
  pendingCloud?: boolean;
  /** Présence temps réel calculée par la couche socket. */
  online?: boolean;
  roomCode?: string | null;
  presenceStatus?: FriendPresenceStatus;
}

export interface PlayerSearchEntry {
  userId: string;
  playerTag: string;
  displayName: string;
  avatarUrl: string | null;
  nameStyle: NameStyleId;
  avatarFrame: AvatarFrameId;
  playerTitle: PlayerTitleId;
  trophies: number;
  rank: RankInfo;
  friendStatus: FriendRelationStatus;
}

export interface FriendsOverview {
  friends: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
}

export interface PublicProfileView {
  userId: string;
  playerTag: string;
  displayName: string;
  avatarUrl: string | null;
  nameStyle: NameStyleId;
  playerTitle: PlayerTitleId;
  avatarFrame: AvatarFrameId;
  battleBanner: BattleBannerId;
  battleStat: BattleStatId;
  achievements: AchievementId[];
  stats: StoredStats;
  rank: RankInfo;
  recentMatches: MatchHistoryEntry[];
  friendStatus: FriendRelationStatus;
}

export interface CreateReportInput {
  reporterId: string;
  targetId: string;
  reason: string;
  roomCode?: string | null;
}

// ── Tournois ──────────────────────────────────────────────────────────────────

export type TournamentFormat = 'single_elim' | 'round_robin';

export type TournamentStatus =
  | 'registration'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type MatchStatus = 'pending' | 'active' | 'reported';

export interface StoredTournament {
  id: string;
  name: string;
  format: TournamentFormat;
  status: TournamentStatus;
  createdBy: string;
  maxPlayers: number;
  playersPerMatch: number;
  championUserId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface StoredTournamentPlayer {
  tournamentId: string;
  userId: string;
  displayName: string;
  seed: number;
  eliminated: boolean;
  points: number;
}

export interface StoredMatch {
  id: string;
  tournamentId: string;
  round: number;
  slot: number;
  status: MatchStatus;
  roomCode: string | null;
  winnerUserId: string | null;
  players: string[];
  createdAt: number;
  reportedAt: number | null;
}

export interface CreateTournamentInput {
  id: string;
  name: string;
  format: TournamentFormat;
  createdBy: string;
  maxPlayers: number;
  playersPerMatch: number;
}

export interface StoredTournamentFull {
  tournament: StoredTournament;
  players: StoredTournamentPlayer[];
  matches: StoredMatch[];
}

/** Snapshot cloud validé envoyé après authentification Firebase pour restaurer un profil après redémarrage serveur. */
export interface ProfileRestoreInput {
  displayName?: string;
  gamesPlayed?: number;
  wins?: number;
  losses?: number;
  triple7Wins?: number;
  dumpAllWins?: number;
  elo?: number;
  xp?: number;
  trophies?: number;
  winStreak?: number;
  bestWinStreak?: number;
  koraWins?: number;
  cardBack?: string;
  preferredTableTheme?: string | null;
  skin?: string;
  avatarUrl?: string | null;
  nameStyle?: string;
  playerTitle?: string;
  avatarFrame?: string;
  battleBanner?: string;
  battleStat?: string;
  trickFx?: string;
  achievements?: string[];
  coins?: number;
  shards?: number;
  purchasedCosmetics?: string[];
  packMeta?: Partial<PlayerEconomyState>;
  seasonMeta?: Partial<UserSeasonState>;
  dailyRewards?: Partial<DailyRewardsState>;
  playerTag?: string;
  friends?: Array<string | { playerTag: string; displayName?: string }>;
}

// [MODIF] Toutes les méthodes passent en Promise<...> pour unifier SQLite local et PostgreSQL (pg.Pool) sans bloquer la boucle événementielle.
export interface PersistenceStore {
  getUserByToken(deviceToken: string): Promise<StoredUser | null>;
  getUserById(userId: string): Promise<StoredUser | null>;
  getUserByUsername(username: string): Promise<StoredUser | null>;
  getUserByFirebaseUid(firebaseUid: string): Promise<StoredUser | null>;
  getUserByEmail(email: string): Promise<StoredUser | null>;

  createGuestUser(input: {
    userId: string;
    deviceToken: string;
    displayName?: string;
  }): Promise<StoredUser>;

  upsertUser(user: Omit<StoredUser, 'playerTag'> & { playerTag?: string }): Promise<StoredUser>;
  setDisplayName(userId: string, displayName: string): Promise<void>;
  touchUser(userId: string, lastSeen?: number): Promise<void>;
  setCredentials(userId: string, username: string, passwordHash: string): Promise<void>;
  setFirebaseIdentity(userId: string, firebaseUid: string, email: string | null): Promise<void>;
  restoreProfileSnapshot(
    userId: string,
    snapshot: ProfileRestoreInput,
  ): Promise<{ user: StoredUser; stats: StoredStats } | null>;

  // [MODIF] Suppression complète du compte et de ses données (droit RGPD).
  deleteUser(userId: string): Promise<boolean>;
  // [MODIF] Portabilité RGPD : export JSON sûr (sans mot de passe ni jeton appareil).
  exportUserData(userId: string): Promise<UserDataExport | null>;
  // [MODIF] Modération : appliquer ou lever une suspension temporaire.
  banUser(userId: string, bannedUntil: number | null, reason: string | null): Promise<void>;
  // [MODIF] Sonde de santé base de données pour /health.
  ping(): Promise<boolean>;

  getStats(userId: string): Promise<StoredStats>;
  recordGameResult(input: GameResultInput): Promise<GameRewards>;

  setCardBack(userId: string, cardBack: CardBackId): Promise<void>;
  setPreferredTableTheme(userId: string, theme: TableTheme | null): Promise<void>;
  setSkin(userId: string, skin: SkinId): Promise<void>;
  setAvatarUrl(userId: string, avatarUrl: string | null): Promise<void>;
  setNameStyle(userId: string, nameStyle: NameStyleId): Promise<void>;
  setPlayerTitle(userId: string, playerTitle: PlayerTitleId): Promise<void>;
  setAvatarFrame(userId: string, avatarFrame: AvatarFrameId): Promise<void>;
  setBattleBanner(userId: string, battleBanner: BattleBannerId): Promise<void>;
  setBattleStat(userId: string, battleStat: BattleStatId): Promise<void>;
  setTrickFx(userId: string, trickFx: TrickFxId): Promise<void>;
  awardCoins(userId: string, amount: number, source?: 'win' | 'bot_win'): Promise<CoinAward | null>;
  recordBotWin(userId: string, nowMs?: number): Promise<BotWinRewardResult | null>;
  purchaseCosmetic(
    userId: string,
    kind: CosmeticKind,
    id: string,
    currency?: 'coins' | 'shards',
    nowMs?: number,
  ): Promise<PurchaseCosmeticResult>;
  purchaseMysteryPack(
    userId: string,
    kind: PackKind,
    nowMs?: number,
  ): Promise<PurchaseMysteryPackResult>;
  openMysteryPack(
    userId: string,
    packId?: string,
    nowMs?: number,
  ): Promise<OpenMysteryPackResult>;
  claimSeasonReward(
    userId: string,
    nowMs?: number,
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
  >;
  claimDailyGift(
    userId: string,
    nowMs?: number,
  ): Promise<
    ClaimDailyGiftResult & {
      coins: number;
      shards: number;
    }
  >;
  recordDailyActivePlay(userId: string, nowMs?: number): Promise<DailyRewardsState | null>;

  incrementStats(userId: string, delta: Partial<Omit<StoredStats, 'userId'>>): Promise<void>;
  getLeaderboard(limit: number): Promise<LeaderboardEntry[]>;
  getMatchHistory(userId: string, limit?: number): Promise<MatchHistoryEntry[]>;
  getPublicProfile(targetUserId: string, viewerUserId?: string): Promise<PublicProfileView | null>;
  getUserByPlayerTag(playerTag: string): Promise<StoredUser | null>;
  searchPlayers(
    query: string,
    viewerUserId: string,
    limit?: number,
    mode?: 'auto' | 'name' | 'tag',
  ): Promise<PlayerSearchEntry[]>;

  listFriends(userId: string): Promise<FriendsOverview>;
  sendFriendRequest(
    requesterId: string,
    targetIdentifier: string,
    mode?: 'auto' | 'name' | 'tag',
  ): Promise<{ ok: boolean; code?: ServerErrorCode; error?: string; targetUserId?: string }>;
  respondFriendRequest(
    userId: string,
    otherUserId: string,
    action: 'accept' | 'decline' | 'remove',
  ): Promise<{ ok: boolean; error?: string }>;
  getLinkedFriendUserIdsForTag?(playerTag: string): Promise<string[]>;
  createReport(
    input: CreateReportInput,
  ): Promise<{ ok: boolean; error?: string; autoSuspended?: boolean }>;

  createTournament(input: CreateTournamentInput): Promise<StoredTournament>;
  getTournament(tournamentId: string): Promise<StoredTournament | null>;
  listOpenTournaments(limit?: number): Promise<StoredTournament[]>;
  addTournamentPlayer(player: StoredTournamentPlayer): Promise<void>;
  removeTournamentPlayer(tournamentId: string, userId: string): Promise<void>;
  getTournamentPlayers(tournamentId: string): Promise<StoredTournamentPlayer[]>;
  setTournamentStatus(
    tournamentId: string,
    status: TournamentStatus,
    championUserId?: string | null,
  ): Promise<void>;
  saveMatch(match: StoredMatch): Promise<void>;
  updateMatch(match: StoredMatch): Promise<void>;
  getMatchesForTournament(tournamentId: string): Promise<StoredMatch[]>;
  setMatchResult(matchId: string, winnerUserId: string | null, reportedAt: number): Promise<void>;
  updateStandings(
    tournamentId: string,
    userId: string,
    update: { points?: number; eliminated?: boolean },
  ): Promise<void>;
  loadActiveTournaments(): Promise<StoredTournamentFull[]>;
  loadRecentCompletedTournaments?(limit?: number): Promise<StoredTournamentFull[]>;

  getPlayerPlayProfile(userId: string): Promise<PlayerPlayProfile | null>;
  upsertPlayerPlayProfile(profile: PlayerPlayProfile): Promise<void>;

  close(): Promise<void>;
}
