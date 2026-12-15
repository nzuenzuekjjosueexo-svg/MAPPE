import type {
  Card,
  DumpAllResult,
  PlayCardResult,
  ResolveTurnResult,
  RoomState,
  TurnDurationSec,
  TurnState,
} from '../types/game.js';
import { analyzePostMatchInsights } from './postMatchCoach.js';
import {
  cardsEqual,
  compareRanks,
  findCardInHand,
  removeCardFromHand,
} from './cards.js';
import {
  createEmptyMatchTelemetry,
  recordHumanCardDecision,
  recordHumanDumpAllDecision,
} from '../bot/playerProfileAnalyzer.js';
import {
  allHandsEmpty,
  dealHands,
  getActivePlayerIds,
  getOtherPlayerIds,
  isRoomFull,
  removePlayerFromRoom,
  MAX_PLAYERS,
  MIN_PLAYERS,
} from './room.js';
import {
  determineTrickWinner,
  findLowestValidCard,
  getValidPlays,
} from './rules.js';
import {
  evaluateSpecialMove,
  isUnbeatenThree,
  recordUnbeatenThree,
} from './specialMoves.js';
import { serializeCard, serializePlays } from '../socket/serialize.js';
import type { GameResultInput } from '../db/types.js';

/** Global in-memory room registry keyed by room code */
export const rooms: Record<string, RoomState> = {};

/**
 * Persists a finished game. Injected by the socket layer (which owns the DB) to
 * keep the game engine decoupled from storage. No-op until wired.
 */
export type StatsRecorder = (result: GameResultInput) => void;

let recordStats: StatsRecorder = () => {};

export function setStatsRecorder(recorder: StatsRecorder): void {
  recordStats = recorder;
}

/** Temps de réponse des joueurs : 40 s (10 s d'origine + 30 s). */
export const TURN_RESPONSE_MS = 40_000;
export const TIMER_TICK_MS = 1_000;

/** Durée du compte à rebours de démarrage auto des salons publics / partie rapide. */
export const AUTO_START_COUNTDOWN_MS = 10_000;

/**
 * Durée de la chorégraphie serveur entre la résolution d'un pli et l'ouverture
 * du suivant. Budget PLANCHER : le client peut dépasser (mode Cinéma) — le
 * dépassement est absorbé par l'affichage `lastTrick` côté client jusqu'au
 * premier `card_played` du nouveau meneur.
 * Découpage cible : 3 retournements × 350 ms + mise en avant 1200 ms + glissement banque 350 ms.
 */
export const TRICK_REVEAL_MS = 2_600;

let trickRevealMs = TRICK_REVEAL_MS;

/** Override de la durée de révélation (tests / script de smoke). */
export function setTrickRevealMs(ms: number): void {
  trickRevealMs = Math.max(0, ms);
}

/**
 * Délai de grâce avant qu'un joueur déconnecté en pleine partie soit déclaré
 * forfait (sa main part à la banque, il est éliminé, l'adversaire progresse).
 *
 * 40 s : assez long pour un passage sous tunnel ou une bascule Wi-Fi → 4G,
 * assez court pour qu'une table à 4 ne reste pas suspendue à un joueur parti.
 * La partie N'EST PAS interrompue pendant ce délai : les autres continuent, et
 * le serveur joue la carte la plus basse à la place de l'absent si son tour
 * arrive (voir `resolveTurn`).
 */
export const RECONNECT_GRACE_MS = 40_000;

let reconnectGraceMs = RECONNECT_GRACE_MS;

/** Override the reconnection grace duration (tests use a short value). */
export function setReconnectGraceMs(ms: number): void {
  reconnectGraceMs = ms;
}

/** Durée de grâce effective, en ms (lue par la couche socket pour l'affichage). */
export function getReconnectGraceMs(): number {
  return reconnectGraceMs;
}

interface GraceEntry {
  timer: NodeJS.Timeout;
  /** Epoch ms d'expiration — diffusé au client pour son compte à rebours. */
  endsAt: number;
}

/**
 * Per-player grace timers, keyed by `${roomCode}::${userId}`. A timer fires once
 * if a mid-game player stays offline past the grace window; it's cancelled on
 * reconnect, explicit leave, game end, or room removal so nothing leaks.
 */
const graceTimers = new Map<string, GraceEntry>();

function graceKey(roomCode: string, userId: string): string {
  return `${roomCode}::${userId}`;
}

function startGraceTimer(roomCode: string, userId: string): number {
  clearGraceTimer(roomCode, userId);
  const timer = setTimeout(() => {
    handleGraceTimeout(roomCode, userId);
  }, reconnectGraceMs);
  // Don't keep the process alive solely for a pending grace timer.
  if (typeof timer.unref === 'function') timer.unref();
  const endsAt = Date.now() + reconnectGraceMs;
  graceTimers.set(graceKey(roomCode, userId), { timer, endsAt });
  return endsAt;
}

function clearGraceTimer(roomCode: string, userId: string): void {
  const key = graceKey(roomCode, userId);
  const entry = graceTimers.get(key);
  if (entry) {
    clearTimeout(entry.timer);
    graceTimers.delete(key);
  }
}

/**
 * Échéance de grâce d'un joueur, ou `null` s'il n'est pas en fenêtre de
 * reconnexion. Lue par le snapshot pour afficher « reconnexion… 27 s ».
 */
export function getGraceEndsAt(roomCode: string, userId: string): number | null {
  return graceTimers.get(graceKey(roomCode, userId))?.endsAt ?? null;
}

/** Clears every pending grace timer for a room (game end / room removal). */
function clearAllGraceTimersForRoom(roomCode: string): void {
  const prefix = `${roomCode}::`;
  for (const key of [...graceTimers.keys()]) {
    if (key.startsWith(prefix)) {
      clearTimeout(graceTimers.get(key)!.timer);
      graceTimers.delete(key);
    }
  }
}

export type TurnEventEmitter = (roomCode: string, event: string, payload: unknown) => void;

let emitTurnEvent: TurnEventEmitter = () => {};

export function setTurnEventEmitter(emitter: TurnEventEmitter): void {
  emitTurnEvent = emitter;
}

/** Optional hook after dealHands, before triple-7 check (bots may dump_all at game start). */
export type PostDealHook = (roomCode: string) => void;

let postDealHook: PostDealHook = () => {};

export function setPostDealHook(hook: PostDealHook): void {
  postDealHook = hook;
}

/**
 * Reports a finished tournament match's winner. Injected by the tournament
 * layer to keep the game engine decoupled. No-op until wired.
 */
export type TournamentResultReporter = (matchId: string, winnerUserId: string) => void;

let reportTournamentResult: TournamentResultReporter = () => {};

export function setTournamentResultReporter(reporter: TournamentResultReporter): void {
  reportTournamentResult = reporter;
}

function getRoom(roomCode: string): RoomState | null {
  return rooms[roomCode] ?? null;
}

function clearTurnTimers(turn: TurnState): void {
  if (turn.responseTimer) {
    clearTimeout(turn.responseTimer);
    turn.responseTimer = null;
  }
  if (turn.tickTimer) {
    clearInterval(turn.tickTimer);
    turn.tickTimer = null;
  }
  if (turn.revealTimer) {
    clearTimeout(turn.revealTimer);
    turn.revealTimer = null;
  }
  turn.timerEndsAt = null;
  turn.revealEndsAt = null;
}

/**
 * Fully disposes a room: clears any turn + auto-start timers and removes it from
 * the registry. Safe to call on a missing room. Used by the tournament layer to
 * tear down a finished match room without leaking timers.
 */
export function removeRoom(roomCode: string): void {
  const room = rooms[roomCode];
  if (!room) return;
  // Une révélation en attente doit être jouée AVANT la destruction, sinon
  // finishGame/recordGameStats/report tournoi seraient perdus.
  flushPendingReveal(room);
  if (room.turn) clearTurnTimers(room.turn);
  clearAutoStartTimers(room);
  clearAllGraceTimersForRoom(roomCode);
  delete rooms[roomCode];
}

/** Clears (and nulls) the auto-start countdown timers for a room. Safe to call when idle. */
export function clearAutoStartTimers(room: RoomState): void {
  if (!room.autoStart) return;
  if (room.autoStart.tickTimer) clearInterval(room.autoStart.tickTimer);
  if (room.autoStart.startTimer) clearTimeout(room.autoStart.startTimer);
  room.autoStart = null;
}

function autoStartSecondsLeft(room: RoomState): number {
  if (!room.autoStart) return 0;
  return Math.max(0, Math.ceil((room.autoStart.endsAt - Date.now()) / 1000));
}

function broadcastCountdown(roomCode: string): void {
  const room = getRoom(roomCode);
  if (!room?.autoStart) return;
  emitTurnEvent(roomCode, 'match_countdown', {
    roomCode,
    secondsLeft: autoStartSecondsLeft(room),
  });
}

function startAutoStartCountdown(roomCode: string): void {
  const room = getRoom(roomCode);
  if (!room) return;

  clearAutoStartTimers(room);
  room.autoStart = {
    endsAt: Date.now() + AUTO_START_COUNTDOWN_MS,
    tickTimer: null,
    startTimer: null,
  };

  room.autoStart.tickTimer = setInterval(() => {
    const current = getRoom(roomCode);
    if (!current?.autoStart || current.gamePhase !== 'lobby') {
      if (current?.autoStart) clearAutoStartTimers(current);
      return;
    }
    broadcastCountdown(roomCode);
  }, TIMER_TICK_MS);

  room.autoStart.startTimer = setTimeout(() => {
    const current = getRoom(roomCode);
    if (!current) return;
    clearAutoStartTimers(current);
    if (
      current.visibility === 'public' &&
      current.gamePhase === 'lobby' &&
      current.playerOrder.length >= MIN_PLAYERS
    ) {
      const result = startGame(roomCode);
      if (!result.ok) {
        console.error(`[match] démarrage auto ${roomCode} échoué : ${result.error}`);
      }
    }
  }, AUTO_START_COUNTDOWN_MS);

  broadcastCountdown(roomCode);
}

/**
 * Recomputes the auto-start countdown for a public lobby room after the roster
 * changes. Starts the countdown at MIN_PLAYERS, starts the game immediately when
 * full (MAX_PLAYERS), and cancels the countdown if the room drops below
 * MIN_PLAYERS. No-op (and clears any stray timers) for private/non-lobby rooms.
 * Guards against double-start: timers are cleared before startGame.
 */
export function evaluateAutoStart(roomCode: string): void {
  const room = getRoom(roomCode);
  if (!room) return;

  if (room.visibility !== 'public' || room.gamePhase !== 'lobby') {
    clearAutoStartTimers(room);
    return;
  }

  const count = room.playerOrder.length;

  if (isRoomFull(room)) {
    clearAutoStartTimers(room);
    const result = startGame(roomCode);
    if (!result.ok) {
      console.error(`[match] démarrage auto (salle pleine) ${roomCode} échoué : ${result.error}`);
    }
    return;
  }

  if (count >= MIN_PLAYERS) {
    if (!room.autoStart) startAutoStartCountdown(roomCode);
    return;
  }

  // Below the minimum — cancel any running countdown.
  if (room.autoStart) {
    clearAutoStartTimers(room);
    emitTurnEvent(roomCode, 'match_countdown_cancelled', { roomCode });
  }
}

function createInitialTurnState(leaderId: string, turnNumber: number): TurnState {
  return {
    phase: 'waiting_leader',
    leaderId,
    demandedSuit: null,
    plays: {},
    responseTimer: null,
    tickTimer: null,
    timerEndsAt: null,
    turnNumber,
    isResolving: false,
    revealTimer: null,
    revealEndsAt: null,
    revealWinnerId: null,
  };
}

function broadcastTimerTick(roomCode: string, turn: TurnState): void {
  if (!turn.timerEndsAt) return;
  const remainingMs = Math.max(0, turn.timerEndsAt - Date.now());
  emitTurnEvent(roomCode, 'timer_tick', {
    remainingMs,
    turnNumber: turn.turnNumber,
  });
}

function startResponseTimer(roomCode: string, room: RoomState): void {
  const turn = room.turn;
  if (!turn || turn.phase !== 'others_responding') return;

  const turnDurationSec: TurnDurationSec =
    room.turnDurationSec === 15 || room.turnDurationSec === 60 ? room.turnDurationSec : 40;
  const turnMs = turnDurationSec * 1000;

  clearTurnTimers(turn);
  turn.timerEndsAt = Date.now() + turnMs;

  turn.tickTimer = setInterval(() => {
    const currentRoom = getRoom(roomCode);
    const currentTurn = currentRoom?.turn;
    if (!currentTurn || currentTurn.phase !== 'others_responding') {
      if (currentTurn) clearTurnTimers(currentTurn);
      return;
    }
    broadcastTimerTick(roomCode, currentTurn);
  }, TIMER_TICK_MS);

  turn.responseTimer = setTimeout(() => {
    resolveTurn(roomCode);
  }, turnMs);

  emitTurnEvent(roomCode, 'timer_started', {
    durationMs: turnMs,
    endsAt: turn.timerEndsAt,
    turnNumber: turn.turnNumber,
  });
  broadcastTimerTick(roomCode, turn);
}

function allOthersResponded(room: RoomState): boolean {
  const turn = room.turn;
  if (!turn || !turn.demandedSuit) return false;

  const others = getOtherPlayerIds(room, turn.leaderId);
  return others.every((id) => turn.plays[id] !== undefined);
}

/** Ordre de retournement : meneur d'abord, puis l'ordre de table à partir de lui. */
function buildRevealOrder(
  room: RoomState,
  leaderId: string,
  plays: Record<string, Card>,
): string[] {
  const order = room.playerOrder;
  const start = order.indexOf(leaderId);
  const rotated = start >= 0
    ? [...order.slice(start), ...order.slice(0, start)]
    : [...order];
  return rotated.filter((id) => plays[id] !== undefined);
}

function finishGame(
  room: RoomState,
  winnerId: string,
  reason: RoomState['winReason'],
): void {
  if (room.turn) {
    clearTurnTimers(room.turn);
    room.turn.phase = 'ended';
  }
  // The game is over — no player can be "absent" anymore; drop any grace timers.
  clearAllGraceTimersForRoom(room.code);
  room.gamePhase = 'finished';
  room.winnerId = winnerId;
  room.winReason = reason;
  room.rematchReadyIds = [];

  if (winnerId && room.seriesTarget === 2) {
    room.seriesScores[winnerId] = (room.seriesScores[winnerId] ?? 0) + 1;
  }

  const remainingPlayers = room.playerOrder.filter((id) => !room.players[id]?.left);
  const maxSeriesScore = Math.max(0, ...Object.values(room.seriesScores));
  const seriesWonByScore =
    room.seriesTarget === 2 &&
    ((Boolean(winnerId) && (room.seriesScores[winnerId] ?? 0) >= 2) || maxSeriesScore >= 2);
  const seriesForfeitEnd = room.seriesTarget === 2 && remainingPlayers.length < MIN_PLAYERS;
  const isSeriesFinished = room.seriesTarget !== 2 || seriesWonByScore || seriesForfeitEnd;
  const seriesWinnerId =
    room.seriesTarget !== 2
      ? winnerId || null
      : seriesWonByScore
        ? Object.entries(room.seriesScores).find(([, s]) => s >= 2)?.[0] ?? (winnerId || null)
        : seriesForfeitEnd
          ? winnerId || remainingPlayers[0] || null
          : null;

  // Le coup spécial est décidé AVANT la persistance : ses transferts de
  // trophées font partie du même enregistrement de fin de partie.
  room.specialMove = evaluateSpecialMove(room, winnerId || null, reason);

  const playerNames: Record<string, string> = {};
  for (const [id, p] of Object.entries(room.players)) {
    playerNames[id] = p.name;
  }
  room.postMatchInsights = analyzePostMatchInsights({
    playerOrder: room.playerOrder,
    playerNames,
    winnerId,
    winReason: reason,
    specialMove: room.specialMove,
    allowQuickWins: room.allowQuickWins !== false,
    initialHands: room.initialHands ?? {},
    trickHistory: room.trickHistory ?? [],
  });

  recordGameStats(room, winnerId, reason, isSeriesFinished, seriesWinnerId);

  // Diffusé avant `game_over` : le client empile la mise en scène du coup
  // spécial puis l'écran de fin, dans cet ordre.
  if (room.specialMove) {
    emitTurnEvent(room.code, 'special_move', room.specialMove);
  }

  emitTurnEvent(room.code, 'game_over', {
    winnerId,
    reason,
    specialMove: room.specialMove,
    seriesTarget: room.seriesTarget,
    seriesRound: room.seriesRound ?? 1,
    seriesScores: room.seriesScores,
    isSeriesFinished,
    seriesWinnerId,
    postMatchInsights: room.postMatchInsights,
  });

  // Tournament hook: a match room reports its winner so the bracket/standings
  // advance. Guarded downstream against double-report. Runs AFTER game_over so
  // the final snapshot reaches players before the tournament tears the room down.
  if (room.tournamentMatchId && isSeriesFinished) {
    try {
      reportTournamentResult(room.tournamentMatchId, seriesWinnerId ?? winnerId);
    } catch (err) {
      console.error('[tournoi] échec du report du résultat de match :', err);
    }
  }
}

/**
 * Persists the just-finished game once. Guarded by `room.resultRecorded` so a
 * game is never double-counted (e.g. if finishGame is reached twice). Records
 * the result + per-participant rows and lets the recorder update aggregated
 * stats. Tolerates incomplete data (empty winnerId, missing users).
 */
function recordGameStats(
  room: RoomState,
  winnerId: string,
  reason: RoomState['winReason'],
  isSeriesFinished: boolean,
  seriesWinnerId: string | null,
): void {
  if (room.resultRecorded) return;
  room.resultRecorded = true;

  const participants = room.playerOrder.map((userId) => ({
    userId,
    placement: userId === winnerId ? 1 : null,
    eliminated: room.players[userId]?.eliminated ?? false,
  }));

  // Nothing meaningful to record (no players) — skip silently.
  if (participants.length === 0) return;

  const isBotMatch = room.playerOrder.some((id) => id.startsWith('bot_'));
  const result: GameResultInput = {
    roomCode: room.code,
    startedAt: room.startedAt,
    endedAt: Date.now(),
    winReason: reason,
    winnerUserId: winnerId || null,
    participants,
    specialMove: room.specialMove,
    isBotMatch,
    seriesTarget: room.seriesTarget,
    seriesRound: room.seriesRound ?? 1,
    isSeriesFinished,
    seriesWinnerUserId: seriesWinnerId,
    humanTelemetry: room.humanTelemetry ? { ...room.humanTelemetry } : undefined,
  };

  try {
    recordStats(result);
  } catch (err) {
    console.error('[stats] recordStats a échoué :', err);
  }
}

/**
 * Initializes a new trick for the current leader.
 * Leader must play first; the 10s timer starts only after the leader's card is played.
 */
export function startTurn(roomCode: string): { ok: boolean; error?: string; room?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) {
    return { ok: false, error: 'Salle introuvable.' };
  }
  if (room.gamePhase !== 'playing') {
    return { ok: false, error: 'La partie n\'est pas en cours.' };
  }

  const activeIds = getActivePlayerIds(room);
  if (activeIds.length === 0) {
    return { ok: false, error: 'Aucun joueur actif.' };
  }
  if (!activeIds.includes(room.leaderId)) {
    room.leaderId = activeIds[0];
  }

  if (room.turn) {
    clearTurnTimers(room.turn);
  }

  const turnNumber = (room.turn?.turnNumber ?? 0) + 1;
  room.turn = createInitialTurnState(room.leaderId, turnNumber);

  emitTurnEvent(roomCode, 'turn_started', {
    leaderId: room.leaderId,
    turnNumber,
    phase: room.turn.phase,
  });

  return { ok: true, room };
}

/**
 * Validates and records a card play.
 * Leader play sets demanded suit and starts the 10s timer for other players.
 */
export function playerPlayCard(
  roomCode: string,
  playerId: string,
  card: Card,
): PlayCardResult {
  const room = getRoom(roomCode);
  if (!room) {
    return { ok: false, error: 'Salle introuvable.' };
  }
  if (room.gamePhase !== 'playing') {
    return { ok: false, error: 'La partie n\'est pas en cours.' };
  }

  const turn = room.turn;
  if (!turn || turn.isResolving) {
    return { ok: false, error: 'Aucun tour actif.' };
  }
  if (turn.phase === 'resolving' || turn.phase === 'revealing' || turn.phase === 'ended') {
    return { ok: false, error: 'Révélation du pli en cours — patientez.' };
  }

  const player = room.players[playerId];
  if (!player || player.eliminated) {
    return { ok: false, error: 'Joueur invalide ou éliminé.' };
  }

  healActivePlayerConnection(roomCode, playerId);

  const cardIndex = findCardInHand(player.hand, card);
  if (cardIndex === -1) {
    return { ok: false, error: 'Carte absente de la main du joueur.' };
  }

  if (turn.plays[playerId]) {
    return { ok: false, error: 'Ce joueur a déjà joué ce tour.' };
  }

  // Leader phase
  if (playerId === turn.leaderId) {
    if (turn.phase !== 'waiting_leader') {
      return { ok: false, error: 'Le meneur a déjà joué ce tour.' };
    }

    if (!playerId.startsWith('bot_')) {
      if (!room.humanTelemetry) room.humanTelemetry = {};
      if (!room.humanTelemetry[playerId]) {
        room.humanTelemetry[playerId] = createEmptyMatchTelemetry();
      }
      recordHumanCardDecision(room.humanTelemetry[playerId], {
        card,
        isLeader: true,
        turnNumber: turn.turnNumber,
        canBeatCurrentBest: false,
        beatsCurrentBest: false,
      });
    }

    player.hand = removeCardFromHand(player.hand, card);
    turn.plays[playerId] = card;
    turn.demandedSuit = card.suit;
    turn.phase = 'others_responding';

    emitTurnEvent(roomCode, 'card_played', {
      playerId,
      card: serializeCard(card),
      isLeader: true,
      demandedSuit: turn.demandedSuit,
      turnNumber: turn.turnNumber,
    });

    const others = getOtherPlayerIds(room, turn.leaderId);
    if (others.length === 0) {
      const resolveResult = resolveTurn(roomCode);
      return {
        ok: true,
        room: resolveResult.room,
        turnResolved: resolveResult.ok,
      };
    }

    startResponseTimer(roomCode, room);

    if (allOthersResponded(room)) {
      const resolveResult = resolveTurn(roomCode);
      return {
        ok: true,
        room: resolveResult.room,
        turnResolved: resolveResult.ok,
      };
    }

    return { ok: true, room };
  }

  // Non-leader phase
  if (turn.phase !== 'others_responding') {
    return { ok: false, error: 'En attente du coup du meneur.' };
  }
  if (!turn.demandedSuit) {
    return { ok: false, error: 'Couleur demandée non définie.' };
  }

  const validPlays = getValidPlays(player.hand, turn.demandedSuit);
  const isValid = validPlays.some((c) => cardsEqual(c, card));
  if (!isValid) {
    return {
      ok: false,
      error: 'Coup illégal : vous devez suivre la couleur demandée si possible.',
    };
  }

  if (!playerId.startsWith('bot_')) {
    let bestInSuit: Card | null = null;
    for (const played of Object.values(turn.plays)) {
      if (played.suit !== turn.demandedSuit) continue;
      if (!bestInSuit || compareRanks(played.rank, bestInSuit.rank) > 0) {
        bestInSuit = played;
      }
    }
    const canBeatCurrentBest = Boolean(
      bestInSuit &&
        validPlays.some(
          (c) => c.suit === turn.demandedSuit && compareRanks(c.rank, bestInSuit!.rank) > 0,
        ),
    );
    const beatsCurrentBest = Boolean(
      bestInSuit &&
        card.suit === turn.demandedSuit &&
        compareRanks(card.rank, bestInSuit.rank) > 0,
    );
    if (!room.humanTelemetry) room.humanTelemetry = {};
    if (!room.humanTelemetry[playerId]) {
      room.humanTelemetry[playerId] = createEmptyMatchTelemetry();
    }
    recordHumanCardDecision(room.humanTelemetry[playerId], {
      card,
      isLeader: false,
      turnNumber: turn.turnNumber,
      canBeatCurrentBest,
      beatsCurrentBest,
    });
  }

  player.hand = removeCardFromHand(player.hand, card);
  turn.plays[playerId] = card;

  emitTurnEvent(roomCode, 'card_played', {
    playerId,
    card: null, // ← masqué jusqu'à la révélation (anti-triche)
    isLeader: false,
    demandedSuit: turn.demandedSuit,
    turnNumber: turn.turnNumber,
    handSize: player.hand.length,
  });

  if (allOthersResponded(room)) {
    const resolveResult = resolveTurn(roomCode);
    return {
      ok: true,
      room: resolveResult.room,
      turnResolved: resolveResult.ok,
    };
  }

  return { ok: true, room };
}

/**
 * Ends the current trick: AFK auto-plays, determines winner, moves cards to banque,
 * starts next turn or declares final winner.
 */
export function resolveTurn(roomCode: string): ResolveTurnResult {
  const room = getRoom(roomCode);
  if (!room) {
    return { ok: false, error: 'Salle introuvable.' };
  }

  const turn = room.turn;
  if (!turn) {
    return { ok: false, error: 'Aucun tour actif.' };
  }

  if (turn.isResolving) {
    return { ok: false, error: 'Résolution déjà en cours.' };
  }

  if (turn.phase === 'waiting_leader') {
    return { ok: false, error: 'Le meneur n\'a pas encore joué.' };
  }

  if (!turn.demandedSuit || !turn.plays[turn.leaderId]) {
    return { ok: false, error: 'Tour incomplet : carte du meneur manquante.' };
  }

  turn.isResolving = true;
  turn.phase = 'resolving';
  clearTurnTimers(turn);

  const demandedSuit = turn.demandedSuit;
  const others = getOtherPlayerIds(room, turn.leaderId);

  for (const otherId of others) {
    if (turn.plays[otherId]) continue;

    const other = room.players[otherId];
    const autoCard = findLowestValidCard(other.hand, demandedSuit);
    if (!autoCard) {
      turn.isResolving = false;
      turn.phase = 'others_responding';
      return {
        ok: false,
        error: `Impossible d'auto-jouer pour le joueur ${otherId}.`,
      };
    }

    other.hand = removeCardFromHand(other.hand, autoCard);
    turn.plays[otherId] = autoCard;

    emitTurnEvent(roomCode, 'card_auto_played', {
      playerId: otherId,
      card: null, // ← masqué : tout est révélé juste après par turn_resolved
      demandedSuit,
      turnNumber: turn.turnNumber,
    });
  }

  const { winnerId, winningCard } = determineTrickWinner(
    turn.plays,
    demandedSuit,
    turn.leaderId,
  );

  const playedCards = Object.values(turn.plays);
  room.banque.push(...playedCards);
  room.playedCardsHistory.push(...playedCards);

  const previousLeaderId = turn.leaderId;
  room.leaderId = winnerId;

  if (!room.trickHistory) room.trickHistory = [];
  room.trickHistory.push({
    turnNumber: turn.turnNumber,
    leaderId: previousLeaderId,
    demandedSuit,
    winnerId,
    winningCard: { ...winningCard },
    plays: Object.fromEntries(
      Object.entries(turn.plays).map(([pid, card]) => [pid, { ...card }]),
    ),
  });

  // Coups spéciaux : un pli remporté au 3 PAR LE MENEUR est un « 3 imbattu ».
  // On l'enregistre à chaque tour ; c'est la fin de partie qui décidera s'il
  // ouvre une Kora, une Rafale ou un Carnage (voir game/specialMoves.ts).
  if (isUnbeatenThree(winnerId, previousLeaderId, winningCard)) {
    recordUnbeatenThree(room, winnerId, turn.turnNumber);
  }

  turn.isResolving = false;
  turn.phase = 'revealing';
  turn.revealWinnerId = winnerId;
  turn.revealEndsAt = Date.now() + trickRevealMs;

  const gameEnding = allHandsEmpty(room);

  emitTurnEvent(roomCode, 'turn_resolved', {
    trickWinnerId: winnerId,
    winningCard: serializeCard(winningCard),
    demandedSuit,
    plays: serializePlays(turn.plays),
    previousLeaderId,
    turnNumber: turn.turnNumber,
    banqueSize: room.banque.length,
    // ── nouveaux champs (chorégraphie client) ──
    revealOrder: buildRevealOrder(room, previousLeaderId, turn.plays),
    revealMs: trickRevealMs,
    revealEndsAt: turn.revealEndsAt,
    nextLeaderId: winnerId,
    gameEnding,
  });

  // Un émetteur d'événement peut avoir déclenché une fin de partie / une
  // destruction de salle en cascade : ne planifier que si l'on est toujours en
  // révélation sur ce même tour.
  if (room.turn === turn && turn.phase === 'revealing') {
    const scheduledTurnNumber = turn.turnNumber;
    turn.revealTimer = setTimeout(() => {
      finalizeTrick(roomCode, scheduledTurnNumber);
    }, trickRevealMs);
    if (typeof turn.revealTimer.unref === 'function') turn.revealTimer.unref();
  }

  return {
    ok: true,
    room,
    trickWinnerId: winnerId,
    gameOver: false, // ← plus jamais true : la fin est différée
    revealing: true,
    pendingGameOver: gameEnding,
  };
}

/**
 * Fin de la phase 'revealing' : enchaîne sur le pli suivant ou clôt la partie.
 * Idempotente et garde-fou : ne fait rien si la salle a disparu, si la partie
 * s'est terminée autrement (abandon, dump_all) ou si un autre tour a démarré.
 */
function finalizeTrick(roomCode: string, expectedTurnNumber: number): void {
  const room = getRoom(roomCode);
  if (!room) return;

  const turn = room.turn;
  if (!turn) return;
  if (turn.phase !== 'revealing') return; // déjà finalisé / partie finie
  if (turn.turnNumber !== expectedTurnNumber) return; // tour obsolète

  if (turn.revealTimer) {
    clearTimeout(turn.revealTimer);
    turn.revealTimer = null;
  }
  turn.revealEndsAt = null;

  if (room.gamePhase !== 'playing') return;

  const winnerId = turn.revealWinnerId ?? room.leaderId;

  // Recalculé ICI (et non au resolve) : un abandon pendant la révélation a pu
  // vider une main supplémentaire (foldAndEliminate pousse la main en banque).
  if (allHandsEmpty(room)) {
    finishGame(room, winnerId, 'last_trick');
    return;
  }

  const next = startTurn(roomCode);
  if (!next.ok) {
    console.error(`[pli] enchaînement impossible sur ${roomCode} : ${next.error}`);
  }
}

/**
 * Exécute immédiatement la fin de révélation en attente (si elle existe) avant
 * une destruction de salle, pour que finishGame/recordGameStats/report tournoi
 * ne soient jamais perdus.
 */
function flushPendingReveal(room: RoomState): void {
  if (room.turn?.phase === 'revealing') {
    finalizeTrick(room.code, room.turn.turnNumber);
  }
}

/**
 * "Tout déposer" — allowed at game start (before first turn) or when player is leader at turn start.
 */
export function playerDumpAll(roomCode: string, playerId: string): DumpAllResult {
  const room = getRoom(roomCode);
  if (!room) {
    return { ok: false, error: 'Salle introuvable.' };
  }
  if (room.gamePhase !== 'playing') {
    return { ok: false, error: 'La partie n\'est pas en cours.' };
  }
  if (room.allowQuickWins === false) {
    return {
      ok: false,
      error: 'Les victoires rapides (Tout déposer / Triple 7) sont désactivées dans cette variante « Plis purs ».',
    };
  }

  const player = room.players[playerId];
  if (!player || player.eliminated) {
    return { ok: false, error: 'Joueur invalide ou éliminé.' };
  }

  healActivePlayerConnection(roomCode, playerId);

  if (room.turn?.phase === 'revealing' || room.turn?.phase === 'resolving') {
    return { ok: false, error: 'Révélation du pli en cours — patientez.' };
  }

  const atGameStart = room.turn === null;
  const atOwnTurnStart =
    room.turn?.phase === 'waiting_leader' && room.turn.leaderId === playerId;

  if (!atGameStart && !atOwnTurnStart) {
    return {
      ok: false,
      error: 'Tout déposer uniquement au début de partie ou au début de votre tour.',
    };
  }

  if (player.hand.length !== 5) {
    return { ok: false, error: 'Tout déposer requiert exactement 5 cartes en main.' };
  }

  const dumpedCards = [...player.hand];
  const sum = dumpedCards.reduce((s, c) => s + c.rank, 0);
  if (!playerId.startsWith('bot_')) {
    if (!room.humanTelemetry) room.humanTelemetry = {};
    if (!room.humanTelemetry[playerId]) {
      room.humanTelemetry[playerId] = createEmptyMatchTelemetry();
    }
    recordHumanDumpAllDecision(room.humanTelemetry[playerId], sum <= 21);
  }
  room.banque.push(...dumpedCards);
  player.hand = [];

  if (sum <= 21) {
    if (room.turn) clearTurnTimers(room.turn);
    emitTurnEvent(roomCode, 'dump_all', { playerId, sum, won: true, cards: dumpedCards });
    finishGame(room, playerId, 'dump_all');
    return { ok: true, room, won: true };
  }

  player.eliminated = true;
  emitTurnEvent(roomCode, 'dump_all', {
    playerId,
    sum,
    won: false,
    eliminated: true,
    cards: dumpedCards,
  });

  const active = getActivePlayerIds(room);
  if (active.length === 0) {
    if (room.turn) clearTurnTimers(room.turn);
    finishGame(room, '', 'dump_all');
    return { ok: true, room, eliminated: true };
  }
  if (active.length === 1) {
    if (room.turn) clearTurnTimers(room.turn);
    finishGame(room, active[0], 'dump_all');
    return { ok: true, room, eliminated: true };
  }

  if (room.leaderId === playerId) {
    room.leaderId = active[0];
  }

  if (allHandsEmpty(room)) {
    finishGame(room, room.leaderId, 'last_trick');
    return { ok: true, room, eliminated: true };
  }

  if (atGameStart || (room.turn && room.turn.leaderId === playerId)) {
    room.turn = null;
    startTurn(roomCode);
  }

  return { ok: true, room, eliminated: true };
}

/**
 * Manual "Triple 7" declaration: a player holding three 7s in hand chooses to
 * announce them before playing them away to claim the win.
 */
export function playerDeclareTriple7(roomCode: string, playerId: string): DumpAllResult {
  const room = getRoom(roomCode);
  if (!room) {
    return { ok: false, error: 'Salle introuvable.' };
  }
  if (room.gamePhase !== 'playing') {
    return { ok: false, error: "La partie n'est pas en cours." };
  }
  if (room.allowQuickWins === false) {
    return {
      ok: false,
      error: 'Les victoires rapides (Tout déposer / Triple 7) sont désactivées dans cette variante « Plis purs ».',
    };
  }

  const player = room.players[playerId];
  if (!player || player.eliminated) {
    return { ok: false, error: 'Joueur invalide ou éliminé.' };
  }

  healActivePlayerConnection(roomCode, playerId);

  if (
    room.turn?.phase === 'revealing' ||
    room.turn?.phase === 'resolving' ||
    room.turn?.phase === 'ended'
  ) {
    return { ok: false, error: 'Révélation du pli en cours — patientez.' };
  }

  if (room.turn?.plays[playerId]) {
    return { ok: false, error: 'Vous avez déjà joué votre carte pour ce pli.' };
  }

  const sevens = player.hand.filter((c) => c.rank === 7);
  if (sevens.length < 3) {
    return { ok: false, error: 'Il faut détenir trois 7 en main pour annoncer un Triple 7.' };
  }

  if (room.turn) clearTurnTimers(room.turn);
  emitTurnEvent(roomCode, 'triple_7_win', {
    winnerId: playerId,
    cards: sevens.slice(0, 3),
  });
  finishGame(room, playerId, 'triple_7');
  return { ok: true, room, won: true };
}

/**
 * Legacy helper kept for explicit server calls/tests; no longer auto-triggered on deal.
 */
export function applyTriple7WinIfAny(roomCode: string): string | null {
  const room = getRoom(roomCode);
  if (!room) return null;

  for (const playerId of getActivePlayerIds(room)) {
    const sevens = room.players[playerId].hand.filter((c) => c.rank === 7);
    if (sevens.length >= 3) {
      emitTurnEvent(roomCode, 'triple_7_win', {
        winnerId: playerId,
        cards: sevens.slice(0, 3),
      });
      finishGame(room, playerId, 'triple_7');
      return playerId;
    }
  }
  return null;
}

/**
 * Folds an active mid-game player's hand into the banque, marks them eliminated,
 * reassigns leadership if they held it, then resolves/continues the game so it
 * never stalls. Shared end-of-game checks finish the game when ≤ 1 player remains
 * (which also reports a tournament-match winner via finishGame). Assumes the room
 * is in the 'playing' phase. No-op if the player is already gone/eliminated.
 */
function foldAndEliminate(room: RoomState, playerId: string): void {
  const player = room.players[playerId];
  if (!player || player.eliminated) return;

  const turn = room.turn;
  const wasWaitingLeader =
    !!turn &&
    !turn.isResolving &&
    turn.phase === 'waiting_leader' &&
    turn.leaderId === playerId;

  player.eliminated = true;
  player.connected = false;
  if (player.hand.length > 0) {
    room.banque.push(...player.hand);
    player.hand = [];
  }

  const active = getActivePlayerIds(room);

  // Everyone gone, or a single survivor — end the game (and report if a match).
  if (active.length === 0) {
    finishGame(room, '', 'last_trick');
    return;
  }
  if (active.length === 1) {
    finishGame(room, active[0], 'last_trick');
    return;
  }

  // Hand the lead to the next active player if the abandoner held it.
  if (room.leaderId === playerId) {
    room.leaderId = active[0];
  }

  // Between turns: the next startTurn will pick up room.leaderId.
  if (!turn) return;

  if (wasWaitingLeader) {
    // The leader vanished before opening the trick — start a fresh turn so the
    // new leader can play and the game proceeds.
    room.turn = null;
    startTurn(room.code);
    return;
  }

  // A trick is in progress: removing this player may complete the round of
  // responses (they're no longer an awaited responder). Resolve if so; otherwise
  // the existing response timer will resolve on time.
  if (!turn.isResolving && turn.phase === 'others_responding' && allOthersResponded(room)) {
    resolveTurn(room.code);
  }
}

/**
 * Grace-window expiry: a mid-game player stayed offline past RECONNECT_GRACE_MS.
 * Treats them as having abandoned (fold + eliminate, reassign leader, continue
 * or finish) and notifies the table. Guarded so a reconnect/leave/game-end that
 * already happened makes this a safe no-op.
 */
function healActivePlayerConnection(roomCode: string, userId: string): boolean {
  const room = getRoom(roomCode);
  const player = room?.players[userId];
  if (!room || !player || player.left || player.eliminated) return false;

  const hadGraceTimer = graceTimers.has(graceKey(roomCode, userId));
  const wasOffline = !player.connected;
  clearGraceTimer(roomCode, userId);

  if (!wasOffline && !hadGraceTimer) return false;

  player.connected = true;
  emitTurnEvent(roomCode, 'player_reconnected', { userId, name: player.name });
  return true;
}

function handleGraceTimeout(roomCode: string, userId: string): void {
  clearGraceTimer(roomCode, userId);

  const room = getRoom(roomCode);
  if (!room) return;
  if (room.gamePhase !== 'playing') return;

  const player = room.players[userId];
  if (!player) return;
  if (player.connected) return; // reconnected within the grace window
  if (player.eliminated || player.left) return; // already out via another path
  if (player.socketId !== null) {
    // Le joueur possède déjà une socket active — on répare l'état au lieu de le déclarer forfait.
    player.connected = true;
    emitTurnEvent(roomCode, 'player_reconnected', { userId, name: player.name });
    return;
  }

  const name = player.name;
  foldAndEliminate(room, userId);

  // Broadcast last so the room_state piggybacked on this event reflects the drop
  // (safe no-op if the room was torn down, e.g. a finished tournament match).
  // `reason: 'forfait'` distingue l'abandon réseau d'un départ volontaire : la
  // déduction de trophées est celle d'une défaite, appliquée par recordGameStats
  // lorsque la partie se termine juste après (voir finishGame).
  emitTurnEvent(roomCode, 'player_timed_out', { userId, name, reason: 'forfait' });
}

/**
 * Removes a player from the room (lobby/finished) or marks them out mid-game (playing).
 * Used for explicit leave and socket disconnect.
 */
export function handlePlayerLeave(
  roomCode: string,
  playerId: string,
): { updated: boolean; roomDeleted: boolean } {
  const room = getRoom(roomCode);
  if (!room || !room.players[playerId]) {
    return { updated: false, roomDeleted: false };
  }

  // An explicit leave is final — drop any pending grace timer for this player.
  clearGraceTimer(roomCode, playerId);

  if (room.gamePhase === 'lobby' || room.gamePhase === 'finished') {
    flushPendingReveal(room);
    removePlayerFromRoom(room, playerId);
    if (room.playerOrder.length === 0) {
      if (room.turn) clearTurnTimers(room.turn);
      clearAutoStartTimers(room);
      clearAllGraceTimersForRoom(roomCode);
      delete rooms[roomCode];
      return { updated: true, roomDeleted: true };
    }
    // Public lobby: recompute the auto-start countdown (may cancel below MIN).
    evaluateAutoStart(roomCode);
    return { updated: true, roomDeleted: false };
  }

  const player = room.players[playerId];
  player.connected = false;
  // Départ volontaire en pleine partie : définitif, contrairement à une coupure.
  player.left = true;

  foldAndEliminate(room, playerId);

  return { updated: true, roomDeleted: false };
}

/** Finds the room a userId currently belongs to (for reconnection), if any. */
export function findRoomByUserId(userId: string): RoomState | null {
  for (const code of Object.keys(rooms)) {
    const player = rooms[code]?.players[userId];
    // Un joueur parti volontairement n'est plus « en salle » : ni la
    // reconnexion ni le matchmaking ne doivent le ramener à cette table.
    if (player && !player.left) return rooms[code];
  }
  return null;
}

/** Finds a room where userId is currently a spectator. */
export function findSpectatingRoomByUserId(userId: string): RoomState | null {
  for (const code of Object.keys(rooms)) {
    if (rooms[code]?.spectators[userId]) return rooms[code];
  }
  return null;
}

/**
 * Socket-drop handler (NOT an explicit leave). Grants a grace period for
 * reconnection: mid-game players are only marked offline (never eliminated),
 * so they can reattach and recover their hand/turn position. Lobby/finished
 * players are removed to free the slot (reasonable cleanup).
 */
export function handleSocketDisconnect(
  roomCode: string,
  userId: string,
  expectedSocketId?: string,
): { updated: boolean; roomDeleted: boolean; graceEndsAt?: number } {
  const room = getRoom(roomCode);
  const player = room?.players[userId];
  if (!room || !player || player.left) {
    return { updated: false, roomDeleted: false };
  }

  // Si une socket plus récente est déjà attachée à ce joueur, ignorer la fermeture d'une ancienne socket.
  if (expectedSocketId && player.socketId && player.socketId !== expectedSocketId) {
    return { updated: false, roomDeleted: false };
  }

  if (room.gamePhase === 'lobby' || room.gamePhase === 'finished') {
    flushPendingReveal(room);
    clearGraceTimer(roomCode, userId);
    removePlayerFromRoom(room, userId);
    if (room.playerOrder.length === 0) {
      if (room.turn) clearTurnTimers(room.turn);
      clearAutoStartTimers(room);
      clearAllGraceTimersForRoom(roomCode);
      delete rooms[roomCode];
      return { updated: true, roomDeleted: true };
    }
    // Public lobby: recompute the auto-start countdown (may cancel below MIN).
    evaluateAutoStart(roomCode);
    return { updated: true, roomDeleted: false };
  }

  player.connected = false;
  player.socketId = null;
  // Start the grace window: if they don't reconnect in time they're folded out
  // so the game can't stall forever (waiting_leader pause, awaited response…).
  const graceEndsAt = startGraceTimer(roomCode, userId);

  // La table apprend qu'un joueur est en train de se reconnecter, et jusqu'à
  // quand — sans cela, l'attente ressemble à un plantage.
  emitTurnEvent(roomCode, 'player_disconnected', {
    userId,
    name: player.name,
    graceEndsAt,
    graceMs: reconnectGraceMs,
  });

  return { updated: true, roomDeleted: false, graceEndsAt };
}

/**
 * Reattaches a returning user to their room after a drop: marks them online,
 * updates their live socketId. Returns the room so the caller can re-join the
 * Socket.io room and push a fresh snapshot.
 */
export function reattachPlayer(
  roomCode: string,
  userId: string,
  socketId: string,
): RoomState | null {
  const room = getRoom(roomCode);
  const player = room?.players[userId];
  if (!room || !player || player.left) return null;

  const wasOffline = !player.connected || graceTimers.has(graceKey(roomCode, userId));
  // Reconnected within the grace window — cancel the pending absence timeout.
  clearGraceTimer(roomCode, userId);
  player.connected = true;
  player.socketId = socketId;

  if (wasOffline) {
    emitTurnEvent(roomCode, 'player_reconnected', { userId, name: player.name });
  }
  return room;
}

/** @deprecated Use handleSocketDisconnect — kept as alias for the disconnect handler */
export const handlePlayerDisconnect = handleSocketDisconnect;

/**
 * Replays a finished game in the same room: new deal, same players and host.
 */
export function replayGame(roomCode: string): { ok: boolean; error?: string; room?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) {
    return { ok: false, error: 'Salle introuvable.' };
  }
  if (room.gamePhase !== 'finished') {
    return { ok: false, error: 'La partie n\'est pas terminée.' };
  }

  if (room.turn) {
    clearTurnTimers(room.turn);
    room.turn = null;
  }
  clearAutoStartTimers(room);
  clearAllGraceTimersForRoom(roomCode);

  if (room.seriesTarget === 2) {
    const remaining = room.playerOrder.filter((id) => !room.players[id]?.left);
    const seriesWon =
      Object.values(room.seriesScores).some((score) => score >= 2) ||
      remaining.length < MIN_PLAYERS;
    if (seriesWon) {
      room.seriesScores = {};
      room.seriesRound = 1;
    } else {
      room.seriesRound = (room.seriesRound ?? 1) + 1;
    }
  } else {
    room.seriesScores = {};
    room.seriesRound = 1;
  }

  room.winnerId = null;
  room.winReason = null;
  room.rematchReadyIds = [];

  for (const id of [...room.playerOrder]) {
    const player = room.players[id];
    if (!player || player.left) {
      removePlayerFromRoom(room, id);
      continue;
    }
    player.connected = true;
    player.eliminated = false;
    player.left = false;
    player.hand = [];
  }

  const dealResult = dealHands(room);
  if (!dealResult.ok) {
    return dealResult;
  }

  emitTurnEvent(roomCode, 'game_replayed', {});

  postDealHook(roomCode);

  if (room.gamePhase === 'finished') {
    return { ok: true, room };
  }

  return startTurn(roomCode);
}

/** Toggle rematch readiness for a player on a finished room. */
export function toggleRematchReady(
  roomCode: string,
  userId: string,
): { ok: boolean; error?: string; readyIds?: string[]; room?: RoomState; allHumansReady?: boolean } {
  const room = getRoom(roomCode);
  if (!room) return { ok: false, error: 'Salle introuvable.' };
  if (room.gamePhase !== 'finished') {
    return { ok: false, error: 'La manche n’est pas terminée.' };
  }
  const player = room.players[userId];
  if (!player || player.left) {
    return { ok: false, error: 'Vous ne participez pas à cette table.' };
  }

  if (room.rematchReadyIds.includes(userId)) {
    room.rematchReadyIds = room.rematchReadyIds.filter((id) => id !== userId);
  } else {
    room.rematchReadyIds = [...room.rematchReadyIds, userId];
  }

  const humanIds = room.playerOrder.filter(
    (id) => !id.startsWith('bot_') && room.players[id]?.connected && !room.players[id]?.left,
  );
  const allHumansReady =
    humanIds.length > 0 && humanIds.every((id) => room.rematchReadyIds.includes(id));

  return { ok: true, readyIds: room.rematchReadyIds, room, allHumansReady };
}

/** Updates series format (1 = single match, 2 = Bo3 first to 2) in lobby. */
export function setRoomSeriesTarget(
  roomCode: string,
  requesterId: string,
  seriesTarget: 1 | 2,
): { ok: boolean; error?: string } {
  const room = getRoom(roomCode);
  if (!room) return { ok: false, error: 'Salle introuvable.' };
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Seul l’hôte peut modifier le format.' };
  }
  if (room.gamePhase !== 'lobby') {
    return { ok: false, error: 'Modification possible uniquement avant le début.' };
  }
  if (room.tournamentMatchId) {
    return { ok: false, error: 'Le format est fixé par le tournoi.' };
  }
  room.seriesTarget = seriesTarget;
  room.seriesRound = 1;
  room.seriesScores = {};
  return { ok: true };
}

/** Updates private room variants (turnDurationSec & allowQuickWins) in lobby. */
export function setRoomVariants(
  roomCode: string,
  requesterId: string,
  variants: {
    turnDurationSec?: TurnDurationSec;
    allowQuickWins?: boolean;
  },
): { ok: boolean; error?: string } {
  const room = getRoom(roomCode);
  if (!room) return { ok: false, error: 'Salle introuvable.' };
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Seul l’hôte peut modifier les variantes.' };
  }
  if (room.gamePhase !== 'lobby') {
    return { ok: false, error: 'Modification possible uniquement avant le début.' };
  }
  if (room.tournamentMatchId || room.tournamentId) {
    return { ok: false, error: 'Les variantes sont verrouillées en tournoi.' };
  }
  if (room.visibility !== 'private') {
    return { ok: false, error: 'Les variantes personnalisées sont réservées aux salons privés.' };
  }
  if (variants.turnDurationSec !== undefined) {
    if (
      variants.turnDurationSec !== 15 &&
      variants.turnDurationSec !== 40 &&
      variants.turnDurationSec !== 60
    ) {
      return { ok: false, error: 'Cadence invalide (15s, 40s ou 60s).' };
    }
    room.turnDurationSec = variants.turnDurationSec;
  }
  if (variants.allowQuickWins !== undefined) {
    room.allowQuickWins = Boolean(variants.allowQuickWins);
  }
  return { ok: true };
}

/** Host kick or lobby majority vote kick. */
export function kickLobbyPlayer(
  roomCode: string,
  requesterId: string,
  targetUserId: string,
): { ok: boolean; kicked: boolean; votesCount: number; requiredVotes: number; error?: string } {
  const room = getRoom(roomCode);
  if (!room) {
    return { ok: false, kicked: false, votesCount: 0, requiredVotes: 0, error: 'Salle introuvable.' };
  }
  if (room.gamePhase !== 'lobby') {
    return {
      ok: false,
      kicked: false,
      votesCount: 0,
      requiredVotes: 0,
      error: 'Expulsion possible uniquement dans le salon d’attente.',
    };
  }
  if (room.tournamentMatchId) {
    return {
      ok: false,
      kicked: false,
      votesCount: 0,
      requiredVotes: 0,
      error: 'Impossible d’expulser dans un match de tournoi.',
    };
  }
  if (!room.players[requesterId]) {
    return { ok: false, kicked: false, votesCount: 0, requiredVotes: 0, error: 'Action refusée.' };
  }
  if (!room.players[targetUserId] || targetUserId === requesterId) {
    return { ok: false, kicked: false, votesCount: 0, requiredVotes: 0, error: 'Joueur ciblé introuvable.' };
  }
  if (targetUserId === room.hostId) {
    return { ok: false, kicked: false, votesCount: 0, requiredVotes: 0, error: 'Impossible d’expulser l’hôte.' };
  }

  // Host or robot target -> instant kick.
  if (requesterId === room.hostId || targetUserId.startsWith('bot_')) {
    removePlayerFromRoom(room, targetUserId);
    evaluateAutoStart(roomCode);
    return { ok: true, kicked: true, votesCount: 1, requiredVotes: 1 };
  }

  const votes = new Set(room.kickVotes[targetUserId] ?? []);
  votes.add(requesterId);
  room.kickVotes[targetUserId] = [...votes];

  const humanVoters = room.playerOrder.filter(
    (id) => !id.startsWith('bot_') && id !== targetUserId,
  ).length;
  const requiredVotes = Math.max(2, Math.ceil(humanVoters / 2));

  if (votes.size >= requiredVotes) {
    removePlayerFromRoom(room, targetUserId);
    evaluateAutoStart(roomCode);
    return { ok: true, kicked: true, votesCount: votes.size, requiredVotes };
  }

  return { ok: true, kicked: false, votesCount: votes.size, requiredVotes };
}

/**
 * Starts a game: deal, check triple 7, then first turn.
 */
export function startGame(roomCode: string): { ok: boolean; error?: string; room?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) {
    return { ok: false, error: 'Salle introuvable.' };
  }
  if (room.gamePhase !== 'lobby') {
    return { ok: false, error: 'La partie a déjà démarré.' };
  }

  // Any pending timers are moot once starting — clear to prevent double start or stray timeouts.
  clearAutoStartTimers(room);
  if (room.turn) {
    clearTurnTimers(room.turn);
    room.turn = null;
  }
  clearAllGraceTimersForRoom(roomCode);

  const dealResult = dealHands(room);
  if (!dealResult.ok) {
    return dealResult;
  }

  postDealHook(roomCode);

  if ((room.gamePhase as string) === 'finished') {
    return { ok: true, room };
  }

  return startTurn(roomCode);
}
