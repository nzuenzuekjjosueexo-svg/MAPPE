export const SUITS = ['heart', 'diamond', 'club', 'spade'] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = [3, 4, 5, 6, 7, 8, 9] as const;
export type Rank = (typeof RANKS)[number];

export interface Card {
  suit: Suit;
  rank: Rank;
  id: string;
}

export type GamePhase = 'lobby' | 'playing' | 'finished';

/**
 * Phases d'un pli. `'revealing'` est la fenêtre de chorégraphie pendant laquelle
 * le serveur a déjà résolu le pli mais laisse le temps aux clients de l'animer.
 * Miroir exact de `server/src/types/game.ts`.
 */
export type TurnPhase =
  | 'waiting_leader'
  | 'others_responding'
  | 'resolving'
  | 'revealing'
  | 'ended';

export type WinReason = 'dump_all' | 'triple_7' | 'last_trick';

/** Décors de table tirés au sort à la création d'une salle (miroir serveur). */
export const TABLE_THEMES = ['felt-green', 'felt-burgundy', 'wood', 'midnight'] as const;
export type BaseTableTheme = (typeof TABLE_THEMES)[number];

/** Décors supplémentaires débloqués par le niveau. */
export const UNLOCKABLE_TABLE_THEMES = [
  'sable-royal',
  'emeraude',
  'ardoise',
  'velours-nuit',
] as const;
export type UnlockableTableTheme = (typeof UNLOCKABLE_TABLE_THEMES)[number];
export type TableTheme = BaseTableTheme | UnlockableTableTheme;

export const ALL_TABLE_THEMES: readonly TableTheme[] = [
  ...TABLE_THEMES,
  ...UNLOCKABLE_TABLE_THEMES,
];

export const EMOTES = [
  'salut',
  'bravo',
  'bien-joue',
  'beau-pli',
  'oups',
  'reflechis',
  'chanceux',
  'merci',
] as const;
export type EmoteId = (typeof EMOTES)[number];

export interface EmoteBroadcast {
  roomCode: string;
  userId: string;
  emote: EmoteId;
  at: number;
}

export const LOBBY_CHAT_PRESETS = [
  'pret',
  'attends',
  'lance',
  'revanche',
  'bienvenue',
  'bonne-chance',
] as const;
export type LobbyChatPresetId = (typeof LOBBY_CHAT_PRESETS)[number];

export const LOBBY_CHAT_LABELS: Record<LobbyChatPresetId, string> = {
  pret: 'Je suis prêt !',
  attends: 'J’attends un ami…',
  lance: 'On lance ?',
  revanche: 'On fait une revanche ?',
  bienvenue: 'Bienvenue à la table !',
  'bonne-chance': 'Bonne chance à tous !',
};

export interface LobbyChatBroadcast {
  roomCode: string;
  userId: string;
  displayName: string;
  presetId: LobbyChatPresetId;
  at: number;
}

export const BOT_DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
export type BotDifficulty = (typeof BOT_DIFFICULTIES)[number];

export const BOT_DIFFICULTY_LABELS: Record<BotDifficulty, string> = {
  easy: 'Facile',
  normal: 'Normal',
  hard: 'Expert',
};

export interface PlayerView {
  id: string;
  name: string;
  playerTag?: string;
  handSize: number;
  eliminated: boolean;
  connected: boolean;
  /** True for synthetic server-side bot opponents. */
  isBot?: boolean;
  /** Dos de cartes équipé — public, c'est l'intérêt du cosmétique. */
  cardBack?: string;
  /** Skin équipé (habillage par assets). `'aucun'` = rendu CSS d'origine. */
  skin?: string;
  /** Photo de profil (data URL compressée ou photo Google). */
  avatarUrl?: string | null;
  /** Style de pseudo façon Brawl Stars. */
  nameStyle?: NameStyleId;
  /** Titre de joueur affiché sous le pseudo. */
  playerTitle?: PlayerTitleId;
  /** Cadre autour de l'avatar. */
  avatarFrame?: AvatarFrameId;
  /** Bannière de carte de combat avant match. */
  battleBanner?: BattleBannerId;
  /** Identifiant de stat mise en avant sur la carte de combat. */
  battleStat?: BattleStatId;
  /** Libellé formaté de la stat affichée dans MatchIntro. */
  battleStatLabel?: string | null;
  /** Effet de victoire déclenché au gain d'un pli. */
  trickFx?: TrickFxId;
  /**
   * Epoch ms de fin de la fenêtre de reconnexion. Non-null UNIQUEMENT pendant
   * celle-ci : la table affiche un compte à rebours au lieu d'un joueur figé.
   */
  graceEndsAt?: number | null;
}

// ── Coups spéciaux : Kora, Rafale, Carnage ───────────────────────────────────

export type SpecialMoveKind = 'kora' | 'rafale' | 'carnage';

/**
 * Coup spécial abouti. Miroir de `SpecialMoveSummary` côté serveur.
 *
 * Présent dans le snapshot de salle une fois la partie finie, ce qui le rend
 * RE-DÉRIVABLE après une resynchronisation : la mise en scène peut être perdue,
 * jamais l'information.
 */
export interface SpecialMoveView {
  kind: SpecialMoveKind;
  /** Titre affiché en capitales : « KORA », « RAFALE », « CARNAGE ». */
  label: string;
  /** Nombre de 3 imbattus consécutifs (1, 2 ou 3). */
  penalties: number;
  authorBonus: number;
  /** Valeur NÉGATIVE, appliquée à chaque cible. */
  targetPenalty: number;
  hint: string;
  authorUserId: string;
  targetUserIds: string[];
  /** Numéros de plis remportés au 3. */
  turns: number[];
}

// ── Trophées et rangs ────────────────────────────────────────────────────────

export type RankTierId = 'bois' | 'bronze' | 'argent' | 'or' | 'prestige';

/** Rang calculé PAR LE SERVEUR — le client n'en recalcule jamais les seuils. */
export interface RankInfo {
  tier: RankTierId;
  /** « Argent », « Prestige 2 »… */
  label: string;
  /** 0 hors prestige, sinon 1, 2, 3… */
  prestige: number;
  min: number;
  max: number;
  /** Trophées perdus par défaite depuis ce rang (≤ 0 ; 0 = protection Bois). */
  lossPenalty: number;
  /** Identifiant de badge, résolu en visuel côté client. */
  badge: string;
  intoTier: number;
  tierSpan: number;
  /** Remplissage de la barre de rang, 0..1. */
  fraction: number;
}

/** Une ligne du barème affiché dans l'aide-mémoire. */
export interface RankTierSummary {
  tier: RankTierId;
  label: string;
  min: number;
  /** null sur le dernier palier (ouvert vers le haut). */
  max: number | null;
  lossLabel: string;
  badge: string;
}

/** Variation de trophées d'une partie. Poussé via l'événement `trophies_awarded`. */
export interface TrophyAward {
  userId: string;
  previousTrophies: number;
  trophies: number;
  delta: number;
  /** Part du barème standard (+10 en victoire, pénalité de rang en défaite). */
  baseDelta: number;
  /** Part venant du coup spécial. */
  specialDelta: number;
  previousRank: RankInfo;
  rank: RankInfo;
  rankChanged: boolean;
  promoted: boolean;
  specialMove: SpecialMoveView | null;
}

export interface TurnView {
  phase: TurnPhase;
  leaderId: string;
  demandedSuit: Suit | null;
  turnNumber: number;
  timerEndsAt: number | null;
  /** QUI a joué — information publique, autorité pour afficher les dos de cartes. */
  playedPlayerIds: string[];
  /**
   * Cartes VISIBLES seulement. Hors phase de révélation, ne contient que la
   * carte du meneur et la sienne. Ne jamais dériver « a joué » de cette map.
   */
  plays: Record<string, Card>;
  /** Epoch ms de fin de chorégraphie, non-null seulement en phase 'revealing'. */
  revealEndsAt: number | null;
  /** Gagnant du pli en cours de révélation, sinon null. */
  trickWinnerId: string | null;
}

export type RoomVisibility = 'public' | 'private';

export type TurnDurationSec = 15 | 40 | 60;

export interface PostMatchInsight {
  category: 'triple7' | 'dump_all' | 'special_move' | 'last_trick' | 'tactic';
  headline: string;
  tip: string;
}

export interface RoomView {
  code: string;
  hostId: string;
  /** 'public' rooms come from matchmaking; 'private' rooms are code-only. */
  visibility: RoomVisibility;
  /** Décor de table, tiré au hasard à la création. Stable pour toute la vie de la salle. */
  tableTheme: TableTheme;
  /** Set when this room hosts a tournament match. */
  tournamentId?: string | null;
  tournamentMatchId?: string | null;
  /** Active auto-start countdown for public rooms, or null when idle. */
  autoStart: { secondsLeft: number } | null;
  gamePhase: GamePhase;
  leaderId: string;
  winnerId: string | null;
  winReason: WinReason | null;
  /** Coup spécial de la partie, non-null une fois celle-ci terminée. */
  specialMove?: SpecialMoveView | null;
  /** Nombre total de plis de la partie (= taille de la main distribuée). */
  totalTurns?: number;
  banqueSize: number;
  maxPlayers: number;
  playerOrder: string[];
  botDifficulty?: BotDifficulty;
  seriesTarget?: 1 | 2;
  seriesRound?: number;
  seriesScores?: Record<string, number>;
  turnDurationSec?: TurnDurationSec;
  allowQuickWins?: boolean;
  postMatchInsights?: Record<string, PostMatchInsight> | null;
  rematchReadyIds?: string[];
  spectatorCount?: number;
  isSpectator?: boolean;
  myHand: Card[];
  players: Record<string, PlayerView>;
  turn: TurnView | null;
}

export interface CardPlayedEvent {
  playerId: string;
  /** null pour un suiveur : la carte n'est révélée qu'à la résolution. */
  card: Card | null;
  isLeader: boolean;
  demandedSuit: Suit;
  turnNumber: number;
  /** Taille de main restante du joueur, quand le serveur la fournit. */
  handSize?: number;
}

export interface TurnResolvedEvent {
  trickWinnerId: string;
  winningCard: Card;
  demandedSuit: Suit;
  /** Révélation complète du pli — seul endroit où toutes les cartes transitent. */
  plays: Record<string, Card>;
  previousLeaderId: string;
  turnNumber: number;
  banqueSize: number;
  /** userIds dans l'ordre de retournement : meneur d'abord, puis ordre de table. */
  revealOrder: string[];
  /** Budget de chorégraphie accordé par le serveur, en ms. */
  revealMs: number;
  /** Epoch ms de fin de révélation — pour un client qui rejoint en cours d'animation. */
  revealEndsAt: number;
  /** === trickWinnerId, explicite pour l'UI. */
  nextLeaderId: string;
  /** true ⇒ `game_over` arrivera dans ~revealMs : ne pas réinitialiser le pli affiché. */
  gameEnding: boolean;
}

export interface GameOverEvent {
  winnerId: string;
  reason: WinReason;
  /** Coup spécial de la partie, s'il y en a eu un. */
  specialMove?: SpecialMoveView | null;
  seriesTarget?: 1 | 2;
  seriesRound?: number;
  seriesScores?: Record<string, number>;
  isSeriesFinished?: boolean;
  seriesWinnerId?: string | null;
  postMatchInsights?: Record<string, PostMatchInsight> | null;
}

export interface TimerStartedEvent {
  durationMs: number;
  endsAt: number;
  turnNumber: number;
}

export interface TimerTickEvent {
  remainingMs: number;
  turnNumber: number;
}

/** Emitted when a join attempt is rejected because the room has 4 players. */
export interface RoomFullEvent {
  roomCode: string;
  message: string;
  maxPlayers: number;
}

/** Account status (guest vs claimed) for the profile screen. */
export interface AccountStatus {
  userId: string;
  playerTag?: string;
  displayName: string;
  /** True once the user has set a username/password or linked Google/Email. */
  claimed: boolean;
  username: string | null;
  email: string | null;
  hasFirebase: boolean;
  avatarUrl?: string | null;
  cardBack?: CardBackId;
  preferredTableTheme?: TableTheme | null;
  skin?: SkinId;
  nameStyle?: NameStyleId;
  playerTitle?: PlayerTitleId;
  avatarFrame?: AvatarFrameId;
  battleBanner?: BattleBannerId;
  battleStat?: BattleStatId;
  trickFx?: TrickFxId;
  achievements?: AchievementId[];
  purchasedCosmetics?: string[];
}

/** Aggregated lifetime stats for a user. */
export interface UserStats {
  userId: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  triple7Wins: number;
  dumpAllWins: number;
  /** ELO rating (Phase 4). Starts at 1000. Mesure de force, non affichée en rang. */
  elo: number;
  /** XP cumulé. Ne baisse jamais. */
  xp?: number;
  level?: number;
  /** Trophées : la progression compétitive affichée. Plancher à 0. */
  trophies?: number;
  /** Pièces d'or gagnées en victoire, utilisables en boutique. */
  coins?: number;
  /** Éclats universels pour forger des skins. */
  shards?: number;
  /** Compteurs quotidiens/hebdomadaires et file de paquets mystères. */
  economy?: PlayerEconomyStateView;
  /** Progression de saison mensuelle et récompense en attente. */
  seasonState?: UserSeasonStateView;
  /** Cadeaux quotidiens et série de jours de jeu actifs. */
  dailyRewards?: DailyRewardsState;
  winStreak?: number;
  bestWinStreak?: number;
  koraWins?: number;
  dailyQuests?: DailyQuestState;
}

export type DailyQuestKind =
  | 'play_games'
  | 'win_games'
  | 'win_with_3'
  | 'dump_all_win'
  | 'win_streak_2';

export interface DailyQuestItem {
  kind: DailyQuestKind;
  title: string;
  description: string;
  target: number;
  progress: number;
  completed: boolean;
  rewardXp: number;
  rewardTrophies: number;
}

export interface DailyQuestState {
  dateKey: string;
  firstWinClaimed: boolean;
  quests: DailyQuestItem[];
}

export interface DailyQuestAward {
  userId: string;
  dailyQuests: DailyQuestState;
  firstWinTriggered: boolean;
  completedQuests: DailyQuestItem[];
  bonusXp: number;
  bonusTrophies: number;
}

export type DailyGiftRewardKind =
  | 'coins'
  | 'shards'
  | 'pack_standard'
  | 'pack_epic';

export interface DailyGiftHistoryEntry {
  dayKey: string;
  kind: DailyGiftRewardKind;
  amount: number;
  packKind?: PackKind;
  megaMilestone?: number | null;
  label: string;
}

export interface DailyRewardsState {
  lastGiftClaimUtcKey: string | null;
  giftStreakDays: number;
  recentGiftHistory: DailyGiftHistoryEntry[];
  activePlayDays: number;
  playStreakDays: number;
  lastPlayUtcKey: string | null;
}

export interface DailyGiftStatusSummary {
  todayUtcKey: string;
  canClaimToday: boolean;
  nextGiftStreakDay: number;
  nextIsMegaMilestone: boolean;
  nextMegaMilestoneDay: number;
  giftStreakDays: number;
  activePlayDays: number;
  playStreakDays: number;
  lastPlayUtcKey: string | null;
  playedToday: boolean;
  recentGiftHistory: DailyGiftHistoryEntry[];
}

export interface DailyGiftClaimOutcome {
  kind: DailyGiftRewardKind;
  coinsGained: number;
  shardsGained: number;
  xpGained: number;
  awardedPack: PendingPackView | null;
  megaMilestone: number | null;
  giftStreakDays: number;
  label: string;
}

export interface SeasonSummary {
  seasonId: string;
  label: string;
  daysLeft: number;
  endsAt: number;
}

export type SeasonTierKey =
  | 'bois'
  | 'bronze'
  | 'argent'
  | 'or'
  | 'prestige_1'
  | 'prestige_2';

export interface SeasonRewardTierPreview {
  tierKey: SeasonTierKey;
  label: string;
  minTrophies: number;
  coins: number;
  shards: number;
  packKinds: PackKind[];
  badgeLabel: string;
}

export interface PendingSeasonRewardView {
  seasonId: string;
  seasonLabel: string;
  tierKey: SeasonTierKey;
  tierLabel: string;
  peakTrophies: number;
  coins: number;
  shards: number;
  packKinds: PackKind[];
  badgeLabel: string;
}

export interface SeasonClaimedBadgeView {
  seasonId: string;
  seasonLabel: string;
  tierKey: SeasonTierKey;
  tierLabel: string;
  peakTrophies: number;
  claimedAt: number;
}

export interface UserSeasonStateView {
  seasonId: string;
  seasonPeakTrophies: number;
  seasonGamesPlayed: number;
  pendingReward: PendingSeasonRewardView | null;
  badges: SeasonClaimedBadgeView[];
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
  specialMoveKind: SpecialMoveKind | null;
  participants: MatchHistoryParticipant[];
}

export type FriendRelationStatus = 'none' | 'pending_in' | 'pending_out' | 'accepted';
export type FriendSearchMode = 'auto' | 'name' | 'tag';
export type FriendPresenceStatus = 'offline' | 'online' | 'in_lobby' | 'in_game';

export interface FriendEntry {
  userId: string;
  playerTag?: string;
  displayName: string;
  avatarUrl: string | null;
  nameStyle: NameStyleId;
  avatarFrame: AvatarFrameId;
  playerTitle: PlayerTitleId;
  trophies: number;
  rank: RankInfo;
  createdAt: number;
  online?: boolean;
  roomCode?: string | null;
  presenceStatus?: FriendPresenceStatus;
  pendingCloud?: boolean;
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
  playerTag?: string;
  displayName: string;
  avatarUrl: string | null;
  nameStyle: NameStyleId;
  playerTitle: PlayerTitleId;
  avatarFrame: AvatarFrameId;
  battleBanner: BattleBannerId;
  battleStat: BattleStatId;
  achievements: AchievementId[];
  stats: UserStats;
  rank: RankInfo;
  recentMatches: MatchHistoryEntry[];
  friendStatus: FriendRelationStatus;
}

export interface RoomInviteEvent {
  fromUserId: string;
  fromName: string;
  roomCode: string;
  at: number;
}

/** One leaderboard row (top players by trophies). */
export interface LeaderboardEntry {
  userId: string;
  playerTag?: string;
  displayName: string;
  elo: number;
  wins: number;
  gamesPlayed: number;
  /** Critère de tri principal du classement. */
  trophies?: number;
  /** Rang dérivé côté serveur. */
  rank?: RankInfo;
  avatarUrl?: string | null;
  nameStyle?: NameStyleId;
  playerTitle?: PlayerTitleId;
  avatarFrame?: AvatarFrameId;
}

/** Broadcast when an absent player is folded out after the grace window. */
export interface PlayerTimedOutEvent {
  userId: string;
  name?: string;
  /** `'forfait'` = la fenêtre de reconnexion a expiré. */
  reason?: string;
}

/** Broadcast dès qu'un joueur perd sa connexion : ouvre la fenêtre de grâce. */
export interface PlayerDisconnectedEvent {
  userId: string;
  name: string;
  /** Epoch ms SERVEUR de fin de grâce. */
  graceEndsAt: number;
  /** Durée nominale de la fenêtre, en ms. */
  graceMs: number;
}

/**
 * Resynchronisation complète après une coupure réseau.
 *
 * Contient tout ce qu'il faut pour se reconstruire d'un coup, sans rejouer le
 * moindre événement manqué. Émis par le serveur à la reconnexion automatique,
 * et renvoyé en ack de « Rejoindre ma partie ».
 */
export interface GameStateSyncEvent {
  roomCode: string;
  room: RoomView | null;
  tournament: {
    tournamentId: string;
    matchId: string | null;
    snapshot: TournamentSnapshot | null;
  } | null;
  /** Horloge serveur : le client recale sa dérive dessus. */
  serverTime: number;
  graceMs?: number;
}

/** Ack de « Rejoindre ma partie ». `active: false` = aucune partie en cours. */
export interface RejoinGameAck extends Partial<GameStateSyncEvent> {
  ok: boolean;
  active?: boolean;
  error?: string;
}

/** Progression dans le niveau courant (miroir serveur `XpProgress`). */
export interface XpProgress {
  xp: number;
  level: number;
  levelFloor: number;
  nextLevelAt: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  fraction: number;
  isMaxLevel: boolean;
}

export type CosmeticKind =
  | 'card_back'
  | 'table_theme'
  | 'skin'
  | 'name_style'
  | 'player_title'
  | 'avatar_frame'
  | 'battle_banner'
  | 'battle_stat'
  | 'trick_fx';

export interface CosmeticAltUnlockView {
  kind:
    | 'wins'
    | 'games_played'
    | 'trophies'
    | 'win_streak'
    | 'dump_all_wins'
    | 'triple7_wins'
    | 'kora_wins'
    | 'active_days'
    | 'achievement';
  min?: number;
  id?: AchievementId;
  badge: string;
}

export interface UnlockedCosmetic {
  id: string;
  kind: CosmeticKind;
  label: string;
  hint: string;
  requiredLevel: number;
  achievementId?: AchievementId;
  altUnlock?: CosmeticAltUnlockView;
  unlockLabel?: string;
}

/** Gain d'XP d'une partie. Poussé via l'événement `xp_awarded`. */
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

/** Gain de pièces d'or d'une victoire. Poussé via l'événement `coins_awarded`. */
export interface CoinAward {
  userId: string;
  coinsGained: number;
  previousCoins: number;
  coins: number;
  source: 'win' | 'bot_win';
}

/** Sent by the server right after the guest-token handshake resolves the identity. */
export interface AuthenticatedEvent {
  userId: string;
  deviceToken: string;
  displayName: string;
  account: AccountStatus | null;
  stats: UserStats | null;
  dailyGiftStatus?: DailyGiftStatusSummary | null;
  progression?: XpProgress;
  rank?: RankInfo;
  rankLadder?: RankTierSummary[];
  seasonSummary?: SeasonSummary;
  seasonTiers?: SeasonRewardTierPreview[];
}

/** Pushed by the server when a user's stats change (e.g. after a game ends). */
export interface StatsUpdatedEvent {
  account: AccountStatus | null;
  stats: UserStats | null;
  dailyGiftStatus?: DailyGiftStatusSummary | null;
  progression?: XpProgress;
  /** Rang courant, dérivé des trophées côté serveur. */
  rank?: RankInfo;
  rankLadder?: RankTierSummary[];
  seasonSummary?: SeasonSummary;
  seasonTiers?: SeasonRewardTierPreview[];
}

/** Quick Match: matched into an existing public lobby. */
export interface MatchFoundEvent {
  roomCode: string;
  room: RoomView;
}

/** Quick Match: opened a fresh public lobby and waiting for opponents. */
export interface MatchWaitingEvent {
  roomCode: string;
  playersNeeded: number;
  room: RoomView;
}

/** Broadcast each second while a public lobby's auto-start countdown runs. */
export interface MatchCountdownEvent {
  roomCode: string;
  secondsLeft: number;
}

/** Ack returned by the quick_match event. */
export interface QuickMatchAck {
  ok: boolean;
  error?: string;
  status?: 'found' | 'waiting';
  roomCode?: string;
  playerId?: string;
  playersNeeded?: number;
  room?: RoomView;
}

// ── Navigateur de tables publiques ───────────────────────────────────────────

/** Résumé public d'une salle listée dans le navigateur de tables. */
export interface PublicRoomSummary {
  code: string;
  playerCount: number;
  maxPlayers: number;
  /** 'lobby' pour toute salle listée. */
  gamePhase: GamePhase;
  /** Roster ordonné (ordre de table), pseudos + drapeau bot. */
  players: Array<{ name: string; isBot: boolean }>;
  hasBots: boolean;
  tableTheme: TableTheme;
  /** Secondes restantes du compte à rebours d'auto-start, null si inactif. */
  countdownSecondsLeft: number | null;
  /** Places libres (maxPlayers - playerCount), pré-calculé pour l'UI. */
  seatsLeft: number;
}

/** Ack de l'événement `list_public_rooms`. */
export interface ListPublicRoomsAck {
  ok: true;
  rooms: PublicRoomSummary[];
  /** Horodatage serveur du calcul (le client peut afficher « il y a Xs »). */
  generatedAt: number;
}

/** Ack de l'événement `join_random_room`. */
export interface JoinRandomRoomAck {
  ok: boolean;
  error?: string;
  /** 'found' = salle existante rejointe ; 'created' = nouvelle table publique ouverte. */
  status?: 'found' | 'created';
  roomCode?: string;
  playerId?: string;
  playersNeeded?: number;
  room?: RoomView;
}

/** Top-level client view (explicit routing, not inferred from room presence). */
export type AppView =
  | 'home'
  | 'waiting'
  | 'game'
  | 'profile'
  | 'shop'
  | 'tournaments'
  | 'leaderboard';

// ── Phase 3: Tournaments ─────────────────────────────────────────────────────

export type TournamentFormat = 'single_elim' | 'round_robin';
export type TournamentStatus = 'registration' | 'in_progress' | 'completed' | 'cancelled';
export type MatchStatus = 'pending' | 'active' | 'reported';

/** Lightweight row for the tournament list. */
export interface TournamentSummary {
  id: string;
  name: string;
  format: TournamentFormat;
  status: TournamentStatus;
  playerCount: number;
  maxPlayers: number;
  playersPerMatch: number;
  createdBy: string;
  championUserId?: string | null;
  championName?: string | null;
  updatedAt?: number;
}

export interface TournamentPlayerView {
  userId: string;
  displayName: string;
  seed: number;
  eliminated: boolean;
  points: number;
}

export interface TournamentMatchView {
  id: string;
  round: number;
  slot: number;
  status: MatchStatus;
  roomCode: string | null;
  winnerUserId: string | null;
  players: string[];
}

export interface StandingRow {
  userId: string;
  displayName: string;
  seed: number;
  points: number;
  wins: number;
  eliminated: boolean;
}

/** Full tournament snapshot (bracket/standings) broadcast to participants. */
export interface TournamentSnapshot {
  tournament: {
    id: string;
    name: string;
    format: TournamentFormat;
    status: TournamentStatus;
    maxPlayers: number;
    playersPerMatch: number;
    createdBy: string;
    championUserId: string | null;
  };
  players: TournamentPlayerView[];
  matches: TournamentMatchView[];
  standings: StandingRow[];
}

/** Server invites a player into a tournament match room. */
export interface TournamentMatchReadyEvent {
  tournamentId: string;
  matchId: string;
  roomCode: string;
}

/** Server announces the tournament champion. */
export interface TournamentCompletedEvent {
  tournamentId: string;
  championUserId: string | null;
  championName: string | null;
}

/**
 * L'organisateur a annulé le tournoi : la session est détruite côté serveur,
 * les salles de match sont libérées. Le client repart au menu principal.
 */
export interface TournamentCancelledEvent {
  tournamentId: string;
  name: string;
  reason: string;
}

// ── Cosmétiques (dos de cartes, décors, skins, identité) ─────────────────────

export type CardBackId = 'classique' | 'quadrille' | 'vagues' | 'braise' | 'astral' | 'or-royal';

export type SkinId =
  | 'aucun'
  | 'minimaliste'
  | 'royal'
  | 'ukiyo-e'
  | 'steampunk'
  | 'emeraude-royale'
  | 'neon-cyberpunk'
  | 'carnet-kraft'
  | 'bauhaus'
  | 'pop-comics'
  | 'art-deco'
  | 'vitrail'
  | 'constellations'
  | 'abysses'
  | 'magma'
  | 'neon-arcade'
  | 'noir-victorien'
  | 'pharaon'
  | 'crayon'
  | 'trame-pop'
  | 'tropical'
  | 'graffiti'
  | 'origami'
  | 'textile'
  | 'cassette'
  | 'marbre-deco'
  | 'gemmes'
  | 'jardin-lumineux'
  | 'aurore-boreale'
  | 'cosmos-dore'
  | 'phoenix-imperial';

export type NameStyleId =
  | 'classique'
  | 'cyan-neon'
  | 'emeraude'
  | 'rubis'
  | 'or-royal'
  | 'amethyste'
  | 'chromatique';

export type AchievementId =
  | 'triple_7_win'
  | 'dump_all_5'
  | 'special_move'
  | 'wins_25'
  | 'games_50';

export type PlayerTitleId =
  | 'aucun'
  | 'apprenti'
  | 'roi-du-3'
  | 'tout-ou-rien'
  | 'chasseur-de-7'
  | 'stratege'
  | 'maitre-kora'
  | 'legende'
  | 'vainqueur-777'
  | 'as-du-21'
  | 'dompteur-kora'
  | 'centurion'
  | 'habitue-table';

export type AvatarFrameId =
  | 'aucun'
  | 'cyan'
  | 'emeraude'
  | 'braise'
  | 'or-royal'
  | 'prismatique';

export type BattleBannerId =
  | 'classique'
  | 'aurore'
  | 'emeraude'
  | 'braise'
  | 'or-imperial'
  | 'galaxie';

export type BattleStatId = 'trophies' | 'wins' | 'level' | 'triple7' | 'dumpAll';

export type TrickFxId =
  | 'classique'
  | 'foudre'
  | 'flammes'
  | 'pluie-or'
  | 'nova-prismatique';

export type PackRarity = 'rare' | 'super_rare' | 'epic' | 'mythic' | 'legendary';
export type PackKind = 'standard' | 'epic_plus';
export type PackSource =
  | 'daily_win_1'
  | 'daily_win_3'
  | 'daily_win_6'
  | 'daily_quests'
  | 'daily_gift'
  | 'shop'
  | 'season_reward';

export interface PendingPackView {
  id: string;
  kind: PackKind;
  source: PackSource;
  createdAt: number;
}

export interface PlayerEconomyStateView {
  dailyUtcKey: string;
  dailyWins: number;
  dailyMilestonesClaimed: number[];
  dailyBotCoinWins: number;
  dailyShopPacksBought: number;
  weeklyUtcKey: string;
  weeklyPrestigePacksBought: number;
  questPackUtcKey: string | null;
  pityMythic: number;
  pityLegendary: number;
  pendingPacks: PendingPackView[];
}

export interface PackShopInfoView {
  dailyUtcKey: string;
  weeklyUtcKey: string;
  standardPrice: number;
  epicPlusPrice: number;
  dailyShopPacksBought: number;
  dailyShopPacksRemaining: number;
  maxDailyShopPacks: number;
  weeklyPrestigePacksBought: number;
  weeklyPrestigePacksRemaining: number;
  maxWeeklyPrestigePacks: number;
  pendingCount: number;
  maxPendingPacks: number;
  dailyWins: number;
  dailyMilestonesClaimed: number[];
  dailyPackMilestones: readonly number[];
  dailyBotCoinWins: number;
  maxDailyBotCoinWins: number;
  questPackClaimedToday: boolean;
  pityMythic: number;
  pityMythicThreshold: number;
  pityLegendary: number;
  pityLegendaryThreshold: number;
}

export interface PackUnlockedCosmeticView {
  kind: CosmeticKind;
  id: string;
  label: string;
  tier?: 1 | 2 | 3;
}

export interface PackRewardDropView {
  coinsGained: number;
  xpGained: number;
  shardsGained: number;
  unlockedCosmetic: PackUnlockedCosmeticView | null;
  duplicateConverted: boolean;
  duplicateCoins: number;
  duplicateShards: number;
}

export interface PackOpenOutcomeView {
  packId: string;
  packKind: PackKind;
  rarity: PackRarity;
  steps: PackRarity[];
  pityTriggered: 'mythic' | 'legendary' | null;
  reward: PackRewardDropView;
  nextEconomy: PlayerEconomyStateView;
}

export interface WeeklyDealInfo {
  weekKey: string;
  skinId: SkinId;
  discountPercent: number;
}

export interface MysteryPacksEarnedEvent {
  userId: string;
  newlyEarned: PendingPackView[];
  totalPending: number;
  economy: PlayerEconomyStateView;
}

/** Une entrée de catalogue enrichie de l'état du joueur courant. */
export interface CosmeticEntryView {
  id: string;
  kind: CosmeticKind;
  label: string;
  hint: string;
  requiredLevel: number;
  tier?: 1 | 2 | 3;
  priceCoins?: number;
  priceShards?: number;
  basePriceCoins?: number;
  basePriceShards?: number;
  weeklyDiscountPercent?: number;
  purchased?: boolean;
  achievementId?: AchievementId;
  altUnlock?: CosmeticAltUnlockView;
  unlockLabel?: string;
  unlocked: boolean;
  selected: boolean;
}

/** Ack de `get_cosmetics` / `select_cosmetic` / `purchase_cosmetic` / paquets. */
export interface CosmeticCatalogueAck {
  ok: boolean;
  error?: string;
  level?: number;
  coins?: number;
  shards?: number;
  economy?: PlayerEconomyStateView;
  dailyGiftStatus?: DailyGiftStatusSummary | null;
  weeklyDeal?: WeeklyDealInfo | null;
  packShop?: PackShopInfoView | null;
  outcome?: PackOpenOutcomeView;
  pack?: PendingPackView | null;
  progression?: XpProgress;
  achievements?: AchievementId[];
  purchasedCosmetics?: string[];
  newlyPurchased?: boolean | string | null;
  selectedCardBack?: string;
  preferredTableTheme?: string | null;
  selectedSkin?: string;
  selectedNameStyle?: NameStyleId;
  selectedPlayerTitle?: PlayerTitleId;
  selectedAvatarFrame?: AvatarFrameId;
  selectedBattleBanner?: BattleBannerId;
  selectedBattleStat?: BattleStatId;
  selectedTrickFx?: TrickFxId;
  cardBacks?: CosmeticEntryView[];
  tableThemes?: CosmeticEntryView[];
  skins?: CosmeticEntryView[];
  nameStyles?: CosmeticEntryView[];
  playerTitles?: CosmeticEntryView[];
  avatarFrames?: CosmeticEntryView[];
  battleBanners?: CosmeticEntryView[];
  battleStats?: CosmeticEntryView[];
  trickFx?: CosmeticEntryView[];
}
