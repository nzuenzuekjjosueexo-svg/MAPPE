import { randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import type {
  AchievementId,
  AvatarFrameId,
  BattleBannerId,
  BattleStatId,
  BotDifficulty,
  CardBackId,
  EmoteBroadcast,
  EmoteId,
  FriendPresenceStatus,
  LobbyChatBroadcast,
  NameStyleId,
  PlayerTitleId,
  PublicRoomSummary,
  RoomState,
  RoomVisibility,
  SkinId,
  TableTheme,
  TrickFxId,
  TurnDurationSec,
} from '../types/game.js';
import {
  CARD_BACKS,
  DEFAULT_AVATAR_FRAME,
  DEFAULT_BATTLE_BANNER,
  DEFAULT_BATTLE_STAT,
  DEFAULT_BOT_DIFFICULTY,
  DEFAULT_CARD_BACK,
  DEFAULT_NAME_STYLE,
  DEFAULT_PLAYER_TITLE,
  DEFAULT_SKIN,
  DEFAULT_TRICK_FX,
  isAvatarFrameId,
  isBattleBannerId,
  isBattleStatId,
  isBotDifficulty,
  isCardBackId,
  isEmoteId,
  isLobbyChatPresetId,
  isNameStyleId,
  isPlayerTitleId,
  isSkinId,
  isTableTheme,
  isTrickFxId,
} from '../types/game.js';
import {
  AVATAR_FRAME_CATALOGUE,
  BATTLE_BANNER_CATALOGUE,
  BATTLE_STAT_CATALOGUE,
  buildCosmeticEntries,
  CARD_BACK_CATALOGUE,
  findCosmetic,
  findUncataloguedIds,
  formatBattleStatLabel,
  getWeeklyDeal,
  isCosmeticUnlocked,
  NAME_STYLE_CATALOGUE,
  PLAYER_TITLE_CATALOGUE,
  progressForXp,
  SKIN_CATALOGUE,
  TABLE_THEME_CATALOGUE,
  TRICK_FX_CATALOGUE,
  type CosmeticKind,
} from '../game/xp.js';
import {
  computePackShopInfo,
  createEmptyEconomyState,
  type PackKind,
} from '../game/economy.js';
import { computeDailyGiftStatus } from '../game/dailyRewards.js';
import { currentSeasonSummary } from '../game/quests.js';
import { SEASON_REWARD_TIERS } from '../game/seasons.js';
import { rankForTrophies, RANK_LADDER } from '../game/trophies.js';
import {
  addPlayerToRoom,
  addSpectatorToRoom,
  createEmptyRoom,
  findBestJoinablePublicRoom,
  generateUniqueRoomCode,
  listJoinablePublicRooms,
  MAX_PLAYERS,
  MIN_PLAYERS,
  normalizeRoomCode,
  removeSpectatorFromRoom,
  ROOM_FULL_MESSAGE,
} from '../game/room.js';
import {
  evaluateAutoStart,
  findRoomByUserId,
  findSpectatingRoomByUserId,
  getGraceEndsAt,
  getReconnectGraceMs,
  handlePlayerLeave,
  handleSocketDisconnect,
  kickLobbyPlayer,
  playerDeclareTriple7,
  playerDumpAll,
  playerPlayCard,
  reattachPlayer,
  replayGame,
  rooms,
  setRoomSeriesTarget,
  setRoomVariants,
  setStatsRecorder,
  setTournamentResultReporter,
  setTurnEventEmitter,
  startGame,
  toggleRematchReady,
} from '../game/turnManager.js';
import type { ProfileRestoreInput, StoredStats, StoredUser, TournamentFormat } from '../db/types.js';
import {
  cancelTournament,
  clearMatchEntryTimerForRoom,
  createTournament,
  getSnapshot,
  joinTournament,
  leaveTournament,
  listTournaments,
  removeUserFromOpenTournaments,
  reportMatchResult,
  restartMatch,
  setOnTournamentMatchStarted,
  setTournamentEmitter,
  startTournament,
} from '../tournament/tournamentManager.js';
import {
  authenticate,
  bindSocket,
  claimAccount,
  deleteAccount,
  formatBanMessage,
  getAccountStatus,
  getSocketIdByUser,
  getStats,
  getUserIdBySocket,
  isUserBanned,
  loginAccount,
  loginOrLinkWithFirebase,
  rebindSocket,
  restoreFirebaseProfile,
  setDisplayName,
  unbindSocket,
} from '../identity.js';
import { verifyFirebaseIdToken } from '../firebaseAuth.js';
import {
  addBotToRoom,
  clearBotTimersForRoom,
  createBotRoom,
  handleBotGameEvent,
  initBotManager,
  refreshRoomAdaptiveProfile,
  scheduleAllPendingBots,
  shouldSkipStatsForRoom,
  updateAdaptiveProfilesFromResult,
} from '../bot/botManager.js';
import { getStore } from '../db/index.js';
import {
  parseCard,
  serializeCard,
  serializeCards,
} from './serialize.js';
import type { SerializedCard } from './serialize.js';
import { serverError } from '../utils/errors.js';
import { validateCleanDisplayText } from '../utils/profanity.js';
import { sanitizeDisplayText } from '../utils/sanitize.js';
import { validateAvatarUrl } from '../utils/avatar.js';
import type { PlayerSearchMode } from '../utils/playerTag.js';
import {
  extractClientIpFromHeaders,
  IpBlocklist,
  SlidingRateLimiter,
} from '../security/guard.js';
import { parseSessionCookie } from '../security/sessionCookie.js';

interface JoinRoomPayload {
  roomCode: string;
  playerName: string;
}

interface CreateRoomPayload {
  playerName: string;
  visibility?: RoomVisibility;
  tableTheme?: string;
  seriesTarget?: 1 | 2;
}

interface SelectCosmeticPayload {
  kind?: string;
  id?: string | null;
}

interface PurchaseCosmeticPayload {
  kind?: string;
  id?: string;
  currency?: 'coins' | 'shards';
}

interface PurchaseMysteryPackPayload {
  kind?: string;
}

interface OpenMysteryPackPayload {
  packId?: string;
}

interface SendEmotePayload {
  roomCode?: string;
  emote?: string;
}

interface QuickMatchPayload {
  playerName?: string;
}

interface PlayVsBotsPayload {
  playerName?: string;
  botCount: 1 | 2 | 3;
  difficulty?: BotDifficulty;
  seriesTarget?: 1 | 2;
}

interface AddBotPayload {
  roomCode: string;
  difficulty?: BotDifficulty;
}

interface PlayCardPayload {
  roomCode: string;
  card: unknown;
  clientActionId?: string;
}

interface RoomActionPayload {
  roomCode: string;
  clientActionId?: string;
}

const ACTION_DEDUP_TTL_MS = 30_000;
const ACTION_DEDUP_MAX_ENTRIES = 2000;
const processedClientActions = new Map<string, { ack: unknown; expiresAt: number }>();

function buildActionDedupKey(
  userId: string,
  event: string,
  clientActionId: unknown,
): string | null {
  if (typeof clientActionId !== 'string') return null;
  const trimmed = clientActionId.trim();
  if (!trimmed || trimmed.length > 64) return null;
  return `${userId}:${event}:${trimmed}`;
}

function readCachedActionAck(key: string): unknown | undefined {
  const entry = processedClientActions.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    processedClientActions.delete(key);
    return undefined;
  }
  return entry.ack;
}

function writeCachedActionAck(key: string, ack: unknown): void {
  const now = Date.now();
  if (processedClientActions.size >= ACTION_DEDUP_MAX_ENTRIES) {
    for (const [k, v] of processedClientActions) {
      if (v.expiresAt <= now) processedClientActions.delete(k);
    }
    if (processedClientActions.size >= ACTION_DEDUP_MAX_ENTRIES) {
      const oldest = processedClientActions.keys().next().value;
      if (oldest) processedClientActions.delete(oldest);
    }
  }
  processedClientActions.set(key, { ack, expiresAt: now + ACTION_DEDUP_TTL_MS });
}

interface ClaimAccountPayload {
  username: string;
  password: string;
}

interface LoginAccountPayload {
  username: string;
  password: string;
}

interface AuthFirebasePayload {
  idToken: string;
}

interface RestoreFirebaseProfilePayload {
  idToken: string;
  profile?: ProfileRestoreInput;
  avatarUrl?: string | null;
}

interface SetDisplayNamePayload {
  displayName: string;
}

interface SetAvatarPayload {
  avatarUrl: string | null;
}

interface CreateTournamentPayload {
  name: string;
  format: TournamentFormat;
  maxPlayers: number;
  playersPerMatch?: number;
}

interface TournamentActionPayload {
  tournamentId: string;
}

interface JoinTournamentMatchPayload {
  tournamentId?: string;
  matchId?: string;
  roomCode: string;
}

interface RestartMatchPayload {
  tournamentId: string;
  matchId: string;
}

function isBotId(userId: string): boolean {
  return userId.startsWith('bot_');
}

// ── Cosmétiques (cache synchrone alimenté sur événements asynchrones) ─────────

const cardBackCache = new Map<string, CardBackId>();
const skinCache = new Map<string, SkinId>();
const avatarCache = new Map<string, string | null>();
const nameStyleCache = new Map<string, NameStyleId>();
const playerTitleCache = new Map<string, PlayerTitleId>();
const avatarFrameCache = new Map<string, AvatarFrameId>();
const battleBannerCache = new Map<string, BattleBannerId>();
const battleStatCache = new Map<string, BattleStatId>();
const battleStatLabelCache = new Map<string, string>();
const trickFxCache = new Map<string, TrickFxId>();
const achievementsCache = new Map<string, AchievementId[]>();
const playerTagCache = new Map<string, string>();

function botCardBack(botId: string): CardBackId {
  let hash = 0;
  for (let i = 0; i < botId.length; i++) {
    hash = (hash * 31 + botId.charCodeAt(i)) >>> 0;
  }
  return CARD_BACKS[hash % CARD_BACKS.length];
}

// [MODIF] Pré-alimentation du cache synchrone pour éviter toute requête asynchrone dans sanitizeRoomForClient.
function warmCosmeticCache(
  user: StoredUser | null | undefined,
  stats?: StoredStats | null,
): void {
  if (!user) return;
  const battleStat = user.battleStat ?? DEFAULT_BATTLE_STAT;
  cardBackCache.set(user.userId, user.cardBack ?? DEFAULT_CARD_BACK);
  skinCache.set(user.userId, user.skin ?? DEFAULT_SKIN);
  avatarCache.set(user.userId, user.avatarUrl ?? null);
  nameStyleCache.set(user.userId, user.nameStyle ?? DEFAULT_NAME_STYLE);
  playerTitleCache.set(user.userId, user.playerTitle ?? DEFAULT_PLAYER_TITLE);
  avatarFrameCache.set(user.userId, user.avatarFrame ?? DEFAULT_AVATAR_FRAME);
  battleBannerCache.set(user.userId, user.battleBanner ?? DEFAULT_BATTLE_BANNER);
  battleStatCache.set(user.userId, battleStat);
  trickFxCache.set(user.userId, user.trickFx ?? DEFAULT_TRICK_FX);
  achievementsCache.set(user.userId, user.achievements ?? []);
  if (user.playerTag) playerTagCache.set(user.userId, user.playerTag);
  if (stats) {
    battleStatLabelCache.set(user.userId, formatBattleStatLabel(battleStat, stats));
  }
}

async function ensureCosmeticCache(userId: string): Promise<void> {
  if (isBotId(userId)) return;
  if (
    cardBackCache.has(userId) &&
    skinCache.has(userId) &&
    avatarCache.has(userId) &&
    nameStyleCache.has(userId) &&
    playerTitleCache.has(userId) &&
    avatarFrameCache.has(userId) &&
    battleBannerCache.has(userId) &&
    battleStatCache.has(userId) &&
    battleStatLabelCache.has(userId) &&
    trickFxCache.has(userId) &&
    achievementsCache.has(userId) &&
    playerTagCache.has(userId)
  ) {
    return;
  }
  const [user, stats] = await Promise.all([getStore().getUserById(userId), getStats(userId)]);
  if (user) warmCosmeticCache(user, stats);
}

function cardBackFor(userId: string): CardBackId {
  if (isBotId(userId)) return botCardBack(userId);
  return cardBackCache.get(userId) ?? DEFAULT_CARD_BACK;
}

function skinFor(userId: string): SkinId {
  if (isBotId(userId)) return DEFAULT_SKIN;
  return skinCache.get(userId) ?? DEFAULT_SKIN;
}

function avatarFor(userId: string): string | null {
  if (isBotId(userId)) return null;
  return avatarCache.get(userId) ?? null;
}

function nameStyleFor(userId: string): NameStyleId {
  if (isBotId(userId)) return DEFAULT_NAME_STYLE;
  return nameStyleCache.get(userId) ?? DEFAULT_NAME_STYLE;
}

function playerTitleFor(userId: string): PlayerTitleId {
  if (isBotId(userId)) return DEFAULT_PLAYER_TITLE;
  return playerTitleCache.get(userId) ?? DEFAULT_PLAYER_TITLE;
}

function avatarFrameFor(userId: string): AvatarFrameId {
  if (isBotId(userId)) return DEFAULT_AVATAR_FRAME;
  return avatarFrameCache.get(userId) ?? DEFAULT_AVATAR_FRAME;
}

function battleBannerFor(userId: string): BattleBannerId {
  if (isBotId(userId)) return DEFAULT_BATTLE_BANNER;
  return battleBannerCache.get(userId) ?? DEFAULT_BATTLE_BANNER;
}

function battleStatFor(userId: string): BattleStatId {
  if (isBotId(userId)) return 'wins';
  return battleStatCache.get(userId) ?? DEFAULT_BATTLE_STAT;
}

function battleStatLabelFor(userId: string): string | null {
  if (isBotId(userId)) return 'IA · Table';
  return battleStatLabelCache.get(userId) ?? null;
}

function trickFxFor(userId: string): TrickFxId {
  if (isBotId(userId)) return DEFAULT_TRICK_FX;
  return trickFxCache.get(userId) ?? DEFAULT_TRICK_FX;
}

function playerTagFor(userId: string): string | null {
  if (isBotId(userId)) return null;
  return playerTagCache.get(userId) ?? null;
}

function invalidateCosmeticCache(userId: string): void {
  cardBackCache.delete(userId);
  skinCache.delete(userId);
  avatarCache.delete(userId);
  nameStyleCache.delete(userId);
  playerTitleCache.delete(userId);
  avatarFrameCache.delete(userId);
  battleBannerCache.delete(userId);
  battleStatCache.delete(userId);
  battleStatLabelCache.delete(userId);
  trickFxCache.delete(userId);
  achievementsCache.delete(userId);
  playerTagCache.delete(userId);
}

function withCosmeticUnlockStats(stats: StoredStats) {
  return {
    ...stats,
    activePlayDays: stats.dailyRewards?.activePlayDays ?? 0,
    playStreakDays: stats.dailyRewards?.playStreakDays ?? 0,
  };
}

// [MODIF] Construction asynchrone du catalogue cosmétique (SQLite / PostgreSQL).
async function buildCosmeticCatalogue(userId: string) {
  const nowMs = Date.now();
  const [stats, user] = await Promise.all([getStats(userId), getStore().getUserById(userId)]);
  const unlockStats = withCosmeticUnlockStats(stats);
  const level = stats.level;
  warmCosmeticCache(user, stats);
  const achievements: AchievementId[] = user?.achievements ?? [];
  const purchasedCosmetics: string[] = user?.purchasedCosmetics ?? [];
  const coins = Math.max(0, stats.coins ?? 0);
  const shards = Math.max(0, stats.shards ?? 0);
  const economy = stats.economy ?? createEmptyEconomyState(nowMs);
  const weeklyDeal = getWeeklyDeal(nowMs);
  const packShop = computePackShopInfo(economy, nowMs);
  const dailyGiftStatus = computeDailyGiftStatus(stats.dailyRewards, nowMs);
  const selectedCardBack: CardBackId = user?.cardBack ?? DEFAULT_CARD_BACK;
  const preferredTableTheme: TableTheme | null = user?.preferredTableTheme ?? null;
  const selectedSkin: SkinId = user?.skin ?? DEFAULT_SKIN;
  const selectedNameStyle: NameStyleId = user?.nameStyle ?? DEFAULT_NAME_STYLE;
  const selectedPlayerTitle: PlayerTitleId = user?.playerTitle ?? DEFAULT_PLAYER_TITLE;
  const selectedAvatarFrame: AvatarFrameId = user?.avatarFrame ?? DEFAULT_AVATAR_FRAME;
  const selectedBattleBanner: BattleBannerId = user?.battleBanner ?? DEFAULT_BATTLE_BANNER;
  const selectedBattleStat: BattleStatId = user?.battleStat ?? DEFAULT_BATTLE_STAT;
  const selectedTrickFx: TrickFxId = user?.trickFx ?? DEFAULT_TRICK_FX;

  return {
    level,
    coins,
    shards,
    economy,
    dailyGiftStatus,
    weeklyDeal,
    packShop,
    progression: progressForXp(stats.xp),
    achievements,
    purchasedCosmetics,
    selectedCardBack,
    preferredTableTheme,
    selectedSkin,
    selectedNameStyle,
    selectedPlayerTitle,
    selectedAvatarFrame,
    selectedBattleBanner,
    selectedBattleStat,
    selectedTrickFx,
    cardBacks: buildCosmeticEntries(
      CARD_BACK_CATALOGUE,
      level,
      selectedCardBack,
      achievements,
      unlockStats,
      purchasedCosmetics,
      nowMs,
    ),
    tableThemes: buildCosmeticEntries(
      TABLE_THEME_CATALOGUE,
      level,
      preferredTableTheme,
      achievements,
      unlockStats,
      purchasedCosmetics,
      nowMs,
    ),
    skins: buildCosmeticEntries(
      SKIN_CATALOGUE,
      level,
      selectedSkin,
      achievements,
      unlockStats,
      purchasedCosmetics,
      nowMs,
    ),
    nameStyles: buildCosmeticEntries(
      NAME_STYLE_CATALOGUE,
      level,
      selectedNameStyle,
      achievements,
      unlockStats,
      purchasedCosmetics,
      nowMs,
    ),
    playerTitles: buildCosmeticEntries(
      PLAYER_TITLE_CATALOGUE,
      level,
      selectedPlayerTitle,
      achievements,
      unlockStats,
      purchasedCosmetics,
      nowMs,
    ),
    avatarFrames: buildCosmeticEntries(
      AVATAR_FRAME_CATALOGUE,
      level,
      selectedAvatarFrame,
      achievements,
      unlockStats,
      purchasedCosmetics,
      nowMs,
    ),
    battleBanners: buildCosmeticEntries(
      BATTLE_BANNER_CATALOGUE,
      level,
      selectedBattleBanner,
      achievements,
      unlockStats,
      purchasedCosmetics,
      nowMs,
    ),
    battleStats: buildCosmeticEntries(
      BATTLE_STAT_CATALOGUE,
      level,
      selectedBattleStat,
      achievements,
      unlockStats,
      purchasedCosmetics,
      nowMs,
    ),
    trickFx: buildCosmeticEntries(
      TRICK_FX_CATALOGUE,
      level,
      selectedTrickFx,
      achievements,
      unlockStats,
      purchasedCosmetics,
      nowMs,
    ),
  };
}

// [MODIF] Résolution asynchrone du décor de table choisi par l'hôte.
async function resolveHostTableTheme(userId: string, requested?: unknown): Promise<TableTheme | null> {
  const [stats, user] = await Promise.all([getStats(userId), getStore().getUserById(userId)]);
  const unlockStats = withCosmeticUnlockStats(stats);
  const level = stats.level;
  const achievements = user?.achievements ?? [];
  const purchasedCosmetics = user?.purchasedCosmetics ?? [];
  warmCosmeticCache(user, stats);

  if (
    isTableTheme(requested) &&
    isCosmeticUnlocked('table_theme', requested, level, achievements, unlockStats, purchasedCosmetics)
  ) {
    return requested;
  }

  const preferred = user?.preferredTableTheme ?? null;
  if (
    preferred &&
    isCosmeticUnlocked('table_theme', preferred, level, achievements, unlockStats, purchasedCosmetics)
  ) {
    return preferred;
  }
  return null;
}

// ── Anti-spam des emotes ─────────────────────────────────────────────────────

const EMOTE_BUCKET_CAPACITY = 3;
const EMOTE_REFILL_MS = 2_000;

interface EmoteBucket {
  tokens: number;
  refilledAt: number;
}

const emoteBuckets = new Map<string, EmoteBucket>();

function consumeEmoteToken(userId: string): boolean {
  const now = Date.now();
  const bucket = emoteBuckets.get(userId) ?? {
    tokens: EMOTE_BUCKET_CAPACITY,
    refilledAt: now,
  };

  const refills = Math.floor((now - bucket.refilledAt) / EMOTE_REFILL_MS);
  if (refills > 0) {
    bucket.tokens = Math.min(EMOTE_BUCKET_CAPACITY, bucket.tokens + refills);
    bucket.refilledAt += refills * EMOTE_REFILL_MS;
  }

  if (bucket.tokens <= 0) {
    emoteBuckets.set(userId, bucket);
    return false;
  }

  if (bucket.tokens === EMOTE_BUCKET_CAPACITY) bucket.refilledAt = now;
  bucket.tokens -= 1;
  emoteBuckets.set(userId, bucket);
  return true;
}

function maybeBotEmote(io: Server, roomCode: string, event: string, payload: unknown): void {
  const room = rooms[roomCode];
  if (!room) return;

  const bots = room.playerOrder.filter(isBotId);
  if (bots.length === 0) return;

  const winnerId =
    payload && typeof payload === 'object' && 'trickWinnerId' in payload
      ? String((payload as { trickWinnerId: unknown }).trickWinnerId ?? '')
      : '';

  let chance = 0;
  let pool: EmoteId[] = [];

  if (event === 'turn_resolved') {
    if (isBotId(winnerId)) {
      chance = 0.18;
      pool = ['beau-pli', 'bien-joue'];
    } else {
      chance = 0.08;
      pool = ['oups', 'reflechis'];
    }
  } else if (event === 'triple_7_win') {
    chance = 0.7;
    pool = ['chanceux', 'bravo'];
  } else if (event === 'dump_all') {
    chance = 0.25;
    pool = ['oups', 'chanceux'];
  } else if (event === 'game_over') {
    chance = 0.45;
    pool = ['bravo', 'merci'];
  } else {
    return;
  }

  if (randomInt(0, 100) >= Math.round(chance * 100)) return;

  const sender =
    event === 'turn_resolved' && isBotId(winnerId)
      ? winnerId
      : bots[randomInt(0, bots.length)];
  const emote = pool[randomInt(0, pool.length)];

  const delay = 700 + randomInt(0, 1200);
  setTimeout(() => {
    if (!rooms[roomCode]) return;
    if (!consumeEmoteToken(sender)) return;
    const broadcast: EmoteBroadcast = { roomCode, userId: sender, emote, at: Date.now() };
    io.to(roomCode).emit('emote_received', broadcast);
  }, delay);
}

// [MODIF] Limiteurs par socket, par IP et par identifiant pour empêcher le brute-force et les reconnexions en boucle.
const socketRateLimiter = new SlidingRateLimiter(12_000);
const ipRateLimiter = new SlidingRateLimiter(12_000);

function checkSocketLimit(
  socketId: string,
  action: string,
  maxRequests: number,
  windowMs: number,
): boolean {
  return socketRateLimiter.check(`sock:${socketId}:${action}`, maxRequests, windowMs).allowed;
}

function checkIpLimit(
  ip: string,
  action: string,
  maxRequests: number,
  windowMs: number,
): boolean {
  return ipRateLimiter.check(`ip:${ip}:${action}`, maxRequests, windowMs).allowed;
}

// [MODIF] Construction asynchrone du profil joueur.
async function buildProfile(userId: string) {
  const [account, stats] = await Promise.all([getAccountStatus(userId), getStats(userId)]);
  return {
    account,
    stats,
    dailyGiftStatus: computeDailyGiftStatus(stats.dailyRewards),
    progression: progressForXp(stats.xp),
    rank: rankForTrophies(stats.trophies),
    rankLadder: RANK_LADDER,
    seasonSummary: currentSeasonSummary(),
    seasonTiers: SEASON_REWARD_TIERS,
  };
}

function enrichFriendPresence<
  T extends { userId: string; pendingCloud?: boolean },
>(entry: T): T & {
  online: boolean;
  roomCode: string | null;
  presenceStatus: FriendPresenceStatus;
} {
  const online = !entry.pendingCloud && Boolean(getSocketIdByUser(entry.userId));
  const activeRoom = online ? findRoomByUserId(entry.userId) : undefined;
  let presenceStatus: FriendPresenceStatus = 'offline';
  if (online) {
    if (activeRoom) {
      presenceStatus = activeRoom.gamePhase === 'lobby' ? 'in_lobby' : 'in_game';
    } else {
      presenceStatus = 'online';
    }
  }
  return {
    ...entry,
    online,
    roomCode: activeRoom?.code ?? null,
    presenceStatus,
  };
}

async function emitStatsToUser(io: Server, userId: string): Promise<void> {
  const socketId = getSocketIdByUser(userId);
  if (!socketId) return;
  const profile = await buildProfile(userId);
  io.to(socketId).emit('stats_updated', profile);
}

function sanitizeActionAck<T extends { ok: boolean; room?: RoomState }>(result: T): Omit<T, 'room'> {
  const { room: _room, ...safe } = result;
  return safe;
}

function logRoomRoster(roomCode: string, event: string): void {
  const room = rooms[roomCode];
  if (!room) {
    console.log(`[room ${roomCode}] ${event} — salle supprimée (vide).`);
    return;
  }
  const roster = room.playerOrder
    .map((id) => {
      const p = room.players[id];
      const tags = [
        id === room.hostId ? 'hôte' : null,
        p.connected ? null : 'hors-ligne',
        p.eliminated ? 'éliminé' : null,
      ]
        .filter(Boolean)
        .join(',');
      return `${p.name}${tags ? ` (${tags})` : ''}`;
    })
    .join(', ');
  console.log(
    `[room ${roomCode}] ${event} — ${room.playerOrder.length}/${MAX_PLAYERS} joueurs · phase=${room.gamePhase} · [${roster}]`,
  );
}

function visiblePlays(
  room: RoomState,
  viewerUserId?: string,
): Record<string, SerializedCard> {
  const turn = room.turn;
  if (!turn) return {};

  const fullyRevealed =
    turn.phase === 'resolving' || turn.phase === 'revealing' || turn.phase === 'ended';

  const out: Record<string, SerializedCard> = {};
  for (const [playerId, card] of Object.entries(turn.plays)) {
    if (fullyRevealed || playerId === turn.leaderId || playerId === viewerUserId) {
      out[playerId] = serializeCard(card);
    }
  }
  return out;
}

function sanitizeRoomForClient(roomCode: string, viewerUserId?: string) {
  const room = rooms[roomCode];
  if (!room) return null;

  const viewer = viewerUserId ? room.players[viewerUserId] : undefined;
  const isSpectator = Boolean(viewerUserId && !viewer && room.spectators[viewerUserId]);

  return {
    code: room.code,
    hostId: room.hostId,
    visibility: room.visibility,
    tableTheme: room.tableTheme,
    tournamentId: room.tournamentId ?? null,
    tournamentMatchId: room.tournamentMatchId ?? null,
    autoStart: room.autoStart
      ? { secondsLeft: Math.max(0, Math.ceil((room.autoStart.endsAt - Date.now()) / 1000)) }
      : null,
    gamePhase: room.gamePhase,
    leaderId: room.leaderId,
    winnerId: room.winnerId,
    winReason: room.winReason,
    specialMove: room.specialMove,
    totalTurns: room.totalTurns,
    banqueSize: room.banque.length,
    maxPlayers: MAX_PLAYERS,
    playerOrder: room.playerOrder,
    botDifficulty: room.botDifficulty,
    seriesTarget: room.seriesTarget,
    seriesRound: room.seriesRound ?? 1,
    seriesScores: room.seriesScores,
    turnDurationSec: room.turnDurationSec ?? 40,
    allowQuickWins: room.allowQuickWins !== false,
    postMatchInsights:
      room.gamePhase === 'finished' ? (room.postMatchInsights ?? null) : null,
    rematchReadyIds: room.rematchReadyIds,
    spectatorCount: Object.keys(room.spectators).length,
    isSpectator,
    myHand: isSpectator ? [] : serializeCards(viewer?.hand ?? []),
    players: Object.fromEntries(
      Object.entries(room.players).map(([userId, p]) => [
        userId,
        {
          id: p.userId,
          playerTag: playerTagFor(p.userId),
          name: p.name,
          handSize: p.hand.length,
          eliminated: p.eliminated,
          connected: p.connected,
          isBot: isBotId(p.userId),
          cardBack: cardBackFor(p.userId),
          skin: skinFor(p.userId),
          avatarUrl: avatarFor(p.userId),
          nameStyle: nameStyleFor(p.userId),
          playerTitle: playerTitleFor(p.userId),
          avatarFrame: avatarFrameFor(p.userId),
          battleBanner: battleBannerFor(p.userId),
          battleStat: battleStatFor(p.userId),
          battleStatLabel: battleStatLabelFor(p.userId),
          trickFx: trickFxFor(p.userId),
          graceEndsAt: p.connected ? null : getGraceEndsAt(roomCode, p.userId),
        },
      ]),
    ),
    turn: room.turn
      ? {
          phase: room.turn.phase,
          leaderId: room.turn.leaderId,
          demandedSuit: room.turn.demandedSuit,
          turnNumber: room.turn.turnNumber,
          timerEndsAt: room.turn.timerEndsAt,
          playedPlayerIds: Object.keys(room.turn.plays),
          plays: visiblePlays(room, viewerUserId),
          revealEndsAt: room.turn.revealEndsAt,
          trickWinnerId: room.turn.phase === 'revealing' ? room.turn.revealWinnerId : null,
        }
      : null,
  };
}

function buildGameStateSync(roomCode: string, userId: string) {
  const room = rooms[roomCode];
  if (!room) return { roomCode, room: null, tournament: null, serverTime: Date.now() };

  return {
    roomCode,
    room: sanitizeRoomForClient(roomCode, userId),
    tournament: room.tournamentId
      ? {
          tournamentId: room.tournamentId,
          matchId: room.tournamentMatchId ?? null,
          snapshot: getSnapshot(room.tournamentId),
        }
      : null,
    serverTime: Date.now(),
    graceMs: getReconnectGraceMs(),
  };
}

const PUBLIC_ROOMS_LIST_LIMIT = 30;

function summarizePublicRoom(room: RoomState): PublicRoomSummary {
  return {
    code: room.code,
    playerCount: room.playerOrder.length,
    maxPlayers: MAX_PLAYERS,
    gamePhase: room.gamePhase,
    players: room.playerOrder.map((id) => ({
      name: room.players[id]?.name ?? '—',
      isBot: id.startsWith('bot_'),
    })),
    hasBots: room.playerOrder.some((id) => id.startsWith('bot_')),
    tableTheme: room.tableTheme,
    countdownSecondsLeft: room.autoStart
      ? Math.max(0, Math.ceil((room.autoStart.endsAt - Date.now()) / 1000))
      : null,
    seatsLeft: Math.max(0, MAX_PLAYERS - room.playerOrder.length),
  };
}

function emitRoomState(io: Server, roomCode: string): void {
  const room = rooms[roomCode];
  if (!room) return;

  const sockets = io.sockets.adapter.rooms.get(roomCode);
  if (!sockets) return;

  for (const socketId of sockets) {
    const viewerUserId = getUserIdBySocket(socketId);
    const snapshot = sanitizeRoomForClient(roomCode, viewerUserId);
    if (snapshot) {
      io.to(socketId).emit('room_state', snapshot);
    }
  }
}

export interface SocketHandlerOptions {
  ipBlocklist?: IpBlocklist;
}

export function registerSocketHandlers(io: Server, options: SocketHandlerOptions = {}): void {
  const ipBlocklist = options.ipBlocklist ?? new IpBlocklist();
  initBotManager();

  const orphans = findUncataloguedIds();
  if (orphans.length > 0) {
    console.warn(`[cosmétiques] ids sans entrée de catalogue : ${orphans.join(', ')}`);
  }

  setTurnEventEmitter((roomCode, event, payload) => {
    io.to(roomCode).emit(event, payload);
    emitRoomState(io, roomCode);
    handleBotGameEvent(roomCode, event);
    maybeBotEmote(io, roomCode, event, payload);
  });

  setTournamentEmitter((userIds, event, payload) => {
    for (const userId of userIds) {
      const socketId = getSocketIdByUser(userId);
      if (socketId) io.to(socketId).emit(event, payload);
    }
  });

  setTournamentResultReporter((matchId, winnerUserId) => {
    void reportMatchResult(matchId, winnerUserId).catch((err) => {
      console.error('[tournoi] échec du rapport de match :', err);
    });
  });

  setOnTournamentMatchStarted((roomCode) => {
    emitRoomState(io, roomCode);
    logRoomRoster(roomCode, 'match de tournoi démarré (délai expiré)');
    scheduleAllPendingBots(roomCode);
  });

  // [MODIF] Persistance asynchrone des résultats de fin de partie + apprentissage IA adaptative.
  setStatsRecorder((result) => {
    void (async () => {
      const store = getStore();
      await updateAdaptiveProfilesFromResult(result, store);
      const room = rooms[result.roomCode];
      const isBotMatch = result.isBotMatch ?? Boolean(room && shouldSkipStatsForRoom(room));
      const isSeriesFinished = result.isSeriesFinished !== false;
      if (isBotMatch) {
        const nowMs = Date.now();
        await Promise.all(
          result.participants
            .filter((p) => !isBotId(p.userId))
            .map((p) => store.recordDailyActivePlay(p.userId, nowMs)),
        );
        if (isSeriesFinished && result.winnerUserId && !isBotId(result.winnerUserId)) {
          const botResult = await store.recordBotWin(result.winnerUserId, nowMs);
          if (botResult?.coinAward) {
            const socketId = getSocketIdByUser(result.winnerUserId);
            if (socketId) io.to(socketId).emit('coins_awarded', botResult.coinAward);
          }
        }
        await Promise.all(
          result.participants
            .filter((p) => !isBotId(p.userId))
            .map(async (p) => {
              invalidateCosmeticCache(p.userId);
              await ensureCosmeticCache(p.userId);
              await emitStatsToUser(io, p.userId);
            }),
        );
        return;
      }
      const rewards = await store.recordGameResult({
        ...result,
        roundOnly: !isSeriesFinished,
      });

      await Promise.all(
        result.participants
          .filter((p) => !isBotId(p.userId))
          .map(async (p) => {
            invalidateCosmeticCache(p.userId);
            await ensureCosmeticCache(p.userId);
            await emitStatsToUser(io, p.userId);
          }),
      );

      for (const award of rewards.xp) {
        if (isBotId(award.userId)) continue;
        const socketId = getSocketIdByUser(award.userId);
        if (socketId) io.to(socketId).emit('xp_awarded', award);
      }
      for (const award of rewards.trophies) {
        if (isBotId(award.userId)) continue;
        const socketId = getSocketIdByUser(award.userId);
        if (socketId) io.to(socketId).emit('trophies_awarded', award);
      }
      for (const coinAward of rewards.coins ?? []) {
        if (isBotId(coinAward.userId)) continue;
        const socketId = getSocketIdByUser(coinAward.userId);
        if (socketId) io.to(socketId).emit('coins_awarded', coinAward);
      }
      for (const packAward of rewards.mysteryPacks ?? []) {
        if (isBotId(packAward.userId)) continue;
        if (packAward.newlyEarned.length === 0) continue;
        const socketId = getSocketIdByUser(packAward.userId);
        if (socketId) io.to(socketId).emit('mystery_packs_earned', packAward);
      }
      for (const qAward of rewards.dailyQuests ?? []) {
        if (isBotId(qAward.userId)) continue;
        if (!qAward.firstWinTriggered && qAward.completedQuests.length === 0) continue;
        const socketId = getSocketIdByUser(qAward.userId);
        if (socketId) io.to(socketId).emit('daily_quests_updated', qAward);
      }
    })().catch((err) => {
      console.error("[stats] échec d'enregistrement de la partie :", err);
    });
  });

  // [MODIF] Authentification et contrôle IP exécutés dans le middleware avant `connection`
  // pour éviter de manquer les tout premiers messages du client.
  io.use(async (socket, next) => {
    try {
      const ip = extractClientIpFromHeaders(socket.handshake.headers, socket.handshake.address);
      if (ipBlocklist.isBlocked(ip)) {
        next(new Error('ip_blocked'));
        return;
      }
      if (!checkIpLimit(ip, 'ws_connect', 40, 60_000)) {
        next(new Error('rate_limited'));
        return;
      }
      const handshakeToken =
        typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token
          : undefined;
      const cookieToken = parseSessionCookie(socket.handshake.headers.cookie);
      const { user, stored, isNew } = await authenticate(handshakeToken, cookieToken);
      if (isUserBanned(stored)) {
        next(new Error('account_banned'));
        return;
      }
      warmCosmeticCache(stored);
      socket.data.userId = user.userId;
      socket.data.authUser = user;
      socket.data.isNew = isNew;
      socket.data.ip = ip;
      next();
    } catch (err) {
      console.error('[socket] échec middleware authentification :', err);
      next(new Error('auth_failed'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const initialUserId = String(socket.data.userId);
    const authUser = socket.data.authUser as { deviceToken: string; displayName: string };
    const isNew = Boolean(socket.data.isNew);
    const clientIp = String(socket.data.ip || 'unknown');

    bindSocket(socket.id, initialUserId);
    const uid = (): string => (socket.data.userId as string) || initialUserId;

    const ensureJoinedAndReattached = (roomCode: string, userId: string): boolean => {
      const room = rooms[roomCode];
      const player = room?.players[userId];
      if (!room || !player || player.left) return false;
      const needsHeal =
        !player.connected ||
        player.socketId !== socket.id ||
        getGraceEndsAt(roomCode, userId) !== null;
      socket.join(roomCode);
      if (needsHeal) {
        reattachPlayer(roomCode, userId, socket.id);
        emitRoomState(io, roomCode);
        return true;
      }
      return false;
    };

    // Dès la connexion synchrone, annuler un éventuel délai de grâce sans attendre buildProfile().
    const preExistingRoom = findRoomByUserId(initialUserId);
    if (preExistingRoom) {
      ensureJoinedAndReattached(preExistingRoom.code, initialUserId);
    }

    console.log(
      `[socket] connecté : ${socket.id} → user ${initialUserId.slice(0, 8)}` +
        `${isNew ? ' (nouveau)' : ''} (total: ${io.engine.clientsCount})`,
    );

    // Enregistrement synchrone de tous les écouteurs AVANT toute opération asynchrone.
    socket.on('rejoin_game', (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'rejoin_game', 20, 60_000)) {
        ack?.({ ok: false, error: 'Trop de tentatives. Patientez.' });
        return;
      }
      const currentUserId = uid();
      const room = findRoomByUserId(currentUserId);
      if (!room) {
        ack?.({ ok: true, active: false });
        return;
      }

      reattachPlayer(room.code, currentUserId, socket.id);
      socket.join(room.code);
      const sync = buildGameStateSync(room.code, currentUserId);
      ack?.({ ok: true, active: true, ...sync });
      logRoomRoster(room.code, `reprise manuelle de ${room.players[currentUserId]?.name ?? currentUserId}`);
      emitRoomState(io, room.code);
    });

    socket.on('get_profile', async (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'get_profile', 30, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      try {
        ack?.({ ok: true, ...(await buildProfile(uid())) });
      } catch (err) {
        console.error('[profil] échec de lecture :', err);
        ack?.({ ok: false, error: 'Profil indisponible.' });
      }
    });

    socket.on('get_cosmetics', async (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'get_cosmetics', 30, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      try {
        ack?.({ ok: true, ...(await buildCosmeticCatalogue(uid())) });
      } catch (err) {
        console.error('[cosmétiques] échec de lecture :', err);
        ack?.({ ok: false, error: 'Catalogue indisponible.' });
      }
    });

    socket.on('select_cosmetic', async (payload: SelectCosmeticPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'select_cosmetic', 30, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      const currentUserId = uid();
      const kind = payload?.kind as CosmeticKind | undefined;
      if (
        kind !== 'card_back' &&
        kind !== 'table_theme' &&
        kind !== 'skin' &&
        kind !== 'name_style' &&
        kind !== 'player_title' &&
        kind !== 'avatar_frame' &&
        kind !== 'battle_banner' &&
        kind !== 'battle_stat' &&
        kind !== 'trick_fx'
      ) {
        ack?.({ ok: false, error: 'Type de cosmétique inconnu.' });
        return;
      }

      try {
        const store = getStore();
        const [stats, user] = await Promise.all([getStats(currentUserId), store.getUserById(currentUserId)]);
        const level = stats.level;
        const achievements = user?.achievements ?? [];
        const purchasedCosmetics = user?.purchasedCosmetics ?? [];
        const id = payload?.id ?? null;

        if (id === null) {
          if (kind === 'table_theme') {
            await store.setPreferredTableTheme(currentUserId, null);
          } else if (kind === 'name_style') {
            await store.setNameStyle(currentUserId, DEFAULT_NAME_STYLE);
          } else if (kind === 'player_title') {
            await store.setPlayerTitle(currentUserId, DEFAULT_PLAYER_TITLE);
          } else if (kind === 'avatar_frame') {
            await store.setAvatarFrame(currentUserId, DEFAULT_AVATAR_FRAME);
          } else if (kind === 'battle_banner') {
            await store.setBattleBanner(currentUserId, DEFAULT_BATTLE_BANNER);
          } else if (kind === 'battle_stat') {
            await store.setBattleStat(currentUserId, DEFAULT_BATTLE_STAT);
          } else if (kind === 'trick_fx') {
            await store.setTrickFx(currentUserId, DEFAULT_TRICK_FX);
          } else {
            ack?.({ ok: false, error: 'Ce cosmétique ne peut pas être retiré.' });
            return;
          }
          invalidateCosmeticCache(currentUserId);
          ack?.({ ok: true, ...(await buildCosmeticCatalogue(currentUserId)) });
          await emitStatsToUser(io, currentUserId);
          const room = findRoomByUserId(currentUserId);
          if (room) emitRoomState(io, room.code);
          return;
        }

        if (typeof id !== 'string' || !findCosmetic(kind, id)) {
          ack?.({ ok: false, error: 'Cosmétique introuvable.' });
          return;
        }
        if (
          !isCosmeticUnlocked(
            kind,
            id,
            level,
            achievements,
            withCosmeticUnlockStats(stats),
            purchasedCosmetics,
          )
        ) {
          ack?.({ ok: false, error: 'Cosmétique pas encore débloqué.' });
          return;
        }

        if (kind === 'card_back' && isCardBackId(id)) {
          await store.setCardBack(currentUserId, id);
        } else if (kind === 'table_theme' && isTableTheme(id)) {
          await store.setPreferredTableTheme(currentUserId, id);
        } else if (kind === 'skin' && isSkinId(id)) {
          await store.setSkin(currentUserId, id);
        } else if (kind === 'name_style' && isNameStyleId(id)) {
          await store.setNameStyle(currentUserId, id);
        } else if (kind === 'player_title' && isPlayerTitleId(id)) {
          await store.setPlayerTitle(currentUserId, id);
        } else if (kind === 'avatar_frame' && isAvatarFrameId(id)) {
          await store.setAvatarFrame(currentUserId, id);
        } else if (kind === 'battle_banner' && isBattleBannerId(id)) {
          await store.setBattleBanner(currentUserId, id);
        } else if (kind === 'battle_stat' && isBattleStatId(id)) {
          await store.setBattleStat(currentUserId, id);
        } else if (kind === 'trick_fx' && isTrickFxId(id)) {
          await store.setTrickFx(currentUserId, id);
        } else {
          ack?.({ ok: false, error: 'Cosmétique invalide.' });
          return;
        }

        invalidateCosmeticCache(currentUserId);
        ack?.({ ok: true, ...(await buildCosmeticCatalogue(currentUserId)) });
        await emitStatsToUser(io, currentUserId);

        const room = findRoomByUserId(currentUserId);
        if (room) emitRoomState(io, room.code);
      } catch (err) {
        console.error('[cosmétiques] échec select_cosmetic :', err);
        ack?.({ ok: false, error: 'Erreur interne.' });
      }
    });

    socket.on('purchase_cosmetic', async (payload: PurchaseCosmeticPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'purchase_cosmetic', 20, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de requêtes. Patientez.'));
        return;
      }
      const currentUserId = uid();
      const kind = payload?.kind as CosmeticKind | undefined;
      const id = typeof payload?.id === 'string' ? payload.id.trim() : '';
      const currency: 'coins' | 'shards' = payload?.currency === 'shards' ? 'shards' : 'coins';
      if (
        (kind !== 'card_back' &&
          kind !== 'table_theme' &&
          kind !== 'skin' &&
          kind !== 'name_style' &&
          kind !== 'player_title' &&
          kind !== 'avatar_frame' &&
          kind !== 'battle_banner' &&
          kind !== 'battle_stat' &&
          kind !== 'trick_fx') ||
        !id
      ) {
        ack?.(serverError('INVALID_ACTION', 'Cosmétique invalide.'));
        return;
      }

      try {
        const result = await getStore().purchaseCosmetic(currentUserId, kind, id, currency);
        if (!result.ok) {
          const code = currency === 'shards' ? 'INSUFFICIENT_SHARDS' : 'INSUFFICIENT_COINS';
          ack?.(
            serverError(code, result.error ?? 'Achat impossible.', {
              coins: result.coins,
              shards: result.shards,
              purchasedCosmetics: result.purchasedCosmetics,
            }),
          );
          return;
        }
        invalidateCosmeticCache(currentUserId);
        const catalogue = await buildCosmeticCatalogue(currentUserId);
        ack?.({ ok: true, newlyPurchased: result.newlyPurchased, ...catalogue });
        await emitStatsToUser(io, currentUserId);
      } catch (err) {
        console.error('[boutique] échec purchase_cosmetic :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Erreur interne lors de l’achat.'));
      }
    });

    socket.on('purchase_mystery_pack', async (payload: PurchaseMysteryPackPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'purchase_mystery_pack', 20, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de requêtes. Patientez.'));
        return;
      }
      const currentUserId = uid();
      const rawKind = payload?.kind;
      if (rawKind !== 'standard' && rawKind !== 'epic_plus') {
        ack?.(serverError('INVALID_ACTION', 'Type de paquet invalide.'));
        return;
      }
      const packKind: PackKind = rawKind;

      try {
        const result = await getStore().purchaseMysteryPack(currentUserId, packKind);
        if (!result.ok) {
          ack?.(
            serverError('INSUFFICIENT_COINS', result.error ?? 'Achat du paquet impossible.', {
              coins: result.coins,
              shards: result.shards,
              economy: result.economy,
            }),
          );
          return;
        }
        const catalogue = await buildCosmeticCatalogue(currentUserId);
        ack?.({ ok: true, pack: result.pack ?? null, ...catalogue });
        await emitStatsToUser(io, currentUserId);
      } catch (err) {
        console.error('[boutique] échec purchase_mystery_pack :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Erreur interne lors de l’achat du paquet.'));
      }
    });

    socket.on('open_mystery_pack', async (payload: OpenMysteryPackPayload | undefined, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'open_mystery_pack', 25, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de requêtes. Patientez.'));
        return;
      }
      const currentUserId = uid();
      const packId = typeof payload?.packId === 'string' && payload.packId.trim()
        ? payload.packId.trim()
        : undefined;

      try {
        const result = await getStore().openMysteryPack(currentUserId, packId);
        if (!result.ok || !result.outcome) {
          ack?.(
            serverError('NO_PACK_AVAILABLE', result.error ?? 'Aucun paquet à ouvrir.', {
              coins: result.coins,
              shards: result.shards,
              economy: result.economy,
            }),
          );
          return;
        }
        invalidateCosmeticCache(currentUserId);
        const catalogue = await buildCosmeticCatalogue(currentUserId);
        ack?.({
          ok: true,
          outcome: result.outcome,
          ...catalogue,
        });
        await emitStatsToUser(io, currentUserId);
      } catch (err) {
        console.error('[paquets] échec open_mystery_pack :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Erreur interne lors de l’ouverture du paquet.'));
      }
    });

    socket.on('claim_season_reward', async (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'claim_season_reward', 15, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de requêtes. Patientez.'));
        return;
      }
      const currentUserId = uid();
      try {
        const res = await getStore().claimSeasonReward(currentUserId);
        if (!res.ok) {
          ack?.(serverError('INVALID_ACTION', res.error));
          return;
        }
        ack?.({
          ok: true,
          claimedReward: res.claimedReward,
          coins: res.coins,
          shards: res.shards,
          economy: res.economy,
          seasonState: res.seasonState,
          awardedPacks: res.awardedPacks,
        });
        await emitStatsToUser(io, currentUserId);
        if (res.awardedPacks.length > 0) {
          socket.emit('mystery_packs_earned', {
            userId: currentUserId,
            newlyEarned: res.awardedPacks,
            totalPending: res.economy.pendingPacks.length,
            economy: res.economy,
          });
        }
      } catch (err) {
        console.error('[saison] échec claim_season_reward :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Impossible de récupérer la récompense de saison.'));
      }
    });

    socket.on('claim_daily_gift', async (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'claim_daily_gift', 12, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de requêtes. Patientez.'));
        return;
      }
      const currentUserId = uid();
      try {
        const res = await getStore().claimDailyGift(currentUserId, Date.now());
        if (!res.ok) {
          ack?.(serverError('INVALID_ACTION', res.error ?? 'Cadeau du jour déjà réclamé.'));
          return;
        }
        const profile = await buildProfile(currentUserId);
        ack?.({
          ok: true,
          reward: res.reward,
          dailyRewards: res.dailyRewards,
          dailyGiftStatus: computeDailyGiftStatus(res.dailyRewards),
          coins: res.coins,
          shards: res.shards,
          economy: res.economy,
          profile,
        });
        await emitStatsToUser(io, currentUserId);
        if (res.reward?.awardedPack && res.economy) {
          socket.emit('mystery_packs_earned', {
            userId: currentUserId,
            newlyEarned: [res.reward.awardedPack],
            totalPending: res.economy.pendingPacks.length,
            economy: res.economy,
          });
        }
      } catch (err) {
        console.error('[cadeau_quotidien] échec claim_daily_gift :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Impossible d’ouvrir le cadeau du jour.'));
      }
    });

    socket.on('list_leaderboard', async (payload: { limit?: number } | undefined, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'list_leaderboard', 20, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de requêtes. Patientez.'));
        return;
      }
      const rawLimit = typeof payload?.limit === 'number' && Number.isFinite(payload.limit) ? payload.limit : 10;
      const limit = Math.max(1, Math.min(50, Math.floor(rawLimit)));
      try {
        const [leaderboard, myStats] = await Promise.all([
          getStore().getLeaderboard(limit),
          getStats(uid()),
        ]);
        ack?.({
          ok: true,
          leaderboard,
          season: currentSeasonSummary(),
          seasonTiers: SEASON_REWARD_TIERS,
          seasonState: myStats.seasonState ?? null,
          trophies: myStats.trophies,
        });
      } catch (err) {
        console.error('[classement] échec de lecture :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Classement indisponible.'));
      }
    });

    socket.on('set_display_name', async (payload: SetDisplayNamePayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'set_display_name', 12, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de modifications. Patientez une minute.'));
        return;
      }
      const currentUserId = uid();
      const check = validateCleanDisplayText(payload?.displayName, { maxLen: 20 });
      if (!check.ok) {
        ack?.(serverError(check.code, check.error));
        return;
      }
      try {
        const saved = await setDisplayName(currentUserId, check.value);
        if (!saved.ok) {
          ack?.(serverError(saved.code ?? 'INVALID_ACTION', saved.error ?? 'Pseudo invalide.'));
          return;
        }
        ack?.({ ok: true, ...(await buildProfile(currentUserId)) });
      } catch (err) {
        console.error('[profil] échec set_display_name :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Erreur interne.'));
      }
    });

    socket.on('set_avatar', async (payload: SetAvatarPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'set_avatar', 15, 60_000)) {
        ack?.({ ok: false, error: 'Trop de modifications de photo. Patientez une minute.' });
        return;
      }
      const currentUserId = uid();
      const validated = validateAvatarUrl(payload?.avatarUrl ?? null);
      if (!validated.ok) {
        ack?.({ ok: false, error: validated.error });
        return;
      }

      try {
        await getStore().setAvatarUrl(currentUserId, validated.value);
        avatarCache.set(currentUserId, validated.value);
        const profile = await buildProfile(currentUserId);
        ack?.({ ok: true, ...profile });
        const room = findRoomByUserId(currentUserId);
        if (room) emitRoomState(io, room.code);
      } catch (err) {
        console.error('[profil] échec set_avatar :', err);
        ack?.({ ok: false, error: 'Impossible d’enregistrer la photo.' });
      }
    });

    // [MODIF] Rate limit par IP + socket pour empêcher les créations automatisées par reconnexion.
    socket.on('claim_account', async (payload: ClaimAccountPayload, ack?: (res: unknown) => void) => {
      if (
        !checkSocketLimit(socket.id, 'claim_account', 6, 60_000) ||
        !checkIpLimit(clientIp, 'claim_account', 10, 60_000)
      ) {
        ack?.({ ok: false, error: 'Trop de tentatives. Patientez une minute.' });
        return;
      }
      const currentUserId = uid();
      const username = typeof payload?.username === 'string' ? payload.username : '';
      const password = typeof payload?.password === 'string' ? payload.password : '';
      try {
        const result = await claimAccount(currentUserId, username, password);
        if (!result.ok) {
          ack?.(serverError(result.code ?? 'INVALID_ACTION', result.error ?? 'Inscription impossible.'));
          return;
        }
        console.log(`[compte] ${currentUserId.slice(0, 8)} a réclamé le pseudo @${result.account?.username}`);
        ack?.({ ok: true, ...(await buildProfile(currentUserId)) });
      } catch (err) {
        console.error('[compte] échec claim_account :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Erreur interne.'));
      }
    });

    // [MODIF] Rate limit strict par IP + identifiant ciblé + socket.
    socket.on('login_account', async (payload: LoginAccountPayload, ack?: (res: unknown) => void) => {
      const username = typeof payload?.username === 'string' ? payload.username : '';
      const cleanUser = username.trim().toLowerCase();
      if (
        !checkSocketLimit(socket.id, 'login_account', 10, 60_000) ||
        !checkIpLimit(clientIp, 'login_account', 15, 60_000) ||
        (cleanUser && !ipRateLimiter.check(`user-login:${cleanUser}`, 10, 5 * 60_000).allowed)
      ) {
        ack?.(serverError('RATE_LIMITED', 'Trop de tentatives. Patientez quelques minutes.'));
        return;
      }
      const prevUserId = uid();
      const password = typeof payload?.password === 'string' ? payload.password : '';

      try {
        const result = await loginAccount(username, password);
        if (!result.ok || !result.userId) {
          ack?.(serverError(result.code ?? 'AUTH_FAILED', result.error ?? 'Identifiants incorrects.'));
          return;
        }

        const nextUserId = result.userId;

        if (prevUserId !== nextUserId) {
          const prevRoom = findRoomByUserId(prevUserId);
          if (prevRoom) {
            const { updated, roomDeleted } = handlePlayerLeave(prevRoom.code, prevUserId);
            socket.leave(prevRoom.code);
            if (roomDeleted) {
              clearBotTimersForRoom(prevRoom.code);
            } else if (updated) {
              emitRoomState(io, prevRoom.code);
            }
          }
        }

        socket.data.userId = nextUserId;
        rebindSocket(socket.id, nextUserId);
        invalidateCosmeticCache(prevUserId);
        invalidateCosmeticCache(nextUserId);
        warmCosmeticCache(result.stored);
        console.log(`[compte] connexion : socket ${socket.id} → user ${nextUserId.slice(0, 8)} (@${cleanUser})`);

        const profile = await buildProfile(nextUserId);
        ack?.({
          ok: true,
          userId: nextUserId,
          deviceToken: result.deviceToken,
          displayName: result.displayName,
          ...profile,
        });

        const activeRoom = findRoomByUserId(nextUserId);
        if (activeRoom) {
          const reattached = reattachPlayer(activeRoom.code, nextUserId, socket.id);
          if (reattached) {
            socket.join(activeRoom.code);
            socket.emit('game_state_sync', buildGameStateSync(activeRoom.code, nextUserId));
            emitRoomState(io, activeRoom.code);
          }
        }
      } catch (err) {
        console.error('[compte] échec login_account :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Erreur interne.'));
      }
    });

    socket.on('auth_firebase', async (payload: AuthFirebasePayload, ack?: (res: unknown) => void) => {
      if (
        !checkSocketLimit(socket.id, 'auth_firebase', 10, 60_000) ||
        !checkIpLimit(clientIp, 'auth_firebase', 20, 60_000)
      ) {
        ack?.(serverError('RATE_LIMITED', 'Trop de tentatives. Patientez une minute.'));
        return;
      }
      const prevUserId = uid();
      const idToken = typeof payload?.idToken === 'string' ? payload.idToken : '';

      try {
        const decoded = await verifyFirebaseIdToken(idToken);
        if (!decoded) {
          ack?.(serverError('AUTH_FAILED', 'Jeton de connexion invalide ou expiré. Réessayez.'));
          return;
        }

        const result = await loginOrLinkWithFirebase(prevUserId, decoded);
        if (!result.ok || !result.userId) {
          ack?.(serverError(result.code ?? 'AUTH_FAILED', result.error ?? 'Connexion impossible.'));
          return;
        }

        const nextUserId = result.userId;
        if (prevUserId !== nextUserId) {
          const prevRoom = findRoomByUserId(prevUserId);
          if (prevRoom) {
            const { updated, roomDeleted } = handlePlayerLeave(prevRoom.code, prevUserId);
            socket.leave(prevRoom.code);
            if (roomDeleted) {
              clearBotTimersForRoom(prevRoom.code);
            } else if (updated) {
              emitRoomState(io, prevRoom.code);
            }
          }
          socket.data.userId = nextUserId;
          rebindSocket(socket.id, nextUserId);
        }

        invalidateCosmeticCache(prevUserId);
        invalidateCosmeticCache(nextUserId);
        warmCosmeticCache(result.stored);
        console.log(
          `[compte] firebase auth : socket ${socket.id} → user ${nextUserId.slice(0, 8)} (${decoded.email ?? decoded.uid.slice(0, 8)})`,
        );

        const profile = await buildProfile(nextUserId);
        ack?.({
          ok: true,
          userId: nextUserId,
          deviceToken: result.deviceToken,
          displayName: result.displayName,
          ...profile,
        });

        const activeRoom = findRoomByUserId(nextUserId);
        if (activeRoom) {
          const reattached = reattachPlayer(activeRoom.code, nextUserId, socket.id);
          if (reattached) {
            socket.join(activeRoom.code);
            socket.emit('game_state_sync', buildGameStateSync(activeRoom.code, nextUserId));
            emitRoomState(io, activeRoom.code);
          }
        }
      } catch (err) {
        console.error('[compte] échec auth_firebase :', err);
        ack?.({ ok: false, error: 'Impossible de finaliser la connexion pour le moment.' });
      }
    });

    socket.on(
      'restore_firebase_profile',
      async (payload: RestoreFirebaseProfilePayload, ack?: (res: unknown) => void) => {
        if (
          !checkSocketLimit(socket.id, 'restore_firebase_profile', 12, 60_000) ||
          !checkIpLimit(clientIp, 'restore_firebase_profile', 24, 60_000)
        ) {
          ack?.({ ok: false, error: 'Trop de synchronisations. Patientez un instant.' });
          return;
        }
        const currentUserId = uid();
        const idToken = typeof payload?.idToken === 'string' ? payload.idToken : '';
        try {
          const decoded = await verifyFirebaseIdToken(idToken);
          if (!decoded) {
            ack?.({ ok: false, error: 'Jeton de synchronisation invalide ou expiré.' });
            return;
          }

          const rawProfile = payload?.profile && typeof payload.profile === 'object'
            ? payload.profile
            : {};
          const mergedInput: ProfileRestoreInput = {
            ...rawProfile,
            avatarUrl:
              payload?.avatarUrl !== undefined ? payload.avatarUrl : rawProfile.avatarUrl,
          };

          const restored = await restoreFirebaseProfile(currentUserId, decoded, mergedInput);
          if (!restored) {
            ack?.({ ok: false, error: 'Compte introuvable pour la restauration.' });
            return;
          }

          invalidateCosmeticCache(currentUserId);
          warmCosmeticCache(restored.user, restored.stats);

          const activeRoom = findRoomByUserId(currentUserId);
          if (activeRoom) {
            const seat = activeRoom.players[currentUserId];
            if (seat && restored.user.displayName) {
              seat.name = restored.user.displayName;
            }
            emitRoomState(io, activeRoom.code);
          }

          const [profile, cosmetics, rawFriends] = await Promise.all([
            buildProfile(currentUserId),
            buildCosmeticCatalogue(currentUserId),
            getStore().listFriends(currentUserId),
          ]);
          const enrichedFriends = rawFriends.friends.map(enrichFriendPresence);
          for (const friend of enrichedFriends) {
            if (!friend.pendingCloud && friend.online) {
              const targetSock = getSocketIdByUser(friend.userId);
              if (targetSock) io.to(targetSock).emit('friends_updated');
            }
          }
          ack?.({
            ok: true,
            userId: currentUserId,
            displayName: restored.user.displayName,
            ...profile,
            cosmetics,
            friends: {
              friends: enrichedFriends,
              incoming: rawFriends.incoming,
              outgoing: rawFriends.outgoing,
            },
          });
        } catch (err) {
          console.error('[compte] échec restore_firebase_profile :', err);
          ack?.({ ok: false, error: 'Impossible de restaurer le profil cloud.' });
        }
      },
    );

    socket.on('logout_account', async (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'logout_account', 6, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      const currentUserId = uid();
      try {
        const activeRoom = findRoomByUserId(currentUserId);
        if (activeRoom) {
          const { updated, roomDeleted } = handlePlayerLeave(activeRoom.code, currentUserId);
          socket.leave(activeRoom.code);
          if (roomDeleted) {
            clearBotTimersForRoom(activeRoom.code);
          } else if (updated) {
            emitRoomState(io, activeRoom.code);
          }
        }

        invalidateCosmeticCache(currentUserId);
        const fresh = await authenticate(undefined);
        warmCosmeticCache(fresh.stored);
        socket.data.userId = fresh.user.userId;
        rebindSocket(socket.id, fresh.user.userId);
        const freshProfile = await buildProfile(fresh.user.userId);

        console.log(
          `[compte] déconnexion : ${currentUserId.slice(0, 8)} → session invitée ${fresh.user.userId.slice(0, 8)}`,
        );

        ack?.({
          ok: true,
          userId: fresh.user.userId,
          deviceToken: fresh.user.deviceToken,
          displayName: fresh.user.displayName,
          ...freshProfile,
        });
      } catch (err) {
        console.error('[compte] échec logout_account :', err);
        ack?.({ ok: false, error: 'Déconnexion impossible pour le moment.' });
      }
    });

    // [MODIF] Suppression complète du compte authentifié et de ses données (RGPD).
    socket.on('delete_account', async (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'delete_account', 3, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      const currentUserId = uid();
      try {
        const activeRoom = findRoomByUserId(currentUserId);
        if (activeRoom) {
          const { updated, roomDeleted } = handlePlayerLeave(activeRoom.code, currentUserId);
          socket.leave(activeRoom.code);
          if (roomDeleted) {
            clearBotTimersForRoom(activeRoom.code);
          } else if (updated) {
            emitRoomState(io, activeRoom.code);
          }
        }

        await removeUserFromOpenTournaments(currentUserId);
        invalidateCosmeticCache(currentUserId);
        await deleteAccount(currentUserId);

        // Réinitialise vers une nouvelle session invitée vierge pour permettre à l'interface de repartir proprement.
        const fresh = await authenticate(undefined);
        warmCosmeticCache(fresh.stored);
        socket.data.userId = fresh.user.userId;
        rebindSocket(socket.id, fresh.user.userId);
        const freshProfile = await buildProfile(fresh.user.userId);

        console.log(`[compte] supprimé : ${currentUserId.slice(0, 8)} → nouvelle session ${fresh.user.userId.slice(0, 8)}`);

        ack?.({
          ok: true,
          userId: fresh.user.userId,
          deviceToken: fresh.user.deviceToken,
          displayName: fresh.user.displayName,
          ...freshProfile,
        });
      } catch (err) {
        console.error('[compte] échec delete_account :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Impossible de supprimer le compte pour le moment.'));
      }
    });

    socket.on('export_my_data', async (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'export_my_data', 5, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de demandes d’export. Patientez une minute.'));
        return;
      }
      const currentUserId = uid();
      try {
        const exportData = await getStore().exportUserData(currentUserId);
        if (!exportData) {
          ack?.(serverError('EXPORT_FAILED', 'Compte introuvable pour l’export.'));
          return;
        }
        ack?.({ ok: true, exportData });
      } catch (err) {
        console.error('[compte] échec export_my_data :', err);
        ack?.(serverError('EXPORT_FAILED', 'Impossible d’exporter vos données pour le moment.'));
      }
    });

    socket.on('create_room', async (payload: CreateRoomPayload, ack?: (res: unknown) => void) => {
      if (
        !checkSocketLimit(socket.id, 'create_room', 10, 60_000) ||
        !checkIpLimit(clientIp, 'create_room', 25, 60_000)
      ) {
        ack?.(serverError('RATE_LIMITED', 'Trop de créations de salles. Patientez un instant.'));
        return;
      }
      const currentUserId = uid();
      const nameCheck = validateCleanDisplayText(payload?.playerName, { maxLen: 20 });
      if (!nameCheck.ok) {
        ack?.(serverError(nameCheck.code, nameCheck.error));
        return;
      }
      const playerName = nameCheck.value;

      try {
        const storedUser = await getStore().getUserById(currentUserId);
        if (isUserBanned(storedUser)) {
          ack?.(serverError('ACCOUNT_BANNED', formatBanMessage(storedUser)));
          return;
        }
        await ensureCosmeticCache(currentUserId);
        const visibility: RoomVisibility = payload?.visibility === 'public' ? 'public' : 'private';
        const roomCode = generateUniqueRoomCode(rooms);
        rooms[roomCode] = createEmptyRoom(roomCode, visibility);
        if (payload?.seriesTarget === 2) rooms[roomCode].seriesTarget = 2;

        const [hostTheme, hostStats] = await Promise.all([
          resolveHostTableTheme(currentUserId, payload?.tableTheme),
          getStats(currentUserId),
        ]);
        if (hostTheme) rooms[roomCode].tableTheme = hostTheme;
        rooms[roomCode].hostTrophies = hostStats.trophies;

        const result = addPlayerToRoom(rooms[roomCode], currentUserId, playerName, socket.id);
        if (!result.ok) {
          delete rooms[roomCode];
          ack?.(result);
          return;
        }

        await setDisplayName(currentUserId, playerName);
        socket.join(roomCode);
        ack?.({
          ok: true,
          playerId: currentUserId,
          roomCode,
          room: sanitizeRoomForClient(roomCode, currentUserId),
        });
        logRoomRoster(roomCode, `création par ${playerName} (${visibility})`);
        emitRoomState(io, roomCode);
        await emitStatsToUser(io, currentUserId);
      } catch (err) {
        console.error('[room] échec create_room :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Impossible de créer la salle.'));
      }
    });

    socket.on('play_vs_bots', async (payload: PlayVsBotsPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'play_vs_bots', 10, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de créations de parties. Patientez.'));
        return;
      }
      const currentUserId = uid();
      const rawName = sanitizeDisplayText(payload?.playerName);
      if (rawName) {
        const nameCheck = validateCleanDisplayText(rawName, { maxLen: 20 });
        if (!nameCheck.ok) {
          ack?.(serverError(nameCheck.code, nameCheck.error));
          return;
        }
      }
      const botCount = Number(payload?.botCount);
      const difficulty = isBotDifficulty(payload?.difficulty)
        ? payload.difficulty
        : DEFAULT_BOT_DIFFICULTY;

      if (![1, 2, 3].includes(botCount)) {
        ack?.(serverError('INVALID_ACTION', 'Choisissez 1, 2 ou 3 robots.'));
        return;
      }

      try {
        const storedUser = await getStore().getUserById(currentUserId);
        if (isUserBanned(storedUser)) {
          ack?.(serverError('ACCOUNT_BANNED', formatBanMessage(storedUser)));
          return;
        }
        await ensureCosmeticCache(currentUserId);
        const storedStatus = rawName ? null : await getAccountStatus(currentUserId);
        const playerName = (rawName || storedStatus?.displayName?.trim() || 'Joueur').slice(0, 20);

        const existing = findRoomByUserId(currentUserId);
        if (existing) {
          ack?.({
            ok: true,
            roomCode: existing.code,
            playerId: currentUserId,
            room: sanitizeRoomForClient(existing.code, currentUserId),
          });
          return;
        }

        const botSeriesTarget: 1 | 2 = payload?.seriesTarget === 2 ? 2 : 1;
        const result = createBotRoom(
          currentUserId,
          playerName,
          socket.id,
          botCount as 1 | 2 | 3,
          difficulty,
          botSeriesTarget,
        );
        if (!result.ok || !result.roomCode) {
          ack?.(serverError('INTERNAL_ERROR', result.error ?? 'Impossible de créer la partie solo.'));
          return;
        }

        const soloTheme = await resolveHostTableTheme(currentUserId);
        if (soloTheme && rooms[result.roomCode]) {
          rooms[result.roomCode].tableTheme = soloTheme;
        }
        await refreshRoomAdaptiveProfile(result.roomCode, (id) =>
          getStore().getPlayerPlayProfile(id),
        );

        await setDisplayName(currentUserId, playerName);
        socket.join(result.roomCode);
        ack?.({
          ok: true,
          playerId: currentUserId,
          roomCode: result.roomCode,
          room: sanitizeRoomForClient(result.roomCode, currentUserId),
        });
        logRoomRoster(
          result.roomCode,
          `partie solo (${difficulty}) — ${playerName} + ${botCount} robot(s)`,
        );
        emitRoomState(io, result.roomCode);
        await emitStatsToUser(io, currentUserId);
      } catch (err) {
        console.error('[room] échec play_vs_bots :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Impossible de lancer la partie solo.'));
      }
    });

    socket.on('add_bot_to_room', (payload: AddBotPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'add_bot_to_room', 12, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de requêtes. Patientez.'));
        return;
      }
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room) {
        ack?.(serverError('ROOM_NOT_FOUND', 'Salle introuvable.'));
        return;
      }
      if (room.hostId !== currentUserId) {
        ack?.(serverError('NOT_HOST', "Seul l'hôte peut ajouter un robot."));
        return;
      }

      const difficulty = isBotDifficulty(payload?.difficulty) ? payload.difficulty : undefined;
      const result = addBotToRoom(roomCode, difficulty);
      if (!result.ok) {
        ack?.(serverError('INVALID_ACTION', result.error ?? 'Impossible d’ajouter un robot.'));
        return;
      }

      ack?.({ ok: true, room: sanitizeRoomForClient(roomCode, currentUserId) });
      void refreshRoomAdaptiveProfile(roomCode, (id) => getStore().getPlayerPlayProfile(id));
      logRoomRoster(roomCode, `robot ajouté (${room.botDifficulty})`);
      emitRoomState(io, roomCode);
    });

    socket.on('join_room', async (payload: JoinRoomPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'join_room', 20, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de tentatives. Patientez un instant.'));
        return;
      }
      const currentUserId = uid();
      const roomCode = normalizeRoomCode(payload?.roomCode);
      if (!roomCode) {
        ack?.(serverError('ROOM_NOT_FOUND', 'Code de salle invalide (4 à 6 lettres).'));
        return;
      }
      const nameCheck = validateCleanDisplayText(payload?.playerName, { maxLen: 20 });
      if (!nameCheck.ok) {
        ack?.(serverError(nameCheck.code, nameCheck.error));
        return;
      }
      const playerName = nameCheck.value;

      const room = rooms[roomCode];
      if (!room) {
        ack?.(serverError('ROOM_NOT_FOUND', 'Salle introuvable. Vérifiez le code.'));
        return;
      }

      try {
        const storedUser = await getStore().getUserById(currentUserId);
        if (isUserBanned(storedUser)) {
          ack?.(serverError('ACCOUNT_BANNED', formatBanMessage(storedUser)));
          return;
        }
        await ensureCosmeticCache(currentUserId);
        const result = addPlayerToRoom(room, currentUserId, playerName, socket.id);
        if (!result.ok) {
          if (result.code === 'room_full') {
            socket.emit('room_full', {
              roomCode,
              message: result.error ?? ROOM_FULL_MESSAGE,
              maxPlayers: MAX_PLAYERS,
            });
          }
          const code =
            result.code === 'room_full'
              ? 'ROOM_FULL'
              : result.code === 'game_started'
                ? 'GAME_ALREADY_STARTED'
                : 'INVALID_ACTION';
          ack?.(serverError(code, result.error ?? 'Impossible de rejoindre la salle.', { roomErrorCode: result.code }));
          return;
        }

        await setDisplayName(currentUserId, playerName);
        socket.join(roomCode);
        ack?.({
          ok: true,
          playerId: currentUserId,
          roomCode,
          room: sanitizeRoomForClient(roomCode, currentUserId),
        });
        logRoomRoster(roomCode, `${playerName} rejoint`);
        emitRoomState(io, roomCode);
        evaluateAutoStart(roomCode);
        await emitStatsToUser(io, currentUserId);
      } catch (err) {
        console.error('[room] échec join_room :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Impossible de rejoindre la salle.'));
      }
    });

    socket.on('quick_match', async (payload: QuickMatchPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'quick_match', 15, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de recherches. Patientez.'));
        return;
      }
      const currentUserId = uid();
      const rawName = sanitizeDisplayText(payload?.playerName);
      if (rawName) {
        const nameCheck = validateCleanDisplayText(rawName, { maxLen: 20 });
        if (!nameCheck.ok) {
          ack?.(serverError(nameCheck.code, nameCheck.error));
          return;
        }
      }

      try {
        const storedUser = await getStore().getUserById(currentUserId);
        if (isUserBanned(storedUser)) {
          ack?.(serverError('ACCOUNT_BANNED', formatBanMessage(storedUser)));
          return;
        }
        await ensureCosmeticCache(currentUserId);
        const [storedStatus, userStats] = await Promise.all([
          rawName ? Promise.resolve(null) : getAccountStatus(currentUserId),
          getStats(currentUserId),
        ]);
        const playerName = (rawName || storedStatus?.displayName?.trim() || 'Joueur').slice(0, 20);

        const existing = findRoomByUserId(currentUserId);
        if (existing) {
          ack?.({
            ok: true,
            status: existing.gamePhase === 'lobby' ? 'waiting' : 'found',
            roomCode: existing.code,
            playerId: currentUserId,
            room: sanitizeRoomForClient(existing.code, currentUserId),
          });
          return;
        }

        const best = findBestJoinablePublicRoom(rooms, userStats.trophies);
        if (best) {
          const result = addPlayerToRoom(best, currentUserId, playerName, socket.id);
          if (!result.ok) {
            ack?.(serverError('INVALID_ACTION', result.error ?? 'Recherche impossible.'));
            return;
          }
          await setDisplayName(currentUserId, playerName);
          socket.join(best.code);
          const snapshot = sanitizeRoomForClient(best.code, currentUserId);
          ack?.({
            ok: true,
            status: 'found',
            roomCode: best.code,
            playerId: currentUserId,
            playersNeeded: Math.max(0, MIN_PLAYERS - best.playerOrder.length),
            room: snapshot,
          });
          socket.emit('match_found', { roomCode: best.code, room: snapshot });
          logRoomRoster(best.code, `partie rapide — ${playerName} rejoint`);
          emitRoomState(io, best.code);
          evaluateAutoStart(best.code);
          await emitStatsToUser(io, currentUserId);
          return;
        }

        const roomCode = generateUniqueRoomCode(rooms);
        rooms[roomCode] = createEmptyRoom(roomCode, 'public');
        rooms[roomCode].hostTrophies = userStats.trophies;
        const result = addPlayerToRoom(rooms[roomCode], currentUserId, playerName, socket.id);
        if (!result.ok) {
          delete rooms[roomCode];
          ack?.(serverError('INVALID_ACTION', result.error ?? 'Recherche impossible.'));
          return;
        }
        await setDisplayName(currentUserId, playerName);
        socket.join(roomCode);
        const playersNeeded = Math.max(0, MIN_PLAYERS - rooms[roomCode].playerOrder.length);
        const snapshot = sanitizeRoomForClient(roomCode, currentUserId);
        ack?.({
          ok: true,
          status: 'waiting',
          roomCode,
          playerId: currentUserId,
          playersNeeded,
          room: snapshot,
        });
        socket.emit('match_waiting', { roomCode, playersNeeded, room: snapshot });
        logRoomRoster(roomCode, `partie rapide — création par ${playerName}`);
        emitRoomState(io, roomCode);
        await emitStatsToUser(io, currentUserId);
      } catch (err) {
        console.error('[room] échec quick_match :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Recherche de partie impossible.'));
      }
    });

    socket.on('cancel_quick_match', (_payload: unknown, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const room = findRoomByUserId(currentUserId);
      if (!room || room.visibility !== 'public' || room.gamePhase !== 'lobby') {
        ack?.({ ok: true });
        return;
      }

      const roomCode = room.code;
      const { updated, roomDeleted } = handlePlayerLeave(roomCode, currentUserId);
      socket.leave(roomCode);

      if (roomDeleted) {
        clearBotTimersForRoom(roomCode);
        logRoomRoster(roomCode, 'partie rapide annulée (salle vide)');
      } else if (updated) {
        logRoomRoster(roomCode, 'partie rapide annulée');
        emitRoomState(io, roomCode);
      }

      ack?.({ ok: true });
    });

    socket.on('list_public_rooms', (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'list_public_rooms', 30, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      const list = listJoinablePublicRooms(rooms)
        .slice(0, PUBLIC_ROOMS_LIST_LIMIT)
        .map(summarizePublicRoom);
      ack?.({ ok: true, rooms: list, generatedAt: Date.now() });
    });

    socket.on('join_random_room', async (payload: QuickMatchPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'join_random_room', 15, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      const currentUserId = uid();
      const rawName = sanitizeDisplayText(payload?.playerName);

      try {
        const storedUser = await getStore().getUserById(currentUserId);
        if (isUserBanned(storedUser)) {
          ack?.(serverError('ACCOUNT_BANNED', formatBanMessage(storedUser)));
          return;
        }
        await ensureCosmeticCache(currentUserId);
        const storedStatus = rawName ? null : await getAccountStatus(currentUserId);
        const playerName = (rawName || storedStatus?.displayName?.trim() || 'Joueur').slice(0, 20);

        const existing = findRoomByUserId(currentUserId);
        if (existing) {
          ack?.({
            ok: true,
            status: 'found',
            roomCode: existing.code,
            playerId: currentUserId,
            room: sanitizeRoomForClient(existing.code, currentUserId),
          });
          return;
        }

        const candidates = listJoinablePublicRooms(rooms);
        const target =
          candidates.length > 0
            ? candidates[randomInt(0, candidates.length)]
            : null;

        if (target) {
          const result = addPlayerToRoom(target, currentUserId, playerName, socket.id);
          if (!result.ok) {
            if (result.code === 'room_full') {
              socket.emit('room_full', {
                roomCode: target.code,
                message: result.error ?? ROOM_FULL_MESSAGE,
                maxPlayers: MAX_PLAYERS,
              });
            }
            ack?.(result);
            return;
          }
          await setDisplayName(currentUserId, playerName);
          socket.join(target.code);
          const snapshot = sanitizeRoomForClient(target.code, currentUserId);
          ack?.({
            ok: true,
            status: 'found',
            roomCode: target.code,
            playerId: currentUserId,
            playersNeeded: Math.max(0, MIN_PLAYERS - target.playerOrder.length),
            room: snapshot,
          });
          logRoomRoster(target.code, `table au hasard — ${playerName} rejoint`);
          emitRoomState(io, target.code);
          evaluateAutoStart(target.code);
          return;
        }

        const roomCode = generateUniqueRoomCode(rooms);
        rooms[roomCode] = createEmptyRoom(roomCode, 'public');
        const result = addPlayerToRoom(rooms[roomCode], currentUserId, playerName, socket.id);
        if (!result.ok) {
          delete rooms[roomCode];
          ack?.(result);
          return;
        }
        await setDisplayName(currentUserId, playerName);
        socket.join(roomCode);
        const snapshot = sanitizeRoomForClient(roomCode, currentUserId);
        ack?.({
          ok: true,
          status: 'created',
          roomCode,
          playerId: currentUserId,
          playersNeeded: Math.max(0, MIN_PLAYERS - rooms[roomCode].playerOrder.length),
          room: snapshot,
        });
        logRoomRoster(roomCode, `table au hasard — création par ${playerName}`);
        emitRoomState(io, roomCode);
      } catch (err) {
        console.error('[room] échec join_random_room :', err);
        ack?.({ ok: false, error: 'Impossible de rejoindre une table.' });
      }
    });

    socket.on('start_game', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'start_game', 15, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room) {
        ack?.({ ok: false, error: 'Salle introuvable.' });
        return;
      }
      if (room.hostId !== currentUserId) {
        ack?.({ ok: false, error: "Seul l'hôte peut démarrer la partie." });
        return;
      }

      ensureJoinedAndReattached(roomCode, currentUserId);
      void refreshRoomAdaptiveProfile(roomCode, (id) => getStore().getPlayerPlayProfile(id));
      const result = startGame(roomCode);
      ack?.(sanitizeActionAck(result));
      if (result.ok) {
        logRoomRoster(roomCode, 'partie démarrée');
        emitRoomState(io, roomCode);
        scheduleAllPendingBots(roomCode);
      }
    });

    socket.on('play_card', (payload: PlayCardPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'play_card', 20, 10_000)) {
        ack?.({ ok: false, error: 'Ralentissez légèrement.' });
        return;
      }
      const currentUserId = uid();
      const actionKey = buildActionDedupKey(currentUserId, 'play_card', payload?.clientActionId);
      if (actionKey) {
        const cachedAck = readCachedActionAck(actionKey);
        if (cachedAck !== undefined) {
          ack?.(cachedAck);
          return;
        }
      }
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      if (!roomCode) {
        ack?.({ ok: false, error: 'Code de salle requis.' });
        return;
      }
      const card = parseCard(payload?.card);
      if (!card) {
        ack?.({ ok: false, error: 'Carte invalide.' });
        return;
      }

      ensureJoinedAndReattached(roomCode, currentUserId);
      const result = playerPlayCard(roomCode, currentUserId, card);
      const sanitized = sanitizeActionAck(result);
      if (actionKey) writeCachedActionAck(actionKey, sanitized);
      ack?.(sanitized);
      if (result.ok) emitRoomState(io, roomCode);
    });

    socket.on('dump_all', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'dump_all', 10, 10_000)) {
        ack?.({ ok: false, error: 'Ralentissez légèrement.' });
        return;
      }
      const currentUserId = uid();
      const actionKey = buildActionDedupKey(currentUserId, 'dump_all', payload?.clientActionId);
      if (actionKey) {
        const cachedAck = readCachedActionAck(actionKey);
        if (cachedAck !== undefined) {
          ack?.(cachedAck);
          return;
        }
      }
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      if (!roomCode) {
        ack?.({ ok: false, error: 'Code de salle requis.' });
        return;
      }
      ensureJoinedAndReattached(roomCode, currentUserId);
      const result = playerDumpAll(roomCode, currentUserId);
      const sanitized = sanitizeActionAck(result);
      if (actionKey) writeCachedActionAck(actionKey, sanitized);
      ack?.(sanitized);
      if (result.ok) emitRoomState(io, roomCode);
    });

    socket.on('declare_triple_7', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'declare_triple_7', 10, 10_000)) {
        ack?.({ ok: false, error: 'Ralentissez légèrement.' });
        return;
      }
      const currentUserId = uid();
      const actionKey = buildActionDedupKey(currentUserId, 'declare_triple_7', payload?.clientActionId);
      if (actionKey) {
        const cachedAck = readCachedActionAck(actionKey);
        if (cachedAck !== undefined) {
          ack?.(cachedAck);
          return;
        }
      }
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      if (!roomCode) {
        ack?.({ ok: false, error: 'Code de salle requis.' });
        return;
      }
      ensureJoinedAndReattached(roomCode, currentUserId);
      const result = playerDeclareTriple7(roomCode, currentUserId);
      const sanitized = sanitizeActionAck(result);
      if (actionKey) writeCachedActionAck(actionKey, sanitized);
      ack?.(sanitized);
      if (result.ok) emitRoomState(io, roomCode);
    });

    socket.on('send_emote', (payload: SendEmotePayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const room = roomCode ? rooms[roomCode] : undefined;
      const member = room?.players[currentUserId];
      if (!room || !member || member.left) {
        ack?.({ ok: false, error: 'Salle introuvable.' });
        return;
      }
      if (!isEmoteId(payload?.emote)) {
        ack?.({ ok: false, error: 'Emote inconnue.' });
        return;
      }
      if (!consumeEmoteToken(currentUserId)) {
        ack?.({ ok: false, error: 'Ralentissez un peu sur les emotes.' });
        return;
      }
      ensureJoinedAndReattached(roomCode, currentUserId);
      const broadcast: EmoteBroadcast = {
        roomCode,
        userId: currentUserId,
        emote: payload.emote,
        at: Date.now(),
      };
      io.to(roomCode).emit('emote_received', broadcast);
      ack?.({ ok: true });
    });

    socket.on('replay_game', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'replay_game', 12, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room) {
        ack?.({ ok: false, error: 'Salle introuvable.' });
        return;
      }
      if (room.hostId !== currentUserId) {
        ack?.({ ok: false, error: "Seul l'hôte peut lancer une nouvelle partie." });
        return;
      }

      ensureJoinedAndReattached(roomCode, currentUserId);
      void refreshRoomAdaptiveProfile(roomCode, (id) => getStore().getPlayerPlayProfile(id));
      const result = replayGame(roomCode);
      ack?.(sanitizeActionAck(result));
      if (result.ok) {
        logRoomRoster(roomCode, 'partie relancée');
        emitRoomState(io, roomCode);
        scheduleAllPendingBots(roomCode);
      }
    });

    socket.on('leave_room', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      if (!roomCode) {
        ack?.({ ok: false, error: 'Code de salle requis.' });
        return;
      }

      const room = rooms[roomCode];
      if (room && room.spectators[currentUserId] && !room.players[currentUserId]) {
        removeSpectatorFromRoom(room, currentUserId);
        socket.leave(roomCode);
        emitRoomState(io, roomCode);
        ack?.({ ok: true });
        return;
      }

      if (!room || !room.players[currentUserId]) {
        socket.leave(roomCode);
        ack?.({ ok: true });
        return;
      }

      const { updated, roomDeleted } = handlePlayerLeave(roomCode, currentUserId);
      socket.leave(roomCode);

      if (roomDeleted) {
        clearBotTimersForRoom(roomCode);
        logRoomRoster(roomCode, 'départ volontaire (salle vide)');
      } else if (updated) {
        logRoomRoster(roomCode, 'départ volontaire');
        emitRoomState(io, roomCode);
      }

      ack?.({ ok: true });
    });

    socket.on('spectate_room', async (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'spectate_room', 20, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      const currentUserId = uid();
      try {
        const storedUser = await getStore().getUserById(currentUserId);
        if (isUserBanned(storedUser)) {
          ack?.(serverError('ACCOUNT_BANNED', formatBanMessage(storedUser)));
          return;
        }
      } catch (err) {
        console.error('[room] échec vérification statut spectateur :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Impossible d’observer ce match pour le moment.'));
        return;
      }
      const roomCode = normalizeRoomCode(payload?.roomCode);
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room) {
        ack?.({ ok: false, error: 'Salle ou match introuvable.' });
        return;
      }
      const seated = findRoomByUserId(currentUserId);
      if (seated && seated.code !== room.code) {
        ack?.({ ok: false, error: 'Quittez d’abord votre salle actuelle.' });
        return;
      }

      const prevSpectating = findSpectatingRoomByUserId(currentUserId);
      if (prevSpectating && prevSpectating.code !== room.code) {
        removeSpectatorFromRoom(prevSpectating, currentUserId);
        socket.leave(prevSpectating.code);
        emitRoomState(io, prevSpectating.code);
      }

      if (room.players[currentUserId]) {
        reattachPlayer(room.code, currentUserId, socket.id);
        socket.join(room.code);
        ack?.({ ok: true, roomCode: room.code, room: sanitizeRoomForClient(room.code, currentUserId) });
        emitRoomState(io, room.code);
        return;
      }

      const status = await getAccountStatus(currentUserId);
      const displayName = status?.displayName?.trim() || 'Spectateur';
      const added = addSpectatorToRoom(room, currentUserId, displayName, socket.id);
      if (!added.ok) {
        ack?.({ ok: false, error: added.error ?? 'Impossible de observer ce match.' });
        return;
      }

      socket.join(room.code);
      const snapshot = sanitizeRoomForClient(room.code, currentUserId);
      ack?.({ ok: true, roomCode: room.code, room: snapshot });
      emitRoomState(io, room.code);
    });

    socket.on('set_series_target', (payload: { roomCode: string; seriesTarget: 1 | 2 }, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'set_series_target', 15, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const target = payload?.seriesTarget === 2 ? 2 : 1;
      const result = setRoomSeriesTarget(roomCode, uid(), target);
      ack?.(sanitizeActionAck(result));
      if (result.ok) emitRoomState(io, roomCode);
    });

    socket.on(
      'set_room_variants',
      (
        payload: { roomCode?: string; turnDurationSec?: number; allowQuickWins?: boolean } | undefined,
        ack?: (res: unknown) => void,
      ) => {
        if (!checkSocketLimit(socket.id, 'set_room_variants', 20, 60_000)) {
          ack?.({ ok: false, error: 'Trop de requêtes.' });
          return;
        }
        const roomCode =
          typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
        const turnDurationSec =
          payload?.turnDurationSec === 15 ||
          payload?.turnDurationSec === 40 ||
          payload?.turnDurationSec === 60
            ? (payload.turnDurationSec as TurnDurationSec)
            : undefined;
        const allowQuickWins =
          typeof payload?.allowQuickWins === 'boolean' ? payload.allowQuickWins : undefined;
        const result = setRoomVariants(roomCode, uid(), {
          turnDurationSec,
          allowQuickWins,
        });
        ack?.(sanitizeActionAck(result));
        if (result.ok) emitRoomState(io, roomCode);
      },
    );

    socket.on('toggle_rematch_ready', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'toggle_rematch_ready', 20, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const currentUserId = uid();
      const result = toggleRematchReady(roomCode, currentUserId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      ack?.({ ok: true, rematchReadyIds: result.room?.rematchReadyIds ?? [] });
      emitRoomState(io, roomCode);
      if (result.allHumansReady && result.room && result.room.playerOrder.length >= MIN_PLAYERS) {
        void refreshRoomAdaptiveProfile(roomCode, (id) => getStore().getPlayerPlayProfile(id));
        const replayed = replayGame(roomCode);
        if (replayed.ok) {
          logRoomRoster(roomCode, 'revanche unanime lancée');
          emitRoomState(io, roomCode);
          scheduleAllPendingBots(roomCode);
        }
      }
    });

    socket.on('send_lobby_chat', (payload: { roomCode?: string; presetId?: string }, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'send_lobby_chat', 12, 30_000)) {
        ack?.({ ok: false, error: 'Patientez avant d’envoyer un autre message.' });
        return;
      }
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const room = roomCode ? rooms[roomCode] : undefined;
      const player = room?.players[currentUserId];
      const spectator = room?.spectators[currentUserId];
      if (!room || (!player && !spectator) || player?.left) {
        ack?.({ ok: false, error: 'Salle introuvable.' });
        return;
      }
      if (!isLobbyChatPresetId(payload?.presetId)) {
        ack?.({ ok: false, error: 'Message prédéfini invalide.' });
        return;
      }
      const msg: LobbyChatBroadcast = {
        roomCode,
        userId: currentUserId,
        displayName: player?.name ?? spectator?.name ?? 'Joueur',
        presetId: payload.presetId,
        at: Date.now(),
      };
      io.to(roomCode).emit('lobby_chat', msg);
      ack?.({ ok: true });
    });

    socket.on('kick_player', (payload: { roomCode?: string; targetUserId?: string }, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'kick_player', 10, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const targetUserId = typeof payload?.targetUserId === 'string' ? payload.targetUserId.trim() : '';
      const result = kickLobbyPlayer(roomCode, currentUserId, targetUserId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      const targetSocketId = getSocketIdByUser(targetUserId);
      if (targetSocketId) {
        io.to(targetSocketId).emit('kicked_from_room', { roomCode });
        const targetSocket = io.sockets.sockets.get(targetSocketId);
        targetSocket?.leave(roomCode);
      }
      logRoomRoster(roomCode, `exclusion de ${targetUserId.slice(0, 8)} par l'hôte`);
      emitRoomState(io, roomCode);
      ack?.({ ok: true });
    });

    socket.on('get_match_history', async (payload: { limit?: number } | undefined, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'get_match_history', 25, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      try {
        const limit = typeof payload?.limit === 'number' ? payload.limit : 20;
        const matches = await getStore().getMatchHistory(uid(), limit);
        ack?.({ ok: true, matches });
      } catch (err) {
        console.error('[historique] échec lecture :', err);
        ack?.({ ok: false, error: 'Historique indisponible.' });
      }
    });

    socket.on('get_public_profile', async (payload: { targetUserId?: string }, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'get_public_profile', 30, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      const targetUserId = typeof payload?.targetUserId === 'string' ? payload.targetUserId.trim() : '';
      if (!targetUserId || isBotId(targetUserId)) {
        ack?.({ ok: false, error: 'Profil indisponible pour ce joueur.' });
        return;
      }
      try {
        const profile = await getStore().getPublicProfile(targetUserId, uid());
        if (!profile) {
          ack?.({ ok: false, error: 'Joueur introuvable.' });
          return;
        }
        ack?.({ ok: true, profile });
      } catch (err) {
        console.error('[profil_public] échec lecture :', err);
        ack?.({ ok: false, error: 'Profil public indisponible.' });
      }
    });

    socket.on('list_friends', async (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'list_friends', 30, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      try {
        const overview = await getStore().listFriends(uid());
        ack?.({
          ok: true,
          friends: overview.friends.map(enrichFriendPresence),
          incoming: overview.incoming,
          outgoing: overview.outgoing,
        });
      } catch (err) {
        console.error('[amis] échec list_friends :', err);
        ack?.({ ok: false, error: 'Liste d’amis indisponible.' });
      }
    });

    socket.on(
      'search_players',
      async (
        payload: { query?: string; limit?: number; mode?: string } | undefined,
        ack?: (res: unknown) => void,
      ) => {
        if (!checkSocketLimit(socket.id, 'search_players', 25, 60_000)) {
          ack?.(serverError('RATE_LIMITED', 'Trop de requêtes. Patientez.'));
          return;
        }
        const query = typeof payload?.query === 'string' ? payload.query.trim() : '';
        const mode: PlayerSearchMode =
          payload?.mode === 'name' || payload?.mode === 'tag' ? payload.mode : 'auto';
        if (!query || query.length > 40) {
          ack?.({ ok: true, results: [], players: [] });
          return;
        }
        try {
          const results = await getStore().searchPlayers(query, uid(), payload?.limit ?? 10, mode);
          ack?.({ ok: true, results, players: results });
        } catch (err) {
          console.error('[amis] échec search_players :', err);
          ack?.(serverError('INTERNAL_ERROR', 'Recherche indisponible.'));
        }
      },
    );

    socket.on(
      'send_friend_request',
      async (payload: { target?: string; mode?: string }, ack?: (res: unknown) => void) => {
        if (!checkSocketLimit(socket.id, 'send_friend_request', 12, 60_000)) {
          ack?.(serverError('RATE_LIMITED', 'Trop de demandes envoyées. Patientez.'));
          return;
        }
        const target = typeof payload?.target === 'string' ? payload.target : '';
        const mode: PlayerSearchMode =
          payload?.mode === 'name' || payload?.mode === 'tag' ? payload.mode : 'auto';
        try {
          const res = await getStore().sendFriendRequest(uid(), target, mode);
          if (!res.ok) {
            ack?.(serverError(res.code ?? 'INVALID_ACTION', res.error ?? 'Impossible d’envoyer la demande.'));
            return;
          }
          if (res.targetUserId) {
            const targetSock = getSocketIdByUser(res.targetUserId);
            if (targetSock) io.to(targetSock).emit('friends_updated');
          }
          ack?.({ ok: true });
        } catch (err) {
          console.error('[amis] échec send_friend_request :', err);
          ack?.(serverError('INTERNAL_ERROR', 'Impossible d’envoyer la demande.'));
        }
      },
    );

    socket.on('respond_friend_request', async (payload: { targetUserId?: string; action?: string }, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'respond_friend_request', 20, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      const targetUserId = typeof payload?.targetUserId === 'string' ? payload.targetUserId : '';
      const action = payload?.action;
      if (action !== 'accept' && action !== 'decline' && action !== 'remove') {
        ack?.({ ok: false, error: 'Action invalide.' });
        return;
      }
      try {
        const res = await getStore().respondFriendRequest(uid(), targetUserId, action);
        if (!res.ok) {
          ack?.({ ok: false, error: res.error });
          return;
        }
        const targetSock = getSocketIdByUser(targetUserId);
        if (targetSock) io.to(targetSock).emit('friends_updated');
        ack?.({ ok: true });
      } catch (err) {
        console.error('[amis] échec respond_friend_request :', err);
        ack?.({ ok: false, error: 'Impossible de mettre à jour la relation.' });
      }
    });

    socket.on('invite_friend_to_room', async (payload: { targetUserId?: string; roomCode?: string }, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'invite_friend_to_room', 12, 60_000)) {
        ack?.({ ok: false, error: 'Patientez avant de renvoyer une invitation.' });
        return;
      }
      const currentUserId = uid();
      const targetUserId = typeof payload?.targetUserId === 'string' ? payload.targetUserId.trim() : '';
      const roomCode = normalizeRoomCode(payload?.roomCode ?? '') ?? '';
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room) {
        ack?.({ ok: false, error: 'Salle introuvable.' });
        return;
      }
      try {
        const friends = await getStore().listFriends(currentUserId);
        if (!friends.friends.some((f) => f.userId === targetUserId)) {
          ack?.({ ok: false, error: 'Ce joueur n’est pas dans votre liste d’amis.' });
          return;
        }
        const targetSock = getSocketIdByUser(targetUserId);
        if (!targetSock) {
          ack?.({ ok: false, error: 'Cet ami n’est pas en ligne actuellement.' });
          return;
        }
        const sender = room.players[currentUserId] ?? { name: (await getAccountStatus(currentUserId))?.displayName || 'Un ami' };
        io.to(targetSock).emit('room_invite', {
          fromUserId: currentUserId,
          fromName: sender.name,
          roomCode,
          at: Date.now(),
        });
        ack?.({ ok: true });
      } catch (err) {
        console.error('[amis] échec invite_friend_to_room :', err);
        ack?.({ ok: false, error: 'Invitation impossible.' });
      }
    });

    socket.on('report_player', async (payload: { targetUserId?: string; reason?: string; roomCode?: string }, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'report_player', 5, 60_000)) {
        ack?.(serverError('RATE_LIMITED', 'Trop de signalements envoyés. Patientez.'));
        return;
      }
      const targetUserId = typeof payload?.targetUserId === 'string' ? payload.targetUserId.trim() : '';
      const reason = typeof payload?.reason === 'string' ? payload.reason : '';
      if (!targetUserId || isBotId(targetUserId)) {
        ack?.(serverError('REPORT_INVALID', 'Joueur invalide.'));
        return;
      }
      try {
        const res = await getStore().createReport({
          reporterId: uid(),
          targetId: targetUserId,
          reason,
          roomCode: typeof payload?.roomCode === 'string' ? payload.roomCode.slice(0, 8) : null,
        });
        if (!res.ok) {
          ack?.(serverError('REPORT_INVALID', res.error ?? 'Signalement invalide.'));
          return;
        }
        ack?.(res);
      } catch (err) {
        console.error('[signalement] échec createReport :', err);
        ack?.(serverError('INTERNAL_ERROR', 'Signalement impossible.'));
      }
    });

    // ── Tournois (async) ────────────────────────────────────────────────────

    socket.on('create_tournament', async (payload: CreateTournamentPayload, ack?: (res: unknown) => void) => {
      if (
        !checkSocketLimit(socket.id, 'create_tournament', 5, 60_000) ||
        !checkIpLimit(clientIp, 'create_tournament', 10, 60_000)
      ) {
        ack?.({ ok: false, error: 'Trop de créations de tournois. Patientez une minute.' });
        return;
      }
      const currentUserId = uid();
      try {
        const storedUser = await getStore().getUserById(currentUserId);
        if (isUserBanned(storedUser)) {
          ack?.(serverError('ACCOUNT_BANNED', formatBanMessage(storedUser)));
          return;
        }
        const result = await createTournament({
          name: payload?.name,
          format: payload?.format,
          maxPlayers: Number(payload?.maxPlayers),
          playersPerMatch: payload?.playersPerMatch != null ? Number(payload.playersPerMatch) : undefined,
          createdBy: currentUserId,
        });
        if (!result.ok) {
          ack?.({ ok: false, error: result.error });
          return;
        }
        const name = (await getAccountStatus(currentUserId))?.displayName?.trim() || 'Joueur';
        if (result.tournamentId) await joinTournament(result.tournamentId, currentUserId, name);
        console.log(`[tournoi] créé : "${sanitizeDisplayText(payload?.name)}" (${payload?.format}) par ${currentUserId.slice(0, 8)}`);
        ack?.({
          ok: true,
          tournamentId: result.tournamentId,
          tournament: result.tournamentId ? getSnapshot(result.tournamentId) : null,
        });
      } catch (err) {
        console.error('[tournoi] échec create_tournament :', err);
        ack?.({ ok: false, error: 'Impossible de créer le tournoi.' });
      }
    });

    socket.on('list_tournaments', (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'list_tournaments', 30, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      ack?.({ ok: true, tournaments: listTournaments(uid()) });
    });

    socket.on('join_tournament', async (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'join_tournament', 15, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      const currentUserId = uid();
      try {
        const storedUser = await getStore().getUserById(currentUserId);
        if (isUserBanned(storedUser)) {
          ack?.(serverError('ACCOUNT_BANNED', formatBanMessage(storedUser)));
          return;
        }
        const name = (await getAccountStatus(currentUserId))?.displayName?.trim() || 'Joueur';
        const result = await joinTournament(payload?.tournamentId, currentUserId, name);
        ack?.(result);
      } catch (err) {
        console.error('[tournoi] échec join_tournament :', err);
        ack?.({ ok: false, error: 'Impossible de rejoindre le tournoi.' });
      }
    });

    socket.on('leave_tournament', async (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'leave_tournament', 15, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      try {
        const result = await leaveTournament(payload?.tournamentId, uid());
        ack?.(result);
      } catch (err) {
        console.error('[tournoi] échec leave_tournament :', err);
        ack?.({ ok: false, error: 'Impossible de quitter le tournoi.' });
      }
    });

    socket.on('cancel_tournament', async (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'cancel_tournament', 10, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      try {
        const result = await cancelTournament(payload?.tournamentId, uid());
        if (result.ok) console.log(`[tournoi] annulé : ${payload?.tournamentId}`);
        ack?.(result);
      } catch (err) {
        console.error('[tournoi] échec cancel_tournament :', err);
        ack?.({ ok: false, error: "Impossible d'annuler le tournoi." });
      }
    });

    socket.on('start_tournament', async (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'start_tournament', 10, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      try {
        const result = await startTournament(payload?.tournamentId, uid());
        if (result.ok) console.log(`[tournoi] démarré : ${payload?.tournamentId}`);
        ack?.(result);
      } catch (err) {
        console.error('[tournoi] échec start_tournament :', err);
        ack?.({ ok: false, error: 'Impossible de démarrer le tournoi.' });
      }
    });

    socket.on('get_tournament', (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'get_tournament', 40, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes. Patientez.' });
        return;
      }
      const snapshot = getSnapshot(payload?.tournamentId);
      if (!snapshot) {
        ack?.({ ok: false, error: 'Tournoi introuvable.' });
        return;
      }
      ack?.({ ok: true, tournament: snapshot });
    });

    socket.on('restart_tournament_match', async (payload: RestartMatchPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'restart_tournament_match', 10, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      try {
        const result = await restartMatch(payload?.tournamentId, payload?.matchId, uid());
        ack?.(result);
      } catch (err) {
        console.error('[tournoi] échec restart_tournament_match :', err);
        ack?.({ ok: false, error: 'Impossible de relancer le match.' });
      }
    });

    socket.on('join_tournament_match', async (payload: JoinTournamentMatchPayload, ack?: (res: unknown) => void) => {
      if (!checkSocketLimit(socket.id, 'join_tournament_match', 20, 60_000)) {
        ack?.({ ok: false, error: 'Trop de requêtes.' });
        return;
      }
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room || !room.players[currentUserId]) {
        ack?.({ ok: false, error: 'Match introuvable ou expiré.' });
        return;
      }

      await ensureCosmeticCache(currentUserId);
      reattachPlayer(roomCode, currentUserId, socket.id);
      socket.join(roomCode);
      ack?.({ ok: true, roomCode, room: sanitizeRoomForClient(roomCode, currentUserId) });
      emitRoomState(io, roomCode);

      const everyoneIn = room.playerOrder.every((id) => room.players[id]?.connected);
      if (room.gamePhase === 'lobby' && everyoneIn && room.playerOrder.length >= MIN_PLAYERS) {
        const result = startGame(roomCode);
        if (result.ok) {
          clearMatchEntryTimerForRoom(roomCode);
          logRoomRoster(roomCode, 'match de tournoi démarré (tous présents)');
          emitRoomState(io, roomCode);
        }
      }
    });

    socket.on('disconnect', (reason) => {
      const currentUserId = uid();
      console.log(`[socket] déconnecté : ${socket.id} (${reason})`);

      socketRateLimiter.clearPrefix(`sock:${socket.id}:`);
      const stillLive = getSocketIdByUser(currentUserId) === socket.id;
      unbindSocket(socket.id);
      if (!stillLive) return;

      for (const roomCode of Object.keys(rooms)) {
        const room = rooms[roomCode];
        if (!room) continue;
        const spec = room.spectators[currentUserId];
        if (spec && (!spec.socketId || spec.socketId === socket.id)) {
          removeSpectatorFromRoom(room, currentUserId);
          emitRoomState(io, roomCode);
        }
        const player = room.players[currentUserId];
        if (!player || player.left) continue;
        if (player.socketId && player.socketId !== socket.id) continue;

        const { updated, roomDeleted } = handleSocketDisconnect(roomCode, currentUserId, socket.id);
        if (roomDeleted) {
          clearBotTimersForRoom(roomCode);
          logRoomRoster(roomCode, 'déconnexion (salle vide)');
        } else if (updated) {
          logRoomRoster(roomCode, 'déconnexion (grâce — reconnexion possible)');
          emitRoomState(io, roomCode);
        }
      }
    });

    // Envoi initial du profil + resynchronisation éventuelle de la salle en cours.
    void (async () => {
      try {
        const initialProfile = await buildProfile(initialUserId);
        socket.emit('authenticated', {
          userId: initialUserId,
          deviceToken: authUser.deviceToken,
          displayName: authUser.displayName,
          ...initialProfile,
        });

        const existingRoom = findRoomByUserId(initialUserId);
        if (existingRoom) {
          const reattached = reattachPlayer(existingRoom.code, initialUserId, socket.id);
          if (reattached) {
            socket.join(existingRoom.code);
            logRoomRoster(existingRoom.code, `reconnexion de ${reattached.players[initialUserId].name}`);
            socket.emit('game_state_sync', buildGameStateSync(existingRoom.code, initialUserId));
            emitRoomState(io, existingRoom.code);
          }
        }
      } catch (err) {
        console.error('[socket] échec initialisation profil :', err);
      }
    })();
  });
}

export { rooms, sanitizeRoomForClient };
