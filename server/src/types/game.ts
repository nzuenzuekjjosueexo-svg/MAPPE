export const SUITS = ['heart', 'diamond', 'club', 'spade'] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = [3, 4, 5, 6, 7, 8, 9] as const;
export type Rank = (typeof RANKS)[number];

export interface Card {
  suit: Suit;
  rank: Rank;
  id: string;
}

export interface Player {
  /** Stable identity, independent of the volatile socket connection. */
  userId: string;
  /** Current Socket.io connection id, or null while disconnected (grace period). */
  socketId: string | null;
  name: string;
  hand: Card[];
  eliminated: boolean;
  connected: boolean;
  /**
   * Le joueur a quitté la table VOLONTAIREMENT en cours de partie.
   *
   * Distinct de `connected: false`, qui signale une coupure réseau et ouvre un
   * délai de grâce. Un départ volontaire est définitif : le joueur reste dans
   * `players` (le pli en cours le référence encore) mais ne doit plus être
   * considéré comme « en salle » — sinon la reconnexion et le matchmaking le
   * ramèneraient dans la partie qu'il vient de quitter.
   */
  left: boolean;
}

export type TurnPhase =
  | 'waiting_leader'
  | 'others_responding'
  | 'resolving'
  /** Chorégraphie de révélation du pli : les cartes sont publiques, plus aucun coup n'est accepté. */
  | 'revealing'
  | 'ended';

export type GamePhase = 'lobby' | 'playing' | 'finished';

export type WinReason = 'dump_all' | 'triple_7' | 'last_trick';

/** Public rooms are matchmaking-eligible; private rooms are joinable by code only. */
export type RoomVisibility = 'public' | 'private';

/**
 * Décors de table tirés au sort à la création d'une salle.
 * NE PAS étendre cette liste : elle est l'urne du tirage aléatoire, tout ce
 * qu'on y ajoute devient gratuit pour tout le monde. Les décors déblocables
 * vivent dans {@link UNLOCKABLE_TABLE_THEMES}.
 */
export const TABLE_THEMES = ['felt-green', 'felt-burgundy', 'wood', 'midnight'] as const;
export type BaseTableTheme = (typeof TABLE_THEMES)[number];

/** Décors supplémentaires débloqués par le niveau (jamais tirés au hasard). */
export const UNLOCKABLE_TABLE_THEMES = [
  'sable-royal',
  'emeraude',
  'ardoise',
  'velours-nuit',
] as const;
export type UnlockableTableTheme = (typeof UNLOCKABLE_TABLE_THEMES)[number];

/** Décor effectif d'une salle : de base (tirage) ou débloqué (choix de l'hôte). */
export type TableTheme = BaseTableTheme | UnlockableTableTheme;

/** Tous les décors, dans l'ordre du catalogue. */
export const ALL_TABLE_THEMES: readonly TableTheme[] = [
  ...TABLE_THEMES,
  ...UNLOCKABLE_TABLE_THEMES,
];

export function isTableTheme(value: unknown): value is TableTheme {
  return typeof value === 'string' && (ALL_TABLE_THEMES as readonly string[]).includes(value);
}

// ── Cosmétiques : dos de cartes ──────────────────────────────────────────────

/**
 * Identifiants stables des dos de cartes (persistés en base, diffusés dans le
 * snapshot de salle). Le serveur ne connaît que l'id : c'est le client qui
 * dessine le motif. Le niveau requis est déclaré dans `game/xp.ts`.
 */
export const CARD_BACKS = [
  'classique',
  'quadrille',
  'vagues',
  'braise',
  'astral',
  'or-royal',
] as const;
export type CardBackId = (typeof CARD_BACKS)[number];

/** Dos par défaut de tout nouveau compte (débloqué au niveau 1). */
export const DEFAULT_CARD_BACK: CardBackId = 'classique';

export function isCardBackId(value: unknown): value is CardBackId {
  return typeof value === 'string' && (CARD_BACKS as readonly string[]).includes(value);
}

// ── Skins : habillage complet (plateau + dos ET face des cartes) ─────────────

/**
 * Un skin est un LOT : il rhabille d'un coup le plateau, le dos et la face des
 * cartes. Il se superpose aux cosmétiques historiques (`cardBack`,
 * `preferredTableTheme`) sans les remplacer — un joueur qui n'a pas de skin
 * garde exactement le rendu CSS actuel.
 *
 * Le serveur ne connaît QUE l'identifiant : les images (PNG/SVG) vivent côté
 * client dans `client/public/skins/<id>/`, chargées localement, sans dépendance
 * externe.
 */
export const SKINS = [
  'aucun',
  'minimaliste',
  'royal',
  'ukiyo-e',
  'steampunk',
  'emeraude-royale',
  'neon-cyberpunk',
  'carnet-kraft',
  'bauhaus',
  'pop-comics',
  'art-deco',
  'vitrail',
  'constellations',
  'abysses',
  'magma',
  'neon-arcade',
  'noir-victorien',
  'pharaon',
  'crayon',
  'trame-pop',
  'tropical',
  'graffiti',
  'origami',
  'textile',
  'cassette',
  'marbre-deco',
  'gemmes',
  'jardin-lumineux',
  'aurore-boreale',
  'cosmos-dore',
  'phoenix-imperial',
] as const;
export type SkinId = (typeof SKINS)[number];

/** « Aucun » = rendu CSS historique. Toujours débloqué. */
export const DEFAULT_SKIN: SkinId = 'aucun';

export function isSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && (SKINS as readonly string[]).includes(value);
}

// ── Cosmétiques d'identité (façon Brawl Stars : pseudo, titre, cadre) ────────

export const NAME_STYLES = [
  'classique',
  'cyan-neon',
  'emeraude',
  'rubis',
  'or-royal',
  'amethyste',
  'chromatique',
] as const;
export type NameStyleId = (typeof NAME_STYLES)[number];
export const DEFAULT_NAME_STYLE: NameStyleId = 'classique';

export function isNameStyleId(value: unknown): value is NameStyleId {
  return typeof value === 'string' && (NAME_STYLES as readonly string[]).includes(value);
}

export const ACHIEVEMENT_IDS = [
  'triple_7_win',
  'dump_all_5',
  'special_move',
  'wins_25',
  'games_50',
] as const;
export type AchievementId = (typeof ACHIEVEMENT_IDS)[number];

export function isAchievementId(value: unknown): value is AchievementId {
  return typeof value === 'string' && (ACHIEVEMENT_IDS as readonly string[]).includes(value);
}

export const PLAYER_TITLES = [
  'aucun',
  'apprenti',
  'roi-du-3',
  'tout-ou-rien',
  'chasseur-de-7',
  'stratege',
  'maitre-kora',
  'legende',
  'vainqueur-777',
  'as-du-21',
  'dompteur-kora',
  'centurion',
  'habitue-table',
] as const;
export type PlayerTitleId = (typeof PLAYER_TITLES)[number];
export const DEFAULT_PLAYER_TITLE: PlayerTitleId = 'aucun';

export function isPlayerTitleId(value: unknown): value is PlayerTitleId {
  return typeof value === 'string' && (PLAYER_TITLES as readonly string[]).includes(value);
}

export const AVATAR_FRAMES = [
  'aucun',
  'cyan',
  'emeraude',
  'braise',
  'or-royal',
  'prismatique',
] as const;
export type AvatarFrameId = (typeof AVATAR_FRAMES)[number];
export const DEFAULT_AVATAR_FRAME: AvatarFrameId = 'aucun';

export function isAvatarFrameId(value: unknown): value is AvatarFrameId {
  return typeof value === 'string' && (AVATAR_FRAMES as readonly string[]).includes(value);
}

// ── Cartes de combat & effets de pli ─────────────────────────────────────────

export const BATTLE_BANNERS = [
  'classique',
  'aurore',
  'emeraude',
  'braise',
  'or-imperial',
  'galaxie',
] as const;
export type BattleBannerId = (typeof BATTLE_BANNERS)[number];
export const DEFAULT_BATTLE_BANNER: BattleBannerId = 'classique';

export function isBattleBannerId(value: unknown): value is BattleBannerId {
  return typeof value === 'string' && (BATTLE_BANNERS as readonly string[]).includes(value);
}

export const BATTLE_STATS = [
  'trophies',
  'wins',
  'level',
  'triple7',
  'dumpAll',
] as const;
export type BattleStatId = (typeof BATTLE_STATS)[number];
export const DEFAULT_BATTLE_STAT: BattleStatId = 'trophies';

export function isBattleStatId(value: unknown): value is BattleStatId {
  return typeof value === 'string' && (BATTLE_STATS as readonly string[]).includes(value);
}

export const TRICK_FX = [
  'classique',
  'foudre',
  'flammes',
  'pluie-or',
  'nova-prismatique',
] as const;
export type TrickFxId = (typeof TRICK_FX)[number];
export const DEFAULT_TRICK_FX: TrickFxId = 'classique';

export function isTrickFxId(value: unknown): value is TrickFxId {
  return typeof value === 'string' && (TRICK_FX as readonly string[]).includes(value);
}

// ── Emotes de table ──────────────────────────────────────────────────────────

/**
 * Liste blanche des emotes. Le client N'ENVOIE QUE des ids : aucun texte libre
 * ne transite, donc aucun risque de modération/injection à table.
 */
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

/** Libellés français (le client peut préférer ses propres icônes). */
export const EMOTE_LABELS: Record<EmoteId, string> = {
  salut: 'Salut !',
  bravo: 'Bravo !',
  'bien-joue': 'Bien joué',
  'beau-pli': 'Beau pli !',
  oups: 'Oups…',
  reflechis: 'Je réfléchis…',
  chanceux: 'Petit chanceux !',
  merci: 'Merci !',
};

export function isEmoteId(value: unknown): value is EmoteId {
  return typeof value === 'string' && (EMOTES as readonly string[]).includes(value);
}

/** Diffusé à toute la salle quand un joueur envoie une emote. */
export interface EmoteBroadcast {
  roomCode: string;
  /** Émetteur (userId de table, préfixé `bot_` pour un robot). */
  userId: string;
  emote: EmoteId;
  /** Horodatage serveur — autorité pour l'ordre d'affichage. */
  at: number;
}

// ── Chat rapide du salon (liste blanche stricte) ────────────────────────────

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

export function isLobbyChatPresetId(value: unknown): value is LobbyChatPresetId {
  return typeof value === 'string' && (LOBBY_CHAT_PRESETS as readonly string[]).includes(value);
}

export interface LobbyChatBroadcast {
  roomCode: string;
  userId: string;
  displayName: string;
  presetId: LobbyChatPresetId;
  at: number;
}

// ── Difficulté des robots ────────────────────────────────────────────────────

export const BOT_DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
export type BotDifficulty = (typeof BOT_DIFFICULTIES)[number];
export const DEFAULT_BOT_DIFFICULTY: BotDifficulty = 'normal';

export function isBotDifficulty(value: unknown): value is BotDifficulty {
  return typeof value === 'string' && (BOT_DIFFICULTIES as readonly string[]).includes(value);
}

// ── Quêtes quotidiennes & saison classée ─────────────────────────────────────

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

export interface SeasonSummary {
  seasonId: string;
  label: string;
  endsAt: number;
  daysLeft: number;
}

export type FriendPresenceStatus = 'offline' | 'online' | 'in_lobby' | 'in_game';

export type TurnDurationSec = 15 | 40 | 60;

export interface PlayedTrickSummary {
  turnNumber: number;
  leaderId: string;
  demandedSuit: Suit;
  winnerId: string;
  winningCard: Card;
  plays: Record<string, Card>;
}

export interface PostMatchInsight {
  category: 'triple7' | 'dump_all' | 'special_move' | 'last_trick' | 'tactic';
  headline: string;
  tip: string;
}

export interface SpectatorEntry {
  userId: string;
  name: string;
  socketId: string | null;
  joinedAt: number;
}

/**
 * Auto-start countdown state for public/quick-match rooms (server-only timers).
 * Stripped from client snapshots — clients receive a derived `secondsLeft` instead.
 */
export interface AutoStartState {
  /** Epoch ms when the countdown elapses and the game auto-starts. */
  endsAt: number;
  /** 1s tick timer broadcasting the remaining time. */
  tickTimer: NodeJS.Timeout | null;
  /** One-shot timer that fires startGame when the countdown elapses. */
  startTimer: NodeJS.Timeout | null;
}

export interface TurnState {
  phase: TurnPhase;
  leaderId: string;
  demandedSuit: Suit | null;
  /** Cards played this trick, keyed by userId */
  plays: Record<string, Card>;
  /** Server deadline timer (fires resolveTurn once) */
  responseTimer: NodeJS.Timeout | null;
  /** Optional 1s tick timer for broadcasting remaining time */
  tickTimer: NodeJS.Timeout | null;
  timerEndsAt: number | null;
  turnNumber: number;
  /** Guards against concurrent resolveTurn calls */
  isResolving: boolean;

  /** Timer one-shot qui clôt la phase 'revealing' et enchaîne (finalizeTrick). */
  revealTimer: NodeJS.Timeout | null;
  /** Epoch ms de fin de révélation — permet à un client qui (re)joint de rattraper l'animation. */
  revealEndsAt: number | null;
  /** Gagnant du pli figé au moment du resolve ; utilisé par finalizeTrick et le snapshot. */
  revealWinnerId: string | null;
}

export interface RoomState {
  code: string;
  /** 'public' rooms are matchmaking-eligible; 'private' (default) are code-only. */
  visibility: RoomVisibility;
  /** Décor de table, tiré au hasard à la création. Stable pour toute la vie de la salle. */
  tableTheme: TableTheme;
  /** Active auto-start countdown for public rooms, or null when idle. */
  autoStart: AutoStartState | null;
  /** userId of the host (first player); the only one who can start the game. */
  hostId: string;
  /** Players keyed by userId. */
  players: Record<string, Player>;
  /** Seating order, as userIds. */
  playerOrder: string[];
  deck: Card[];
  banque: Card[];
  leaderId: string;
  turn: TurnState | null;
  gamePhase: GamePhase;
  winnerId: string | null;
  winReason: WinReason | null;
  /** Epoch ms when the current game was dealt (for game_results.started_at). */
  startedAt: number | null;
  /** Guards against persisting the same finished game more than once. */
  resultRecorded: boolean;
  /** Set when this room hosts a tournament match — its winner advances/scores. */
  tournamentId?: string;
  /** The tournament match id this room resolves (links finishGame -> tournament). */
  tournamentMatchId?: string;

  /**
   * Nombre de plis que compte la partie (= taille de la main distribuée).
   * Figé à la distribution. C'est LUI qui définit « le dernier tour », donc la
   * fenêtre des coups spéciaux — jamais une constante en dur.
   */
  totalTurns: number;
  /**
   * Plis remportés au 3 par le meneur, par joueur : `userId -> numéros de tours`.
   * Alimenté à chaque résolution, lu une seule fois en fin de partie pour
   * décider Kora / Rafale / Carnage. Voir `game/specialMoves.ts`.
   */
  unbeatenThrees: Record<string, number[]>;
  /** Coup spécial abouti sur cette partie, figé à la fin. */
  specialMove: SpecialMoveSummary | null;
  /** Difficulté des robots de cette table. */
  botDifficulty: BotDifficulty;
  /** Spectateurs en lecture seule (aucune main ni coup possible). */
  spectators: Record<string, SpectatorEntry>;
  /** Joueurs ayant cliqué « Prêt pour la revanche » en fin de manche. */
  rematchReadyIds: string[];
  /** Format de série : 1 = manche simple, 2 = premier à 2 manches gagnantes (Bo3). */
  seriesTarget: 1 | 2;
  /** Numéro de la manche courante dans la série (1..3 en BO3, 1 en manche simple). */
  seriesRound: number;
  /** Manches gagnées dans la série courante par userId. */
  seriesScores: Record<string, number>;
  /** Cadence par tour en secondes (variante de salon privé : 15s Blitz, 40s Standard, 60s Détente). */
  turnDurationSec: TurnDurationSec;
  /** Active ou désactive les victoires rapides (Tout déposer <= 21 / Triple 7). */
  allowQuickWins: boolean;
  /** Historique complet des cartes déjà tombées dans la donne courante (mémoire IA). */
  playedCardsHistory: Card[];
  /** Snapshot des mains initiales (interne serveur, utilisé pour le coach post-match). */
  initialHands?: Record<string, Card[]>;
  /** Résumé structuré des plis joués dans la manche courante (interne serveur). */
  trickHistory?: PlayedTrickSummary[];
  /** Conseils tactiques générés en fin de manche par joueur (exposés uniquement en phase 'finished'). */
  postMatchInsights?: Record<string, PostMatchInsight>;
  /** Votes d'expulsion en salon (cible -> liste des votants). */
  kickVotes: Record<string, string[]>;
  /** Horodatage de création de la salle (matchmaking progressif). */
  createdAt?: number;
  /** Trophées de l'hôte pour appariement par tranche (matchmaking). */
  hostTrophies?: number;
  /** Télémétrie interne de la manche en cours pour calibrer l'IA adaptative (jamais exposée aux clients). */
  humanTelemetry?: Record<string, import('../bot/playerProfileAnalyzer.js').MatchPlayerTelemetry>;
  /** Profil tactique agrégé des humains de la table pour adapter les robots (jamais exposé aux clients). */
  adaptiveBotProfile?: import('../bot/playerProfileAnalyzer.js').PlayerPlayProfile | null;
}

/** Coup spécial abouti, tel qu'il est diffusé au client et persisté. */
export interface SpecialMoveSummary {
  kind: 'kora' | 'rafale' | 'carnage';
  label: string;
  penalties: number;
  authorBonus: number;
  targetPenalty: number;
  hint: string;
  authorUserId: string;
  targetUserIds: string[];
  turns: number[];
}

export interface PlayCardResult {
  ok: boolean;
  error?: string;
  room?: RoomState;
  /** True when all non-leader players have responded and turn was resolved immediately */
  turnResolved?: boolean;
}

export interface ResolveTurnResult {
  ok: boolean;
  error?: string;
  room?: RoomState;
  trickWinnerId?: string;
  /** @deprecated toujours false depuis la phase de révélation — voir pendingGameOver. */
  gameOver?: boolean;
  /** True quand le pli est entré en phase 'revealing'. */
  revealing?: boolean;
  /** True quand la partie se terminera à la fin de la révélation. */
  pendingGameOver?: boolean;
}

export interface DumpAllResult {
  ok: boolean;
  error?: string;
  room?: RoomState;
  won?: boolean;
  eliminated?: boolean;
}

export type JoinRoomErrorCode =
  | 'room_full'
  | 'game_started'
  | 'already_joined'
  | 'room_not_found';

export interface JoinRoomResult {
  ok: boolean;
  error?: string;
  code?: JoinRoomErrorCode;
}

/** Emitted to a socket that tried to join a full room (4 players max). */
export interface RoomFullEvent {
  roomCode: string;
  message: string;
  maxPlayers: number;
}

/**
 * Résumé public d'une salle joignable, pour le navigateur de tables.
 * Aucune main, aucune carte, aucun userId : uniquement des pseudos.
 */
export interface PublicRoomSummary {
  code: string;
  playerCount: number;
  maxPlayers: number;
  /** 'lobby' pour toute salle listée. */
  gamePhase: GamePhase;
  /** Roster ordonné (ordre de table), pseudos + drapeau robot. */
  players: Array<{ name: string; isBot: boolean }>;
  hasBots: boolean;
  tableTheme: TableTheme;
  /** Secondes restantes du compte à rebours de démarrage auto, null si inactif. */
  countdownSecondsLeft: number | null;
  /** Places libres (maxPlayers - playerCount), pré-calculé pour l'interface. */
  seatsLeft: number;
}

/** Ack du handler 'list_public_rooms'. */
export interface ListPublicRoomsAck {
  ok: true;
  rooms: PublicRoomSummary[];
  /** Horodatage serveur du calcul (le client peut afficher « il y a X s »). */
  generatedAt: number;
}
