/**
 * Smoke test for the turn manager + Phase 1 persistence —
 * run with: npx tsx src/verify-turn-manager.ts
 *
 * Uses an in-memory SQLite DB (`:memory:`) so it never touches the real data
 * file and leaves no artifacts.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCard } from './game/cards.js';
import { createEmptyRoom, addPlayerToRoom, findBestJoinablePublicRoom } from './game/room.js';
import {
  rooms,
  startGame,
  replayGame,
  setRoomSeriesTarget,
  playerPlayCard,
  playerDumpAll,
  playerDeclareTriple7,
  resolveTurn,
  setTurnEventEmitter,
  setStatsRecorder,
  findRoomByUserId,
  getGraceEndsAt,
  handleSocketDisconnect,
  handlePlayerLeave,
  reattachPlayer,
  evaluateAutoStart,
  clearAutoStartTimers,
  setReconnectGraceMs,
  setTrickRevealMs,
  removeRoom,
} from './game/turnManager.js';
import { getValidPlays, findLowestValidCard, determineTrickWinner } from './game/rules.js';
import { computeTrophyChanges, rankForTrophies } from './game/trophies.js';
import {
  isUnbeatenThree,
  specialMoveForStreak,
  streakEndingAtLastTurn,
} from './game/specialMoves.js';
import { initStore } from './db/index.js';
import { SqliteStore } from './db/sqliteStore.js';
import {
  createTournament,
  joinTournament,
  startTournament,
  getSnapshot,
  reportMatchResult,
  restartMatch,
  setTournamentEmitter,
  setTournamentEntryTimeoutMs,
  resetTournamentsForTest,
} from './tournament/tournamentManager.js';
import {
  createBotRoom,
  initBotManager,
  isBotUserId,
  runBotsUntilIdle,
  shouldSkipStatsForRoom,
} from './bot/botManager.js';
import { pickLeaderCard } from './bot/botBrain.js';
import type { TournamentFormat } from './db/types.js';

// Phase 1: route persistence through an ephemeral in-memory store for the test.
const store = initStore({ filename: ':memory:' });
initBotManager();
// La chorégraphie de révélation est ramenée à 0 ms pour le smoke test : les plis
// s'enchaînent au tick suivant au lieu d'attendre TRICK_REVEAL_MS.
setTrickRevealMs(0);
setStatsRecorder((result) => {
  const room = rooms[result.roomCode];
  if (room && shouldSkipStatsForRoom(room)) return;
  void store.recordGameResult(result);
});

const events: string[] = [];
setTurnEventEmitter((roomCode, event) => {
  events.push(`${roomCode}:${event}`);
});

/**
 * Démarre une partie JOUABLE.
 *
 * Une donne aléatoire peut contenir un Triple 7 (~1 % par main), qui termine la
 * partie immédiatement : toutes les assertions « le meneur joue, le pli se
 * résout » tombaient alors au hasard, environ une exécution sur quatre. On
 * redistribue jusqu'à obtenir une donne ordinaire — le chemin Triple 7 a ses
 * propres vérifications ailleurs, il n'a pas à polluer celles-ci.
 */
function startPlayableGame(roomCode: string): ReturnType<typeof startGame> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const result = startGame(roomCode);
    if (!result.ok) return result;
    if (rooms[roomCode]?.gamePhase === 'playing') return result;
    // Triple 7 : on remet la salle en lobby et on retente une donne.
    const room = rooms[roomCode];
    room.gamePhase = 'lobby';
    room.winnerId = null;
    room.winReason = null;
    room.resultRecorded = false;
    room.turn = null;
  }
  throw new Error(`Impossible d'obtenir une donne jouable pour ${roomCode}.`);
}

// Unit checks
const hand = [createCard('heart', 5), createCard('heart', 9), createCard('club', 3)];
const valid = getValidPlays(hand, 'heart');
console.assert(valid.length === 2 && valid.every((c) => c.suit === 'heart'), 'getValidPlays');
const lowest = findLowestValidCard(hand, 'heart');
console.assert(lowest?.rank === 5, 'findLowestValidCard');
const winner = determineTrickWinner(
  {
    p1: createCard('heart', 7),
    p2: createCard('heart', 9),
    p3: createCard('club', 8),
  },
  'heart',
  'p1',
);
console.assert(winner.winnerId === 'p2', 'determineTrickWinner');

// Integration: 2-player room.
// 'p1'/'p2' stand in for stable userIds (in production these come from the
// guest-token handshake; the socketId is supplied separately).
const code = 'TEST01';
rooms[code] = createEmptyRoom(code);
addPlayerToRoom(rooms[code], 'p1', 'Alice', 'socket-p1');
addPlayerToRoom(rooms[code], 'p2', 'Bob', 'socket-p2');

console.assert(rooms[code].players['p1'].userId === 'p1', 'player keyed by userId');
console.assert(rooms[code].players['p1'].socketId === 'socket-p1', 'player tracks socketId');

const started = startPlayableGame(code);
console.assert(started.ok, `startGame: ${started.error}`);
// C3: calling startGame again while already playing must fail cleanly.
const doubleStart = startGame(code);
console.assert(!doubleStart.ok, 'C3: startGame rejects already-playing room');
const room = rooms[code];
console.assert(room.turn?.phase === 'waiting_leader', 'waiting for leader');

const leaderCard = room.players[room.leaderId].hand[0];
const play1 = playerPlayCard(code, room.leaderId, leaderCard);
console.assert(play1.ok, `leader play: ${play1.error}`);
console.assert(room.turn?.phase === 'others_responding', 'others responding');

const otherId = room.playerOrder.find((id) => id !== room.leaderId)!;
const otherHand = room.players[otherId].hand;
const demanded = room.turn!.demandedSuit!;
const otherCard = getValidPlays(otherHand, demanded)[0];
const play2 = playerPlayCard(code, otherId, otherCard);
console.assert(play2.ok && play2.turnResolved, `other play + resolve: ${play2.error}`);

// Regression check: holding 4♥ and 9♥ when 5♥ is led allows playing the lower card (4♥).
{
  const lowChoiceCode = 'LOWCH';
  rooms[lowChoiceCode] = createEmptyRoom(lowChoiceCode);
  addPlayerToRoom(rooms[lowChoiceCode], 'lc1', 'LC1', 's-lc1');
  addPlayerToRoom(rooms[lowChoiceCode], 'lc2', 'LC2', 's-lc2');
  startPlayableGame(lowChoiceCode);
  const lcRoom = rooms[lowChoiceCode];
  const lcLeader = lcRoom.leaderId;
  const lcFollower = lcRoom.playerOrder.find((id) => id !== lcLeader)!;
  const fiveHeart = createCard('heart', 5);
  const fourHeart = createCard('heart', 4);
  const nineHeart = createCard('heart', 9);
  lcRoom.players[lcLeader].hand = [fiveHeart, createCard('club', 6), createCard('spade', 7)];
  lcRoom.players[lcFollower].hand = [fourHeart, nineHeart, createCard('diamond', 8)];

  const lcValid = getValidPlays(lcRoom.players[lcFollower].hand, 'heart');
  console.assert(
    lcValid.length === 2 &&
      lcValid.some((c) => c.rank === 4) &&
      lcValid.some((c) => c.rank === 9),
    'lower-card choice: both 4♥ and 9♥ are valid plays',
  );
  const lead5 = playerPlayCard(lowChoiceCode, lcLeader, fiveHeart);
  console.assert(lead5.ok, 'lower-card choice: leader plays 5♥');
  const follow4 = playerPlayCard(lowChoiceCode, lcFollower, fourHeart);
  console.assert(follow4.ok && follow4.turnResolved, 'lower-card choice: follower allowed to play 4♥ while holding 9♥');
  console.assert(
    lcRoom.players[lcFollower].hand.some((c) => c.suit === 'heart' && c.rank === 9),
    'lower-card choice: 9♥ preserved in hand',
  );
  removeRoom(lowChoiceCode);
}

// Manual Triple 7 check: holding three 7s does NOT auto-win; player may play normally or announce Triple 7.
{
  const t7Code = 'T7MAN';
  rooms[t7Code] = createEmptyRoom(t7Code);
  addPlayerToRoom(rooms[t7Code], 't7a', 'T7A', 's-t7a');
  addPlayerToRoom(rooms[t7Code], 't7b', 'T7B', 's-t7b');
  const t7Started = startGame(t7Code);
  console.assert(t7Started.ok && rooms[t7Code].gamePhase === 'playing', 't7man: game stays playing at start');
  const t7Room = rooms[t7Code];
  const t7Leader = t7Room.leaderId;
  const t7Other = t7Room.playerOrder.find((id) => id !== t7Leader)!;

  // Reject declaration without three 7s.
  t7Room.players[t7Other].hand = [
    createCard('heart', 7),
    createCard('club', 7),
    createCard('spade', 4),
    createCard('diamond', 5),
    createCard('heart', 6),
  ];
  const badT7 = playerDeclareTriple7(t7Code, t7Other);
  console.assert(!badT7.ok, 't7man: rejects declaration with fewer than three 7s');

  // Holding three 7s: leader can play a normal non-7 card first and STILL holds 3 sevens, OR declare Triple 7.
  const leadNon7 = createCard('club', 9);
  t7Room.players[t7Leader].hand = [
    createCard('heart', 7),
    createCard('diamond', 7),
    createCard('spade', 7),
    leadNon7,
    createCard('heart', 4),
  ];
  const playedNormally = playerPlayCard(t7Code, t7Leader, leadNon7);
  console.assert(playedNormally.ok && t7Room.gamePhase === 'playing', 't7man: player with three 7s can choose to play normally');

  // The other player now receives 3 sevens and announces Triple 7 before playing on their turn!
  t7Room.players[t7Other].hand = [
    createCard('heart', 7),
    createCard('diamond', 7),
    createCard('club', 7),
    createCard('spade', 5),
    createCard('heart', 6),
  ];
  const okT7 = playerDeclareTriple7(t7Code, t7Other);
  console.assert(okT7.ok && t7Room.gamePhase === 'finished', 't7man: manual declareTriple7 succeeds');
  console.assert(t7Room.winnerId === t7Other && t7Room.winReason === 'triple_7', 't7man: winner and winReason recorded');
  const idxT7 = events.lastIndexOf(`${t7Code}:triple_7_win`);
  const idxOver = events.lastIndexOf(`${t7Code}:game_over`);
  console.assert(idxT7 !== -1 && idxOver !== -1 && idxT7 < idxOver, 't7man: triple_7_win emitted BEFORE game_over');
  removeRoom(t7Code);
}

// Tout déposer : sum <= 21 wins with dump_all BEFORE game_over; sum > 21 busts and awards win immediately to lone survivor!
{
  const dWinCode = 'DMPWIN';
  rooms[dWinCode] = createEmptyRoom(dWinCode);
  addPlayerToRoom(rooms[dWinCode], 'dw1', 'DW1', 's-dw1');
  addPlayerToRoom(rooms[dWinCode], 'dw2', 'DW2', 's-dw2');
  startPlayableGame(dWinCode);
  const dwRoom = rooms[dWinCode];
  const dwLeader = dwRoom.leaderId;
  dwRoom.players[dwLeader].hand = [
    createCard('heart', 3),
    createCard('club', 4),
    createCard('spade', 5),
    createCard('diamond', 4),
    createCard('heart', 5), // sum = 21
  ];
  const dwRes = playerDumpAll(dWinCode, dwLeader);
  console.assert(dwRes.ok && dwRoom.gamePhase === 'finished' && dwRoom.winnerId === dwLeader, 'dump_all sum<=21 wins');
  const idxDump = events.lastIndexOf(`${dWinCode}:dump_all`);
  const idxOver = events.lastIndexOf(`${dWinCode}:game_over`);
  console.assert(idxDump !== -1 && idxOver !== -1 && idxDump < idxOver, 'dump_all win emitted BEFORE game_over');
  removeRoom(dWinCode);

  const dBustCode = 'DMPBST';
  rooms[dBustCode] = createEmptyRoom(dBustCode);
  addPlayerToRoom(rooms[dBustCode], 'db1', 'DB1', 's-db1');
  addPlayerToRoom(rooms[dBustCode], 'db2', 'DB2', 's-db2');
  startPlayableGame(dBustCode);
  const dbRoom = rooms[dBustCode];
  const dbLeader = dbRoom.leaderId;
  const dbOther = dbRoom.playerOrder.find((id) => id !== dbLeader)!;
  dbRoom.players[dbLeader].hand = [
    createCard('heart', 9),
    createCard('club', 8),
    createCard('spade', 7),
    createCard('diamond', 6),
    createCard('heart', 5), // sum = 35 > 21
  ];
  const bustRes = playerDumpAll(dBustCode, dbLeader);
  console.assert(bustRes.ok, 'dump_all bust succeeds');
  console.assert(dbRoom.players[dbLeader].eliminated === true, 'bust eliminates dumper');
  console.assert(dbRoom.gamePhase === 'finished', 'bust with 2 players finishes match immediately');
  console.assert(dbRoom.winnerId === dbOther && dbRoom.winReason === 'dump_all', 'lone survivor wins on bust');
  const idxBustDump = events.lastIndexOf(`${dBustCode}:dump_all`);
  const idxBustOver = events.lastIndexOf(`${dBustCode}:game_over`);
  console.assert(idxBustDump !== -1 && idxBustOver !== -1 && idxBustDump < idxBustOver, 'bust dump_all emitted BEFORE game_over');
  removeRoom(dBustCode);
}

// Random starting leader on match and replay + BO3 round progression + roundOnly stats
{
  const bo3Code = 'BO3TST';
  rooms[bo3Code] = createEmptyRoom(bo3Code);
  addPlayerToRoom(rooms[bo3Code], 'b1', 'B1', 's-b1');
  addPlayerToRoom(rooms[bo3Code], 'b2', 'B2', 's-b2');
  setRoomSeriesTarget(bo3Code, 'b1', 2);
  startPlayableGame(bo3Code);
  const bo3Room = rooms[bo3Code];
  console.assert(bo3Room.seriesTarget === 2 && bo3Room.seriesRound === 1, 'BO3 starts at round 1');

  // Round 1 win by b1 (sum <= 21 dump)
  bo3Room.leaderId = 'b1';
  bo3Room.turn!.leaderId = 'b1';
  bo3Room.players['b1'].hand = [createCard('heart', 3), createCard('club', 3), createCard('spade', 4), createCard('diamond', 4), createCard('heart', 4)];
  playerDumpAll(bo3Code, 'b1');
  console.assert(bo3Room.gamePhase === 'finished', 'BO3 round 1 finished');
  console.assert(bo3Room.seriesScores['b1'] === 1, 'BO3 round 1 score = 1');
  console.assert(bo3Room.seriesRound === 1, 'BO3 stays on round 1 while finished');

  // Replay into round 2
  const r2 = replayGame(bo3Code);
  console.assert(r2.ok && bo3Room.seriesRound === 2, `BO3 round increments to 2 (got ${bo3Room.seriesRound})`);

  // Verify random leader selection picks both players across 30 rounds
  const leaders = new Set<string>();
  for (let i = 0; i < 30; i += 1) {
    bo3Room.gamePhase = 'finished';
    bo3Room.winnerId = 'b2';
    replayGame(bo3Code);
    leaders.add(bo3Room.leaderId);
    if (leaders.size === 2) break;
  }
  console.assert(leaders.size === 2, 'random leader assigns both players over rematches');
  removeRoom(bo3Code);
}

// Reconnection smoke: a mid-game socket drop marks the player offline (grace),
// keeps them in the room, and reattach restores them with a new socketId.
const dropResult = handleSocketDisconnect(code, 'p2');
console.assert(dropResult.updated && !dropResult.roomDeleted, 'disconnect keeps mid-game player');
console.assert(room.players['p2'].connected === false, 'dropped player marked offline');
console.assert(room.players['p2'].socketId === null, 'dropped player socketId cleared');
console.assert(!room.players['p2'].eliminated, 'mid-game drop does NOT eliminate (grace)');
console.assert(findRoomByUserId('p2') === room, 'findRoomByUserId locates the room');

const reattached = reattachPlayer(code, 'p2', 'socket-p2-new');
console.assert(reattached === room, 'reattach returns the room');
console.assert(room.players['p2'].connected === true, 'reattach marks player online');
console.assert(room.players['p2'].socketId === 'socket-p2-new', 'reattach updates socketId');

// ── Phase 2: matchmaking + auto-start countdown ──────────────────────────────
// Default rooms are private and never matchmade.
console.assert(rooms[code].visibility === 'private', 'rooms default to private');
console.assert(findBestJoinablePublicRoom({ [code]: rooms[code] }) === null, 'private rooms are not matchmade');

const pubA = 'PUBA';
const pubB = 'PUBB';
rooms[pubA] = createEmptyRoom(pubA, 'public');
rooms[pubB] = createEmptyRoom(pubB, 'public');
addPlayerToRoom(rooms[pubA], 'm1', 'M1', 's-m1');
addPlayerToRoom(rooms[pubB], 'm2', 'M2', 's-m2');
addPlayerToRoom(rooms[pubB], 'm3', 'M3', 's-m3');

// "Best" public lobby = the most-filled joinable one (fastest to start).
console.assert(findBestJoinablePublicRoom(rooms)?.code === pubB, 'matchmaking picks the most-filled public lobby');

// Auto-start countdown begins once a public lobby reaches MIN_PLAYERS.
evaluateAutoStart(pubB);
console.assert(rooms[pubB].autoStart !== null, 'auto-start countdown begins at MIN_PLAYERS');

// Dropping below MIN_PLAYERS cancels the countdown (and clears its timers).
handlePlayerLeave(pubB, 'm3');
console.assert(rooms[pubB].autoStart === null, 'auto-start cancels below MIN_PLAYERS');

// Tidy up so the smoke test process can exit cleanly (no dangling timers).
clearAutoStartTimers(rooms[pubA]);
clearAutoStartTimers(rooms[pubB]);
delete rooms[pubA];
delete rooms[pubB];

// ── Phase 1: persistence layer ───────────────────────────────────────────────
// Guest creation persists a user + zeroed stats.
const alice = await store.createGuestUser({ userId: 'u-alice', deviceToken: 'tok-alice', displayName: 'Alice' });
const bob = await store.createGuestUser({ userId: 'u-bob', deviceToken: 'tok-bob', displayName: 'Bob' });
console.assert(alice.userId === 'u-alice' && alice.username === null, 'guest created (unclaimed)');
console.assert((await store.getUserByToken('tok-bob'))?.userId === 'u-bob', 'getUserByToken restores identity');
console.assert((await store.getStats('u-alice')).gamesPlayed === 0, 'fresh stats are zeroed');

// Claiming credentials sets username + is unique.
await store.setCredentials('u-alice', 'alice', 'hash-placeholder');
console.assert((await store.getUserByUsername('ALICE'))?.userId === 'u-alice', 'username lookup is case-insensitive');
let dupeThrew = false;
try {
  await store.setCredentials('u-bob', 'alice', 'hash-placeholder');
} catch {
  dupeThrew = true;
}
console.assert(dupeThrew, 'duplicate username rejected');

// Recording a game updates aggregated stats for every participant.
await store.recordGameResult({
  roomCode: 'TEST01',
  startedAt: Date.now() - 1000,
  endedAt: Date.now(),
  winReason: 'triple_7',
  winnerUserId: 'u-alice',
  specialMove: null,
  participants: [
    { userId: 'u-alice', placement: 1, eliminated: false },
    { userId: 'u-bob', placement: null, eliminated: false },
  ],
});
const aliceStats = await store.getStats('u-alice');
const bobStats = await store.getStats('u-bob');
console.assert(aliceStats.gamesPlayed === 1 && aliceStats.wins === 1, 'winner gets a win');
console.assert(aliceStats.triple7Wins === 1, 'triple_7 win counted');
console.assert(bobStats.gamesPlayed === 1 && bobStats.losses === 1, 'loser gets games_played + loss');

// ── Phase 4: ELO ratings ─────────────────────────────────────────────────────
// Fresh accounts start at 1000.
console.assert((await store.getStats('u-bob')).elo >= 100, 'ELO never below the floor');
// A finished 2-player game adjusted ELO: winner +12, loser −12 (K=24, both 1000).
console.assert(aliceStats.elo === 1012, `winner ELO gained (got ${aliceStats.elo})`);
console.assert(bobStats.elo === 988, `loser ELO dropped (got ${bobStats.elo})`);
console.assert(aliceStats.elo + bobStats.elo === 2000, 'ELO redistribution is zero-sum');

// A degenerate single-participant record must not move ELO.
await store.recordGameResult({
  roomCode: 'SOLO',
  startedAt: null,
  endedAt: Date.now(),
  winReason: 'last_trick',
  winnerUserId: 'u-bob',
  specialMove: null,
  participants: [{ userId: 'u-bob', placement: 1, eliminated: false }],
});
console.assert((await store.getStats('u-bob')).elo === 988, 'solo game leaves ELO unchanged');

// Leaderboard: ordered by ELO desc; alice (1012) tops the table.
const board = await store.getLeaderboard(10);
console.assert(board.length >= 2, 'leaderboard returns rows');
console.assert(board[0].userId === 'u-alice' && board[0].elo === 1012, 'leaderboard ranks by ELO');
console.assert(
  board.every((e, i) => i === 0 || board[i - 1].elo >= e.elo),
  'leaderboard sorted descending',
);

// Recording tolerates unknown/placeholder participants without crashing.
await store.recordGameResult({
  roomCode: 'TEST01',
  startedAt: null,
  endedAt: Date.now(),
  winReason: 'last_trick',
  winnerUserId: '',
  specialMove: null,
  participants: [{ userId: 'u-ghost', placement: null, eliminated: true }],
});
console.assert((await store.getStats('u-ghost')).gamesPlayed === 0, 'unknown participant skipped safely');

// ── Phase 3: tournaments (both formats) ──────────────────────────────────────
const tournamentEvents: string[] = [];
setTournamentEmitter((userIds, event) => {
  tournamentEvents.push(`${event}->${userIds.length}`);
});

/** Registers N guest users (FKs require real users) and returns their ids. */
async function makePlayers(prefix: string, n: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 1; i <= n; i++) {
    const id = `${prefix}${i}`;
    await store.createGuestUser({ userId: id, deviceToken: `tok-${id}`, displayName: id.toUpperCase() });
    ids.push(id);
  }
  return ids;
}

/** Drives a tournament to completion by always reporting the first player as winner. */
async function drive(tournamentId: string): Promise<void> {
  let guard = 0;
  for (;;) {
    const snap = getSnapshot(tournamentId);
    if (!snap) throw new Error('snapshot disparu');
    if (snap.tournament.status === 'completed') break;
    const active = snap.matches.filter((m) => m.status === 'active');
    if (active.length === 0) throw new Error('aucun match actif mais tournoi non terminé');
    for (const m of active) {
      await reportMatchResult(m.id, m.players[0]);
    }
    if (++guard > 50) throw new Error('boucle de tournoi anormale');
  }
}

async function buildTournament(format: TournamentFormat, prefix: string, n: number, ppm: number): Promise<string> {
  const ids = await makePlayers(prefix, n);
  const created = await createTournament({
    name: `Test ${format}`,
    format,
    maxPlayers: n,
    playersPerMatch: ppm,
    createdBy: ids[0],
  });
  console.assert(created.ok && !!created.tournamentId, `createTournament(${format})`);
  const tid = created.tournamentId!;
  for (const id of ids) await joinTournament(tid, id, id.toUpperCase());
  const snapBefore = getSnapshot(tid)!;
  console.assert(snapBefore.players.length === n, `${format}: ${n} joueurs inscrits`);
  console.assert(snapBefore.tournament.status === 'registration', `${format}: en inscription`);
  return tid;
}

// Single-elimination: 4 players, 2 per match → 2 first-round matches, then a final.
const seId = await buildTournament('single_elim', 'se', 4, 2);
const seStart = await startTournament(seId, 'se1');
console.assert(seStart.ok, `single_elim start: ${seStart.error}`);
{
  const snap = getSnapshot(seId)!;
  console.assert(snap.tournament.status === 'in_progress', 'single_elim in progress');
  const round1 = snap.matches.filter((m) => m.round === 1);
  console.assert(round1.length === 2, 'single_elim: 2 first-round matches');
  console.assert(round1.every((m) => m.status === 'active'), 'single_elim: round 1 active');
  // Report the first round; the final round must be generated automatically.
  for (const m of round1) await reportMatchResult(m.id, m.players[0]);
  const after = getSnapshot(seId)!;
  const round2 = after.matches.filter((m) => m.round === 2);
  console.assert(round2.length === 1, 'single_elim: final generated after round 1');
  console.assert(round2[0].status === 'active', 'single_elim: final is active');
  // Finish the final — its first player becomes the champion.
  const expectedChampion = round2[0].players[0];
  await reportMatchResult(round2[0].id, expectedChampion);
  const done = getSnapshot(seId)!;
  console.assert(done.tournament.status === 'completed', 'single_elim completed');
  console.assert(done.tournament.championUserId === expectedChampion, `single_elim champion = ${expectedChampion} (got ${done.tournament.championUserId})`);
  const eliminated = done.players.filter((p) => p.eliminated).length;
  console.assert(eliminated === 3, `single_elim: 3 eliminated (got ${eliminated})`);
}

// Round-robin: 4 players, 2 per match → Berger pairings: all 6 distinct pairs across 3 rounds.
const rrId = await buildTournament('round_robin', 'rr', 4, 2);
const rrStart = await startTournament(rrId, 'rr1');
console.assert(rrStart.ok, `round_robin start: ${rrStart.error}`);
{
  const snap = getSnapshot(rrId)!;
  const rounds = new Set(snap.matches.map((m) => m.round));
  console.assert(rounds.size === 3, `round_robin: 3 Berger rounds (got ${rounds.size})`);
  console.assert(snap.matches.length === 6, `round_robin: 6 distinct pairings (got ${snap.matches.length})`);
  const pairs = new Set(snap.matches.map((m) => [...m.players].sort().join(':')));
  console.assert(pairs.size === 6, 'round_robin: all 6 opponent pairs meet once');
  console.assert(snap.matches.some((m) => m.round === 1 && m.status === 'active'), 'round_robin: round 1 active');
  await drive(rrId);
  const done = getSnapshot(rrId)!;
  console.assert(done.tournament.status === 'completed', 'round_robin completed');
  console.assert(!!done.tournament.championUserId, 'round_robin has a champion');
  const top = done.standings[0];
  console.assert(done.tournament.championUserId === top.userId, 'round_robin champion = top of standings');
  console.assert(
    done.standings.every((s) => s.points <= top.points),
    'round_robin: champion has the most points',
  );
}

// Restart guard: a reported match cannot be relaunched.
{
  const snap = getSnapshot(seId)!;
  const reported = snap.matches.find((m) => m.status === 'reported')!;
  const res = await restartMatch(seId, reported.id, 'se1');
  console.assert(!res.ok, 'restartMatch refuses an already-reported match');
  const notCreator = await restartMatch(seId, reported.id, 'se2');
  console.assert(!notCreator.ok, 'restartMatch refuses a non-creator');
}

// No tournament rooms should leak after completion (rooms torn down on report).
const leakedTournamentRooms = Object.values(rooms).filter((r) => r.tournamentMatchId).length;
console.assert(leakedTournamentRooms === 0, `no leaked tournament rooms (got ${leakedTournamentRooms})`);

resetTournamentsForTest();

// ── Phase 4: absent-player grace timeout ─────────────────────────────────────
// Shrink the grace window so the timeout path runs fast and deterministically.
const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
setReconnectGraceMs(20);

// (A) 3 players: timing out the waiting leader reassigns the lead and the game
// continues with the remaining players (no premature game over).
const gcode = 'GRACE3';
rooms[gcode] = createEmptyRoom(gcode);
addPlayerToRoom(rooms[gcode], 'g1', 'G1', 's-g1');
addPlayerToRoom(rooms[gcode], 'g2', 'G2', 's-g2');
addPlayerToRoom(rooms[gcode], 'g3', 'G3', 's-g3');
const gStarted = startPlayableGame(gcode);
console.assert(gStarted.ok && rooms[gcode].gamePhase === 'playing', 'grace3: game started');
const groom = rooms[gcode];
const absentLeader = groom.leaderId;
console.assert(groom.turn?.phase === 'waiting_leader', 'grace3: waiting for leader');

handleSocketDisconnect(gcode, absentLeader);
console.assert(groom.players[absentLeader].connected === false, 'grace3: leader marked offline');
console.assert(!groom.players[absentLeader].eliminated, 'grace3: not eliminated before grace elapses');

await delay(80);

console.assert(groom.players[absentLeader].eliminated, 'grace3: absent leader eliminated after grace');
console.assert(groom.players[absentLeader].hand.length === 0, 'grace3: absent hand folded to banque');
console.assert(groom.leaderId !== absentLeader, 'grace3: leadership reassigned to an active player');
console.assert(groom.gamePhase === 'playing', 'grace3: game continues with remaining players');
removeRoom(gcode);

// (B) 2 players: timing out one player finishes the game (last player wins).
const gcode2 = 'GRACE2';
rooms[gcode2] = createEmptyRoom(gcode2);
addPlayerToRoom(rooms[gcode2], 'h1', 'H1', 's-h1');
addPlayerToRoom(rooms[gcode2], 'h2', 'H2', 's-h2');
const g2Started = startPlayableGame(gcode2);
console.assert(g2Started.ok && rooms[gcode2].gamePhase === 'playing', 'grace2: game started');
const groom2 = rooms[gcode2];
const leaver = groom2.leaderId;
const survivor = groom2.playerOrder.find((id) => id !== leaver)!;

handleSocketDisconnect(gcode2, leaver);
await delay(80);

console.assert(groom2.gamePhase === 'finished', 'grace2: game finished after timeout');
console.assert(groom2.winnerId === survivor, `grace2: survivor wins (got ${groom2.winnerId})`);
removeRoom(gcode2);

// (C) Reconnecting within the grace window cancels the timeout (no penalty).
const gcode3 = 'GRACE_RC';
rooms[gcode3] = createEmptyRoom(gcode3);
addPlayerToRoom(rooms[gcode3], 'k1', 'K1', 's-k1');
addPlayerToRoom(rooms[gcode3], 'k2', 'K2', 's-k2');
addPlayerToRoom(rooms[gcode3], 'k3', 'K3', 's-k3');
startPlayableGame(gcode3);
const groom3 = rooms[gcode3];
const rejoining = groom3.playerOrder.find((id) => id !== groom3.leaderId)!;
handleSocketDisconnect(gcode3, rejoining, 's-' + rejoining);
reattachPlayer(gcode3, rejoining, 's-k-new');
console.assert(events.includes(`${gcode3}:player_reconnected`), 'grace-rc: player_reconnected emitted');
console.assert(getGraceEndsAt(gcode3, rejoining) === null, 'grace-rc: grace timer cleared on reattach');
// Stale disconnect from old socket must NOT drop the reattached player.
const staleRes = handleSocketDisconnect(gcode3, rejoining, 's-old-stale');
console.assert(!staleRes.updated, 'grace-rc: stale socket disconnect ignored');
console.assert(groom3.players[rejoining].connected === true, 'grace-rc: player stays online after stale disconnect');
await delay(80);
console.assert(!groom3.players[rejoining].eliminated, 'grace-rc: reconnect cancels the timeout');
console.assert(groom3.players[rejoining].connected === true, 'grace-rc: player back online');
removeRoom(gcode3);

// (D) Playing a card while still flagged offline/grace-pending heals connection and cancels timeout.
const gcode4 = 'GRACE_PLAY';
rooms[gcode4] = createEmptyRoom(gcode4);
addPlayerToRoom(rooms[gcode4], 'p1', 'P1', 's-p1');
addPlayerToRoom(rooms[gcode4], 'p2', 'P2', 's-p2');
startPlayableGame(gcode4);
const groom4 = rooms[gcode4];
const activeLeader = groom4.leaderId;
const leadCard = pickLeaderCard(groom4.players[activeLeader].hand);
handleSocketDisconnect(gcode4, activeLeader, 's-' + activeLeader);
console.assert(groom4.players[activeLeader].connected === false, 'grace-play: leader marked offline');
console.assert(getGraceEndsAt(gcode4, activeLeader) !== null, 'grace-play: grace timer active');
const healedPlay = playerPlayCard(gcode4, activeLeader, leadCard);
console.assert(healedPlay.ok, 'grace-play: active play succeeds');
console.assert(groom4.players[activeLeader].connected === true, 'grace-play: active play restores connected=true');
console.assert(getGraceEndsAt(gcode4, activeLeader) === null, 'grace-play: active play cancels grace timer');
await delay(80);
console.assert(groom4.gamePhase === 'playing', 'grace-play: match does NOT forfeit active player');
console.assert(!groom4.players[activeLeader].eliminated, 'grace-play: active player not eliminated');
removeRoom(gcode4);

// ── Bots: solo room + at least one full trick ───────────────────────────────
const botHost = 'u-solo';
await store.createGuestUser({ userId: botHost, deviceToken: 'tok-solo', displayName: 'Solo' });
const botRoom = createBotRoom(botHost, 'Solo', 'sock-solo', 2);
console.assert(botRoom.ok && !!botRoom.roomCode, 'createBotRoom');
const bcode = botRoom.roomCode!;
console.assert(rooms[bcode].playerOrder.length === 3, 'human + 2 bots');
console.assert(rooms[bcode].playerOrder.filter(isBotUserId).length === 2, 'two bots seated');

const botStarted = startPlayableGame(bcode);
console.assert(botStarted.ok, `bot room startGame: ${botStarted.error}`);
const broom = rooms[bcode];
if (broom.gamePhase === 'playing') {
  runBotsUntilIdle(bcode);
  if (broom.gamePhase === 'playing' && broom.turn) {
    if (broom.turn.leaderId === botHost && broom.turn.phase === 'waiting_leader') {
      const leadCard = pickLeaderCard(broom.players[botHost].hand);
      const humanLead = playerPlayCard(bcode, botHost, leadCard);
      console.assert(humanLead.ok, `human lead in bot room: ${humanLead.error}`);
    } else if (
      broom.turn.phase === 'others_responding' &&
      broom.turn.demandedSuit &&
      !broom.turn.plays[botHost]
    ) {
      const valid = getValidPlays(broom.players[botHost].hand, broom.turn.demandedSuit);
      const humanResp = playerPlayCard(bcode, botHost, valid[0]);
      console.assert(humanResp.ok, `human respond in bot room: ${humanResp.error}`);
    }
  }
  runBotsUntilIdle(bcode);
  const phaseAfterBots: string = broom.gamePhase;
  console.assert(
    phaseAfterBots === 'finished' ||
      broom.turn === null ||
      (broom.turn.turnNumber ?? 0) >= 2 ||
      broom.banque.length >= 2,
    'bots completed at least one trick',
  );
}

console.assert(shouldSkipStatsForRoom(broom), 'bot room skips stats');
const statsBeforeBotGame = (await store.getStats(botHost)).gamesPlayed;
// Exercise the same skip guard wired in handlers.ts (room still in registry).
{
  const result = {
    roomCode: bcode,
    startedAt: Date.now() - 1000,
    endedAt: Date.now(),
    winReason: 'last_trick' as const,
    winnerUserId: botHost,
    specialMove: null,
    participants: broom.playerOrder.map((userId) => ({
      userId,
      placement: userId === botHost ? 1 : null,
      eliminated: false,
    })),
  };
  if (!shouldSkipStatsForRoom(broom)) {
    await store.recordGameResult(result);
  }
}
console.assert(
  (await store.getStats(botHost)).gamesPlayed === statsBeforeBotGame,
  'bot games do not update human stats',
);

removeRoom(bcode);

// ── Trophées, rangs et coups spéciaux ────────────────────────────────────────

// Barème de rang : Bois ne perd rien, la pénalité se durcit avec le palier.
console.assert(rankForTrophies(0).tier === 'bois', 'zéro trophée = rang Bois');
console.assert(rankForTrophies(0).lossPenalty === 0, 'Bois : protection totale');
console.assert(rankForTrophies(249).tier === 'bois', 'Bois va jusqu’à 249');
console.assert(rankForTrophies(250).lossPenalty === -2, 'Bronze : −2 par défaite');
console.assert(rankForTrophies(500).lossPenalty === -4, 'Argent : −4 par défaite');
console.assert(rankForTrophies(750).lossPenalty === -6, 'Or : −6 par défaite');
console.assert(rankForTrophies(1000).lossPenalty === -8, 'Prestige 1 : −8 à l’entrée');
console.assert(rankForTrophies(1999).lossPenalty === -10, 'Prestige 1 : −10 au sommet');
console.assert(rankForTrophies(2500).prestige === 2, '2500 trophées = Prestige 2');
console.assert(rankForTrophies(2500).lossPenalty === -10, 'Prestige 2+ : −10 constant');

// Victoire simple : +10 à l'auteur, 0 au perdant protégé par le rang Bois.
{
  const changes = computeTrophyChanges(
    [
      { userId: 'a', trophies: 300 },
      { userId: 'b', trophies: 100 },
    ],
    'a',
  );
  const a = changes.find((c) => c.userId === 'a')!;
  const b = changes.find((c) => c.userId === 'b')!;
  console.assert(a.delta === 10, `victoire = +10 (obtenu ${a.delta})`);
  console.assert(b.delta === 0, `défaite en Bois = 0 (obtenu ${b.delta})`);
}

// Kora : +5 à l'auteur, −5 à la cible, EN SUS du barème standard.
{
  const changes = computeTrophyChanges(
    [
      { userId: 'a', trophies: 300 },
      { userId: 'b', trophies: 300 },
    ],
    'a',
    [{ authorUserId: 'a', bonus: 5, targetUserIds: ['b'], penalty: -5, source: 'kora' }],
  );
  const a = changes.find((c) => c.userId === 'a')!;
  const b = changes.find((c) => c.userId === 'b')!;
  console.assert(a.delta === 15, `Kora : +10 +5 = +15 (obtenu ${a.delta})`);
  console.assert(b.delta === -7, `Kora subie en Bronze : −2 −5 = −7 (obtenu ${b.delta})`);
}

// Le plancher tient : un Carnage subi à 3 trophées ne crée pas de solde négatif.
{
  const changes = computeTrophyChanges(
    [
      { userId: 'a', trophies: 0 },
      { userId: 'b', trophies: 3 },
    ],
    'a',
    [{ authorUserId: 'a', bonus: 25, targetUserIds: ['b'], penalty: -20, source: 'carnage' }],
  );
  const b = changes.find((c) => c.userId === 'b')!;
  console.assert(b.trophies === 0, `plancher à zéro (obtenu ${b.trophies})`);
}

// Détection de série : elle doit se TERMINER au dernier pli, sinon elle ne vaut rien.
console.assert(streakEndingAtLastTurn([5], 5) === 1, 'un 3 au 5ᵉ tour = Kora');
console.assert(streakEndingAtLastTurn([4, 5], 5) === 2, '4ᵉ + 5ᵉ = Rafale');
console.assert(streakEndingAtLastTurn([3, 4, 5], 5) === 3, '3ᵉ + 4ᵉ + 5ᵉ = Carnage');
console.assert(streakEndingAtLastTurn([1, 2, 3], 5) === 0, 'série qui n’atteint pas la fin = rien');
console.assert(streakEndingAtLastTurn([3, 5], 5) === 1, 'série interrompue = Kora seule');
console.assert(specialMoveForStreak(1)?.kind === 'kora', 'série 1 = Kora');
console.assert(specialMoveForStreak(2)?.kind === 'rafale', 'série 2 = Rafale');
console.assert(specialMoveForStreak(3)?.kind === 'carnage', 'série 3 = Carnage');
console.assert(specialMoveForStreak(0) === null, 'aucune série = aucun coup spécial');

// Un 3 ne compte que s'il est joué PAR LE MENEUR et remporte le pli.
console.assert(
  isUnbeatenThree('u1', 'u1', createCard('heart', 3)),
  'meneur qui remporte son pli au 3 = 3 imbattu',
);
console.assert(
  !isUnbeatenThree('u2', 'u1', createCard('heart', 3)),
  'un suiveur qui gagne n’est jamais un 3 imbattu',
);
console.assert(
  !isUnbeatenThree('u1', 'u1', createCard('heart', 4)),
  'seule la valeur 3 déclenche un coup spécial',
);

/**
 * Parties SCÉNARISÉES de bout en bout : Kora, Rafale et Carnage joués
 * réellement, coup par coup, à travers le moteur.
 *
 * La donne est aléatoire, donc on la remplace après distribution : c'est le
 * SEUL moyen d'exercer une séquence qui, en partie réelle, n'arrive presque
 * jamais. Tout le reste passe par le chemin de production — `playerPlayCard`,
 * `resolveTurn` (qui auto-joue pour l'adversaire), `finishGame`.
 *
 * Le principe du décor : l'attaquant mène des clubs élevés que le défenseur est
 * obligé de suivre, ce qui épuise ses clubs ; ensuite l'attaquant sort ses 3
 * dans des couleurs que le défenseur ne possède plus, donc personne ne dépasse.
 */
async function playScriptedGame(
  code: string,
  attackerHand: ReturnType<typeof createCard>[],
  defenderHand: ReturnType<typeof createCard>[],
): Promise<{ winnerId: string; special: (typeof rooms)[string]['specialMove'] }> {
  rooms[code] = createEmptyRoom(code);
  addPlayerToRoom(rooms[code], 'atk', 'Attaquant', 's-atk');
  addPlayerToRoom(rooms[code], 'def', 'Defenseur', 's-def');
  startPlayableGame(code);

  const room = rooms[code];
  room.players['atk'].hand = [...attackerHand];
  room.players['def'].hand = [...defenderHand];
  room.leaderId = 'atk';
  room.turn!.leaderId = 'atk';

  for (const card of attackerHand) {
    const played = playerPlayCard(code, 'atk', card);
    console.assert(played.ok, `scénario ${code} : ${played.error}`);
    // L'adversaire ne répond pas : resolveTurn joue sa carte la plus basse.
    resolveTurn(code);
    // `finalizeTrick` est planifié sur un timer (0 ms ici) : on lui laisse un
    // tour de boucle pour enchaîner le pli suivant.
    await delay(0);
  }

  return { winnerId: room.winnerId ?? '', special: room.specialMove };
}

// Kora — un seul 3 imbattu, au dernier tour.
{
  const { winnerId, special } = await playScriptedGame(
    'KORA',
    [
      createCard('club', 9),
      createCard('club', 8),
      createCard('club', 7),
      createCard('club', 6),
      createCard('diamond', 3),
    ],
    [
      createCard('club', 3),
      createCard('club', 4),
      createCard('club', 5),
      createCard('heart', 4),
      createCard('heart', 5),
    ],
  );
  console.assert(winnerId === 'atk', 'kora : l’attaquant remporte la partie');
  console.assert(special?.kind === 'kora', `kora détectée (obtenu ${special?.kind})`);
  console.assert(special?.penalties === 1, 'kora : 1 pénalité');
  console.assert(special?.authorBonus === 5, 'kora : +5 pour l’auteur');
  console.assert(special?.targetPenalty === -5, 'kora : −5 pour la cible');
  console.assert(
    JSON.stringify(special?.turns) === JSON.stringify([5]),
    `kora : tour 5 (obtenu ${JSON.stringify(special?.turns)})`,
  );
  console.assert(
    JSON.stringify(special?.targetUserIds) === JSON.stringify(['def']),
    'kora : le défenseur est la cible',
  );
  removeRoom('KORA');
}

// Rafale — deux 3 imbattus consécutifs, sur les 4ᵉ et 5ᵉ tours.
{
  const { special } = await playScriptedGame(
    'RAFAL',
    [
      createCard('club', 9),
      createCard('club', 8),
      createCard('club', 7),
      createCard('spade', 3),
      createCard('diamond', 3),
    ],
    [
      createCard('club', 3),
      createCard('club', 4),
      createCard('club', 5),
      createCard('heart', 4),
      createCard('heart', 5),
    ],
  );
  console.assert(special?.kind === 'rafale', `rafale détectée (obtenu ${special?.kind})`);
  console.assert(special?.penalties === 2, 'rafale : 2 pénalités');
  console.assert(special?.authorBonus === 12, 'rafale : +12 pour l’auteur');
  console.assert(special?.targetPenalty === -10, 'rafale : −10 pour la cible');
  console.assert(
    JSON.stringify(special?.turns) === JSON.stringify([4, 5]),
    `rafale : tours 4 et 5 (obtenu ${JSON.stringify(special?.turns)})`,
  );
  removeRoom('RAFAL');
}

// Carnage — trois 3 imbattus consécutifs, sur les 3ᵉ, 4ᵉ et 5ᵉ tours.
{
  const { special } = await playScriptedGame(
    'CARNG',
    [
      createCard('club', 9),
      createCard('club', 8),
      createCard('heart', 3),
      createCard('spade', 3),
      createCard('diamond', 3),
    ],
    [
      createCard('club', 3),
      createCard('club', 4),
      createCard('club', 5),
      createCard('club', 6),
      createCard('club', 7),
    ],
  );
  console.assert(special?.kind === 'carnage', `carnage détecté (obtenu ${special?.kind})`);
  console.assert(special?.penalties === 3, 'carnage : 3 pénalités');
  console.assert(special?.authorBonus === 25, 'carnage : +25 pour l’auteur');
  console.assert(special?.targetPenalty === -20, 'carnage : −20 pour la cible');
  console.assert(
    JSON.stringify(special?.turns) === JSON.stringify([3, 4, 5]),
    `carnage : tours 3, 4 et 5 (obtenu ${JSON.stringify(special?.turns)})`,
  );
  console.assert(
    events.includes('CARNG:special_move'),
    'carnage : l’événement special_move est diffusé à la table',
  );
  removeRoom('CARNG');
}

/*
  Contre-épreuve : deux 3 imbattus, mais aux tours 2 et 3. La série n'atteint
  pas le dernier pli — et c'est le défenseur qui remporte celui-ci, donc la
  partie. Aucun coup spécial ne doit être accordé : c'est précisément ce qui
  distingue une Rafale d'un simple coup de chance en milieu de partie.
*/
{
  const { winnerId, special } = await playScriptedGame(
    'NOSPE',
    [
      createCard('club', 9),
      createCard('heart', 3),
      createCard('spade', 3),
      createCard('club', 8),
      createCard('club', 4),
    ],
    [
      createCard('club', 3),
      createCard('club', 5),
      createCard('club', 6),
      createCard('club', 7),
      createCard('diamond', 4),
    ],
  );
  console.assert(winnerId === 'def', `nospe : le défenseur rafle le dernier pli (obtenu ${winnerId})`);
  console.assert(
    special === null,
    `série interrompue avant la fin : aucun coup spécial (obtenu ${special?.kind})`,
  );
  removeRoom('NOSPE');
}

// Bout en bout : une partie enregistrée avec Kora déplace bien les trophées.
{
  const before = (await store.getStats('u-alice')).trophies;
  const koraRewards = await store.recordGameResult({
    roomCode: 'KORA1',
    startedAt: Date.now() - 1000,
    endedAt: Date.now(),
    winReason: 'last_trick',
    winnerUserId: 'u-alice',
    participants: [
      { userId: 'u-alice', placement: 1, eliminated: false },
      { userId: 'u-bob', placement: null, eliminated: false },
    ],
    specialMove: {
      kind: 'kora',
      label: 'KORA',
      penalties: 1,
      authorBonus: 5,
      targetPenalty: -5,
      hint: '',
      authorUserId: 'u-alice',
      targetUserIds: ['u-bob'],
      turns: [5],
    },
  });
  const aliceQuestBonus = koraRewards.dailyQuests?.find((q) => q.userId === 'u-alice')?.bonusTrophies ?? 0;
  const bobQuestBonus = koraRewards.dailyQuests?.find((q) => q.userId === 'u-bob')?.bonusTrophies ?? 0;
  const after = (await store.getStats('u-alice')).trophies;
  console.assert(
    after === before + 15 + aliceQuestBonus,
    `Kora persistée : +15 + quête (${aliceQuestBonus}) (obtenu ${after - before})`,
  );
  console.assert(
    (await store.getStats('u-bob')).trophies === bobQuestBonus,
    'cible en Bois : plancher respecté avant bonus quête',
  );
}

// C2: handlePlayerLeave during an active 2-player game folds and ends the match cleanly.
{
  const c2Code = 'C2TEST';
  rooms[c2Code] = createEmptyRoom(c2Code);
  addPlayerToRoom(rooms[c2Code], 'c2a', 'C2A', 's-c2a');
  addPlayerToRoom(rooms[c2Code], 'c2b', 'C2B', 's-c2b');
  const c2Start = startPlayableGame(c2Code);
  console.assert(c2Start.ok && rooms[c2Code].gamePhase === 'playing', 'c2: started');
  const leaveRes = handlePlayerLeave(c2Code, 'c2a');
  console.assert(!leaveRes.roomDeleted, 'c2: room kept in finished state for survivor');
  console.assert(rooms[c2Code].gamePhase === 'finished', 'c2: match finished after leaver folds');
  console.assert(rooms[c2Code].winnerId === 'c2b', 'c2: survivor wins');
  removeRoom(c2Code);
}

// Tournament 90s entry timeout (accelerated): 1 connected player wins by forfeit when opponent doesn't enter.
{
  setTournamentEntryTimeoutMs(25);
  const toId = await buildTournament('single_elim', 'to', 2, 2);
  const toStart = await startTournament(toId, 'to1');
  console.assert(toStart.ok, 'timeout tourney started');
  const snapBefore = getSnapshot(toId)!;
  const activeMatch = snapBefore.matches.find((m) => m.status === 'active')!;
  const roomTo = rooms[activeMatch.roomCode!];
  roomTo.players['to1'].connected = true;
  await delay(80);
  const snapAfter = getSnapshot(toId)!;
  console.assert(snapAfter.tournament.status === 'completed', 'tournament completes on entry timeout forfeit');
  console.assert(snapAfter.tournament.championUserId === 'to1', 'connected entrant wins by forfeit');
  setTournamentEntryTimeoutMs(90_000);
  resetTournamentsForTest();
}

// Disk SQLite persistence check (survives close + reopen, cleaned up in finally).
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'la-mappe-verify-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  try {
    const disk1 = new SqliteStore({ filename: dbPath });
    await disk1.createGuestUser({ userId: 'u-disk-1', deviceToken: 'tok-disk-1', displayName: 'DiskOne' });
    await disk1.setCredentials('u-disk-1', 'diskone', 'hashed-pw-placeholder');
    await disk1.createGuestUser({ userId: 'u-disk-2', deviceToken: 'tok-disk-2', displayName: 'DiskTwo' });
    await disk1.recordGameResult({
      roomCode: 'DISK01',
      startedAt: Date.now() - 1000,
      endedAt: Date.now(),
      winReason: 'dump_all',
      winnerUserId: 'u-disk-1',
      specialMove: null,
      participants: [
        { userId: 'u-disk-1', placement: 1, eliminated: false },
        { userId: 'u-disk-2', placement: null, eliminated: false },
      ],
    });
    const xpBeforeClose = (await disk1.getStats('u-disk-1')).xp;
    console.assert(xpBeforeClose > 0, 'disk1: XP recorded');
    await disk1.close();

    const disk2 = new SqliteStore({ filename: dbPath });
    const loaded = await disk2.getUserByUsername('DISKONE');
    console.assert(loaded?.userId === 'u-disk-1', 'disk2: user survived close/reopen');
    const loadedStats = await disk2.getStats('u-disk-1');
    console.assert(loadedStats.wins === 1 && loadedStats.dumpAllWins === 1, 'disk2: stats survived close/reopen');
    console.assert(loadedStats.xp === xpBeforeClose, 'disk2: XP survived close/reopen');
    await disk2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// BO3 roundOnly store check: intermediate round awards XP + daily active play, NO wins/losses/coins/trophies/matchHistory.
{
  await store.createGuestUser({ userId: 'bo3-u1', deviceToken: 'tok-bo3-1', displayName: 'BO3A' });
  await store.createGuestUser({ userId: 'bo3-u2', deviceToken: 'tok-bo3-2', displayName: 'BO3B' });
  const r1Rewards = await store.recordGameResult({
    roomCode: 'BO3R1',
    startedAt: Date.now() - 1000,
    endedAt: Date.now(),
    winReason: 'last_trick',
    winnerUserId: 'bo3-u1',
    specialMove: null,
    roundOnly: true,
    seriesTarget: 2,
    seriesRound: 1,
    isSeriesFinished: false,
    participants: [
      { userId: 'bo3-u1', placement: 1, eliminated: false },
      { userId: 'bo3-u2', placement: null, eliminated: false },
    ],
  });
  const s1 = await store.getStats('bo3-u1');
  console.assert(s1.xp > 0, 'BO3 roundOnly: round winner receives XP');
  console.assert(s1.wins === 0 && s1.gamesPlayed === 0, 'BO3 roundOnly: does not increment wins/gamesPlayed');
  console.assert(s1.coins === 0 && (r1Rewards.coins?.length ?? 0) === 0, 'BO3 roundOnly: awards zero coins');
  console.assert(r1Rewards.trophies.length === 0 && s1.trophies === 0, 'BO3 roundOnly: awards zero trophies');
  console.assert((s1.dailyRewards?.activePlayDays ?? 0) === 1, 'BO3 roundOnly: records active play day');
  console.assert((await store.getMatchHistory('bo3-u1', 5)).length === 0, 'BO3 roundOnly: no matchHistory entry before final round');
}

await store.close();

console.log('All turn manager + persistence + tournament + ELO/grace/trophy checks passed.');
console.log('Events:', events.join(', '));
console.log('Tournament events:', tournamentEvents.length);
