import { randomInt } from 'node:crypto';
import type {
  Card,
  JoinRoomResult,
  Player,
  RoomState,
  RoomVisibility,
  TableTheme,
} from '../types/game.js';
import { DEFAULT_BOT_DIFFICULTY, TABLE_THEMES } from '../types/game.js';
import { createDeck, shuffleDeck } from './cards.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const ROOM_FULL_MESSAGE = 'La salle est pleine (4 joueurs max).';
export const HAND_SIZE = 5;

/** Unambiguous alphabet (no I/O/0/1) for the short room codes. */
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Longueur des codes ÉMIS. Court = dictable au téléphone, tapable sans erreur. */
const ROOM_CODE_LENGTH = 4;
/**
 * Fenêtre ACCEPTÉE à la saisie. On génère du 4, mais on tolère jusqu'à 6 : les
 * codes de tournoi et d'éventuels salons importés peuvent être plus longs, et
 * refuser un code valide au motif qu'il fait 5 caractères serait absurde.
 */
export const ROOM_CODE_MIN_LENGTH = 4;
export const ROOM_CODE_MAX_LENGTH = 6;

const ROOM_CODE_RE = new RegExp(
  `^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_MIN_LENGTH},${ROOM_CODE_MAX_LENGTH}}$`,
);

/** Generates a random 4-letter room code (e.g. "QXTM"). */
export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Normalise un code saisi : majuscules, espaces et tirets retirés (les joueurs
 * dictent « Q X - T M »). Renvoie `null` si le résultat n'est pas un code
 * plausible — l'appelant répond alors « salle introuvable » sans toucher au
 * registre.
 */
export function normalizeRoomCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = input.trim().toUpperCase().replace(/[\s-]/g, '');
  return ROOM_CODE_RE.test(code) ? code : null;
}

/** Generates a room code guaranteed not to collide with an existing room. */
export function generateUniqueRoomCode(existing: Record<string, unknown>): string {
  let code = generateRoomCode();
  while (existing[code]) {
    code = generateRoomCode();
  }
  return code;
}

export function isRoomFull(room: RoomState): boolean {
  return room.playerOrder.length >= MAX_PLAYERS;
}

/** Tire un décor de table au hasard parmi ceux disponibles. */
export function pickRandomTableTheme(): TableTheme {
  return TABLE_THEMES[randomInt(0, TABLE_THEMES.length)];
}

/** Critère unique de « joignable publiquement » — partagé par le navigateur et le hasard. */
export function isJoinablePublicRoom(room: RoomState): boolean {
  return (
    room.visibility === 'public' &&
    room.gamePhase === 'lobby' &&
    !isRoomFull(room) &&
    !room.tournamentMatchId // les salles de match de tournoi ne sont pas ouvertes au public
  );
}

/** Toutes les salles publiques joignables, triées : la plus remplie d'abord, puis par code. */
export function listJoinablePublicRooms(
  registry: Record<string, RoomState>,
): RoomState[] {
  return Object.values(registry)
    .filter((r): r is RoomState => !!r && isJoinablePublicRoom(r))
    .sort((a, b) => b.playerOrder.length - a.playerOrder.length || a.code.localeCompare(b.code));
}

export const MATCHMAKING_TROPHY_BRACKET = 250;
export const MATCHMAKING_FALLBACK_AGE_MS = 10_000;

/**
 * Matchmaking: finds the BEST joinable public room — public, still in 'lobby',
 * not full — preferring the same trophy bracket (±250) and the most-filled room
 * (fastest to start), with graceful fallback if a lobby has waited >= 10s or
 * when no same-bracket lobby exists.
 */
export function findBestJoinablePublicRoom(
  registry: Record<string, RoomState>,
  playerTrophies?: number,
  nowMs = Date.now(),
): RoomState | null {
  const candidates = listJoinablePublicRooms(registry);
  if (candidates.length === 0) return null;
  if (typeof playerTrophies !== 'number' || !Number.isFinite(playerTrophies)) {
    return candidates[0];
  }

  const scored = candidates.map((room) => {
    const roomTrophies = typeof room.hostTrophies === 'number' ? room.hostTrophies : 0;
    const diff = Math.abs(roomTrophies - playerTrophies);
    const waitAge = typeof room.createdAt === 'number' ? nowMs - room.createdAt : 0;
    const inBracket = diff <= MATCHMAKING_TROPHY_BRACKET || waitAge >= MATCHMAKING_FALLBACK_AGE_MS;
    return { room, diff, inBracket };
  });

  scored.sort(
    (a, b) =>
      Number(b.inBracket) - Number(a.inBracket) ||
      b.room.playerOrder.length - a.room.playerOrder.length ||
      a.diff - b.diff ||
      a.room.code.localeCompare(b.room.code),
  );
  return scored[0]?.room ?? null;
}

/** Removes a player (by userId) from the room registry (lobby only — frees a slot). */
export function removePlayerFromRoom(room: RoomState, userId: string): boolean {
  if (!room.players[userId]) return false;

  delete room.players[userId];
  room.playerOrder = room.playerOrder.filter((id) => id !== userId);
  room.rematchReadyIds = room.rematchReadyIds.filter((id) => id !== userId);
  delete room.kickVotes[userId];
  for (const targetId of Object.keys(room.kickVotes)) {
    room.kickVotes[targetId] = room.kickVotes[targetId].filter((id) => id !== userId);
  }
  if (room.hostId === userId) {
    room.hostId = room.playerOrder[0] ?? '';
  }
  return true;
}

export function createEmptyRoom(
  code: string,
  visibility: RoomVisibility = 'private',
): RoomState {
  return {
    code,
    visibility,
    tableTheme: pickRandomTableTheme(),
    autoStart: null,
    hostId: '',
    players: {},
    playerOrder: [],
    deck: [],
    banque: [],
    leaderId: '',
    turn: null,
    gamePhase: 'lobby',
    winnerId: null,
    winReason: null,
    startedAt: null,
    resultRecorded: false,
    totalTurns: HAND_SIZE,
    unbeatenThrees: {},
    specialMove: null,
    botDifficulty: DEFAULT_BOT_DIFFICULTY,
    spectators: {},
    rematchReadyIds: [],
    seriesTarget: 1,
    seriesRound: 1,
    seriesScores: {},
    turnDurationSec: 40,
    allowQuickWins: true,
    playedCardsHistory: [],
    initialHands: {},
    trickHistory: [],
    postMatchInsights: undefined,
    kickVotes: {},
    createdAt: Date.now(),
    humanTelemetry: {},
    adaptiveBotProfile: null,
  };
}

export function addPlayerToRoom(
  room: RoomState,
  userId: string,
  name: string,
  socketId: string | null = null,
): JoinRoomResult {
  if (room.gamePhase !== 'lobby') {
    return { ok: false, error: 'La partie est déjà en cours.', code: 'game_started' };
  }
  if (isRoomFull(room)) {
    return { ok: false, error: ROOM_FULL_MESSAGE, code: 'room_full' };
  }
  if (room.players[userId]) {
    return { ok: false, error: 'Joueur déjà présent dans la salle.', code: 'already_joined' };
  }

  delete room.spectators[userId];

  room.players[userId] = {
    userId,
    socketId,
    name,
    hand: [],
    eliminated: false,
    connected: true,
    left: false,
  };
  room.playerOrder.push(userId);
  if (!room.hostId) {
    room.hostId = userId;
  }
  return { ok: true };
}

export function addSpectatorToRoom(
  room: RoomState,
  userId: string,
  name: string,
  socketId: string | null,
): { ok: boolean; error?: string } {
  if (room.players[userId] && !room.players[userId].left) {
    return { ok: false, error: 'Vous êtes déjà joueur à cette table.' };
  }
  if (Object.keys(room.spectators).length >= 20 && !room.spectators[userId]) {
    return { ok: false, error: 'Limite de spectateurs atteinte pour cette table.' };
  }
  room.spectators[userId] = {
    userId,
    name,
    socketId,
    joinedAt: room.spectators[userId]?.joinedAt ?? Date.now(),
  };
  return { ok: true };
}

export function removeSpectatorFromRoom(room: RoomState, userId: string): boolean {
  if (!room.spectators[userId]) return false;
  delete room.spectators[userId];
  return true;
}

export function dealHands(room: RoomState): { ok: boolean; error?: string } {
  const activeCount = room.playerOrder.length;
  if (activeCount < MIN_PLAYERS || activeCount > MAX_PLAYERS) {
    return {
      ok: false,
      error: `Il faut entre ${MIN_PLAYERS} et ${MAX_PLAYERS} joueurs.`,
    };
  }

  const deck = shuffleDeck(createDeck());
  const players: Record<string, Player> = {};

  for (const playerId of room.playerOrder) {
    players[playerId] = {
      ...room.players[playerId],
      hand: [],
      eliminated: false,
    };
  }

  // Distribution 3 + 2
  for (let round = 0; round < HAND_SIZE; round++) {
    for (const playerId of room.playerOrder) {
      const card = deck.pop();
      if (!card) {
        return { ok: false, error: 'Deck insuffisant pour distribuer.' };
      }
      players[playerId].hand.push(card);
    }
  }

  room.players = players;
  room.deck = deck;
  room.banque = [];
  room.leaderId = room.playerOrder[randomInt(0, room.playerOrder.length)];
  room.turn = null;
  room.gamePhase = 'playing';
  room.winnerId = null;
  room.winReason = null;
  room.startedAt = Date.now();
  room.resultRecorded = false;
  // Une nouvelle donne = une nouvelle fenêtre de coups spéciaux. Le compte de
  // plis vient de la main distribuée, jamais d'une constante figée ailleurs.
  room.totalTurns = HAND_SIZE;
  room.unbeatenThrees = {};
  room.specialMove = null;
  room.rematchReadyIds = [];
  room.playedCardsHistory = [];
  room.initialHands = Object.fromEntries(
    room.playerOrder.map((id) => [id, players[id]!.hand.map((c) => ({ ...c }))]),
  );
  room.trickHistory = [];
  room.postMatchInsights = undefined;
  room.kickVotes = {};
  room.humanTelemetry = {};

  return { ok: true };
}

export function getActivePlayerIds(room: RoomState): string[] {
  return room.playerOrder.filter((id) => !room.players[id]?.eliminated);
}

export function allHandsEmpty(room: RoomState): boolean {
  return getActivePlayerIds(room).every(
    (id) => room.players[id].hand.length === 0,
  );
}

export function getOtherPlayerIds(room: RoomState, leaderId: string): string[] {
  return getActivePlayerIds(room).filter((id) => id !== leaderId);
}
