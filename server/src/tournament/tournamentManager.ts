import { randomInt, randomUUID } from 'node:crypto';
import type {
  CreateTournamentInput,
  PersistenceStore,
  StoredMatch,
  StoredTournament,
  StoredTournamentPlayer,
  TournamentFormat,
} from '../db/types.js';
import { getStore } from '../db/index.js';
import {
  addPlayerToRoom,
  createEmptyRoom,
  generateUniqueRoomCode,
  MAX_PLAYERS,
  removePlayerFromRoom,
} from '../game/room.js';
import { removeRoom, rooms, startGame } from '../game/turnManager.js';

/**
 * In-memory orchestration of tournaments, write-through to the SQLite store
 * (the store is the source of truth used for crash recovery). Supports two
 * formats:
 *  - 'single_elim'  — bracket; the winner of each match-group advances.
 *  - 'round_robin'  — championship; the winner of each match-group earns points.
 *
 * A tournament "match" is a normal La Mappe game played in a real room (2–4
 * players). When that game ends, finishGame() calls reportMatchResult() (wired
 * via setTournamentResultReporter) and the bracket/standings advance.
 */

/** Points awarded to the winner of a round-robin match. */
export const WIN_POINTS = 3;
/** Default table size for a match-group when the creator doesn't specify one. */
export const DEFAULT_PLAYERS_PER_MATCH = 4;
/** A tournament needs at least this many registered players to start. */
export const MIN_TOURNAMENT_PLAYERS = 2;
/** Hard cap on registrations (keeps brackets/standings sane on a LAN host). */
export const MAX_TOURNAMENT_PLAYERS = 32;

interface TournamentRuntime {
  tournament: StoredTournament;
  players: StoredTournamentPlayer[];
  matches: StoredMatch[];
}

/** id -> runtime */
const tournaments = new Map<string, TournamentRuntime>();
/** matchId -> tournamentId (fast result reporting) */
const matchToTournament = new Map<string, string>();

// ── Event emission (injected by the socket layer) ────────────────────────────

export type TournamentEmitter = (
  userIds: string[],
  event: string,
  payload: unknown,
) => void;

let emit: TournamentEmitter = () => {};

export function setTournamentEmitter(emitter: TournamentEmitter): void {
  emit = emitter;
}

function store(): PersistenceStore {
  return getStore();
}

/** Délai d'entrée dans une salle de match de tournoi avant forfait / lancement auto (90 s). */
export const DEFAULT_MATCH_ENTRY_TIMEOUT_MS = 90_000;
let matchEntryTimeoutMs = DEFAULT_MATCH_ENTRY_TIMEOUT_MS;

export function setTournamentEntryTimeoutMs(ms: number): void {
  matchEntryTimeoutMs = Math.max(0, ms);
}

const matchEntryTimers = new Map<string, NodeJS.Timeout>();

export type MatchAutoStartListener = (roomCode: string) => void;
let onMatchAutoStarted: MatchAutoStartListener = () => {};

export function setOnTournamentMatchStarted(listener: MatchAutoStartListener): void {
  onMatchAutoStarted = listener;
}

export function clearMatchEntryTimer(matchId: string): void {
  const timer = matchEntryTimers.get(matchId);
  if (timer) {
    clearTimeout(timer);
    matchEntryTimers.delete(matchId);
  }
}

export function clearMatchEntryTimerForRoom(roomCode: string): void {
  const room = rooms[roomCode];
  if (room?.tournamentMatchId) {
    clearMatchEntryTimer(room.tournamentMatchId);
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Partitions ids into groups of up to `perMatch`. A trailing leftover of a
 * single player becomes a "bye" group (length 1) which auto-advances.
 */
function groupPlayers(ids: string[], perMatch: number): string[][] {
  const size = Math.max(2, Math.min(MAX_PLAYERS, perMatch));
  const groups: string[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    groups.push(ids.slice(i, i + size));
  }
  return groups;
}

/**
 * Balanced round-robin schedule:
 * - For duels (perMatch === 2), uses Berger circle-method so opponents never repeat
 *   and byes rotate evenly across all players.
 * - For multi-player pods (perMatch >= 3), rotates players with a coprime stride
 *   per round so tablemates and any leftover bye shift fairly.
 */
function buildBalancedRoundRobinGroups(ids: string[], perMatch: number): string[][][] {
  const size = Math.max(2, Math.min(MAX_PLAYERS, perMatch));
  const shuffled = shuffle(ids);

  if (size === 2) {
    const participants: Array<string | null> =
      shuffled.length % 2 === 1 ? [...shuffled, null] : [...shuffled];
    const n = participants.length;
    const totalRounds = Math.min(7, n - 1);
    const fixed = participants[0];
    const rotating = participants.slice(1);
    const schedule: string[][][] = [];

    for (let r = 0; r < totalRounds; r++) {
      const roundOrder = [fixed, ...rotating];
      const roundGroups: string[][] = [];
      for (let i = 0; i < n / 2; i++) {
        const a = roundOrder[i];
        const b = roundOrder[n - 1 - i];
        if (a !== null && b !== null) {
          roundGroups.push([a, b]);
        } else {
          const solo = a ?? b;
          if (solo !== null) roundGroups.push([solo]);
        }
      }
      schedule.push(roundGroups);
      const last = rotating.pop();
      if (last !== undefined) rotating.unshift(last);
    }
    return schedule;
  }

  const n = shuffled.length;
  const totalRounds = Math.min(6, Math.max(2, Math.ceil(n / size) + 1));
  const schedule: string[][][] = [];

  for (let r = 0; r < totalRounds; r++) {
    const rotated = shuffled.map((_, idx) => shuffled[(idx + r * (size - 1)) % n]);
    schedule.push(groupPlayers(rotated, size));
  }
  return schedule;
}

function findPlayer(rt: TournamentRuntime, userId: string): StoredTournamentPlayer | undefined {
  return rt.players.find((p) => p.userId === userId);
}

function participantsOf(rt: TournamentRuntime): string[] {
  return rt.players.map((p) => p.userId);
}

// ── Snapshots ────────────────────────────────────────────────────────────────

export interface StandingRow {
  userId: string;
  displayName: string;
  seed: number;
  points: number;
  wins: number;
  eliminated: boolean;
}

function computeStandings(rt: TournamentRuntime): StandingRow[] {
  const wins = new Map<string, number>();
  for (const m of rt.matches) {
    if (m.winnerUserId) wins.set(m.winnerUserId, (wins.get(m.winnerUserId) ?? 0) + 1);
  }
  return rt.players
    .map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      seed: p.seed,
      points: p.points,
      wins: wins.get(p.userId) ?? 0,
      eliminated: p.eliminated,
    }))
    .sort(
      (a, b) => b.points - a.points || b.wins - a.wins || a.seed - b.seed,
    );
}

/** Full snapshot broadcast to participants on any change. Plain JSON. */
export function buildSnapshot(tournamentId: string) {
  const rt = tournaments.get(tournamentId);
  if (!rt) return null;
  return {
    tournament: {
      id: rt.tournament.id,
      name: rt.tournament.name,
      format: rt.tournament.format,
      status: rt.tournament.status,
      maxPlayers: rt.tournament.maxPlayers,
      playersPerMatch: rt.tournament.playersPerMatch,
      createdBy: rt.tournament.createdBy,
      championUserId: rt.tournament.championUserId,
    },
    players: rt.players.map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      seed: p.seed,
      eliminated: p.eliminated,
      points: p.points,
    })),
    matches: rt.matches.map((m) => ({
      id: m.id,
      round: m.round,
      slot: m.slot,
      status: m.status,
      roomCode: m.roomCode,
      winnerUserId: m.winnerUserId,
      players: [...m.players],
    })),
    standings: computeStandings(rt),
  };
}

/** Lightweight summary for the tournament list. */
function summarize(rt: TournamentRuntime) {
  return {
    id: rt.tournament.id,
    name: rt.tournament.name,
    format: rt.tournament.format,
    status: rt.tournament.status,
    playerCount: rt.players.length,
    maxPlayers: rt.tournament.maxPlayers,
    playersPerMatch: rt.tournament.playersPerMatch,
    createdBy: rt.tournament.createdBy,
  };
}

/** Open tournaments (registration) + in-progress ones the user participates in. */
export function listTournaments(userId: string) {
  const out = [];
  for (const rt of tournaments.values()) {
    if (rt.tournament.status === 'registration') {
      out.push(summarize(rt));
    } else if (
      rt.tournament.status === 'in_progress' &&
      rt.players.some((p) => p.userId === userId)
    ) {
      out.push(summarize(rt));
    }
  }
  return out;
}

function broadcast(rt: TournamentRuntime): void {
  const snapshot = buildSnapshot(rt.tournament.id);
  if (snapshot) emit(participantsOf(rt), 'tournament_state', snapshot);
}

// ── Lifecycle ────────────────────────────────────────────────────────────────

export interface CreateResult {
  ok: boolean;
  error?: string;
  tournamentId?: string;
  tournament?: ReturnType<typeof buildSnapshot>;
}

export function createTournament(input: {
  name: string;
  format: TournamentFormat;
  maxPlayers: number;
  playersPerMatch?: number;
  createdBy: string;
}): CreateResult {
  const name = input.name?.trim();
  if (!name) return { ok: false, error: 'Nom du tournoi requis.' };
  if (name.length > 40) return { ok: false, error: 'Nom trop long (40 caractères max).' };
  if (input.format !== 'single_elim' && input.format !== 'round_robin') {
    return { ok: false, error: 'Format de tournoi invalide.' };
  }

  const maxPlayers = Math.max(
    MIN_TOURNAMENT_PLAYERS,
    Math.min(MAX_TOURNAMENT_PLAYERS, Math.floor(input.maxPlayers) || 0),
  );
  const playersPerMatch = Math.max(
    2,
    Math.min(MAX_PLAYERS, Math.floor(input.playersPerMatch ?? DEFAULT_PLAYERS_PER_MATCH) || DEFAULT_PLAYERS_PER_MATCH),
  );

  const dbInput: CreateTournamentInput = {
    id: randomUUID(),
    name,
    format: input.format,
    createdBy: input.createdBy,
    maxPlayers,
    playersPerMatch,
  };
  const tournament = store().createTournament(dbInput);
  const rt: TournamentRuntime = { tournament, players: [], matches: [] };
  tournaments.set(tournament.id, rt);

  return {
    ok: true,
    tournamentId: tournament.id,
    tournament: buildSnapshot(tournament.id),
  };
}

export interface SimpleResult {
  ok: boolean;
  error?: string;
  tournament?: ReturnType<typeof buildSnapshot>;
}

export function joinTournament(
  tournamentId: string,
  userId: string,
  displayName: string,
): SimpleResult {
  const rt = tournaments.get(tournamentId);
  if (!rt) return { ok: false, error: 'Tournoi introuvable.' };
  if (rt.tournament.status !== 'registration') {
    return { ok: false, error: 'Les inscriptions sont closes.' };
  }
  if (findPlayer(rt, userId)) {
    return { ok: true, tournament: buildSnapshot(tournamentId) };
  }
  if (rt.players.length >= rt.tournament.maxPlayers) {
    return { ok: false, error: 'Tournoi complet.' };
  }

  const player: StoredTournamentPlayer = {
    tournamentId,
    userId,
    displayName: displayName?.trim() || 'Joueur',
    seed: rt.players.length,
    eliminated: false,
    points: 0,
  };
  rt.players.push(player);
  store().addTournamentPlayer(player);
  broadcast(rt);
  return { ok: true, tournament: buildSnapshot(tournamentId) };
}

export function leaveTournament(tournamentId: string, userId: string): SimpleResult {
  const rt = tournaments.get(tournamentId);
  if (!rt) return { ok: false, error: 'Tournoi introuvable.' };
  if (rt.tournament.status !== 'registration') {
    return { ok: false, error: 'Impossible de quitter un tournoi en cours.' };
  }
  // L'hôte qui quitte pendant les inscriptions ABANDONNE la création : le
  // tournoi n'a plus d'organisateur, personne ne pourra jamais le démarrer.
  // On détruit tout de suite plutôt que de laisser un salon fantôme dans la liste.
  if (rt.tournament.createdBy === userId) {
    return cancelTournament(tournamentId, userId);
  }
  const idx = rt.players.findIndex((p) => p.userId === userId);
  if (idx === -1) return { ok: true, tournament: buildSnapshot(tournamentId) };

  rt.players.splice(idx, 1);
  store().removeTournamentPlayer(tournamentId, userId);
  // Re-seed remaining players so seeds stay contiguous (re-persist each row).
  rt.players.forEach((p, i) => {
    p.seed = i;
    store().removeTournamentPlayer(tournamentId, p.userId);
    store().addTournamentPlayer(p);
  });
  broadcast(rt);
  return { ok: true, tournament: buildSnapshot(tournamentId) };
}

export function getSnapshot(tournamentId: string): ReturnType<typeof buildSnapshot> {
  return buildSnapshot(tournamentId);
}

/**
 * Annulation par l'organisateur — destruction immédiate et complète.
 *
 * Ordre volontaire :
 *  1. on prévient les participants TANT QUE le runtime existe encore (sinon
 *     `participantsOf` n'a plus personne à qui écrire) ;
 *  2. on détruit les salles de match, ce qui libère leurs minuteurs de tour, de
 *     grâce et de démarrage auto — c'est là que fuiraient les ressources ;
 *  3. on marque `cancelled` en base pour que la reprise après crash ne
 *     ressuscite pas le tournoi (`loadActiveTournaments` ignore ce statut) ;
 *  4. on purge l'état mémoire.
 *
 * Le client reçoit `tournament_cancelled` et repart au menu principal.
 */
export function cancelTournament(
  tournamentId: string,
  requestingUserId: string,
): SimpleResult {
  const rt = tournaments.get(tournamentId);
  if (!rt) return { ok: false, error: 'Tournoi introuvable.' };
  if (rt.tournament.createdBy !== requestingUserId) {
    return { ok: false, error: "Seul l'organisateur peut annuler le tournoi." };
  }
  if (rt.tournament.status === 'completed' || rt.tournament.status === 'cancelled') {
    return { ok: false, error: 'Ce tournoi est déjà clos.' };
  }

  emit(participantsOf(rt), 'tournament_cancelled', {
    tournamentId,
    name: rt.tournament.name,
    reason: 'host_cancelled',
  });

  for (const match of rt.matches) {
    clearMatchEntryTimer(match.id);
    if (match.roomCode) {
      removeRoom(match.roomCode);
      match.roomCode = null;
    }
    matchToTournament.delete(match.id);
  }

  rt.tournament.status = 'cancelled';
  store().setTournamentStatus(tournamentId, 'cancelled', null);
  tournaments.delete(tournamentId);

  return { ok: true, tournament: null };
}

export function startTournament(
  tournamentId: string,
  requestingUserId: string,
): SimpleResult {
  const rt = tournaments.get(tournamentId);
  if (!rt) return { ok: false, error: 'Tournoi introuvable.' };
  if (rt.tournament.createdBy !== requestingUserId) {
    return { ok: false, error: 'Seul le créateur peut démarrer le tournoi.' };
  }
  if (rt.tournament.status !== 'registration') {
    return { ok: false, error: 'Le tournoi a déjà démarré.' };
  }
  if (rt.players.length < MIN_TOURNAMENT_PLAYERS) {
    return { ok: false, error: `Il faut au moins ${MIN_TOURNAMENT_PLAYERS} joueurs.` };
  }

  rt.tournament.status = 'in_progress';
  store().setTournamentStatus(tournamentId, 'in_progress');

  if (rt.tournament.format === 'single_elim') {
    const order = shuffle(rt.players.map((p) => p.userId));
    seedRound(rt, 1, order);
  } else {
    generateRoundRobin(rt);
  }

  broadcast(rt);
  return { ok: true, tournament: buildSnapshot(tournamentId) };
}

// ── Structure generation ─────────────────────────────────────────────────────

function newMatch(
  rt: TournamentRuntime,
  round: number,
  slot: number,
  players: string[],
): StoredMatch {
  return {
    id: randomUUID(),
    tournamentId: rt.tournament.id,
    round,
    slot,
    status: 'pending',
    roomCode: null,
    winnerUserId: null,
    players,
    createdAt: Date.now(),
    reportedAt: null,
  };
}

/** Single-elimination: builds one round from the given advancers. */
function seedRound(rt: TournamentRuntime, round: number, playerIds: string[]): void {
  const groups = groupPlayers(playerIds, rt.tournament.playersPerMatch);
  let slot = 0;
  for (const group of groups) {
    const match = newMatch(rt, round, slot, group);
    rt.matches.push(match);
    matchToTournament.set(match.id, rt.tournament.id);

    if (group.length === 1) {
      // Bye: the lone player auto-advances.
      match.status = 'reported';
      match.winnerUserId = group[0];
      match.reportedAt = Date.now();
      store().saveMatch(match);
    } else {
      store().saveMatch(match);
      createMatchRoom(rt, match);
    }
    slot++;
  }
}

/** Round-robin: builds the full schedule up front; activates round 1. */
function generateRoundRobin(rt: TournamentRuntime): void {
  const ids = rt.players.map((p) => p.userId);
  const schedule = buildBalancedRoundRobinGroups(ids, rt.tournament.playersPerMatch);

  schedule.forEach((groups, roundIndex) => {
    const r = roundIndex + 1;
    let slot = 0;
    for (const group of groups) {
      const match = newMatch(rt, r, slot, group);
      rt.matches.push(match);
      matchToTournament.set(match.id, rt.tournament.id);
      if (group.length === 1) {
        // Bye round for an odd player out — no game, no points.
        match.status = 'reported';
        match.reportedAt = Date.now();
      }
      store().saveMatch(match);
      slot++;
    }
  });
  activateRoundRobinRound(rt, 1);
}

/** Round-robin: spins up rooms for every pending match in `round`. */
function activateRoundRobinRound(rt: TournamentRuntime, round: number): void {
  for (const match of rt.matches) {
    if (match.round === round && match.status === 'pending' && match.players.length >= 2) {
      createMatchRoom(rt, match);
    }
  }
}

function handleMatchEntryTimeout(tournamentId: string, matchId: string): void {
  clearMatchEntryTimer(matchId);
  const rt = tournaments.get(tournamentId);
  if (!rt || rt.tournament.status !== 'in_progress') return;
  const match = rt.matches.find((m) => m.id === matchId);
  if (!match || match.status !== 'active' || !match.roomCode) return;

  const room = rooms[match.roomCode];
  if (!room || room.gamePhase !== 'lobby') return;

  const presentIds = room.playerOrder.filter((id) => room.players[id]?.connected);
  if (presentIds.length >= 2) {
    for (const id of [...room.playerOrder]) {
      if (!room.players[id]?.connected) {
        removePlayerFromRoom(room, id);
      }
    }
    const started = startGame(room.code);
    if (started.ok) {
      onMatchAutoStarted(room.code);
      broadcast(rt);
      return;
    }
  }

  if (presentIds.length === 1) {
    reportMatchResult(match.id, presentIds[0]);
    return;
  }

  // Zero players entered before timeout: advance round_robin or leave single_elim restartable.
  reportMatchResult(match.id, '');
}

/** Creates a real La Mappe room for a match and invites its players in. */
function createMatchRoom(rt: TournamentRuntime, match: StoredMatch): void {
  clearMatchEntryTimer(match.id);
  const code = generateUniqueRoomCode(rooms);
  const room = createEmptyRoom(code, 'private');
  room.tournamentId = rt.tournament.id;
  room.tournamentMatchId = match.id;
  rooms[code] = room;

  for (const userId of match.players) {
    const player = findPlayer(rt, userId);
    addPlayerToRoom(room, userId, player?.displayName || 'Joueur', null);
    // Mark "not yet entered" — they flip online when they open the match room.
    const rp = room.players[userId];
    if (rp) {
      rp.connected = false;
      rp.socketId = null;
    }
  }

  match.roomCode = code;
  match.status = 'active';
  store().updateMatch(match);

  if (matchEntryTimeoutMs > 0) {
    const timer = setTimeout(() => {
      handleMatchEntryTimeout(rt.tournament.id, match.id);
    }, matchEntryTimeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
    matchEntryTimers.set(match.id, timer);
  }

  emit(match.players, 'tournament_match_ready', {
    tournamentId: rt.tournament.id,
    matchId: match.id,
    roomCode: code,
  });
}

// ── Result reporting + advancement ───────────────────────────────────────────

/**
 * Called by finishGame (via the injected reporter) when a tournament match
 * ends. Idempotent: a match already 'reported' is ignored (double-report guard).
 */
export function reportMatchResult(matchId: string, winnerUserId: string): void {
  clearMatchEntryTimer(matchId);
  const tournamentId = matchToTournament.get(matchId);
  if (!tournamentId) return;
  const rt = tournaments.get(tournamentId);
  if (!rt) return;
  const match = rt.matches.find((m) => m.id === matchId);
  if (!match) return;
  if (match.status === 'reported') return; // double-report guard

  const winner = winnerUserId || null;

  // Single-elimination needs a definitive winner to advance the bracket. If a
  // match couldn't produce one (e.g. everyone eliminated), tear the dead room
  // down and leave the match restartable by the creator.
  if (!winner && rt.tournament.format === 'single_elim') {
    if (match.roomCode) removeRoom(match.roomCode);
    match.roomCode = null;
    store().updateMatch(match);
    console.warn(`[tournoi] match ${matchId} sans vainqueur — à relancer.`);
    broadcast(rt);
    return;
  }

  match.status = 'reported';
  match.winnerUserId = winner;
  match.reportedAt = Date.now();
  store().setMatchResult(matchId, winner, match.reportedAt);

  if (rt.tournament.format === 'round_robin' && winner) {
    const p = findPlayer(rt, winner);
    if (p) {
      p.points += WIN_POINTS;
      store().updateStandings(tournamentId, p.userId, { points: p.points });
    }
  } else if (rt.tournament.format === 'single_elim') {
    for (const userId of match.players) {
      if (userId !== winner) {
        const p = findPlayer(rt, userId);
        if (p) {
          p.eliminated = true;
          store().updateStandings(tournamentId, userId, { eliminated: true });
        }
      }
    }
  }

  if (match.roomCode) removeRoom(match.roomCode);

  advanceTournament(rt);
  broadcast(rt);
}

function advanceTournament(rt: TournamentRuntime): void {
  if (rt.tournament.format === 'single_elim') {
    advanceSingleElim(rt);
  } else {
    advanceRoundRobin(rt);
  }
}

function advanceSingleElim(rt: TournamentRuntime): void {
  const currentRound = Math.max(...rt.matches.map((m) => m.round));
  const roundMatches = rt.matches.filter((m) => m.round === currentRound);
  if (!roundMatches.every((m) => m.status === 'reported')) return;

  const winners = roundMatches
    .slice()
    .sort((a, b) => a.slot - b.slot)
    .map((m) => m.winnerUserId)
    .filter((w): w is string => Boolean(w));

  if (winners.length <= 1) {
    completeTournament(rt, winners[0] ?? null);
    return;
  }
  seedRound(rt, currentRound + 1, winners);
}

function advanceRoundRobin(rt: TournamentRuntime): void {
  const rounds = [...new Set(rt.matches.map((m) => m.round))].sort((a, b) => a - b);
  for (const round of rounds) {
    const roundMatches = rt.matches.filter((m) => m.round === round);
    if (roundMatches.every((m) => m.status === 'reported')) continue;
    // Lowest incomplete round. If it's actively being played, wait.
    if (roundMatches.some((m) => m.status === 'active')) return;
    // Otherwise it's the next round to spin up.
    activateRoundRobinRound(rt, round);
    return;
  }
  // No incomplete round remains — the championship is over.
  const standings = computeStandings(rt);
  completeTournament(rt, standings[0]?.userId ?? null);
}

function completeTournament(rt: TournamentRuntime, championUserId: string | null): void {
  rt.tournament.status = 'completed';
  rt.tournament.championUserId = championUserId;
  store().setTournamentStatus(rt.tournament.id, 'completed', championUserId);

  const champion = championUserId ? findPlayer(rt, championUserId) : undefined;
  emit(participantsOf(rt), 'tournament_completed', {
    tournamentId: rt.tournament.id,
    championUserId,
    championName: champion?.displayName ?? null,
  });
  broadcast(rt);
}

/**
 * Creator-triggered restart of a match that couldn't resolve (a player vanished,
 * a crash dropped the in-memory room, etc.). Rebuilds a fresh room and re-invites
 * the same players. Refuses to restart an already-reported match.
 */
export function restartMatch(
  tournamentId: string,
  matchId: string,
  requestingUserId: string,
): SimpleResult {
  const rt = tournaments.get(tournamentId);
  if (!rt) return { ok: false, error: 'Tournoi introuvable.' };
  if (rt.tournament.createdBy !== requestingUserId) {
    return { ok: false, error: 'Seul le créateur peut relancer un match.' };
  }
  const match = rt.matches.find((m) => m.id === matchId);
  if (!match) return { ok: false, error: 'Match introuvable.' };
  if (match.status === 'reported') {
    return { ok: false, error: 'Ce match est déjà terminé.' };
  }
  if (match.players.length < 2) {
    return { ok: false, error: 'Match invalide (joueurs insuffisants).' };
  }

  clearMatchEntryTimer(match.id);
  if (match.roomCode) removeRoom(match.roomCode);
  match.status = 'pending';
  match.roomCode = null;
  createMatchRoom(rt, match);
  broadcast(rt);
  return { ok: true, tournament: buildSnapshot(tournamentId) };
}

// ── Crash recovery ───────────────────────────────────────────────────────────

/**
 * Rebuilds in-memory tournament state from SQLite on boot. Matches that were
 * 'active' have lost their in-memory room (rooms aren't persisted), so they're
 * marked restartable (roomCode cleared) for the creator to relaunch.
 */
export function recover(): { tournaments: number; matchesReset: number } {
  const fulls = store().loadActiveTournaments();
  let matchesReset = 0;
  for (const full of fulls) {
    const rt: TournamentRuntime = {
      tournament: full.tournament,
      players: full.players,
      matches: full.matches,
    };
    tournaments.set(rt.tournament.id, rt);
    for (const m of rt.matches) {
      matchToTournament.set(m.id, rt.tournament.id);
      if (m.status === 'active') {
        m.roomCode = null;
        store().updateMatch(m);
        matchesReset++;
      }
    }
  }
  return { tournaments: fulls.length, matchesReset };
}

/** Test/maintenance helper: drops all in-memory tournament state. */
export function resetTournamentsForTest(): void {
  for (const timer of matchEntryTimers.values()) {
    clearTimeout(timer);
  }
  matchEntryTimers.clear();
  tournaments.clear();
  matchToTournament.clear();
}
