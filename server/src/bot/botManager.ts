import {
  addPlayerToRoom,
  createEmptyRoom,
  generateUniqueRoomCode,
  isRoomFull,
  MAX_PLAYERS,
} from '../game/room.js';
import {
  playerDumpAll,
  playerPlayCard,
  removeRoom,
  rooms,
  setPostDealHook,
} from '../game/turnManager.js';
import type { BotDifficulty, RoomState } from '../types/game.js';
import { DEFAULT_BOT_DIFFICULTY, isBotDifficulty } from '../types/game.js';
import { decideBotAction } from './botBrain.js';
import {
  createBotDisplayName,
  createBotPlayer,
  createBotUserId,
  isBotUserId,
} from './botPlayer.js';

export { isBotUserId } from './botPlayer.js';

const pendingTimers = new Map<string, NodeJS.Timeout>();

function timerKey(roomCode: string, userId: string): string {
  return `${roomCode}::${userId}`;
}

function randomBotDelayMs(): number {
  return 1_000 + Math.floor(Math.random() * 2_000);
}

function clearBotTimer(roomCode: string, userId: string): void {
  const key = timerKey(roomCode, userId);
  const timer = pendingTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    pendingTimers.delete(key);
  }
}

/** Clears every pending bot timer for a room (game end / room removal). */
export function clearBotTimersForRoom(roomCode: string): void {
  const prefix = `${roomCode}::`;
  for (const key of [...pendingTimers.keys()]) {
    if (key.startsWith(prefix)) {
      clearTimeout(pendingTimers.get(key)!);
      pendingTimers.delete(key);
    }
  }
}

function roomHasBots(room: RoomState): boolean {
  return room.playerOrder.some((id) => isBotUserId(id));
}

function scheduleBotAction(roomCode: string, botId: string): void {
  const room = rooms[roomCode];
  if (!room || room.gamePhase !== 'playing') return;
  if (!isBotUserId(botId)) return;

  const action = decideBotAction(room, botId);
  if (!action) return;

  clearBotTimer(roomCode, botId);
  const delay = randomBotDelayMs();
  const timer = setTimeout(() => {
    pendingTimers.delete(timerKey(roomCode, botId));
    executeBotAction(roomCode, botId);
  }, delay);
  if (typeof timer.unref === 'function') timer.unref();
  pendingTimers.set(timerKey(roomCode, botId), timer);
}

function executeBotAction(roomCode: string, botId: string): void {
  const room = rooms[roomCode];
  if (!room || room.gamePhase !== 'playing') return;

  const action = decideBotAction(room, botId);
  if (!action) return;

  if (action.type === 'dump_all') {
    playerDumpAll(roomCode, botId);
  } else {
    playerPlayCard(roomCode, botId, action.card);
  }

  scheduleAllPendingBots(roomCode);
}

/** Schedules every bot that still needs to act in the current trick. */
export function scheduleAllPendingBots(roomCode: string): void {
  const room = rooms[roomCode];
  if (!room || room.gamePhase !== 'playing') return;
  if (!roomHasBots(room)) return;

  if (room.turn === null) {
    for (const id of room.playerOrder) {
      if (isBotUserId(id) && !room.players[id]?.eliminated) {
        scheduleBotAction(roomCode, id);
      }
    }
    return;
  }

  const turn = room.turn;
  if (turn.isResolving) return;
  // Pendant la résolution / la révélation d'un pli, aucun robot ne doit être
  // planifié : son timer de 1–3 s tirerait au milieu de l'animation.
  if (turn.phase === 'resolving' || turn.phase === 'revealing' || turn.phase === 'ended') return;

  if (turn.phase === 'waiting_leader' && isBotUserId(turn.leaderId)) {
    scheduleBotAction(roomCode, turn.leaderId);
    return;
  }

  if (turn.phase === 'others_responding' && turn.demandedSuit) {
    for (const id of room.playerOrder) {
      if (id === turn.leaderId) continue;
      if (!isBotUserId(id)) continue;
      if (room.players[id]?.eliminated) continue;
      if (turn.plays[id]) continue;
      scheduleBotAction(roomCode, id);
    }
  }
}

/** After deal, before triple-7 / first turn — bots may dump_all at game start. */
function evaluateBotsAfterDeal(roomCode: string): void {
  const room = rooms[roomCode];
  if (!room || !roomHasBots(room)) return;

  for (const botId of room.playerOrder) {
    if (!isBotUserId(botId)) continue;
    const action = decideBotAction(room, botId);
    if (action?.type === 'dump_all') {
      playerDumpAll(roomCode, botId);
      if (room.gamePhase === 'finished') return;
    }
  }
}

/** Turn / lifecycle hook — called from the socket layer after each game event. */
export function handleBotGameEvent(roomCode: string, event: string): void {
  if (event === 'game_over') {
    clearBotTimersForRoom(roomCode);
    return;
  }

  if (
    event === 'turn_started' ||
    event === 'card_played' ||
    event === 'turn_resolved' ||
    event === 'dump_all' ||
    event === 'game_replayed' ||
    event === 'triple_7_win'
  ) {
    scheduleAllPendingBots(roomCode);
  }
}

export interface CreateBotRoomResult {
  ok: boolean;
  error?: string;
  roomCode?: string;
  room?: RoomState;
}

/**
 * Creates a private room with the human host and N bots (1–3).
 * Host must start the game via the normal start_game flow.
 */
export function createBotRoom(
  hostUserId: string,
  hostName: string,
  hostSocketId: string,
  botCount: number,
  difficulty: BotDifficulty = DEFAULT_BOT_DIFFICULTY,
): CreateBotRoomResult {
  if (botCount < 1 || botCount > 3) {
    return { ok: false, error: 'Nombre de robots invalide (1 à 3).' };
  }
  if (1 + botCount > MAX_PLAYERS) {
    return { ok: false, error: 'Trop de joueurs pour une table (4 max).' };
  }

  const roomCode = generateUniqueRoomCode(rooms);
  const room = createEmptyRoom(roomCode, 'private');
  room.botDifficulty = isBotDifficulty(difficulty) ? difficulty : DEFAULT_BOT_DIFFICULTY;
  rooms[roomCode] = room;

  const hostResult = addPlayerToRoom(room, hostUserId, hostName, hostSocketId);
  if (!hostResult.ok) {
    delete rooms[roomCode];
    return { ok: false, error: hostResult.error };
  }
  room.hostId = hostUserId;

  for (let i = 0; i < botCount; i++) {
    const bot = createBotPlayer(createBotDisplayName(i), createBotUserId());
    room.players[bot.userId] = bot;
    room.playerOrder.push(bot.userId);
  }

  return { ok: true, roomCode, room };
}

/** Adds a single bot to a lobby room (host-only). Returns false when full or invalid. */
export function addBotToRoom(
  roomCode: string,
  difficulty?: BotDifficulty,
): { ok: boolean; error?: string } {
  const room = rooms[roomCode];
  if (!room) return { ok: false, error: 'Salle introuvable.' };
  if (room.gamePhase !== 'lobby') {
    return { ok: false, error: 'La partie est déjà en cours.' };
  }
  if (isRoomFull(room)) {
    return { ok: false, error: 'La salle est pleine (4 joueurs max).' };
  }
  if (difficulty && isBotDifficulty(difficulty)) {
    room.botDifficulty = difficulty;
  }

  const botIndex = room.playerOrder.filter((id) => isBotUserId(id)).length;
  const bot = createBotPlayer(createBotDisplayName(botIndex), createBotUserId());
  room.players[bot.userId] = bot;
  room.playerOrder.push(bot.userId);
  return { ok: true };
}

/** Returns true when the finished game should NOT be written to SQLite stats. */
export function shouldSkipStatsForRoom(room: RoomState): boolean {
  return room.playerOrder.some((id) => isBotUserId(id));
}

/** Runs bot actions synchronously until no bot needs to act (smoke tests). */
export function runBotsUntilIdle(roomCode: string, maxSteps = 30): void {
  for (let step = 0; step < maxSteps; step++) {
    const room = rooms[roomCode];
    if (!room || room.gamePhase !== 'playing') return;

    let acted = false;
    for (const botId of room.playerOrder) {
      if (!isBotUserId(botId)) continue;
      const action = decideBotAction(room, botId);
      if (!action) continue;

      acted = true;
      if (action.type === 'dump_all') {
        playerDumpAll(roomCode, botId);
      } else {
        playerPlayCard(roomCode, botId, action.card);
      }
      if (rooms[roomCode]?.gamePhase === 'finished') return;
      break;
    }

    if (!acted) return;
  }
}

/** Wire bot hooks into the game engine (call once at server startup). */
export function initBotManager(): void {
  setPostDealHook(evaluateBotsAfterDeal);
}

/** Tear down bot timers when a room is removed (wraps removeRoom if needed). */
export function teardownBotRoom(roomCode: string): void {
  clearBotTimersForRoom(roomCode);
  removeRoom(roomCode);
}
