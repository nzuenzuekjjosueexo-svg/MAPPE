import { randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import type {
  CardBackId,
  EmoteBroadcast,
  EmoteId,
  PublicRoomSummary,
  RoomState,
  RoomVisibility,
  SkinId,
  TableTheme,
} from '../types/game.js';
import {
  CARD_BACKS,
  DEFAULT_CARD_BACK,
  DEFAULT_SKIN,
  isCardBackId,
  isEmoteId,
  isSkinId,
  isTableTheme,
} from '../types/game.js';
import {
  buildCosmeticEntries,
  CARD_BACK_CATALOGUE,
  findCosmetic,
  findUncataloguedIds,
  isCosmeticUnlocked,
  progressForXp,
  SKIN_CATALOGUE,
  TABLE_THEME_CATALOGUE,
  type CosmeticKind,
} from '../game/xp.js';
import { rankForTrophies, RANK_LADDER } from '../game/trophies.js';
import {
  addPlayerToRoom,
  createEmptyRoom,
  findBestJoinablePublicRoom,
  generateUniqueRoomCode,
  listJoinablePublicRooms,
  MAX_PLAYERS,
  MIN_PLAYERS,
  normalizeRoomCode,
  ROOM_FULL_MESSAGE,
} from '../game/room.js';
import {
  evaluateAutoStart,
  findRoomByUserId,
  getGraceEndsAt,
  getReconnectGraceMs,
  handlePlayerLeave,
  handleSocketDisconnect,
  playerDumpAll,
  playerPlayCard,
  reattachPlayer,
  replayGame,
  rooms,
  setTournamentResultReporter,
  setTurnEventEmitter,
  startGame,
} from '../game/turnManager.js';
import type { TournamentFormat } from '../db/types.js';
import {
  cancelTournament,
  clearMatchEntryTimerForRoom,
  createTournament,
  getSnapshot,
  joinTournament,
  leaveTournament,
  listTournaments,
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
  getAccountStatus,
  getSocketIdByUser,
  getStats,
  getUserIdBySocket,
  loginAccount,
  rebindSocket,
  setDisplayName,
  unbindSocket,
} from '../identity.js';
import { setStatsRecorder } from '../game/turnManager.js';
import {
  addBotToRoom,
  clearBotTimersForRoom,
  createBotRoom,
  handleBotGameEvent,
  initBotManager,
  scheduleAllPendingBots,
  shouldSkipStatsForRoom,
} from '../bot/botManager.js';
import { getStore } from '../db/index.js';

/**
 * Client integration — room_full:
 * When join_room is rejected because the room already has 4 players, the server emits
 * `room_full` to that socket and returns { ok: false, code: 'room_full', error } in the ack.
 * The client should display the French message, stay on the lobby screen, and not navigate to the game.
 */
import {
  parseCard,
  serializeCard,
  serializeCards,
} from './serialize.js';
import type { SerializedCard } from './serialize.js';

interface JoinRoomPayload {
  roomCode: string;
  playerName: string;
}

interface CreateRoomPayload {
  playerName: string;
  visibility?: RoomVisibility;
  /**
   * Décor imposé par l'hôte (lot H). Optionnel et rétrocompatible : absent ou
   * verrouillé ⇒ on retombe sur sa préférence enregistrée, puis sur le tirage.
   */
  tableTheme?: string;
}

/** Payload de `select_cosmetic`. `id: null` sur un décor = « pas de préférence ». */
interface SelectCosmeticPayload {
  kind?: string;
  id?: string | null;
}

/** Payload de `send_emote`. */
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
}

interface PlayCardPayload {
  roomCode: string;
  card: unknown;
}

interface RoomActionPayload {
  roomCode: string;
}

interface ClaimAccountPayload {
  username: string;
  password: string;
}

interface LoginAccountPayload {
  username: string;
  password: string;
}

interface SetDisplayNamePayload {
  displayName: string;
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

/** True pour un joueur synthétique (robot). Même convention que le botManager. */
function isBotId(userId: string): boolean {
  return userId.startsWith('bot_');
}

// ── Lot H : cosmétiques ──────────────────────────────────────────────────────

/**
 * Cache mémoire des dos de cartes (userId -> id). Le snapshot de salle est
 * réémis à chaque événement de jeu et embarque le dos de CHAQUE joueur : sans
 * ce cache on ferait 4 SELECT par snapshot. Invalidé à la sélection, au login
 * et à la déconnexion ; toute absence retombe sur une lecture paresseuse.
 */
const cardBackCache = new Map<string, CardBackId>();

/** Dos déterministe d'un robot — variété visuelle à table, sans persistance. */
function botCardBack(botId: string): CardBackId {
  let hash = 0;
  for (let i = 0; i < botId.length; i++) {
    hash = (hash * 31 + botId.charCodeAt(i)) >>> 0;
  }
  return CARD_BACKS[hash % CARD_BACKS.length];
}

/** Dos de cartes effectif d'un joueur (robots compris). */
function cardBackFor(userId: string): CardBackId {
  if (isBotId(userId)) return botCardBack(userId);
  const cached = cardBackCache.get(userId);
  if (cached) return cached;
  const stored = getStore().getUserById(userId)?.cardBack ?? DEFAULT_CARD_BACK;
  cardBackCache.set(userId, stored);
  return stored;
}

/** Même cache que les dos, pour la même raison : un SELECT par snapshot serait absurde. */
const skinCache = new Map<string, SkinId>();

/** Skin équipé d'un joueur. Les robots n'en portent jamais (rendu d'origine). */
function skinFor(userId: string): SkinId {
  if (isBotId(userId)) return DEFAULT_SKIN;
  const cached = skinCache.get(userId);
  if (cached) return cached;
  const stored = getStore().getUserById(userId)?.skin ?? DEFAULT_SKIN;
  skinCache.set(userId, stored);
  return stored;
}

/** Invalide les caches cosmétiques d'un joueur (sélection, login, déconnexion). */
function invalidateCosmeticCache(userId: string): void {
  cardBackCache.delete(userId);
  skinCache.delete(userId);
}

/** Catalogue complet + état (débloqué / sélectionné) pour un utilisateur. */
function buildCosmeticCatalogue(userId: string) {
  const stats = getStats(userId);
  const level = stats.level;
  const user = getStore().getUserById(userId);
  const selectedCardBack: CardBackId = user?.cardBack ?? DEFAULT_CARD_BACK;
  const preferredTableTheme: TableTheme | null = user?.preferredTableTheme ?? null;
  const selectedSkin: SkinId = user?.skin ?? DEFAULT_SKIN;

  return {
    level,
    progression: progressForXp(stats.xp),
    selectedCardBack,
    preferredTableTheme,
    selectedSkin,
    cardBacks: buildCosmeticEntries(CARD_BACK_CATALOGUE, level, selectedCardBack),
    tableThemes: buildCosmeticEntries(TABLE_THEME_CATALOGUE, level, preferredTableTheme),
    skins: buildCosmeticEntries(SKIN_CATALOGUE, level, selectedSkin),
  };
}

/**
 * Décor à appliquer à une salle créée par cet hôte : le décor demandé s'il est
 * débloqué, sinon sa préférence enregistrée, sinon `null` (on garde le tirage
 * au sort fait par `createEmptyRoom`).
 */
function resolveHostTableTheme(userId: string, requested?: unknown): TableTheme | null {
  const level = getStats(userId).level;

  if (isTableTheme(requested) && isCosmeticUnlocked('table_theme', requested, level)) {
    return requested;
  }

  const preferred = getStore().getUserById(userId)?.preferredTableTheme ?? null;
  if (preferred && isCosmeticUnlocked('table_theme', preferred, level)) {
    return preferred;
  }
  return null;
}

// ── Lot H : anti-spam des emotes ─────────────────────────────────────────────

/** Jetons max accumulables : autorise une petite rafale (3 emotes d'affilée). */
const EMOTE_BUCKET_CAPACITY = 3;
/** Un jeton régénéré toutes les 2 s ⇒ régime permanent de 1 emote / 2 s. */
const EMOTE_REFILL_MS = 2_000;

interface EmoteBucket {
  tokens: number;
  /** Dernier instant de régénération pris en compte. */
  refilledAt: number;
}

const emoteBuckets = new Map<string, EmoteBucket>();

/**
 * Seau de jetons par joueur. Renvoie false quand la limite est atteinte —
 * l'appelant refuse SILENCIEUSEMENT (aucune diffusion à la salle), sinon un
 * spammeur transformerait le refus lui-même en bruit.
 */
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

  // Premier prélèvement d'une rafale : c'est lui qui arme l'horloge de recharge.
  if (bucket.tokens === EMOTE_BUCKET_CAPACITY) bucket.refilledAt = now;
  bucket.tokens -= 1;
  emoteBuckets.set(userId, bucket);
  return true;
}

/**
 * Emotes de robots — donne un peu de vie aux tables solo.
 *
 * Branché ICI (réaction aux événements de jeu déjà routés par le socket) et
 * PAS dans botManager.ts, qui n'appartient pas à ce lot. Volontairement rare :
 * les robots passent par le même seau de jetons que les humains.
 */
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
    // Un robot qui rafle le pli se félicite un peu plus souvent qu'il ne râle.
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

  // Petit délai : une réaction instantanée trahirait la machine.
  const delay = 700 + randomInt(0, 1200);
  setTimeout(() => {
    if (!rooms[roomCode]) return;
    if (!consumeEmoteToken(sender)) return;
    const broadcast: EmoteBroadcast = { roomCode, userId: sender, emote, at: Date.now() };
    io.to(roomCode).emit('emote_received', broadcast);
  }, delay);
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

function checkRateLimit(
  socketId: string,
  action: string,
  maxRequests: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const key = `${socketId}:${action}`;
  const current = rateBuckets.get(key);
  if (!current || now >= current.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= maxRequests) {
    return false;
  }
  current.count += 1;
  return true;
}

function clearSocketRateLimits(socketId: string): void {
  const prefix = `${socketId}:`;
  for (const key of rateBuckets.keys()) {
    if (key.startsWith(prefix)) rateBuckets.delete(key);
  }
}

/**
 * Builds the full profile payload (account status + lifetime stats) for a user.
 * `progression` (lot H) est dérivé de `stats.xp` : le client peut donc afficher
 * le niveau sans jamais recalculer la courbe.
 */
function buildProfile(userId: string) {
  const account = getAccountStatus(userId);
  const stats = getStats(userId);
  return {
    account,
    stats,
    progression: progressForXp(stats.xp),
    // Le rang est DÉRIVÉ des trophées côté serveur : le client affiche un badge
    // et un barème, il ne recalcule jamais de seuils.
    rank: rankForTrophies(stats.trophies),
    rankLadder: RANK_LADDER,
  };
}

/** Emits fresh stats/profile to a user's current socket, if connected. */
function emitStatsToUser(io: Server, userId: string): void {
  const socketId = getSocketIdByUser(userId);
  if (!socketId) return;
  io.to(socketId).emit('stats_updated', buildProfile(userId));
}

/** Strip non-serializable server-only fields (timers, full room graph) from action acks */
function sanitizeActionAck<T extends { ok: boolean; room?: RoomState }>(result: T): Omit<T, 'room'> {
  const { room: _room, ...safe } = result;
  return safe;
}

/** Logs the live roster of a room to the console for easy connection tracking. */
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

/**
 * Cartes visibles du pli en cours pour un spectateur donné.
 * - la carte du meneur est publique (elle définit la couleur demandée) ;
 * - sa propre carte est visible (il vient de la poser) ;
 * - les cartes des autres suiveurs ne sont révélées qu'en 'resolving' /
 *   'revealing' / 'ended', c'est-à-dire au moment de la chorégraphie.
 * `playedPlayerIds` reste public : savoir QUI a joué est une information de table.
 */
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

/** @param viewerUserId userId of the player this snapshot is tailored for (reveals their hand). */
function sanitizeRoomForClient(roomCode: string, viewerUserId?: string) {
  const room = rooms[roomCode];
  if (!room) return null;

  const viewer = viewerUserId ? room.players[viewerUserId] : undefined;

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
    /** Coup spécial de la partie (Kora / Rafale / Carnage), non-null une fois finie. */
    specialMove: room.specialMove,
    /** Nombre total de plis — le client en déduit « dernier tour » pour l'ambiance. */
    totalTurns: room.totalTurns,
    banqueSize: room.banque.length,
    maxPlayers: MAX_PLAYERS,
    playerOrder: room.playerOrder,
    myHand: serializeCards(viewer?.hand ?? []),
    players: Object.fromEntries(
      Object.entries(room.players).map(([userId, p]) => [
        userId,
        {
          id: p.userId,
          name: p.name,
          handSize: p.hand.length,
          eliminated: p.eliminated,
          connected: p.connected,
          isBot: isBotId(p.userId),
          // Lot H : le dos choisi est PUBLIC — c'est tout l'intérêt du cosmétique.
          cardBack: cardBackFor(p.userId),
          skin: skinFor(p.userId),
          /**
           * Échéance de la fenêtre de reconnexion, non-null uniquement pendant
           * celle-ci. La table affiche un compte à rebours au lieu d'un joueur
           * « figé » sans explication.
           */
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
          // Non-null uniquement pendant la chorégraphie de révélation.
          trickWinnerId: room.turn.phase === 'revealing' ? room.turn.revealWinnerId : null,
        }
      : null,
  };
}

/**
 * Charge utile de resynchronisation complète après une coupure réseau.
 *
 * Contient TOUT ce dont un client a besoin pour se reconstruire d'un coup, sans
 * rejouer le moindre événement manqué : le snapshot de salle (main, tour,
 * couleur demandée, scores, chrono), sa position éventuelle dans un tournoi, et
 * l'horloge serveur pour recaler son compte à rebours.
 */
function buildGameStateSync(roomCode: string, userId: string) {
  const room = rooms[roomCode];
  if (!room) return { roomCode, room: null, tournament: null, serverTime: Date.now() };

  return {
    roomCode,
    room: sanitizeRoomForClient(roomCode, userId),
    /** Position dans l'arbre du tournoi, si la salle est un match de tournoi. */
    tournament: room.tournamentId
      ? {
          tournamentId: room.tournamentId,
          matchId: room.tournamentMatchId ?? null,
          snapshot: getSnapshot(room.tournamentId),
        }
      : null,
    /** Horloge serveur : le client corrige sa dérive et ses minuteurs dessus. */
    serverTime: Date.now(),
    /** Durée nominale de la fenêtre de reconnexion, pour l'affichage. */
    graceMs: getReconnectGraceMs(),
  };
}

/** Nombre maximum de tables renvoyées par 'list_public_rooms'. */
const PUBLIC_ROOMS_LIST_LIMIT = 30;

/** Résumé public d'une salle — aucune main, aucune carte, aucun userId. */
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

export function registerSocketHandlers(io: Server): void {
  initBotManager();

  // Garde-fou de démarrage : un id de cosmétique sans entrée de catalogue
  // afficherait une case vide côté client — on le signale bruyamment.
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

  // Tournament broadcasts: fan out an event to each participant's live socket.
  setTournamentEmitter((userIds, event, payload) => {
    for (const userId of userIds) {
      const socketId = getSocketIdByUser(userId);
      if (socketId) io.to(socketId).emit(event, payload);
    }
  });

  // When a tournament match's game ends, advance the bracket/standings.
  setTournamentResultReporter((matchId, winnerUserId) => {
    reportMatchResult(matchId, winnerUserId);
  });

  setOnTournamentMatchStarted((roomCode) => {
    emitRoomState(io, roomCode);
    logRoomRoster(roomCode, 'match de tournoi démarré (délai expiré)');
    scheduleAllPendingBots(roomCode);
  });

  // Persist finished games + push refreshed stats to every participant still online.
  // Bot rooms are practice games — skip SQLite / ELO for those.
  setStatsRecorder((result) => {
    try {
      const room = rooms[result.roomCode];
      if (room && shouldSkipStatsForRoom(room)) {
        return;
      }
      const rewards = getStore().recordGameResult(result);

      // 1) L'état courant (stats + niveau + trophées) part d'abord…
      for (const p of result.participants) {
        if (isBotId(p.userId)) continue;
        emitStatsToUser(io, p.userId);
      }

      // 2) …puis les DELTAS, sur des événements DÉDIÉS.
      //
      // Pourquoi pas simplement enrichir `stats_updated` ? Parce que
      // `stats_updated` est un push d'ÉTAT : il est (ré)émis pour d'autres
      // raisons (édition du pseudo, reconnexion…). Y greffer le gain d'XP
      // ferait rejouer la fanfare « Niveau supérieur ! » à contretemps.
      // `xp_awarded` / `trophies_awarded` sont des ÉVÉNEMENTS ponctuels : une
      // partie terminée = un envoi = une animation.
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
    } catch (err) {
      console.error('[stats] échec d\'enregistrement de la partie :', err);
    }
  });

  io.on('connection', (socket: Socket) => {
    // Guest-token handshake: resolve a stable identity from the device token
    // (sent via handshake.auth.token), or mint a fresh one. NO database — in-memory only.
    const handshakeToken =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : undefined;
    const { user, isNew } = authenticate(handshakeToken);
    const initialUserId = user.userId;
    socket.data.userId = initialUserId;
    bindSocket(socket.id, initialUserId);

    const uid = (): string => (socket.data.userId as string) || initialUserId;

    console.log(
      `[socket] connecté : ${socket.id} → user ${initialUserId.slice(0, 8)}` +
        `${isNew ? ' (nouveau)' : ''} (total: ${io.engine.clientsCount})`,
    );

    const initialProfile = buildProfile(initialUserId);
    // The client persists these in localStorage so the same browser keeps its identity.
    socket.emit('authenticated', {
      userId: initialUserId,
      deviceToken: user.deviceToken,
      displayName: user.displayName,
      ...initialProfile,
    });

    // True reconnection: if this user is still a member of a room (dropped mid-game),
    // reattach them — rejoin the Socket.io room, mark online, push a fresh snapshot.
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

    socket.on('rejoin_game', (_payload: unknown, ack?: (res: unknown) => void) => {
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

    // Profile screen: return account status + lifetime stats on demand.
    socket.on('get_profile', (_payload: unknown, ack?: (res: unknown) => void) => {
      ack?.({ ok: true, ...buildProfile(uid()) });
    });

    // ── Cosmétiques : dos de cartes, décors, skins ──────────────────────────

    /** Catalogue complet + état (débloqué / équipé) pour l'écran de personnalisation. */
    socket.on('get_cosmetics', (_payload: unknown, ack?: (res: unknown) => void) => {
      ack?.({ ok: true, ...buildCosmeticCatalogue(uid()) });
    });

    socket.on('select_cosmetic', (payload: SelectCosmeticPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const kind = payload?.kind as CosmeticKind | undefined;
      if (kind !== 'card_back' && kind !== 'table_theme' && kind !== 'skin') {
        ack?.({ ok: false, error: 'Type de cosmétique inconnu.' });
        return;
      }

      const level = getStats(currentUserId).level;
      const id = payload?.id ?? null;
      const store = getStore();

      if (id === null) {
        if (kind !== 'table_theme') {
          ack?.({ ok: false, error: 'Ce cosmétique ne peut pas être retiré.' });
          return;
        }
        store.setPreferredTableTheme(currentUserId, null);
        ack?.({ ok: true, ...buildCosmeticCatalogue(currentUserId) });
        return;
      }

      if (typeof id !== 'string' || !findCosmetic(kind, id)) {
        ack?.({ ok: false, error: 'Cosmétique introuvable.' });
        return;
      }
      if (!isCosmeticUnlocked(kind, id, level)) {
        ack?.({ ok: false, error: 'Cosmétique pas encore débloqué.' });
        return;
      }

      if (kind === 'card_back' && isCardBackId(id)) {
        store.setCardBack(currentUserId, id);
      } else if (kind === 'table_theme' && isTableTheme(id)) {
        store.setPreferredTableTheme(currentUserId, id);
      } else if (kind === 'skin' && isSkinId(id)) {
        store.setSkin(currentUserId, id);
      } else {
        ack?.({ ok: false, error: 'Cosmétique invalide.' });
        return;
      }

      invalidateCosmeticCache(currentUserId);
      ack?.({ ok: true, ...buildCosmeticCatalogue(currentUserId) });

      const room = findRoomByUserId(currentUserId);
      if (room) emitRoomState(io, room.code);
    });

    // Leaderboard: top N players by trophies (plain JSON). Defaults to 10.
    socket.on('list_leaderboard', (payload: { limit?: number } | undefined, ack?: (res: unknown) => void) => {
      const rawLimit = typeof payload?.limit === 'number' && Number.isFinite(payload.limit) ? payload.limit : 10;
      const limit = Math.max(1, Math.min(100, Math.floor(rawLimit)));
      try {
        ack?.({ ok: true, leaderboard: getStore().getLeaderboard(limit) });
      } catch (err) {
        console.error('[classement] échec de lecture :', err);
        ack?.({ ok: false, error: 'Classement indisponible.' });
      }
    });

    // Edit display name from the profile screen (persisted).
    socket.on('set_display_name', (payload: SetDisplayNamePayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const displayName = typeof payload?.displayName === 'string' ? payload.displayName.trim() : '';
      if (!displayName) {
        ack?.({ ok: false, error: 'Pseudo requis.' });
        return;
      }
      if (displayName.length > 20) {
        ack?.({ ok: false, error: 'Pseudo trop long (20 caractères max).' });
        return;
      }
      setDisplayName(currentUserId, displayName);
      ack?.({ ok: true, ...buildProfile(currentUserId) });
    });

    // Optional account upgrade: attach username + password to this guest account.
    socket.on('claim_account', async (payload: ClaimAccountPayload, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'claim_account', 6, 60_000)) {
        ack?.({ ok: false, error: 'Trop de tentatives. Patientez une minute.' });
        return;
      }
      const currentUserId = uid();
      const username = typeof payload?.username === 'string' ? payload.username : '';
      const password = typeof payload?.password === 'string' ? payload.password : '';
      try {
        const result = await claimAccount(currentUserId, username, password);
        if (!result.ok) {
          ack?.({ ok: false, error: result.error });
          return;
        }
        console.log(`[compte] ${currentUserId.slice(0, 8)} a réclamé le pseudo @${result.account?.username}`);
        ack?.({ ok: true, ...buildProfile(currentUserId) });
      } catch (err) {
        console.error('[compte] échec claim_account :', err);
        ack?.({ ok: false, error: 'Erreur interne.' });
      }
    });

    // Account recovery: log into an existing account and adopt its identity on
    // this connection/device. The client persists the returned token/userId.
    socket.on('login_account', async (payload: LoginAccountPayload, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'login_account', 10, 60_000)) {
        ack?.({ ok: false, error: 'Trop de tentatives. Patientez une minute.' });
        return;
      }
      const prevUserId = uid();
      const username = typeof payload?.username === 'string' ? payload.username : '';
      const password = typeof payload?.password === 'string' ? payload.password : '';

      try {
        const result = await loginAccount(username, password);
        if (!result.ok || !result.userId) {
          ack?.({ ok: false, error: result.error });
          return;
        }

        const nextUserId = result.userId;

        // If switching identity while seated in another room under the old guest id, leave cleanly.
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
        console.log(`[compte] connexion : socket ${socket.id} → user ${nextUserId.slice(0, 8)} (@${username})`);

        const profile = buildProfile(nextUserId);
        ack?.({
          ok: true,
          userId: nextUserId,
          deviceToken: result.deviceToken,
          displayName: result.displayName,
          ...profile,
        });

        // If recovered identity already belongs to an active room, reattach immediately.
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
        ack?.({ ok: false, error: 'Erreur interne.' });
      }
    });

    socket.on('create_room', (payload: CreateRoomPayload, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'create_room', 10, 60_000)) {
        ack?.({ ok: false, error: 'Trop de créations de salles. Patientez un instant.' });
        return;
      }
      const currentUserId = uid();
      const playerName = typeof payload?.playerName === 'string' ? payload.playerName.trim() : '';
      if (!playerName) {
        ack?.({ ok: false, error: 'Pseudo requis.' });
        return;
      }
      if (playerName.length > 20) {
        ack?.({ ok: false, error: 'Pseudo trop long (20 caractères max).' });
        return;
      }

      const visibility: RoomVisibility = payload?.visibility === 'public' ? 'public' : 'private';
      const roomCode = generateUniqueRoomCode(rooms);
      rooms[roomCode] = createEmptyRoom(roomCode, visibility);

      const hostTheme = resolveHostTableTheme(currentUserId, payload?.tableTheme);
      if (hostTheme) rooms[roomCode].tableTheme = hostTheme;

      const result = addPlayerToRoom(rooms[roomCode], currentUserId, playerName, socket.id);
      if (!result.ok) {
        delete rooms[roomCode];
        ack?.(result);
        return;
      }

      setDisplayName(currentUserId, playerName);
      socket.join(roomCode);
      ack?.({
        ok: true,
        playerId: currentUserId,
        roomCode,
        room: sanitizeRoomForClient(roomCode, currentUserId),
      });
      logRoomRoster(roomCode, `création par ${playerName} (${visibility})`);
      emitRoomState(io, roomCode);
    });

    socket.on('play_vs_bots', (payload: PlayVsBotsPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const rawName = typeof payload?.playerName === 'string' ? payload.playerName.trim() : '';
      const playerName = (rawName || getAccountStatus(currentUserId)?.displayName?.trim() || 'Joueur').slice(0, 20);
      const botCount = Number(payload?.botCount);

      if (![1, 2, 3].includes(botCount)) {
        ack?.({ ok: false, error: 'Choisissez 1, 2 ou 3 robots.' });
        return;
      }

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

      const result = createBotRoom(currentUserId, playerName, socket.id, botCount as 1 | 2 | 3);
      if (!result.ok || !result.roomCode) {
        ack?.({ ok: false, error: result.error ?? 'Impossible de créer la partie solo.' });
        return;
      }

      const soloTheme = resolveHostTableTheme(currentUserId);
      if (soloTheme && rooms[result.roomCode]) {
        rooms[result.roomCode].tableTheme = soloTheme;
      }

      setDisplayName(currentUserId, playerName);
      socket.join(result.roomCode);
      ack?.({
        ok: true,
        playerId: currentUserId,
        roomCode: result.roomCode,
        room: sanitizeRoomForClient(result.roomCode, currentUserId),
      });
      logRoomRoster(result.roomCode, `partie solo — ${playerName} + ${botCount} robot(s)`);
      emitRoomState(io, result.roomCode);
    });

    socket.on('add_bot_to_room', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room) {
        ack?.({ ok: false, error: 'Salle introuvable.' });
        return;
      }
      if (room.hostId !== currentUserId) {
        ack?.({ ok: false, error: "Seul l'hôte peut ajouter un robot." });
        return;
      }

      const result = addBotToRoom(roomCode);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }

      ack?.({ ok: true, room: sanitizeRoomForClient(roomCode, currentUserId) });
      logRoomRoster(roomCode, 'robot ajouté');
      emitRoomState(io, roomCode);
    });

    socket.on('join_room', (payload: JoinRoomPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const playerName = typeof payload?.playerName === 'string' ? payload.playerName.trim() : '';
      const roomCode = normalizeRoomCode(payload?.roomCode);
      if (!roomCode) {
        ack?.({ ok: false, code: 'room_not_found', error: 'Code de salle invalide (4 à 6 lettres).' });
        return;
      }
      if (!playerName) {
        ack?.({ ok: false, error: 'Pseudo requis.' });
        return;
      }
      if (playerName.length > 20) {
        ack?.({ ok: false, error: 'Pseudo trop long (20 caractères max).' });
        return;
      }

      const room = rooms[roomCode];
      if (!room) {
        ack?.({ ok: false, code: 'room_not_found', error: 'Salle introuvable. Vérifiez le code.' });
        return;
      }

      const result = addPlayerToRoom(room, currentUserId, playerName, socket.id);
      if (!result.ok) {
        if (result.code === 'room_full') {
          socket.emit('room_full', {
            roomCode,
            message: result.error ?? ROOM_FULL_MESSAGE,
            maxPlayers: MAX_PLAYERS,
          });
        }
        ack?.(result);
        return;
      }

      setDisplayName(currentUserId, playerName);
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
    });

    socket.on('quick_match', (payload: QuickMatchPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const rawName = typeof payload?.playerName === 'string' ? payload.playerName.trim() : '';
      const playerName = (rawName || getAccountStatus(currentUserId)?.displayName?.trim() || 'Joueur').slice(0, 20);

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

      const best = findBestJoinablePublicRoom(rooms);
      if (best) {
        const result = addPlayerToRoom(best, currentUserId, playerName, socket.id);
        if (!result.ok) {
          ack?.(result);
          return;
        }
        setDisplayName(currentUserId, playerName);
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
      setDisplayName(currentUserId, playerName);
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
      const list = listJoinablePublicRooms(rooms)
        .slice(0, PUBLIC_ROOMS_LIST_LIMIT)
        .map(summarizePublicRoom);
      ack?.({ ok: true, rooms: list, generatedAt: Date.now() });
    });

    socket.on('join_random_room', (payload: QuickMatchPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const rawName = typeof payload?.playerName === 'string' ? payload.playerName.trim() : '';
      const playerName = (rawName || getAccountStatus(currentUserId)?.displayName?.trim() || 'Joueur').slice(0, 20);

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
        setDisplayName(currentUserId, playerName);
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
      setDisplayName(currentUserId, playerName);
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
    });

    socket.on('start_game', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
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

      const result = startGame(roomCode);
      ack?.(sanitizeActionAck(result));
      if (result.ok) {
        logRoomRoster(roomCode, 'partie démarrée');
        emitRoomState(io, roomCode);
        scheduleAllPendingBots(roomCode);
      }
    });

    socket.on('play_card', (payload: PlayCardPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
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

      const result = playerPlayCard(roomCode, currentUserId, card);
      ack?.(sanitizeActionAck(result));
      if (result.ok) emitRoomState(io, roomCode);
    });

    socket.on('dump_all', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      if (!roomCode) {
        ack?.({ ok: false, error: 'Code de salle requis.' });
        return;
      }
      const result = playerDumpAll(roomCode, currentUserId);
      ack?.(sanitizeActionAck(result));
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

    // ── Phase 3: Tournaments ────────────────────────────────────────────────

    socket.on('create_tournament', (payload: CreateTournamentPayload, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'create_tournament', 5, 60_000)) {
        ack?.({ ok: false, error: 'Trop de créations de tournois. Patientez une minute.' });
        return;
      }
      const currentUserId = uid();
      const result = createTournament({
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
      const name = getAccountStatus(currentUserId)?.displayName?.trim() || 'Joueur';
      if (result.tournamentId) joinTournament(result.tournamentId, currentUserId, name);
      console.log(`[tournoi] créé : "${payload?.name}" (${payload?.format}) par ${currentUserId.slice(0, 8)}`);
      ack?.({
        ok: true,
        tournamentId: result.tournamentId,
        tournament: result.tournamentId ? getSnapshot(result.tournamentId) : null,
      });
    });

    socket.on('list_tournaments', (_payload: unknown, ack?: (res: unknown) => void) => {
      ack?.({ ok: true, tournaments: listTournaments(uid()) });
    });

    socket.on('join_tournament', (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const name = getAccountStatus(currentUserId)?.displayName?.trim() || 'Joueur';
      const result = joinTournament(payload?.tournamentId, currentUserId, name);
      ack?.(result);
    });

    socket.on('leave_tournament', (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      const result = leaveTournament(payload?.tournamentId, uid());
      ack?.(result);
    });

    socket.on('cancel_tournament', (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      const result = cancelTournament(payload?.tournamentId, uid());
      if (result.ok) console.log(`[tournoi] annulé : ${payload?.tournamentId}`);
      ack?.(result);
    });

    socket.on('start_tournament', (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      const result = startTournament(payload?.tournamentId, uid());
      if (result.ok) console.log(`[tournoi] démarré : ${payload?.tournamentId}`);
      ack?.(result);
    });

    socket.on('get_tournament', (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      const snapshot = getSnapshot(payload?.tournamentId);
      if (!snapshot) {
        ack?.({ ok: false, error: 'Tournoi introuvable.' });
        return;
      }
      ack?.({ ok: true, tournament: snapshot });
    });

    socket.on('restart_tournament_match', (payload: RestartMatchPayload, ack?: (res: unknown) => void) => {
      const result = restartMatch(payload?.tournamentId, payload?.matchId, uid());
      ack?.(result);
    });

    socket.on('join_tournament_match', (payload: JoinTournamentMatchPayload, ack?: (res: unknown) => void) => {
      const currentUserId = uid();
      const roomCode = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room || !room.players[currentUserId]) {
        ack?.({ ok: false, error: 'Match introuvable ou expiré.' });
        return;
      }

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

      clearSocketRateLimits(socket.id);
      const stillLive = getSocketIdByUser(currentUserId) === socket.id;
      unbindSocket(socket.id);
      if (!stillLive) return;

      for (const roomCode of Object.keys(rooms)) {
        if (!rooms[roomCode]?.players[currentUserId]) continue;

        const { updated, roomDeleted } = handleSocketDisconnect(roomCode, currentUserId);
        if (roomDeleted) {
          clearBotTimersForRoom(roomCode);
          logRoomRoster(roomCode, 'déconnexion (salle vide)');
        } else if (updated) {
          logRoomRoster(roomCode, 'déconnexion (grâce — reconnexion possible)');
          emitRoomState(io, roomCode);
        }
      }
    });
  });
}

export { rooms, sanitizeRoomForClient };
