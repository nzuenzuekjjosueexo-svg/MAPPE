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
  createTournament,
  getSnapshot,
  joinTournament,
  leaveTournament,
  listTournaments,
  reportMatchResult,
  restartMatch,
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

  if (Math.random() > chance) return;

  const sender =
    event === 'turn_resolved' && isBotId(winnerId)
      ? winnerId
      : bots[Math.floor(Math.random() * bots.length)];
  const emote = pool[Math.floor(Math.random() * pool.length)];

  // Petit délai : une réaction instantanée trahirait la machine.
  const delay = 700 + Math.floor(Math.random() * 1200);
  setTimeout(() => {
    if (!rooms[roomCode]) return;
    if (!consumeEmoteToken(sender)) return;
    const broadcast: EmoteBroadcast = { roomCode, userId: sender, emote, at: Date.now() };
    io.to(roomCode).emit('emote_received', broadcast);
  }, delay);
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
    const userId = user.userId;
    socket.data.userId = userId;
    bindSocket(socket.id, userId);

    console.log(
      `[socket] connecté : ${socket.id} → user ${userId.slice(0, 8)}` +
        `${isNew ? ' (nouveau)' : ''} (total: ${io.engine.clientsCount})`,
    );

    // The client persists these in localStorage so the same browser keeps its identity.
    socket.emit('authenticated', {
      userId,
      deviceToken: user.deviceToken,
      displayName: user.displayName,
      account: getAccountStatus(userId),
      stats: getStats(userId),
    });

    // True reconnection: if this user is still a member of a room (dropped mid-game),
    // reattach them — rejoin the Socket.io room, mark online, push a fresh snapshot.
    const existingRoom = findRoomByUserId(userId);
    if (existingRoom) {
      const reattached = reattachPlayer(existingRoom.code, userId, socket.id);
      if (reattached) {
        socket.join(existingRoom.code);
        logRoomRoster(existingRoom.code, `reconnexion de ${reattached.players[userId].name}`);
        // Resynchronisation COMPLÈTE pour le revenant : main, tour en cours,
        // scores, position dans l'arbre du tournoi. Événement dédié plutôt
        // qu'un simple `room_state` — le client doit pouvoir distinguer
        // « je reprends une partie en cours » d'un push d'état ordinaire, pour
        // couper ses animations en attente et repartir de l'état serveur.
        socket.emit('game_state_sync', buildGameStateSync(existingRoom.code, userId));
        // …puis l'état frais pour toute la table (le roster a changé).
        emitRoomState(io, existingRoom.code);
      }
    }

    /**
     * « Rejoindre ma partie » — ré-identification explicite depuis le menu.
     *
     * Filet de sécurité de la reconnexion automatique ci-dessus : si le socket
     * s'est rattaché mais que le client avait déjà quitté l'écran de jeu (ou
     * qu'il a rechargé la page vers l'accueil), ce handler lui rend sa table.
     * Idempotent : l'appeler sans partie en cours répond simplement `active: false`.
     */
    socket.on('rejoin_game', (_payload: unknown, ack?: (res: unknown) => void) => {
      const room = findRoomByUserId(userId);
      if (!room) {
        ack?.({ ok: true, active: false });
        return;
      }

      reattachPlayer(room.code, userId, socket.id);
      socket.join(room.code);
      const sync = buildGameStateSync(room.code, userId);
      ack?.({ ok: true, active: true, ...sync });
      logRoomRoster(room.code, `reprise manuelle de ${room.players[userId]?.name ?? userId}`);
      emitRoomState(io, room.code);
    });

    // Profile screen: return account status + lifetime stats on demand.
    socket.on('get_profile', (_payload: unknown, ack?: (res: unknown) => void) => {
      ack?.({ ok: true, ...buildProfile(userId) });
    });

    // ── Cosmétiques : dos de cartes, décors, skins ──────────────────────────

    /** Catalogue complet + état (débloqué / équipé) pour l'écran de personnalisation. */
    socket.on('get_cosmetics', (_payload: unknown, ack?: (res: unknown) => void) => {
      ack?.({ ok: true, ...buildCosmeticCatalogue(userId) });
    });

    /**
     * Équipe un cosmétique. Le déblocage est vérifié ICI : le client n'est
     * qu'une vitrine, il ne décide jamais de ce qui est accessible.
     * `id: null` sur un décor signifie « pas de préférence » (tirage au sort).
     */
    socket.on('select_cosmetic', (payload: SelectCosmeticPayload, ack?: (res: unknown) => void) => {
      const kind = payload?.kind as CosmeticKind | undefined;
      if (kind !== 'card_back' && kind !== 'table_theme' && kind !== 'skin') {
        ack?.({ ok: false, error: 'Type de cosmétique inconnu.' });
        return;
      }

      const level = getStats(userId).level;
      const id = payload?.id ?? null;
      const store = getStore();

      // Seul le décor accepte « aucune préférence ».
      if (id === null) {
        if (kind !== 'table_theme') {
          ack?.({ ok: false, error: 'Ce cosmétique ne peut pas être retiré.' });
          return;
        }
        store.setPreferredTableTheme(userId, null);
        ack?.({ ok: true, ...buildCosmeticCatalogue(userId) });
        return;
      }

      if (!findCosmetic(kind, id)) {
        ack?.({ ok: false, error: 'Cosmétique introuvable.' });
        return;
      }
      if (!isCosmeticUnlocked(kind, id, level)) {
        ack?.({ ok: false, error: 'Cosmétique pas encore débloqué.' });
        return;
      }

      if (kind === 'card_back' && isCardBackId(id)) {
        store.setCardBack(userId, id);
      } else if (kind === 'table_theme' && isTableTheme(id)) {
        store.setPreferredTableTheme(userId, id);
      } else if (kind === 'skin' && isSkinId(id)) {
        store.setSkin(userId, id);
      } else {
        ack?.({ ok: false, error: 'Cosmétique invalide.' });
        return;
      }

      invalidateCosmeticCache(userId);
      ack?.({ ok: true, ...buildCosmeticCatalogue(userId) });

      // Le cosmétique est PUBLIC : la table doit le voir changer immédiatement.
      const room = findRoomByUserId(userId);
      if (room) emitRoomState(io, room.code);
    });

    // Leaderboard: top N players by ELO (plain JSON). Defaults to 10.
    socket.on('list_leaderboard', (payload: { limit?: number } | undefined, ack?: (res: unknown) => void) => {
      const limit = typeof payload?.limit === 'number' ? payload.limit : 10;
      try {
        ack?.({ ok: true, leaderboard: getStore().getLeaderboard(limit) });
      } catch (err) {
        console.error('[classement] échec de lecture :', err);
        ack?.({ ok: false, error: 'Classement indisponible.' });
      }
    });

    // Edit display name from the profile screen (persisted).
    socket.on('set_display_name', (payload: SetDisplayNamePayload, ack?: (res: unknown) => void) => {
      const displayName = payload?.displayName?.trim();
      if (!displayName) {
        ack?.({ ok: false, error: 'Pseudo requis.' });
        return;
      }
      if (displayName.length > 20) {
        ack?.({ ok: false, error: 'Pseudo trop long (20 caractères max).' });
        return;
      }
      setDisplayName(userId, displayName);
      ack?.({ ok: true, ...buildProfile(userId) });
    });

    // Optional account upgrade: attach username + password to this guest account.
    socket.on('claim_account', (payload: ClaimAccountPayload, ack?: (res: unknown) => void) => {
      const username = typeof payload?.username === 'string' ? payload.username : '';
      const password = typeof payload?.password === 'string' ? payload.password : '';
      const result = claimAccount(userId, username, password);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      console.log(`[compte] ${userId.slice(0, 8)} a réclamé le pseudo @${result.account?.username}`);
      ack?.({ ok: true, account: result.account, stats: getStats(userId) });
    });

    // Account recovery: log into an existing account and adopt its identity on
    // this connection/device. The client persists the returned token/userId.
    socket.on('login_account', (payload: LoginAccountPayload, ack?: (res: unknown) => void) => {
      const username = typeof payload?.username === 'string' ? payload.username : '';
      const password = typeof payload?.password === 'string' ? payload.password : '';
      const result = loginAccount(username, password);
      if (!result.ok || !result.userId) {
        ack?.({ ok: false, error: result.error });
        return;
      }

      // Re-point this socket at the recovered identity for the rest of the session.
      socket.data.userId = result.userId;
      rebindSocket(socket.id, result.userId);
      // L'identité change : les cosmétiques mis en cache appartenaient à l'ancienne.
      invalidateCosmeticCache(userId);
      invalidateCosmeticCache(result.userId);
      console.log(`[compte] connexion : socket ${socket.id} → user ${result.userId.slice(0, 8)} (@${username})`);

      ack?.({
        ok: true,
        userId: result.userId,
        deviceToken: result.deviceToken,
        displayName: result.displayName,
        account: result.account,
        stats: getStats(result.userId),
      });
    });

    socket.on('create_room', (payload: CreateRoomPayload, ack?: (res: unknown) => void) => {
      const playerName = payload?.playerName?.trim();
      if (!playerName) {
        ack?.({ ok: false, error: 'Pseudo requis.' });
        return;
      }

      const visibility: RoomVisibility = payload?.visibility === 'public' ? 'public' : 'private';
      const roomCode = generateUniqueRoomCode(rooms);
      rooms[roomCode] = createEmptyRoom(roomCode, visibility);

      // Lot H : l'hôte impose son décor s'il l'a débloqué, sinon on garde le
      // décor tiré au sort par createEmptyRoom (rétrocompatible).
      const hostTheme = resolveHostTableTheme(userId, payload?.tableTheme);
      if (hostTheme) rooms[roomCode].tableTheme = hostTheme;

      const result = addPlayerToRoom(rooms[roomCode], userId, playerName, socket.id);
      if (!result.ok) {
        delete rooms[roomCode];
        ack?.(result);
        return;
      }

      setDisplayName(userId, playerName);
      socket.join(roomCode);
      ack?.({
        ok: true,
        playerId: userId,
        roomCode,
        room: sanitizeRoomForClient(roomCode, userId),
      });
      logRoomRoster(roomCode, `création par ${playerName} (${visibility})`);
      emitRoomState(io, roomCode);
    });

    socket.on('play_vs_bots', (payload: PlayVsBotsPayload, ack?: (res: unknown) => void) => {
      const playerName =
        payload?.playerName?.trim() || getAccountStatus(userId)?.displayName?.trim() || 'Joueur';
      const botCount = Number(payload?.botCount);

      if (![1, 2, 3].includes(botCount)) {
        ack?.({ ok: false, error: 'Choisissez 1, 2 ou 3 robots.' });
        return;
      }

      const existing = findRoomByUserId(userId);
      if (existing) {
        ack?.({
          ok: true,
          roomCode: existing.code,
          playerId: userId,
          room: sanitizeRoomForClient(existing.code, userId),
        });
        return;
      }

      const result = createBotRoom(userId, playerName, socket.id, botCount as 1 | 2 | 3);
      if (!result.ok || !result.roomCode) {
        ack?.({ ok: false, error: result.error ?? 'Impossible de créer la partie solo.' });
        return;
      }

      // Table solo = table personnelle : la préférence de décor s'y applique.
      const soloTheme = resolveHostTableTheme(userId);
      if (soloTheme && rooms[result.roomCode]) {
        rooms[result.roomCode].tableTheme = soloTheme;
      }

      setDisplayName(userId, playerName);
      socket.join(result.roomCode);
      ack?.({
        ok: true,
        playerId: userId,
        roomCode: result.roomCode,
        room: sanitizeRoomForClient(result.roomCode, userId),
      });
      logRoomRoster(result.roomCode, `partie solo — ${playerName} + ${botCount} robot(s)`);
      emitRoomState(io, result.roomCode);
    });

    socket.on('add_bot_to_room', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      const roomCode = payload?.roomCode?.trim().toUpperCase();
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room) {
        ack?.({ ok: false, error: 'Salle introuvable.' });
        return;
      }
      if (room.hostId !== userId) {
        ack?.({ ok: false, error: "Seul l'hôte peut ajouter un robot." });
        return;
      }

      const result = addBotToRoom(roomCode);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }

      ack?.({ ok: true, room: sanitizeRoomForClient(roomCode, userId) });
      logRoomRoster(roomCode, 'robot ajouté');
      emitRoomState(io, roomCode);
    });

    socket.on('join_room', (payload: JoinRoomPayload, ack?: (res: unknown) => void) => {
      const playerName = payload?.playerName?.trim();
      // Les codes sont dictés à l'oral : on tolère minuscules, espaces et tirets.
      const roomCode = normalizeRoomCode(payload?.roomCode);
      if (!roomCode) {
        ack?.({ ok: false, code: 'room_not_found', error: 'Code de salle invalide (4 à 6 lettres).' });
        return;
      }
      if (!playerName) {
        ack?.({ ok: false, error: 'Pseudo requis.' });
        return;
      }

      const room = rooms[roomCode];
      if (!room) {
        ack?.({ ok: false, code: 'room_not_found', error: 'Salle introuvable. Vérifiez le code.' });
        return;
      }

      const result = addPlayerToRoom(room, userId, playerName, socket.id);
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

      setDisplayName(userId, playerName);
      socket.join(roomCode);
      ack?.({
        ok: true,
        playerId: userId,
        roomCode,
        room: sanitizeRoomForClient(roomCode, userId),
      });
      logRoomRoster(roomCode, `${playerName} rejoint`);
      emitRoomState(io, roomCode);
      // A public room joined by code may now reach MIN_PLAYERS — (re)evaluate auto-start.
      evaluateAutoStart(roomCode);
    });

    // Quick Match: drop the player into the best joinable public lobby, or open
    // a fresh public room and wait for opponents. Auto-start handles the rest.
    socket.on('quick_match', (payload: QuickMatchPayload, ack?: (res: unknown) => void) => {
      const playerName =
        payload?.playerName?.trim() || getAccountStatus(userId)?.displayName?.trim() || 'Joueur';

      // Already in a room (e.g. double-tap or reconnect) — just return it.
      const existing = findRoomByUserId(userId);
      if (existing) {
        ack?.({
          ok: true,
          status: existing.gamePhase === 'lobby' ? 'waiting' : 'found',
          roomCode: existing.code,
          playerId: userId,
          room: sanitizeRoomForClient(existing.code, userId),
        });
        return;
      }

      const best = findBestJoinablePublicRoom(rooms);
      if (best) {
        const result = addPlayerToRoom(best, userId, playerName, socket.id);
        if (!result.ok) {
          ack?.(result);
          return;
        }
        setDisplayName(userId, playerName);
        socket.join(best.code);
        const snapshot = sanitizeRoomForClient(best.code, userId);
        ack?.({
          ok: true,
          status: 'found',
          roomCode: best.code,
          playerId: userId,
          playersNeeded: Math.max(0, MIN_PLAYERS - best.playerOrder.length),
          room: snapshot,
        });
        socket.emit('match_found', { roomCode: best.code, room: snapshot });
        logRoomRoster(best.code, `partie rapide — ${playerName} rejoint`);
        emitRoomState(io, best.code);
        evaluateAutoStart(best.code);
        return;
      }

      // No public lobby available — open a new one and wait.
      const roomCode = generateUniqueRoomCode(rooms);
      rooms[roomCode] = createEmptyRoom(roomCode, 'public');
      const result = addPlayerToRoom(rooms[roomCode], userId, playerName, socket.id);
      if (!result.ok) {
        delete rooms[roomCode];
        ack?.(result);
        return;
      }
      setDisplayName(userId, playerName);
      socket.join(roomCode);
      const playersNeeded = Math.max(0, MIN_PLAYERS - rooms[roomCode].playerOrder.length);
      const snapshot = sanitizeRoomForClient(roomCode, userId);
      ack?.({
        ok: true,
        status: 'waiting',
        roomCode,
        playerId: userId,
        playersNeeded,
        room: snapshot,
      });
      socket.emit('match_waiting', { roomCode, playersNeeded, room: snapshot });
      logRoomRoster(roomCode, `partie rapide — création par ${playerName}`);
      emitRoomState(io, roomCode);
    });

    // Cancel matchmaking: leave the public quick-match lobby and return Home.
    socket.on('cancel_quick_match', (_payload: unknown, ack?: (res: unknown) => void) => {
      const room = findRoomByUserId(userId);
      if (!room || room.visibility !== 'public' || room.gamePhase !== 'lobby') {
        ack?.({ ok: true });
        return;
      }

      const roomCode = room.code;
      const { updated, roomDeleted } = handlePlayerLeave(roomCode, userId);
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

    // ── Navigateur de tables publiques ──────────────────────────────────────
    // Pas de push : le client interroge cette liste tant que l'écran est monté.
    socket.on('list_public_rooms', (_payload: unknown, ack?: (res: unknown) => void) => {
      const list = listJoinablePublicRooms(rooms)
        .slice(0, PUBLIC_ROOMS_LIST_LIMIT)
        .map(summarizePublicRoom);
      ack?.({ ok: true, rooms: list, generatedAt: Date.now() });
    });

    // « Table au hasard » : tirage UNIFORME parmi les salles publiques joignables
    // (quick_match, lui, prend la plus remplie). Ouvre une table si aucune n'est libre.
    socket.on('join_random_room', (payload: QuickMatchPayload, ack?: (res: unknown) => void) => {
      const playerName =
        payload?.playerName?.trim() || getAccountStatus(userId)?.displayName?.trim() || 'Joueur';

      // Déjà dans une salle (double-tap / reconnexion) — la renvoyer telle quelle.
      const existing = findRoomByUserId(userId);
      if (existing) {
        ack?.({
          ok: true,
          status: 'found',
          roomCode: existing.code,
          playerId: userId,
          room: sanitizeRoomForClient(existing.code, userId),
        });
        return;
      }

      const candidates = listJoinablePublicRooms(rooms);
      const target =
        candidates.length > 0
          ? candidates[Math.floor(Math.random() * candidates.length)]
          : null;

      if (target) {
        const result = addPlayerToRoom(target, userId, playerName, socket.id);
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
        setDisplayName(userId, playerName);
        socket.join(target.code);
        const snapshot = sanitizeRoomForClient(target.code, userId);
        ack?.({
          ok: true,
          status: 'found',
          roomCode: target.code,
          playerId: userId,
          playersNeeded: Math.max(0, MIN_PLAYERS - target.playerOrder.length),
          room: snapshot,
        });
        logRoomRoster(target.code, `table au hasard — ${playerName} rejoint`);
        emitRoomState(io, target.code);
        evaluateAutoStart(target.code);
        return;
      }

      // Aucune table libre — en ouvrir une publique et attendre (même flux que quick_match).
      const roomCode = generateUniqueRoomCode(rooms);
      rooms[roomCode] = createEmptyRoom(roomCode, 'public');
      const result = addPlayerToRoom(rooms[roomCode], userId, playerName, socket.id);
      if (!result.ok) {
        delete rooms[roomCode];
        ack?.(result);
        return;
      }
      setDisplayName(userId, playerName);
      socket.join(roomCode);
      const snapshot = sanitizeRoomForClient(roomCode, userId);
      ack?.({
        ok: true,
        status: 'created',
        roomCode,
        playerId: userId,
        playersNeeded: Math.max(0, MIN_PLAYERS - rooms[roomCode].playerOrder.length),
        room: snapshot,
      });
      logRoomRoster(roomCode, `table au hasard — création par ${playerName}`);
      emitRoomState(io, roomCode);
    });

    socket.on('start_game', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      const room = rooms[payload?.roomCode];
      if (!room) {
        ack?.({ ok: false, error: 'Salle introuvable.' });
        return;
      }
      if (room.hostId !== userId) {
        ack?.({ ok: false, error: "Seul l'hôte peut démarrer la partie." });
        return;
      }

      const result = startGame(payload.roomCode);
      ack?.(sanitizeActionAck(result));
      if (result.ok) {
        logRoomRoster(payload.roomCode, 'partie démarrée');
        emitRoomState(io, payload.roomCode);
        scheduleAllPendingBots(payload.roomCode);
      }
    });

    // NOTE : le handler 'start_turn' a été SUPPRIMÉ (A.9). Il permettait à
    // n'importe quel client d'ouvrir un tour à tout moment — réinitialisant un
    // pli en cours ou sautant la chorégraphie de révélation. Le client ne
    // l'émet jamais ; l'enchaînement des plis est piloté par le serveur seul.

    socket.on('play_card', (payload: PlayCardPayload, ack?: (res: unknown) => void) => {
      const card = parseCard(payload.card);
      if (!card) {
        ack?.({ ok: false, error: 'Carte invalide.' });
        return;
      }

      const result = playerPlayCard(payload.roomCode, userId, card);
      ack?.(sanitizeActionAck(result));
      if (result.ok) emitRoomState(io, payload.roomCode);
    });

    socket.on('dump_all', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      const result = playerDumpAll(payload.roomCode, userId);
      ack?.(sanitizeActionAck(result));
      if (result.ok) emitRoomState(io, payload.roomCode);
    });

    socket.on('replay_game', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
      const roomCode = payload?.roomCode;
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room) {
        ack?.({ ok: false, error: 'Salle introuvable.' });
        return;
      }
      if (room.hostId !== userId) {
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
      const roomCode = payload?.roomCode?.trim().toUpperCase();
      if (!roomCode) {
        ack?.({ ok: false, error: 'Code de salle requis.' });
        return;
      }

      const room = rooms[roomCode];
      if (!room || !room.players[userId]) {
        socket.leave(roomCode);
        ack?.({ ok: true });
        return;
      }

      const { updated, roomDeleted } = handlePlayerLeave(roomCode, userId);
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
      const result = createTournament({
        name: payload?.name,
        format: payload?.format,
        maxPlayers: Number(payload?.maxPlayers),
        playersPerMatch: payload?.playersPerMatch != null ? Number(payload.playersPerMatch) : undefined,
        createdBy: userId,
      });
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      // Creator auto-registers so the lobby always has its host.
      const name = getAccountStatus(userId)?.displayName?.trim() || 'Joueur';
      if (result.tournamentId) joinTournament(result.tournamentId, userId, name);
      console.log(`[tournoi] créé : "${payload?.name}" (${payload?.format}) par ${userId.slice(0, 8)}`);
      ack?.({
        ok: true,
        tournamentId: result.tournamentId,
        tournament: result.tournamentId ? getSnapshot(result.tournamentId) : null,
      });
    });

    socket.on('list_tournaments', (_payload: unknown, ack?: (res: unknown) => void) => {
      ack?.({ ok: true, tournaments: listTournaments(userId) });
    });

    socket.on('join_tournament', (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      const name = getAccountStatus(userId)?.displayName?.trim() || 'Joueur';
      const result = joinTournament(payload?.tournamentId, userId, name);
      ack?.(result);
    });

    socket.on('leave_tournament', (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      const result = leaveTournament(payload?.tournamentId, userId);
      ack?.(result);
    });

    /**
     * Annulation par l'organisateur : détruit la session, libère les salles de
     * match (et donc leurs minuteurs) et renvoie tous les participants au menu
     * via l'événement `tournament_cancelled`.
     */
    socket.on('cancel_tournament', (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      const result = cancelTournament(payload?.tournamentId, userId);
      if (result.ok) console.log(`[tournoi] annulé : ${payload?.tournamentId}`);
      ack?.(result);
    });

    socket.on('start_tournament', (payload: TournamentActionPayload, ack?: (res: unknown) => void) => {
      const result = startTournament(payload?.tournamentId, userId);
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
      const result = restartMatch(payload?.tournamentId, payload?.matchId, userId);
      ack?.(result);
    });

    // The client enters a tournament match room it was invited into. Joins the
    // Socket.io room, marks itself online, and auto-starts once everyone is in.
    socket.on('join_tournament_match', (payload: JoinTournamentMatchPayload, ack?: (res: unknown) => void) => {
      const roomCode = payload?.roomCode?.trim().toUpperCase();
      const room = roomCode ? rooms[roomCode] : undefined;
      if (!room || !room.players[userId]) {
        ack?.({ ok: false, error: 'Match introuvable ou expiré.' });
        return;
      }

      reattachPlayer(roomCode, userId, socket.id);
      socket.join(roomCode);
      ack?.({ ok: true, roomCode, room: sanitizeRoomForClient(roomCode, userId) });
      emitRoomState(io, roomCode);

      // Auto-start the match once every assigned player has entered.
      const everyoneIn = room.playerOrder.every((id) => room.players[id]?.connected);
      if (room.gamePhase === 'lobby' && everyoneIn && room.playerOrder.length >= MIN_PLAYERS) {
        const result = startGame(roomCode);
        if (result.ok) {
          logRoomRoster(roomCode, 'match de tournoi démarré (tous présents)');
          emitRoomState(io, roomCode);
        }
      }
    });

    socket.on('disconnect', (reason) => {
      console.log(`[socket] déconnecté : ${socket.id} (${reason})`);

      // Only act on the drop if THIS socket is still the user's live connection.
      // (A reconnect may have already bound a newer socket to the same userId.)
      const stillLive = getSocketIdByUser(userId) === socket.id;
      unbindSocket(socket.id);
      if (!stillLive) return;

      for (const roomCode of Object.keys(rooms)) {
        if (!rooms[roomCode]?.players[userId]) continue;

        const { updated, roomDeleted } = handleSocketDisconnect(roomCode, userId);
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
