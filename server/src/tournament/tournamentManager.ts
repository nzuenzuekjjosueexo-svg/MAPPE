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
import { validateCleanDisplayText } from '../utils/profanity.js';
import { sanitizeDisplayText } from '../utils/sanitize.js';

/**
 * Orchestration en mémoire des tournois avec persistance asynchrone (SQLite ou PostgreSQL).
 * Deux formats pris en charge :
 *  - 'single_elim'  — arbre à élimination directe ; le gagnant de chaque table avance.
 *  - 'round_robin'  — championnat ; le gagnant de chaque table marque des points.
 */

export const WIN_POINTS = 3;
export const DEFAULT_PLAYERS_PER_MATCH = 4;
export const MIN_TOURNAMENT_PLAYERS = 2;
export const MAX_TOURNAMENT_PLAYERS = 32;
// [MODIF] Plafond de liste retournée pour éviter le scraping en masse.
export const MAX_TOURNAMENTS_LIST = 50;

interface TournamentRuntime {
  tournament: StoredTournament;
  players: StoredTournamentPlayer[];
  matches: StoredMatch[];
}

const tournaments = new Map<string, TournamentRuntime>();
const matchToTournament = new Map<string, string>();
// [MODIF] Verrou synchrone anti-double-rapport lors des appels asynchrones en base.
const reportingMatches = new Set<string>();

// ── Émission d'événements (injectée par la couche socket) ────────────────────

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

// ── Utilitaires ──────────────────────────────────────────────────────────────

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function groupPlayers(ids: string[], perMatch: number): string[][] {
  const size = Math.max(2, Math.min(MAX_PLAYERS, perMatch));
  const groups: string[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    groups.push(ids.slice(i, i + size));
  }
  return groups;
}

function rebalanceOddRemainderGroups(groups: string[][]): string[][] {
  if (groups.length < 2) return groups;
  const last = groups[groups.length - 1];
  const prev = groups[groups.length - 2];
  if (last.length === 1 && prev.length >= 3) {
    const moved = prev.pop()!;
    last.unshift(moved);
  }
  return groups;
}

export function buildBalancedRoundRobinGroups(ids: string[], perMatch: number): string[][][] {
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
    // Permutation équilibrée selon la ronde (croisement pair/impair + rotation)
    const offset = (r * (size - 1)) % n;
    const rotated = shuffled.map((_, idx) => shuffled[(idx + offset) % n]);
    const ordered = r % 2 === 1 ? [...rotated].reverse() : rotated;
    schedule.push(rebalanceOddRemainderGroups(groupPlayers(ordered, size)));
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
    .sort((a, b) => b.points - a.points || b.wins - a.wins || a.seed - b.seed);
}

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

function summarize(rt: TournamentRuntime) {
  const champion = rt.tournament.championUserId
    ? findPlayer(rt, rt.tournament.championUserId)
    : undefined;
  return {
    id: rt.tournament.id,
    name: rt.tournament.name,
    format: rt.tournament.format,
    status: rt.tournament.status,
    playerCount: rt.players.length,
    maxPlayers: rt.tournament.maxPlayers,
    playersPerMatch: rt.tournament.playersPerMatch,
    createdBy: rt.tournament.createdBy,
    championUserId: rt.tournament.championUserId,
    championName: champion?.displayName ?? null,
    updatedAt: rt.tournament.updatedAt,
  };
}

/** Retourne tournois ouverts, en cours (observables) et archives récentes terminées. */
export function listTournaments(_userId: string) {
  const activeOrOpen: ReturnType<typeof summarize>[] = [];
  const completed: ReturnType<typeof summarize>[] = [];

  for (const rt of tournaments.values()) {
    if (rt.tournament.status === 'registration' || rt.tournament.status === 'in_progress') {
      activeOrOpen.push(summarize(rt));
    } else if (rt.tournament.status === 'completed') {
      completed.push(summarize(rt));
    }
  }

  completed.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  return [...activeOrOpen, ...completed.slice(0, 15)].slice(0, MAX_TOURNAMENTS_LIST);
}

function broadcast(rt: TournamentRuntime): void {
  const snapshot = buildSnapshot(rt.tournament.id);
  if (snapshot) emit(participantsOf(rt), 'tournament_state', snapshot);
}

// ── Cycle de vie (async) ─────────────────────────────────────────────────────

export interface CreateResult {
  ok: boolean;
  error?: string;
  tournamentId?: string;
  tournament?: ReturnType<typeof buildSnapshot>;
}

// [MODIF] Passage en async + assainissement du nom du tournoi.
export async function createTournament(input: {
  name: string;
  format: TournamentFormat;
  maxPlayers: number;
  playersPerMatch?: number;
  createdBy: string;
}): Promise<CreateResult> {
  const nameCheck = validateCleanDisplayText(input.name, { maxLen: 40 });
  if (!nameCheck.ok) {
    return { ok: false, error: nameCheck.error };
  }
  const name = nameCheck.value;
  if (input.format !== 'single_elim' && input.format !== 'round_robin') {
    return { ok: false, error: 'Format de tournoi invalide.' };
  }

  const maxPlayers = Math.max(
    MIN_TOURNAMENT_PLAYERS,
    Math.min(MAX_TOURNAMENT_PLAYERS, Math.floor(input.maxPlayers) || 0),
  );
  const playersPerMatch = Math.max(
    2,
    Math.min(
      MAX_PLAYERS,
      Math.floor(input.playersPerMatch ?? DEFAULT_PLAYERS_PER_MATCH) || DEFAULT_PLAYERS_PER_MATCH,
    ),
  );

  const dbInput: CreateTournamentInput = {
    id: randomUUID(),
    name,
    format: input.format,
    createdBy: input.createdBy,
    maxPlayers,
    playersPerMatch,
  };
  const tournament = await store().createTournament(dbInput);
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

// [MODIF] Passage en async + assainissement du pseudo.
export async function joinTournament(
  tournamentId: string,
  userId: string,
  displayName: string,
): Promise<SimpleResult> {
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

  const nameCheck = validateCleanDisplayText(displayName, { maxLen: 20 });
  const cleanName = nameCheck.ok ? nameCheck.value : 'Joueur';
  const player: StoredTournamentPlayer = {
    tournamentId,
    userId,
    displayName: cleanName,
    seed: rt.players.length,
    eliminated: false,
    points: 0,
  };
  rt.players.push(player);
  await store().addTournamentPlayer(player);
  broadcast(rt);
  return { ok: true, tournament: buildSnapshot(tournamentId) };
}

// [MODIF] Passage en async pour la mise à jour en base.
export async function leaveTournament(tournamentId: string, userId: string): Promise<SimpleResult> {
  const rt = tournaments.get(tournamentId);
  if (!rt) return { ok: false, error: 'Tournoi introuvable.' };
  if (rt.tournament.status !== 'registration') {
    return { ok: false, error: 'Impossible de quitter un tournoi en cours.' };
  }
  if (rt.tournament.createdBy === userId) {
    return cancelTournament(tournamentId, userId);
  }
  const idx = rt.players.findIndex((p) => p.userId === userId);
  if (idx === -1) return { ok: true, tournament: buildSnapshot(tournamentId) };

  rt.players.splice(idx, 1);
  await store().removeTournamentPlayer(tournamentId, userId);
  for (let i = 0; i < rt.players.length; i++) {
    const p = rt.players[i];
    p.seed = i;
    await store().removeTournamentPlayer(tournamentId, p.userId);
    await store().addTournamentPlayer(p);
  }
  broadcast(rt);
  return { ok: true, tournament: buildSnapshot(tournamentId) };
}

/** [MODIF] Nettoie les inscriptions d'un joueur lors de la suppression de son compte. */
export async function removeUserFromOpenTournaments(userId: string): Promise<void> {
  const affectedIds: string[] = [];
  for (const [id, rt] of tournaments.entries()) {
    if (rt.tournament.createdBy === userId || rt.players.some((p) => p.userId === userId)) {
      affectedIds.push(id);
    }
  }
  for (const id of affectedIds) {
    const rt = tournaments.get(id);
    if (!rt) continue;
    if (rt.tournament.status === 'registration') {
      await leaveTournament(id, userId);
    } else if (rt.tournament.status === 'in_progress' && rt.tournament.createdBy === userId) {
      await cancelTournament(id, userId);
    } else if (rt.tournament.status === 'in_progress') {
      const p = findPlayer(rt, userId);
      if (p) {
        p.eliminated = true;
        p.displayName = 'Compte supprimé';
        await store().updateStandings(id, userId, { eliminated: true });
        broadcast(rt);
      }
    }
  }
}

export function getSnapshot(tournamentId: string): ReturnType<typeof buildSnapshot> {
  return buildSnapshot(tournamentId);
}

// [MODIF] Passage en async.
export async function cancelTournament(
  tournamentId: string,
  requestingUserId: string,
): Promise<SimpleResult> {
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
  await store().setTournamentStatus(tournamentId, 'cancelled', null);
  tournaments.delete(tournamentId);

  return { ok: true, tournament: null };
}

// [MODIF] Passage en async.
export async function startTournament(
  tournamentId: string,
  requestingUserId: string,
): Promise<SimpleResult> {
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
  await store().setTournamentStatus(tournamentId, 'in_progress');

  if (rt.tournament.format === 'single_elim') {
    const order = shuffle(rt.players.map((p) => p.userId));
    await seedRound(rt, 1, order);
  } else {
    await generateRoundRobin(rt);
  }

  broadcast(rt);
  return { ok: true, tournament: buildSnapshot(tournamentId) };
}

// ── Génération des tableaux ──────────────────────────────────────────────────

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

async function seedRound(rt: TournamentRuntime, round: number, playerIds: string[]): Promise<void> {
  const groups = groupPlayers(playerIds, rt.tournament.playersPerMatch);
  let slot = 0;
  for (const group of groups) {
    const match = newMatch(rt, round, slot, group);
    rt.matches.push(match);
    matchToTournament.set(match.id, rt.tournament.id);

    if (group.length === 1) {
      match.status = 'reported';
      match.winnerUserId = group[0];
      match.reportedAt = Date.now();
      await store().saveMatch(match);
    } else {
      await store().saveMatch(match);
      await createMatchRoom(rt, match);
    }
    slot++;
  }
}

async function generateRoundRobin(rt: TournamentRuntime): Promise<void> {
  const ids = rt.players.map((p) => p.userId);
  const schedule = buildBalancedRoundRobinGroups(ids, rt.tournament.playersPerMatch);

  for (let roundIndex = 0; roundIndex < schedule.length; roundIndex++) {
    const groups = schedule[roundIndex];
    const r = roundIndex + 1;
    let slot = 0;
    for (const group of groups) {
      const match = newMatch(rt, r, slot, group);
      rt.matches.push(match);
      matchToTournament.set(match.id, rt.tournament.id);
      if (group.length === 1) {
        match.status = 'reported';
        match.reportedAt = Date.now();
      }
      await store().saveMatch(match);
      slot++;
    }
  }
  await activateRoundRobinRound(rt, 1);
}

async function activateRoundRobinRound(rt: TournamentRuntime, round: number): Promise<void> {
  for (const match of rt.matches) {
    if (match.round === round && match.status === 'pending' && match.players.length >= 2) {
      await createMatchRoom(rt, match);
    }
  }
}

async function handleMatchEntryTimeout(tournamentId: string, matchId: string): Promise<void> {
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
    await reportMatchResult(match.id, presentIds[0]);
    return;
  }

  await reportMatchResult(match.id, '');
}

async function createMatchRoom(rt: TournamentRuntime, match: StoredMatch): Promise<void> {
  clearMatchEntryTimer(match.id);
  const code = generateUniqueRoomCode(rooms);
  const room = createEmptyRoom(code, 'private');
  room.tournamentId = rt.tournament.id;
  room.tournamentMatchId = match.id;
  rooms[code] = room;

  for (const userId of match.players) {
    const player = findPlayer(rt, userId);
    addPlayerToRoom(room, userId, player?.displayName || 'Joueur', null);
    const rp = room.players[userId];
    if (rp) {
      rp.connected = false;
      rp.socketId = null;
    }
  }

  match.roomCode = code;
  match.status = 'active';
  await store().updateMatch(match);

  if (matchEntryTimeoutMs > 0) {
    const timer = setTimeout(() => {
      void handleMatchEntryTimeout(rt.tournament.id, match.id).catch((err) => {
        console.error('[tournoi] échec du délai d’entrée :', err);
      });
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

// ── Enregistrement des résultats et progression ──────────────────────────────

// [MODIF] Passage en async + verrou synchrone contre les doubles appels concurrents.
export async function reportMatchResult(matchId: string, winnerUserId: string): Promise<void> {
  if (reportingMatches.has(matchId)) return;
  clearMatchEntryTimer(matchId);
  const tournamentId = matchToTournament.get(matchId);
  if (!tournamentId) return;
  const rt = tournaments.get(tournamentId);
  if (!rt) return;
  const match = rt.matches.find((m) => m.id === matchId);
  if (!match) return;
  if (match.status === 'reported') return;

  reportingMatches.add(matchId);
  try {
    const winner = winnerUserId || null;

    if (!winner && rt.tournament.format === 'single_elim') {
      if (match.roomCode) removeRoom(match.roomCode);
      match.roomCode = null;
      await store().updateMatch(match);
      console.warn(`[tournoi] match ${matchId} sans vainqueur — à relancer.`);
      broadcast(rt);
      return;
    }

    match.status = 'reported';
    match.winnerUserId = winner;
    match.reportedAt = Date.now();
    await store().setMatchResult(matchId, winner, match.reportedAt);

    if (rt.tournament.format === 'round_robin' && winner) {
      const p = findPlayer(rt, winner);
      if (p) {
        p.points += WIN_POINTS;
        await store().updateStandings(tournamentId, p.userId, { points: p.points });
      }
    } else if (rt.tournament.format === 'single_elim') {
      for (const userId of match.players) {
        if (userId !== winner) {
          const p = findPlayer(rt, userId);
          if (p) {
            p.eliminated = true;
            await store().updateStandings(tournamentId, userId, { eliminated: true });
          }
        }
      }
    }

    if (match.roomCode) removeRoom(match.roomCode);

    await advanceTournament(rt);
    broadcast(rt);
  } finally {
    reportingMatches.delete(matchId);
  }
}

async function advanceTournament(rt: TournamentRuntime): Promise<void> {
  if (rt.tournament.format === 'single_elim') {
    await advanceSingleElim(rt);
  } else {
    await advanceRoundRobin(rt);
  }
}

async function advanceSingleElim(rt: TournamentRuntime): Promise<void> {
  const currentRound = Math.max(...rt.matches.map((m) => m.round));
  const roundMatches = rt.matches.filter((m) => m.round === currentRound);
  if (!roundMatches.every((m) => m.status === 'reported')) return;

  const winners = roundMatches
    .slice()
    .sort((a, b) => a.slot - b.slot)
    .map((m) => m.winnerUserId)
    .filter((w): w is string => Boolean(w));

  if (winners.length <= 1) {
    await completeTournament(rt, winners[0] ?? null);
    return;
  }
  await seedRound(rt, currentRound + 1, winners);
}

async function advanceRoundRobin(rt: TournamentRuntime): Promise<void> {
  const rounds = [...new Set(rt.matches.map((m) => m.round))].sort((a, b) => a - b);
  for (const round of rounds) {
    const roundMatches = rt.matches.filter((m) => m.round === round);
    if (roundMatches.every((m) => m.status === 'reported')) continue;
    if (roundMatches.some((m) => m.status === 'active')) return;
    await activateRoundRobinRound(rt, round);
    return;
  }
  const standings = computeStandings(rt);
  await completeTournament(rt, standings[0]?.userId ?? null);
}

async function completeTournament(rt: TournamentRuntime, championUserId: string | null): Promise<void> {
  rt.tournament.status = 'completed';
  rt.tournament.championUserId = championUserId;
  await store().setTournamentStatus(rt.tournament.id, 'completed', championUserId);

  const champion = championUserId ? findPlayer(rt, championUserId) : undefined;
  emit(participantsOf(rt), 'tournament_completed', {
    tournamentId: rt.tournament.id,
    championUserId,
    championName: champion?.displayName ?? null,
  });
  broadcast(rt);
}

// [MODIF] Passage en async.
export async function restartMatch(
  tournamentId: string,
  matchId: string,
  requestingUserId: string,
): Promise<SimpleResult> {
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
  await createMatchRoom(rt, match);
  broadcast(rt);
  return { ok: true, tournament: buildSnapshot(tournamentId) };
}

// ── Reprise après redémarrage (async) ────────────────────────────────────────

export async function recover(): Promise<{ tournaments: number; matchesReset: number }> {
  const fulls = await store().loadActiveTournaments();
  const completed = (await store().loadRecentCompletedTournaments?.(15)) ?? [];
  let matchesReset = 0;
  for (const full of [...fulls, ...completed]) {
    const rt: TournamentRuntime = {
      tournament: full.tournament,
      players: full.players,
      matches: full.matches,
    };
    tournaments.set(rt.tournament.id, rt);
    if (full.tournament.status === 'completed') continue;
    for (const m of rt.matches) {
      matchToTournament.set(m.id, rt.tournament.id);
      if (m.status === 'active') {
        m.roomCode = null;
        await store().updateMatch(m);
        matchesReset++;
      }
    }
  }
  return { tournaments: fulls.length, matchesReset };
}

export function resetTournamentsForTest(): void {
  for (const timer of matchEntryTimers.values()) {
    clearTimeout(timer);
  }
  matchEntryTimers.clear();
  tournaments.clear();
  matchToTournament.clear();
  reportingMatches.clear();
}
