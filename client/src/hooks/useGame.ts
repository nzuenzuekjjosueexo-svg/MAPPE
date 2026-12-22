import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { getMessages, translateServerError } from '../i18n';
import { loadPrefs } from '../prefs/prefs';
import type {
  AccountStatus,
  AppView,
  AuthenticatedEvent,
  Card,
  CardPlayedEvent,
  CoinAward,
  CosmeticCatalogueAck,
  CosmeticKind,
  EmoteBroadcast,
  EmoteId,
  GameOverEvent,
  GameStateSyncEvent,
  JoinRandomRoomAck,
  LeaderboardEntry,
  ListPublicRoomsAck,
  MatchCountdownEvent,
  MatchFoundEvent,
  MatchWaitingEvent,
  PlayerTimedOutEvent,
  PlayerDisconnectedEvent,
  PublicRoomSummary,
  QuickMatchAck,
  RankInfo,
  RankTierSummary,
  RejoinGameAck,
  RoomFullEvent,
  RoomVisibility,
  RoomView,
  SpecialMoveView,
  StatsUpdatedEvent,
  Suit,
  TimerStartedEvent,
  TimerTickEvent,
  TournamentCancelledEvent,
  TournamentCompletedEvent,
  TournamentFormat,
  TournamentMatchReadyEvent,
  TournamentSnapshot,
  TournamentSummary,
  TrophyAward,
  TurnResolvedEvent,
  UserStats,
  WinReason,
  XpAward,
  XpProgress,
  BotDifficulty,
  DailyGiftClaimOutcome,
  DailyGiftStatusSummary,
  DailyQuestAward,
  FriendSearchMode,
  FriendsOverview,
  LobbyChatBroadcast,
  LobbyChatPresetId,
  MatchHistoryEntry,
  MysteryPacksEarnedEvent,
  PackKind,
  PackOpenOutcomeView,
  PlayerSearchEntry,
  PostMatchInsight,
  PublicProfileView,
  RoomInviteEvent,
  PendingSeasonRewardView,
  PlayerEconomyStateView,
  PendingPackView,
  SeasonRewardTierPreview,
  SeasonSummary,
  TurnDurationSec,
  UserSeasonStateView,
} from '../types';
import { ambientMusic } from '../audio/ambient';
import { sfx } from '../audio/sfx';
import { haptics } from '../utils/haptics';
import { usePrefs } from '../prefs/PrefsContext';
import { getValidPlays, serializeCardForSocket } from '../utils/cards';
import { preloadPlayerVisuals, preloadSkinPack } from '../utils/skinPreloader';
import {
  deleteFirebaseAuthUser,
  firebaseAuth,
  getCurrentFirebaseIdToken,
  getPendingRedirectToken,
  signOutFirebase,
  subscribeFirebaseUser,
} from '../firebase';
import {
  buildCloudSnapshotFromState,
  clearCloudProfileCache,
  computeCloudSnapshotHash,
  deleteCloudProfile,
  expandCloudSeasonMetaToServer,
  loadCloudAvatar,
  loadCloudProfile,
  saveCloudAvatar,
  saveCloudProfile,
  shouldRestoreCloudToServer,
} from '../utils/cloudProfile';
import {
  clearIdentityLocally,
  clearLocalPlayerName,
  clearSessionCookie,
  loadPersistedDeviceToken,
  persistIdentityLocally,
  persistLocalPlayerName,
  readLocalDeviceToken,
  syncSessionCookie,
} from '../utils/identityStorage';
import { DEFAULT_EMOTES } from '../components/EmoteWheel';
import type { SeatEmote } from '../components/SeatBadge';
import {
  isNativePlatform,
  subscribeAppLifecycle,
  subscribeNativeNetwork,
} from '../utils/native';

const EMOTE_META = new Map(DEFAULT_EMOTES.map((e) => [e.id, { glyph: e.glyph, label: e.label }]));
const EMOTE_DISPLAY_MS = 2400;
const DEFAULT_PRODUCTION_SERVER_URL = 'https://mappe-s1tu.onrender.com';

function nextClientActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Same origin on web; Render production backend in native APK unless overridden via VITE_SERVER_URL. */
const SERVER_URL =
  import.meta.env.VITE_SERVER_URL?.trim() ||
  (isNativePlatform()
    ? DEFAULT_PRODUCTION_SERVER_URL
    : typeof window !== 'undefined'
      ? window.location.origin
      : 'http://localhost:3000');

/** Un ack qui n'arrive jamais bloquerait un bouton « à vie » (audit §5.22). */
const EMIT_TIMEOUT_MS = 8_000;

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

// ═══════════════════════════════════════════════════════════════════════════
//  FILE D'ATTENTE D'ANIMATION — types
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Vue étendue : `'tables'` (navigateur de tables publiques) n'existe pas encore
 * dans `AppView` (types.ts, lot B). On élargit ici sans toucher au fichier
 * partagé ; `setAppView` accepte donc toujours un `AppView` classique.
 */
export type ExtendedAppView = AppView | 'tables';

export type AnimStepKind =
  | 'deal'
  | 'trick_start'
  | 'card_played'
  | 'reveal'
  | 'winner_highlight'
  | 'collect_to_bank'
  | 'dump_all'
  | 'triple_7'
  /** Kora / Rafale / Carnage — mise en scène intercalée avant l'écran de fin. */
  | 'special_move'
  | 'game_over'
  | 'resync';

/** Une carte jouée dans un pli archivé. */
export interface TrickRecordPlay {
  playerId: string;
  card: Card;
  /** Le joueur menait ce pli (il a imposé la couleur). */
  isLeader: boolean;
  /** Le joueur a remporté ce pli. */
  isWinner: boolean;
  /** false quand le joueur n'a pas suivi la couleur demandée (« dormir »). */
  followed: boolean;
}

/** Un pli résolu, archivé pour le journal des plis (TrickLogPanel, lot F). */
export interface TrickRecord {
  turnNumber: number;
  demandedSuit: Suit;
  leaderId: string;
  winnerId: string;
  winningCard: Card;
  /** Ordonné : meneur d'abord, puis sens de la table. */
  plays: TrickRecordPlay[];
  banqueSize: number;
  /** Date.now() au moment où l'animation du ramassage a été consommée. */
  at: number;
}

export type AnimStep =
  | { kind: 'deal'; seats: number; perSeat: number }
  | { kind: 'trick_start'; turnNumber: number; leaderId: string }
  | {
      kind: 'card_played';
      turnNumber: number;
      playerId: string;
      /** null ⇒ carte adverse, rendue face cachée. */
      card: Card | null;
      isLeader: boolean;
      demandedSuit: Suit;
      /** true quand le serveur a joué à la place du joueur (temps écoulé). */
      auto: boolean;
      handSize?: number;
    }
  | { kind: 'reveal'; turnNumber: number; playerId: string; card: Card; order: number; total: number }
  | {
      kind: 'winner_highlight';
      turnNumber: number;
      winnerId: string;
      card: Card;
      plays?: Record<string, Card>;
    }
  | {
      kind: 'collect_to_bank';
      turnNumber: number;
      winnerId: string;
      banqueSize: number;
      /** true ⇒ la partie s'achève : on laisse le pli affiché sous l'overlay. */
      gameEnding: boolean;
      record: TrickRecord;
    }
  | { kind: 'dump_all'; playerId: string; sum: number; won: boolean; cards?: Card[] }
  | { kind: 'triple_7'; winnerId: string; cards?: Card[] }
  | { kind: 'special_move'; move: SpecialMoveView }
  | {
      kind: 'game_over';
      winnerId: string;
      reason: WinReason;
      /**
       * Redondant avec l'étape `special_move` — et c'est VOULU : `hardResync`
       * ne conserve que le dernier `game_over`, donc porter l'info ici garantit
       * qu'un rattrapage de file ne l'efface jamais de l'écran de fin.
       */
      specialMove?: SpecialMoveView | null;
      seriesTarget?: 1 | 2;
      seriesRound?: number;
      seriesScores?: Record<string, number>;
      isSeriesFinished?: boolean;
      seriesWinnerId?: string | null;
      postMatchInsights?: Record<string, PostMatchInsight> | null;
    }
  | { kind: 'resync'; room: RoomView };

interface QueuedStep {
  step: AnimStep;
  seq: number;
  /** performance.now() à l'empilement — sert à mesurer le retard. */
  enqueuedAt: number;
}

export type ResyncReason =
  | 'visibility'
  | 'reconnect'
  | 'user_action'
  | 'leave'
  | 'replay'
  | 'game_over'
  | 'overflow';

export type TablePhase =
  | 'idle'
  | 'dealing'
  | 'leading'
  | 'responding'
  | 'revealing'
  | 'winner'
  | 'collecting'
  | 'over';

/** Mouvement en cours d'une carte du pli — pilote la classe CSS côté table. */
export type SlotMotion = 'landing' | 'idle' | 'flipping' | 'flying';

export interface TrickSlot {
  /** Clé React STABLE sur toute la durée du pli : `${turnNumber}:${playerId}`. */
  key: string;
  playerId: string;
  /** null tant que la carte n'est pas révélée (dos de carte). */
  card: Card | null;
  faceUp: boolean;
  isWinner: boolean;
  isLeader: boolean;
  motion: SlotMotion;
  /** Ordre de dépôt dans le pli (0 = meneur). */
  order: number;
}

export interface TableFlash {
  text: string;
  tone: 'info' | 'win' | 'lose';
  /** Identité unique : permet de rejouer une bannière au texte identique. */
  seq: number;
}

/** État AFFICHÉ de la table — en retard sur le serveur, le temps de l'animation. */
export type PendingSpecialMoment =
  | { kind: 'triple7'; playerId: string; cards: Card[] }
  | { kind: 'dumpSuccess' | 'dumpFail'; playerId: string; sum: number; cards: Card[] };

export interface TableDisplay {
  phase: TablePhase;
  turnNumber: number;
  demandedSuit: Suit | null;
  leaderId: string | null;
  /** Cartes du pli en cours, ordonnées par dépôt. */
  slots: TrickSlot[];
  /** Gagnant mis en avant (phases 'winner' / 'collecting'), sinon null. */
  winnerId: string | null;
  /** Compteur de Banque affiché — n'atteint la valeur serveur qu'au ramassage. */
  banqueSize: number;
  /** Nombre de cartes à dessiner dans l'éventail de chaque joueur. */
  handSizes: Record<string, number>;
  /** Index (0-based) de la carte en cours de retournement, -1 hors révélation. */
  revealStep: number;
  /** Nombre total de retournements de la séquence en cours. */
  revealCount: number;
  /** true pendant l'étape de distribution. */
  dealing: boolean;
  gameOver: GameOverEvent | null;
  /**
   * Coup spécial à mettre en scène (Kora / Rafale / Carnage), sinon null.
   *
   * Volontairement RE-DÉRIVABLE depuis `room.specialMove` : une resynchronisation
   * (onglet en arrière-plan, file saturée) peut faire sauter la chorégraphie,
   * jamais l'information. L'attribution des trophées, elle, ne passe pas par
   * cette file du tout — elle arrive sur `trophies_awarded`.
   */
  specialMove: SpecialMoveView | null;
  /** Mise en scène plein écran d'un Triple 7 ou d'un Tout déposer pendant son étape. */
  specialMoment: PendingSpecialMoment | null;
  flash: TableFlash | null;
  /** Étape en cours de lecture, null quand la file est vide. */
  stepKind: AnimStepKind | null;
  /** Numéro de séquence de l'étape en cours (monotone). */
  stepSeq: number;
  /** Étapes encore en attente derrière l'étape courante. */
  backlog: number;
}

/** Ce que `useGame().display` renvoie réellement (TableDisplay + dérivés). */
export interface TableDisplayView extends TableDisplay {
  /** Raccourci : `stepKind !== null`. */
  isAnimating: boolean;
  /** Journal des plis de la partie en cours, le plus récent en tête. */
  tricks: TrickRecord[];
}

/**
 * Durées de référence en ms à rythme « Normal ».
 * Alignées sur les variables de `styles.css` (--play-ms, --reveal-ms, …) pour
 * que la file et les transitions CSS restent synchrones.
 */
export const ANIM_BASE_MS: Record<AnimStepKind, number> = {
  deal: 1600,
  trick_start: 120,
  card_played: 300,
  reveal: 350,
  winner_highlight: 1200,
  collect_to_bank: 520,
  dump_all: 2750,
  triple_7: 3050,
  // Le moment le plus rare du jeu : on lui laisse le temps d'exister, un peu
  // plus qu'un Triple 7 mais sans faire attendre l'écran de fin.
  special_move: 2400,
  game_over: 60,
  resync: 0,
};

export const QUEUE_LIMITS = {
  /** Au-delà : on collapse. ~2 plis à 4 joueurs = 22 étapes. */
  MAX_PENDING: 24,
  /** Au-delà de ce retard cumulé, on accélère progressivement. */
  SOFT_LAG_MS: 2_500,
  /** Au-delà, on abandonne l'animation et on saute au snapshot. */
  HARD_LAG_MS: 6_000,
  /** Accélération maximale en mode rattrapage. */
  MAX_CATCH_UP: 4,
  /** Backlog au-delà duquel un `game_over` déclenche une resynchro immédiate. */
  GAME_OVER_MAX_BACKLOG: 6,
} as const;

interface AnimQueue {
  pending: QueuedStep[];
  current: QueuedStep | null;
  startedAt: number;
  durationMs: number;
  nextSeq: number;
  /** Dernier snapshot serveur reçu — la vérité, jamais affichée telle quelle. */
  snapshot: RoomView | null;
  catchUp: number;
  needsHardResync: boolean;
  pendingResyncReason: ResyncReason;
  /** true quand la file est vide et qu'un snapshot frais attend d'être adopté. */
  needsAdopt: boolean;
}

function createQueue(): AnimQueue {
  return {
    pending: [],
    current: null,
    startedAt: 0,
    durationMs: 0,
    nextSeq: 1,
    snapshot: null,
    catchUp: 1,
    needsHardResync: false,
    pendingResyncReason: 'visibility',
    needsAdopt: false,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  Réducteurs purs de l'état affiché
// ═══════════════════════════════════════════════════════════════════════════

function slotKey(turnNumber: number, playerId: string): string {
  return `${turnNumber}:${playerId}`;
}

function emptyDisplay(): TableDisplay {
  return {
    phase: 'idle',
    turnNumber: 0,
    demandedSuit: null,
    leaderId: null,
    slots: [],
    winnerId: null,
    banqueSize: 0,
    handSizes: {},
    revealStep: -1,
    revealCount: 0,
    dealing: false,
    gameOver: null,
    specialMove: null,
    specialMoment: null,
    flash: null,
    stepKind: null,
    stepSeq: 0,
    backlog: 0,
  };
}

function handSizesOf(room: RoomView | null): Record<string, number> {
  if (!room) return {};
  const out: Record<string, number> = {};
  for (const id of room.playerOrder) out[id] = room.players[id]?.handSize ?? 0;
  for (const [id, p] of Object.entries(room.players)) {
    if (out[id] === undefined) out[id] = p.handSize;
  }
  return out;
}

/** Reconstruit intégralement l'affichage depuis un snapshot serveur. */
function displayFromRoom(room: RoomView, prev: TableDisplay): TableDisplay {
  const turn = room.turn;
  const slots: TrickSlot[] = turn
    ? turn.playedPlayerIds.map((id, i) => {
        const card = turn.plays[id] ?? null;
        return {
          key: slotKey(turn.turnNumber, id),
          playerId: id,
          card,
          faceUp: card !== null,
          isWinner: turn.trickWinnerId === id,
          isLeader: id === turn.leaderId,
          motion: 'idle' as SlotMotion,
          order: i,
        };
      })
    : [];

  const phase: TablePhase =
    room.gamePhase === 'finished'
      ? 'over'
      : room.gamePhase === 'lobby' || !turn
        ? 'idle'
        : turn.phase === 'revealing'
          ? 'winner'
          : turn.phase === 'waiting_leader'
            ? 'leading'
            : 'responding';

  return {
    ...prev,
    phase,
    turnNumber: turn?.turnNumber ?? 0,
    demandedSuit: turn?.demandedSuit ?? null,
    leaderId: turn?.leaderId ?? room.leaderId ?? null,
    slots,
    winnerId: turn?.trickWinnerId ?? null,
    banqueSize: room.banqueSize,
    handSizes: handSizesOf(room),
    revealStep: turn?.phase === 'revealing' ? slots.length - 1 : -1,
    revealCount: slots.length,
    dealing: false,
    // Le serveur fait autorité : après une resynchro, le coup spécial de la
    // partie est retrouvé tel quel au lieu d'être perdu avec la file.
    specialMove: room.specialMove ?? null,
    specialMoment: null,
    flash: null,
    stepKind: null,
    backlog: 0,
  };
}

function sameSlots(a: TrickSlot[], b: TrickSlot[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (
      x.key !== y.key ||
      x.faceUp !== y.faceUp ||
      x.isWinner !== y.isWinner ||
      x.isLeader !== y.isLeader ||
      x.motion !== y.motion ||
      (x.card?.id ?? null) !== (y.card?.id ?? null)
    ) {
      return false;
    }
  }
  return true;
}

function sameSizes(a: Record<string, number>, b: Record<string, number>): boolean {
  if (a === b) return true;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (a[k] !== b[k]) return false;
  return true;
}

/** Comparaison structurelle : évite un render pour un snapshot identique. */
function sameDisplay(a: TableDisplay, b: TableDisplay): boolean {
  return (
    a.phase === b.phase &&
    a.turnNumber === b.turnNumber &&
    a.demandedSuit === b.demandedSuit &&
    a.leaderId === b.leaderId &&
    a.winnerId === b.winnerId &&
    a.banqueSize === b.banqueSize &&
    a.revealStep === b.revealStep &&
    a.revealCount === b.revealCount &&
    a.dealing === b.dealing &&
    a.gameOver === b.gameOver &&
    a.specialMove === b.specialMove &&
    a.specialMoment === b.specialMoment &&
    a.flash === b.flash &&
    a.stepKind === b.stepKind &&
    a.backlog === b.backlog &&
    sameSlots(a.slots, b.slots) &&
    sameSizes(a.handSizes, b.handSizes)
  );
}

function decrementHand(sizes: Record<string, number>, playerId: string): Record<string, number> {
  const current = sizes[playerId];
  if (current === undefined || current <= 0) return sizes;
  return { ...sizes, [playerId]: current - 1 };
}

/** Applique l'entrée dans une étape. PUR — aucun effet de bord. */
function enterStep(
  d: TableDisplay,
  step: AnimStep,
  snapshot: RoomView | null,
  backlog: number,
  seq: number,
): TableDisplay {
  const base: TableDisplay = { ...d, stepKind: step.kind, stepSeq: seq, backlog };

  switch (step.kind) {
    case 'deal':
      return {
        ...base,
        phase: 'dealing',
        dealing: true,
        slots: [],
        winnerId: null,
        demandedSuit: null,
        revealStep: -1,
        revealCount: 0,
        gameOver: null,
        specialMoment: null,
        flash: null,
        banqueSize: snapshot?.banqueSize ?? 0,
        handSizes: snapshot ? handSizesOf(snapshot) : d.handSizes,
      };

    case 'trick_start':
      return {
        ...base,
        phase: 'leading',
        turnNumber: step.turnNumber,
        leaderId: step.leaderId,
        slots: [],
        demandedSuit: null,
        winnerId: null,
        revealStep: -1,
        revealCount: 0,
        dealing: false,
      };

    case 'card_played': {
      // Un card_played d'un autre tour signifie qu'on a raté le trick_start.
      const prevSlots = d.turnNumber === step.turnNumber ? d.slots : [];
      const at = prevSlots.findIndex((s) => s.playerId === step.playerId);
      const slot: TrickSlot = {
        key: slotKey(step.turnNumber, step.playerId),
        playerId: step.playerId,
        card: step.card,
        faceUp: step.card !== null,
        isWinner: false,
        isLeader: step.isLeader,
        motion: 'landing',
        order: at >= 0 ? prevSlots[at].order : prevSlots.length,
      };
      const slots = at >= 0 ? prevSlots.map((s, i) => (i === at ? slot : s)) : [...prevSlots, slot];
      const handSizes =
        step.handSize !== undefined
          ? { ...d.handSizes, [step.playerId]: step.handSize }
          : decrementHand(d.handSizes, step.playerId);
      return {
        ...base,
        phase: 'responding',
        dealing: false,
        turnNumber: step.turnNumber,
        demandedSuit: step.demandedSuit,
        leaderId: step.isLeader ? step.playerId : d.leaderId,
        winnerId: null,
        slots,
        handSizes,
      };
    }

    case 'reveal': {
      const prevSlots = d.turnNumber === step.turnNumber ? d.slots : [];
      const at = prevSlots.findIndex((s) => s.playerId === step.playerId);
      const revealed: TrickSlot = {
        key: slotKey(step.turnNumber, step.playerId),
        playerId: step.playerId,
        card: step.card,
        faceUp: true,
        isWinner: at >= 0 ? prevSlots[at].isWinner : false,
        isLeader: at >= 0 ? prevSlots[at].isLeader : false,
        motion: 'flipping',
        order: at >= 0 ? prevSlots[at].order : prevSlots.length,
      };
      const slots =
        at >= 0 ? prevSlots.map((s, i) => (i === at ? revealed : s)) : [...prevSlots, revealed];
      return {
        ...base,
        phase: 'revealing',
        turnNumber: step.turnNumber,
        slots,
        revealStep: step.order,
        revealCount: step.total,
      };
    }

    case 'winner_highlight':
      return {
        ...base,
        phase: 'winner',
        winnerId: step.winnerId,
        revealStep: -1,
        slots: d.slots.map((s) => {
          const card = s.card ?? step.plays?.[s.playerId] ?? null;
          return {
            ...s,
            card,
            faceUp: card !== null || s.faceUp,
            isWinner: s.playerId === step.winnerId,
            motion: 'idle' as SlotMotion,
          };
        }),
      };

    case 'collect_to_bank': {
      const byPlayer = new Map(step.record.plays.map((p) => [p.playerId, p.card]));
      return {
        ...base,
        phase: 'collecting',
        winnerId: step.winnerId,
        banqueSize: step.banqueSize,
        slots: d.slots.map((s) => {
          const card = s.card ?? byPlayer.get(s.playerId) ?? null;
          return {
            ...s,
            card,
            faceUp: card !== null || s.faceUp,
            motion: 'flying' as SlotMotion,
          };
        }),
      };
    }

    case 'dump_all':
      return {
        ...base,
        specialMoment: {
          kind: step.won ? 'dumpSuccess' : 'dumpFail',
          playerId: step.playerId,
          sum: step.sum,
          cards: step.cards ?? [],
        },
        flash: null,
      };

    case 'triple_7':
      return {
        ...base,
        specialMoment: {
          kind: 'triple7',
          playerId: step.winnerId,
          cards: step.cards ?? [],
        },
        flash: null,
      };

    case 'special_move':
      return { ...base, specialMove: step.move, specialMoment: null, flash: null };

    case 'game_over':
      return {
        ...base,
        phase: 'over',
        flash: null,
        specialMoment: null,
        // Le coup spécial survit à l'écran de fin : il y est rappelé sous le
        // résultat, avec le détail du transfert de trophées.
        specialMove: step.specialMove ?? d.specialMove,
        gameOver: {
          winnerId: step.winnerId,
          reason: step.reason,
          specialMove: step.specialMove ?? null,
          seriesTarget: step.seriesTarget,
          seriesRound: step.seriesRound,
          seriesScores: step.seriesScores,
          isSeriesFinished: step.isSeriesFinished,
          seriesWinnerId: step.seriesWinnerId,
          postMatchInsights: step.postMatchInsights,
        },
      };

    case 'resync':
      return displayFromRoom(step.room, base);
  }
}

/** Applique la sortie d'une étape (état stable post-animation). PUR. */
function exitStep(d: TableDisplay, step: AnimStep): TableDisplay {
  switch (step.kind) {
    case 'deal':
      return d.dealing ? { ...d, dealing: false, phase: 'idle' } : d;

    case 'card_played':
      if (!d.slots.some((s) => s.motion === 'landing')) return d;
      return {
        ...d,
        slots: d.slots.map((s) => (s.motion === 'landing' ? { ...s, motion: 'idle' } : s)),
      };

    case 'reveal':
      if (!d.slots.some((s) => s.motion === 'flipping')) return d;
      return {
        ...d,
        slots: d.slots.map((s) => (s.motion === 'flipping' ? { ...s, motion: 'idle' } : s)),
      };

    case 'collect_to_bank':
      // Fin de partie : on fige le pli gagnant sous l'overlay au lieu de le vider.
      if (step.gameEnding) return { ...d, phase: 'over' };
      return {
        ...d,
        phase: 'idle',
        slots: [],
        winnerId: null,
        demandedSuit: null,
        revealStep: -1,
        revealCount: 0,
      };

    case 'dump_all':
    case 'triple_7':
      return d.flash || d.specialMoment ? { ...d, flash: null, specialMoment: null } : d;

    default:
      return d;
  }
}

/**
 * Expansion de `turn_resolved` en étapes séquentielles :
 * un retournement par joueur (ordre serveur `revealOrder`), la mise en avant
 * du gagnant, puis le ramassage vers la Banque.
 */
function expandTurnResolved(p: TurnResolvedEvent, playerOrder: string[]): AnimStep[] {
  const plays = p.plays ?? {};
  let order = (p.revealOrder ?? []).filter((id) => plays[id] !== undefined);

  if (order.length === 0) {
    // Repli : sens de la table à partir du meneur — jamais Object.entries brut.
    const base = playerOrder.length > 0 ? playerOrder : Object.keys(plays);
    const start = Math.max(0, base.indexOf(p.previousLeaderId));
    order = [...base.slice(start), ...base.slice(0, start)].filter(
      (id) => plays[id] !== undefined,
    );
  }
  if (order.length === 0) order = Object.keys(plays);

  const record: TrickRecord = {
    turnNumber: p.turnNumber,
    demandedSuit: p.demandedSuit,
    leaderId: p.previousLeaderId,
    winnerId: p.trickWinnerId,
    winningCard: p.winningCard,
    banqueSize: p.banqueSize,
    at: Date.now(),
    plays: order.map((id) => ({
      playerId: id,
      card: plays[id],
      isLeader: id === p.previousLeaderId,
      isWinner: id === p.trickWinnerId,
      followed: plays[id]?.suit === p.demandedSuit,
    })),
  };

  const steps: AnimStep[] = order.map((id, i) => ({
    kind: 'reveal',
    turnNumber: p.turnNumber,
    playerId: id,
    card: plays[id],
    order: i,
    total: order.length,
  }));

  steps.push({
    kind: 'winner_highlight',
    turnNumber: p.turnNumber,
    winnerId: p.trickWinnerId,
    card: p.winningCard,
    plays,
  });
  steps.push({
    kind: 'collect_to_bank',
    turnNumber: p.turnNumber,
    winnerId: p.trickWinnerId,
    banqueSize: p.banqueSize,
    gameEnding: Boolean(p.gameEnding),
    record,
  });

  return steps;
}

// ═══════════════════════════════════════════════════════════════════════════
//  État du hook
// ═══════════════════════════════════════════════════════════════════════════

export interface GameState {
  connected: boolean;
  playerId: string | null;
  roomCode: string | null;
  room: RoomView | null;
  error: string | null;
  statusMessage: string | null;
  timerRemainingMs: number | null;
  /** Full duration of the current turn timer (server-authoritative). */
  timerDurationMs: number;
  /** Fin du chrono ramenée sur l'horloge CLIENT (dérive corrigée) — audit §5.12. */
  timerEndsAt: number | null;
  /** `horloge serveur - horloge client`, en ms. */
  clockOffsetMs: number;
  lastEvent: string | null;
  /** Compteur monotone : deux événements identiques restent distinguables (§5.9). */
  lastEventSeq: number;
  /** Payload brut du dernier événement typé. */
  lastEventPayload: unknown;
  gameOver: GameOverEvent | null;
  /** Last resolved trick (payload brut). Purgé au replay / à la sortie de salle. */
  lastTrick: TurnResolvedEvent | null;
  /** Account status (guest vs claimed) — Phase 1. */
  account: AccountStatus | null;
  /** Lifetime stats — Phase 1. */
  stats: UserStats | null;
  /** Explicit top-level view (Phase 2) — replaces inferring from room presence. */
  appView: ExtendedAppView;
  /** True while the player sits in a public quick-match lobby (Phase 2). */
  joinedViaQuickMatch: boolean;
  /** Seconds left on a public lobby's auto-start countdown, or null when idle. */
  autoStartSecondsLeft: number | null;
  /** true entre un `disconnect` et le `connect` suivant alors qu'on était en salle. */
  reconnecting: boolean;
  /** Carte retirée optimistiquement de la main en attendant l'ack (§3.7). */
  optimisticPlayedCardId: string | null;
  /** Tables publiques listées par le navigateur de tables. */
  publicRooms: PublicRoomSummary[];
  publicRoomsLoading: boolean;
  publicRoomsUpdatedAt: number | null;
  /** Open/joined tournaments list (Phase 3). */
  tournaments: TournamentSummary[];
  /** The tournament the user is currently viewing/participating in. */
  currentTournament: TournamentSnapshot | null;
  /** A match the server has invited this user into (next match to play). */
  pendingMatch: TournamentMatchReadyEvent | null;
  /** Last completed tournament announcement (for the champion banner). */
  tournamentChampion: TournamentCompletedEvent | null;
  /** Top players by trophies (leaderboard). */
  leaderboard: LeaderboardEntry[];

  // ── Trophées et rangs ────────────────────────────────────────────────────
  /** Rang courant, calculé par le serveur. */
  rank: RankInfo | null;
  /** Barème complet des rangs, pour l'aide-mémoire. */
  rankLadder: RankTierSummary[];
  /**
   * Variation de trophées de la DERNIÈRE partie. Événement ponctuel : le
   * consommateur l'efface via `clearTrophyAward` après l'avoir animé.
   */
  trophyAward: TrophyAward | null;

  // ── Reconnexion ──────────────────────────────────────────────────────────
  /**
   * Joueurs actuellement en fenêtre de reconnexion : `userId -> échéance`
   * (déjà ramenée sur l'horloge CLIENT). Reconstruit à chaque `room_state`
   * depuis le snapshot, qui fait autorité.
   */
  reconnectingPlayers: Record<string, number>;
  /**
   * Durée de la fenêtre de grâce annoncée par le serveur, en ms.
   *
   * Indispensable pour NOTRE PROPRE coupure : hors ligne, on ne reçoit plus
   * rien, donc on ne peut pas connaître son échéance autrement qu'en la
   * calculant localement à partir de cette durée.
   */
  graceMs: number;
  /**
   * Instant (horloge client) où NOTRE socket a lâché en pleine partie, sinon
   * null. Pilote le compte à rebours « avant forfait » affiché à la table.
   */
  disconnectedAt: number | null;

  // ── Cosmétiques & progression XP ─────────────────────────────────────────
  cosmetics: CosmeticCatalogueAck | null;
  progression: XpProgress | null;
  xpAward: XpAward | null;
  coinAward: CoinAward | null;
  mysteryPackAward: MysteryPacksEarnedEvent | null;
  /** Emotes actives par siège (`userId -> SeatEmote`). */
  seatEmotes: Record<string, SeatEmote>;

  // ── Social, historique, saison & quêtes ──────────────────────────────────
  season: SeasonSummary | null;
  seasonTiers: SeasonRewardTierPreview[];
  matchHistory: MatchHistoryEntry[];
  friends: FriendsOverview | null;
  publicProfile: PublicProfileView | null;
  publicProfileLoading: boolean;
  lobbyChatMessages: LobbyChatBroadcast[];
  roomInvite: RoomInviteEvent | null;
  dailyQuestBanner: DailyQuestAward | null;
  dailyGiftStatus: DailyGiftStatusSummary | null;
}

const initialState: GameState = {
  connected: false,
  playerId: null,
  roomCode: null,
  room: null,
  error: null,
  statusMessage: null,
  timerRemainingMs: null,
  timerDurationMs: 40_000,
  timerEndsAt: null,
  clockOffsetMs: 0,
  lastEvent: null,
  lastEventSeq: 0,
  lastEventPayload: null,
  gameOver: null,
  lastTrick: null,
  account: null,
  stats: null,
  appView: 'home',
  joinedViaQuickMatch: false,
  autoStartSecondsLeft: null,
  reconnecting: false,
  optimisticPlayedCardId: null,
  publicRooms: [],
  publicRoomsLoading: false,
  publicRoomsUpdatedAt: null,
  tournaments: [],
  currentTournament: null,
  pendingMatch: null,
  tournamentChampion: null,
  leaderboard: [],
  rank: null,
  rankLadder: [],
  trophyAward: null,
  reconnectingPlayers: {},
  graceMs: 40_000,
  disconnectedAt: null,
  cosmetics: null,
  progression: null,
  xpAward: null,
  coinAward: null,
  mysteryPackAward: null,
  seatEmotes: {},
  season: null,
  seasonTiers: [],
  matchHistory: [],
  friends: null,
  publicProfile: null,
  publicProfileLoading: false,
  lobbyChatMessages: [],
  roomInvite: null,
  dailyQuestBanner: null,
  dailyGiftStatus: null,
};

/** Marque un événement serveur : nom + compteur + payload (audit §5.9). */
function withEvent(s: GameState, name: string, payload: unknown = null): GameState {
  return { ...s, lastEvent: name, lastEventSeq: s.lastEventSeq + 1, lastEventPayload: payload };
}

/**
 * Remise à zéro « sortie de table ». Contrairement à `{...initialState}` (audit
 * §5.13), les champs qui ne dépendent pas de la salle sont préservés
 * explicitement — tout nouveau champ doit être listé ici pour survivre.
 */
function resetToLobbyState(s: GameState): GameState {
  return {
    ...initialState,
    connected: s.connected,
    playerId: s.playerId,
    account: s.account,
    stats: s.stats,
    clockOffsetMs: s.clockOffsetMs,
    lastEventSeq: s.lastEventSeq,
    publicRooms: s.publicRooms,
    publicRoomsUpdatedAt: s.publicRoomsUpdatedAt,
    publicRoomsLoading: false,
    // Progression et catalogue n'appartiennent pas à la table : les effacer en
    // sortant d'une salle reviendrait à vider l'écran de profil sans raison.
    rank: s.rank,
    rankLadder: s.rankLadder,
    cosmetics: s.cosmetics,
    progression: s.progression,
    season: s.season,
    seasonTiers: s.seasonTiers,
    matchHistory: s.matchHistory,
    friends: s.friends,
    publicProfile: s.publicProfile,
    roomInvite: s.roomInvite,
    dailyQuestBanner: s.dailyQuestBanner,
    dailyGiftStatus: s.dailyGiftStatus,
    // Le gain de la dernière partie survit à la sortie de table : c'est
    // justement au retour au menu qu'on l'anime.
    trophyAward: s.trophyAward,
    xpAward: s.xpAward,
    coinAward: s.coinAward,
    mysteryPackAward: s.mysteryPackAward,
  };
}

export function useGame() {
  const socketRef = useRef<Socket | null>(null);
  const [state, setState] = useState<GameState>(initialState);

  /**
   * Miroir SYNCHRONE de l'état : les listeners socket et les actions lisent
   * toujours la valeur à jour, jamais une closure d'un render précédent
   * (audit §5.4 et §5.10). Tous les `setState` passent par `applyState`.
   */
  const stateRef = useRef<GameState>(initialState);
  const applyState = useCallback((updater: (s: GameState) => GameState) => {
    const next = updater(stateRef.current);
    if (next === stateRef.current) return;
    stateRef.current = next;
    setState(next);
  }, []);

  // Refs lues par les listeners socket — écrites AU MOMENT de la mise à jour.
  const playerIdRef = useRef<string | null>(null);
  const roomCodeRef = useRef<string | null>(null);
  const roomRef = useRef<RoomView | null>(null);
  const playerOrderRef = useRef<string[]>([]);
  const appViewRef = useRef<ExtendedAppView>('home');
  const currentTournamentIdRef = useRef<string | null>(null);
  const clockOffsetRef = useRef<number>(0);
  const lastDealAtRef = useRef<number>(0);
  const emoteSeqRef = useRef<number>(0);
  const timeoutsRef = useRef<number[]>([]);
  const loggingOutRef = useRef<boolean>(false);
  const silentFirebaseAttemptedRef = useRef<string | null>(null);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(
    () => firebaseAuth.currentUser?.uid ?? null,
  );
  const firebaseUidRef = useRef<string | null>(firebaseAuth.currentUser?.uid ?? null);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const cloudHydratingUidRef = useRef<string | null>(null);
  const lastSyncedCloudHashRef = useRef<string | null>(null);
  const lastSyncedAvatarRef = useRef<string | null | undefined>(undefined);
  const cloudFriendsFallbackRef = useRef<string[]>([]);
  const pendingCloudSyncRef = useRef<{
    uid: string;
    timerId: number;
    flush: () => void;
  } | null>(null);
  const cloudRetryTimerRef = useRef<number | null>(null);
  const cloudRetryCountRef = useRef<number>(0);
  const [cloudSyncRetryTick, setCloudSyncRetryTick] = useState(0);

  const flushCloudSyncNow = useCallback(
    async (
      override?: Partial<{
        account: AccountStatus | null;
        stats: UserStats | null;
        cosmetics: CosmeticCatalogueAck | null;
        friends: FriendsOverview | null;
      }>,
    ): Promise<void> => {
      const uid = firebaseUidRef.current;
      if (!uid || loggingOutRef.current || cloudHydratedUidRef.current !== uid) {
        return;
      }

      if (pendingCloudSyncRef.current) {
        window.clearTimeout(pendingCloudSyncRef.current.timerId);
        pendingCloudSyncRef.current = null;
      }

      const cur = stateRef.current;
      if (!cur.connected) return;
      const account = override && 'account' in override ? (override.account ?? null) : cur.account;
      if (!account?.hasFirebase) return;
      const stats = override && 'stats' in override ? (override.stats ?? null) : cur.stats;
      const cosmetics =
        override && 'cosmetics' in override ? (override.cosmetics ?? null) : cur.cosmetics;
      const friends = override && 'friends' in override ? (override.friends ?? null) : cur.friends;

      if (friends) {
        cloudFriendsFallbackRef.current = friends.friends.map(
          (f) => `${f.playerTag}|${f.displayName}`,
        );
      }

      const nextSnapshot = buildCloudSnapshotFromState(
        uid,
        account,
        stats,
        cosmetics,
        '',
        friends,
        cloudFriendsFallbackRef.current,
      );
      const nextHash = computeCloudSnapshotHash(nextSnapshot);
      const nextAvatar = account.avatarUrl ?? null;
      const profileDirty = nextHash !== lastSyncedCloudHashRef.current;
      const avatarDirty =
        lastSyncedAvatarRef.current !== undefined && nextAvatar !== lastSyncedAvatarRef.current;

      if (!profileDirty && !avatarDirty) return;

      const scheduleRetry = (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err ?? '');
        const isQuotaError = /Quota exceeded|resource-exhausted/i.test(msg);
        if (isQuotaError || cloudRetryCountRef.current >= 3) {
          const rt = getMessages(loadPrefs().locale).gameRuntime;
          applyState((s) => ({
            ...s,
            error: isQuotaError ? rt.cloudQuotaReached : rt.cloudSyncUnavailable,
          }));
          return;
        }
        const attempt = cloudRetryCountRef.current;
        cloudRetryCountRef.current += 1;
        const delayMs = 2500 * Math.pow(2, attempt);
        if (cloudRetryTimerRef.current !== null) {
          window.clearTimeout(cloudRetryTimerRef.current);
        }
        cloudRetryTimerRef.current = window.setTimeout(() => {
          cloudRetryTimerRef.current = null;
          setCloudSyncRetryTick((n) => n + 1);
        }, delayMs);
      };

      const tasks: Promise<void>[] = [];
      if (profileDirty) {
        lastSyncedCloudHashRef.current = nextHash;
        tasks.push(
          saveCloudProfile(uid, nextSnapshot)
            .then(() => {
              cloudRetryCountRef.current = 0;
            })
            .catch((err) => {
              if (lastSyncedCloudHashRef.current === nextHash) {
                lastSyncedCloudHashRef.current = null;
              }
              scheduleRetry(err);
            }),
        );
      }
      if (avatarDirty) {
        lastSyncedAvatarRef.current = nextAvatar;
        tasks.push(
          saveCloudAvatar(uid, nextAvatar, nextSnapshot)
            .then(() => {
              cloudRetryCountRef.current = 0;
            })
            .catch((err) => {
              if (lastSyncedAvatarRef.current === nextAvatar) {
                lastSyncedAvatarRef.current = undefined;
              }
              scheduleRetry(err);
            }),
        );
      }
      await Promise.all(tasks);
    },
    [applyState],
  );

  // ── Préférences (rythme, sons, vibration) lues via des refs dans le moteur ──
  const { prefs, reducedMotion, paceMult } = usePrefs();
  const paceMultRef = useRef(paceMult);
  const reducedMotionRef = useRef(reducedMotion);
  const soundRef = useRef(prefs.sound);
  useEffect(() => {
    paceMultRef.current = paceMult;
    reducedMotionRef.current = reducedMotion;
    soundRef.current = prefs.sound;
  }, [paceMult, reducedMotion, prefs.sound]);

  // ── Journal des plis (HORS GameState : jamais effacé par leaveRoom, §5.13) ──
  const trickLogRef = useRef<TrickRecord[]>([]);
  const [trickLog, setTrickLog] = useState<TrickRecord[]>([]);

  const pushTrick = useCallback((record: TrickRecord) => {
    if (trickLogRef.current.some((t) => t.turnNumber === record.turnNumber)) return;
    trickLogRef.current = [record, ...trickLogRef.current];
    setTrickLog(trickLogRef.current);
  }, []);

  const resetTrickLog = useCallback(() => {
    if (trickLogRef.current.length === 0) return;
    trickLogRef.current = [];
    setTrickLog(trickLogRef.current);
  }, []);

  // ── État affiché + file ────────────────────────────────────────────────────
  const qRef = useRef<AnimQueue>(createQueue());
  const displayRef = useRef<TableDisplay>(emptyDisplay());
  const [displayState, setDisplayState] = useState<TableDisplay>(displayRef.current);

  const applyDisplay = useCallback((updater: (d: TableDisplay) => TableDisplay) => {
    const next = updater(displayRef.current);
    if (next === displayRef.current) return;
    displayRef.current = next;
    setDisplayState(next);
  }, []);

  /** Adopte le dernier snapshot serveur (file vide) sans re-render inutile. */
  const adoptSnapshot = useCallback(() => {
    const room = qRef.current.snapshot;
    if (!room) return;
    applyDisplay((d) => {
      const next = displayFromRoom(room, d);
      return sameDisplay(d, next) ? d : next;
    });
  }, [applyDisplay]);

  const trickWinStreakRef = useRef<number>(0);

  const laterSfx = useCallback((name: Parameters<typeof sfx.play>[0], delayMs: number) => {
    const id = window.setTimeout(() => sfx.play(name), delayMs);
    timeoutsRef.current.push(id);
  }, []);

  /** Sons + vibration : joués À L'ENTRÉE d'une étape, jamais à la réception. */
  const playStepFeedback = useCallback(
    (step: AnimStep) => {
      const self = playerIdRef.current;
      switch (step.kind) {
        case 'deal':
          trickWinStreakRef.current = 0;
          sfx.resetStreak();
          sfx.play('shuffle');
          laterSfx('deal', 420);
          break;
        case 'card_played':
          sfx.play('card-place');
          if (step.playerId === self) haptics.buzz('card-place');
          break;
        case 'reveal':
          sfx.play('card-flip');
          break;
        case 'winner_highlight':
          if (step.winnerId === self) {
            trickWinStreakRef.current += 1;
            sfx.play('trick-win');
            if (trickWinStreakRef.current >= 2) {
              laterSfx('streak', 170);
            }
            haptics.buzz('trick-win');
          } else {
            trickWinStreakRef.current = 0;
            sfx.resetStreak();
            sfx.play('trick-win');
          }
          break;
        case 'collect_to_bank':
          sfx.play('collect');
          break;
        case 'special_move': {
          const specialSfx =
            step.move.kind === 'kora'
              ? 'special-kora'
              : step.move.kind === 'rafale'
                ? 'special-rafale'
                : 'special-carnage';
          sfx.play('trick-win');
          laterSfx(specialSfx, 180);
          haptics.buzz(step.move.authorUserId === self ? 'game-over-win' : 'game-over-lose');
          break;
        }
        case 'game_over': {
          trickWinStreakRef.current = 0;
          sfx.resetStreak();
          const isIntermediateRound = step.seriesTarget === 2 && !step.isSeriesFinished;
          if (isIntermediateRound) {
            if (step.winnerId === self) sfx.play('trick-win');
            break;
          }
          const finalWinner = step.seriesWinnerId ?? step.winnerId;
          if (finalWinner === self) {
            sfx.play('victory');
            haptics.buzz('game-over-win');
          } else {
            sfx.play('defeat');
            haptics.buzz('game-over-lose');
          }
          break;
        }
        default:
          break;
      }
    },
    [laterSfx],
  );

  // ── Le moteur : une seule boucle requestAnimationFrame à la demande ───────
  const rafRef = useRef<number | null>(null);
  const tickRef = useRef<() => void>(() => {});
  const scheduleTick = useCallback(() => {
    if (rafRef.current !== null || typeof requestAnimationFrame !== 'function') return;
    rafRef.current = requestAnimationFrame(() => tickRef.current());
  }, []);

  const enqueue = useCallback(
    (...steps: AnimStep[]) => {
      if (steps.length === 0) return;
      const q = qRef.current;
      const t = nowMs();
      for (const step of steps) {
        q.pending.push({ step, seq: q.nextSeq, enqueuedAt: t });
        q.nextSeq += 1;
      }
      scheduleTick();
    },
    [scheduleTick],
  );

  const setSnapshot = useCallback(
    (room: RoomView) => {
      const q = qRef.current;
      q.snapshot = room;
      if (!q.current && q.pending.length === 0) {
        q.needsAdopt = true;
        scheduleTick();
      }
    },
    [scheduleTick],
  );

  /**
   * Vide la file et saute à l'état serveur. Idempotent.
   * Les plis en attente sont quand même archivés (le journal ne perd rien) et
   * un `game_over` en file est conservé.
   */
  const hardResync = useCallback(
    (reason: ResyncReason) => {
      const q = qRef.current;
      const isFinaleStep = (kind: AnimStepKind) =>
        kind === 'dump_all' || kind === 'triple_7' || kind === 'special_move';

      if (reason === 'game_over') {
        const preserved = q.pending.filter((item) => isFinaleStep(item.step.kind));
        const currentIsFinale = Boolean(q.current && isFinaleStep(q.current.step.kind));
        if (currentIsFinale || preserved.length > 0) {
          for (const item of q.pending) {
            if (item.step.kind === 'collect_to_bank') pushTrick(item.step.record);
          }
          q.pending = preserved;
          if (!currentIsFinale) q.current = null;
          q.catchUp = 2;
          q.needsHardResync = false;
          q.needsAdopt = false;
          scheduleTick();
          return;
        }
      }

      let over: Extract<AnimStep, { kind: 'game_over' }> | null = null;
      for (const item of q.pending) {
        if (item.step.kind === 'collect_to_bank') pushTrick(item.step.record);
        if (item.step.kind === 'game_over') over = item.step;
      }
      if (q.current?.step.kind === 'game_over') over = q.current.step;
      q.pending = [];
      q.current = null;
      q.catchUp = 1;
      q.needsHardResync = false;
      q.needsAdopt = false;
      q.pendingResyncReason = reason;

      const room = q.snapshot;
      applyDisplay((d) => {
        const base = room
          ? displayFromRoom(room, d)
          : { ...d, slots: [], phase: 'idle' as TablePhase, stepKind: null, backlog: 0 };
        const next = over
          ? {
              ...base,
              phase: 'over' as TablePhase,
              gameOver: {
                winnerId: over.winnerId,
                reason: over.reason,
                specialMove: over.specialMove ?? null,
                seriesTarget: over.seriesTarget,
                seriesRound: over.seriesRound,
                seriesScores: over.seriesScores,
                isSeriesFinished: over.isSeriesFinished,
                seriesWinnerId: over.seriesWinnerId,
                postMatchInsights: over.postMatchInsights,
              },
              specialMove: over.specialMove ?? base.specialMove,
            }
          : base;
        return sameDisplay(d, next) ? d : next;
      });
    },
    [applyDisplay, pushTrick, scheduleTick],
  );

  /** Coupe tout : file, snapshot, journal, affichage (sortie de salle). */
  const resetTable = useCallback(() => {
    qRef.current = createQueue();
    resetTrickLog();
    lastDealAtRef.current = 0;
    applyDisplay((d) => {
      const fresh = emptyDisplay();
      return sameDisplay(d, fresh) ? d : fresh;
    });
  }, [applyDisplay, resetTrickLog]);

  /** Durée effective d'une étape (rythme + reduced-motion + cartes déjà visibles). */
  const durationOf = useCallback((step: AnimStep, d: TableDisplay): number => {
    if (reducedMotionRef.current) return 0;
    if (step.kind === 'reveal') {
      // La carte du meneur (et la mienne) est déjà face visible : rien à retourner.
      const slot = d.slots.find((s) => s.playerId === step.playerId);
      if (slot?.faceUp) return 0;
    }
    return Math.round(ANIM_BASE_MS[step.kind] * paceMultRef.current);
  }, []);

  const tick = useCallback(() => {
    rafRef.current = null;
    const q = qRef.current;
    const now = nowMs();

    if (q.needsHardResync) hardResync(q.pendingResyncReason);

    // Bornée : en mode « animations réduites » toutes les durées valent 0 et la
    // file doit se vider dans la frame courante, sans boucler à l'infini.
    for (let guard = 0; guard < 64; guard += 1) {
      if (q.current && now - q.startedAt >= q.durationMs) {
        const done = q.current;
        q.current = null;
        applyDisplay((d) => exitStep(d, done.step));
      }
      if (q.current) break;

      if (q.pending.length > QUEUE_LIMITS.MAX_PENDING) {
        hardResync('overflow');
        continue;
      }
      const lag = q.pending.length > 0 ? now - q.pending[0].enqueuedAt : 0;
      if (lag > QUEUE_LIMITS.HARD_LAG_MS) {
        hardResync('overflow');
        continue;
      }
      q.catchUp =
        lag > QUEUE_LIMITS.SOFT_LAG_MS
          ? Math.min(QUEUE_LIMITS.MAX_CATCH_UP, 1 + (lag - QUEUE_LIMITS.SOFT_LAG_MS) / 1500)
          : 1;

      if (q.pending.length === 0) {
        if (q.needsAdopt) {
          q.needsAdopt = false;
          adoptSnapshot();
        }
        const d = displayRef.current;
        if (d.stepKind !== null || d.backlog !== 0) {
          applyDisplay((cur) => ({ ...cur, stepKind: null, backlog: 0 }));
        }
        break;
      }

      const item = q.pending.shift();
      if (!item) break;
      q.current = item;
      q.startedAt = now;
      q.durationMs = durationOf(item.step, displayRef.current) / q.catchUp;

      // Le journal est alimenté quand l'étape est CONSOMMÉE, pas à la réception.
      if (item.step.kind === 'collect_to_bank') pushTrick(item.step.record);
      playStepFeedback(item.step);

      const backlog = q.pending.length;
      applyDisplay((d) => enterStep(d, item.step, q.snapshot, backlog, item.seq));

      if (q.durationMs > 0) break;
    }

    if (q.current !== null || q.pending.length > 0 || q.needsAdopt || q.needsHardResync) {
      scheduleTick();
    }
  }, [adoptSnapshot, applyDisplay, durationOf, hardResync, playStepFeedback, pushTrick, scheduleTick]);

  tickRef.current = tick;

  useEffect(() => {
    const q = qRef.current;
    if (q.current !== null || q.pending.length > 0 || q.needsAdopt || q.needsHardResync) {
      scheduleTick();
    }
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [scheduleTick]);

  // Nettoyage des minuteurs de son au démontage.
  useEffect(() => {
    const timeouts = timeoutsRef;
    return () => {
      for (const id of timeouts.current) window.clearTimeout(id);
      timeouts.current = [];
    };
  }, []);

  // ── Anti-retard : onglet caché / bfcache ──────────────────────────────────
  useEffect(() => {
    // requestAnimationFrame est gelé quand l'onglet est caché : la file se
    // remplit sans se vider. Au retour, on saute directement à l'état serveur.
    const settleFlips = () => {
      applyDisplay((d) => {
        if (!d.slots.some((s) => s.motion === 'flipping')) return d;
        return {
          ...d,
          slots: d.slots.map((s) => (s.motion === 'flipping' ? { ...s, motion: 'idle' } : s)),
        };
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') hardResync('visibility');
      else settleFlips();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) hardResync('visibility');
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', settleFlips);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', settleFlips);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [applyDisplay, hardResync]);

  /** Empile la distribution, en évitant le doublon replay + room_state. */
  const enqueueDeal = useCallback(
    (room: RoomView | null) => {
      const t = nowMs();
      if (t - lastDealAtRef.current < 1500) return;
      lastDealAtRef.current = t;
      enqueue({
        kind: 'deal',
        seats: room?.playerOrder.length ?? 4,
        perSeat: room && room.myHand.length > 0 ? room.myHand.length : 5,
      });
    },
    [enqueue],
  );

  // ═════════════════════════════════════════════════════════════════════════
  //  Socket
  // ═════════════════════════════════════════════════════════════════════════

  useEffect(() => {
    let cancelled = false;
    let activeSocket: Socket | null = null;

    const connectWithToken = (initialToken: string | null) => {
      if (cancelled) return;
      const socket = io(SERVER_URL, {
        transports: ['websocket', 'polling'],
        withCredentials: true,
        reconnectionDelay: 500,
        reconnectionDelayMax: 4000,
        randomizationFactor: 0.3,
        timeout: 10_000,
        // Handshake : jeton local (localStorage/IndexedDB) + cookie HttpOnly éventuel.
        auth: { token: initialToken ?? undefined },
      });
      activeSocket = socket;
      socketRef.current = socket;
      let wasDisconnected = false;

    socket.on('connect', () => {
      if (wasDisconnected) {
        wasDisconnected = false;
        hardResync('reconnect');
      }
      applyState((s) => ({
        ...s,
        connected: true,
        error: null,
        reconnecting: false,
        disconnectedAt: null,
      }));

      /*
        On croyait être à table : le serveur a-t-il toujours cette partie ?

        Il envoie `game_state_sync` de lui-même quand il nous rattache — mais il
        n'envoie RIEN quand la salle a disparu (redémarrage serveur, salle
        détruite, forfait consommé). Sans cette question explicite, le client
        resterait indéfiniment sur une table fantôme, à cliquer dans le vide.
        `rejoin_game` est idempotent : le poser à chaque reconnexion ne coûte
        qu'un aller-retour et tranche le cas dans les deux sens.
      */
      if (stateRef.current.room !== null) {
        socket.emit('rejoin_game', {}, (res: RejoinGameAck | undefined) => {
          if (res?.ok && res.active) return; // le sync fait le reste
          roomRef.current = null;
          roomCodeRef.current = null;
          playerOrderRef.current = [];
          appViewRef.current = 'home';
          resetTable();
          applyState((cur) => ({
            ...resetToLobbyState(cur),
            statusMessage: getMessages(loadPrefs().locale).gameRuntime.previousGameGone,
          }));
        });
      }
    });

    socket.on('disconnect', () => {
      wasDisconnected = true;
      applyState((s) => ({
        ...s,
        connected: false,
        reconnecting: s.room !== null,
        // Horodaté UNIQUEMENT en pleine partie : hors table, aucun forfait ne
        // court, et afficher un compte à rebours n'aurait aucun sens.
        disconnectedAt: s.room !== null && s.room.gamePhase === 'playing' ? Date.now() : null,
      }));
    });

    socket.on('connect_error', (err: Error) => {
      const locale = loadPrefs().locale;
      const code =
        err?.message === 'account_banned'
          ? 'ACCOUNT_BANNED'
          : err?.message === 'ip_blocked'
            ? 'IP_BLOCKED'
            : err?.message === 'rate_limited'
              ? 'RATE_LIMITED'
              : undefined;
      if (code) {
        applyState((s) => ({
          ...s,
          connected: false,
          error: translateServerError({ code }, locale),
        }));
      }
    });

    socket.on('server_maintenance', (payload: { message?: string } | undefined) => {
      const msg = getMessages(loadPrefs().locale).common.maintenanceNotice;
      applyState((s) => ({
        ...s,
        statusMessage: msg || payload?.message || null,
      }));
    });

    socket.on('authenticated', (payload: AuthenticatedEvent) => {
      persistIdentityLocally(payload.deviceToken, payload.userId);
      void syncSessionCookie(SERVER_URL, payload.deviceToken);
      // Keep the socket's auth token in sync for transparent reconnects.
      socket.auth = { token: payload.deviceToken };
      const userChanged = playerIdRef.current !== payload.userId;
      playerIdRef.current = payload.userId;
      if (userChanged) {
        cloudHydratedUidRef.current = null;
        lastSyncedCloudHashRef.current = null;
        lastSyncedAvatarRef.current = undefined;
      }
      applyState((s) => ({
        ...s,
        playerId: payload.userId,
        account: payload.account,
        stats: payload.stats,
        dailyGiftStatus: payload.dailyGiftStatus ?? s.dailyGiftStatus,
        progression: payload.progression ?? s.progression,
        rank: payload.rank ?? s.rank,
        rankLadder: payload.rankLadder ?? s.rankLadder,
        season: payload.seasonSummary ?? s.season,
        seasonTiers: payload.seasonTiers ?? s.seasonTiers,
      }));
      socket.emit('list_friends', {}, (res: { ok?: boolean } & Partial<FriendsOverview>) => {
        if (!res?.ok) return;
        const nextFriends: FriendsOverview = {
          friends: res.friends ?? [],
          incoming: res.incoming ?? [],
          outgoing: res.outgoing ?? [],
        };
        applyState((s) => ({
          ...s,
          friends: nextFriends,
        }));
        void flushCloudSyncNow({ friends: nextFriends });
      });
    });

    socket.on('stats_updated', (payload: StatsUpdatedEvent) => {
      applyState((s) => ({
        ...s,
        account: payload.account ?? s.account,
        stats: payload.stats ?? s.stats,
        dailyGiftStatus: payload.dailyGiftStatus ?? s.dailyGiftStatus,
        progression: payload.progression ?? s.progression,
        rank: payload.rank ?? s.rank,
        rankLadder: payload.rankLadder ?? s.rankLadder,
        season: payload.seasonSummary ?? s.season,
        seasonTiers: payload.seasonTiers ?? s.seasonTiers,
      }));
      void flushCloudSyncNow();
    });

    socket.on('room_state', (room: RoomView) => {
      const prev = roomRef.current;
      roomRef.current = room;
      roomCodeRef.current = room.code;
      playerOrderRef.current = room.playerOrder;

      const prevTurn = prev?.turn?.turnNumber ?? 0;
      const nextTurn = room.turn?.turnNumber ?? 0;
      // Nouvelle salle ou numérotation qui redémarre ⇒ nouveau journal.
      if (!prev || prev.code !== room.code || nextTurn < prevTurn) resetTrickLog();

      // Distribution : transition lobby → playing (remplace le showDeal local).
      if (prev && prev.code === room.code && prev.gamePhase !== 'playing' && room.gamePhase === 'playing') {
        resetTrickLog();
        enqueueDeal(room);
      }

      // L'état SERVEUR est enregistré immédiatement ; il n'est affiché pour le
      // pli que lorsque la file est vide (ou lors d'une resynchro).
      setSnapshot(room);

      applyState((s) => {
        const nextView: ExtendedAppView =
          s.appView === 'profile' || s.appView === 'shop'
            ? s.appView
            : room.gamePhase === 'lobby'
              ? 'waiting'
              : 'game';
        appViewRef.current = nextView;
        const endsAt =
          room.turn?.timerEndsAt != null ? room.turn.timerEndsAt - clockOffsetRef.current : null;
        // Le snapshot fait autorité sur qui est en train de se reconnecter :
        // on le RECONSTRUIT à chaque push plutôt que de maintenir une liste à
        // coups d'événements, qui finirait par diverger (un `player_disconnected`
        // manqué laisserait un compte à rebours fantôme sur un siège occupé).
        const reconnectingPlayers: Record<string, number> = {};
        for (const p of Object.values(room.players)) {
          if (!p.connected && !p.eliminated && p.graceEndsAt != null) {
            reconnectingPlayers[p.id] = p.graceEndsAt - clockOffsetRef.current;
          }
        }

        return {
          ...s,
          room,
          roomCode: room.code,
          appView: nextView,
          reconnecting: false,
          reconnectingPlayers,
          autoStartSecondsLeft: room.autoStart?.secondsLeft ?? null,
          optimisticPlayedCardId:
            s.optimisticPlayedCardId &&
            room.myHand.some((c) => c.id === s.optimisticPlayedCardId)
              ? s.optimisticPlayedCardId
              : null,
          timerEndsAt: endsAt,
          timerRemainingMs: endsAt != null ? Math.max(0, endsAt - Date.now()) : s.timerRemainingMs,
        };
      });
    });

    socket.on('match_found', (payload: MatchFoundEvent) => {
      roomRef.current = payload.room;
      roomCodeRef.current = payload.roomCode;
      playerOrderRef.current = payload.room.playerOrder;
      setSnapshot(payload.room);
      applyState((s) => {
        const nextView: ExtendedAppView =
          s.appView === 'profile' || s.appView === 'shop' ? s.appView : 'waiting';
        appViewRef.current = nextView;
        return {
          ...s,
          room: payload.room,
          roomCode: payload.roomCode,
          joinedViaQuickMatch: true,
          appView: nextView,
          autoStartSecondsLeft: payload.room.autoStart?.secondsLeft ?? null,
        };
      });
    });

    socket.on('match_waiting', (payload: MatchWaitingEvent) => {
      roomRef.current = payload.room;
      roomCodeRef.current = payload.roomCode;
      playerOrderRef.current = payload.room.playerOrder;
      setSnapshot(payload.room);
      applyState((s) => {
        const nextView: ExtendedAppView =
          s.appView === 'profile' || s.appView === 'shop' ? s.appView : 'waiting';
        appViewRef.current = nextView;
        return {
          ...s,
          room: payload.room,
          roomCode: payload.roomCode,
          joinedViaQuickMatch: true,
          appView: nextView,
          autoStartSecondsLeft: payload.room.autoStart?.secondsLeft ?? null,
        };
      });
    });

    socket.on('match_countdown', (payload: MatchCountdownEvent) => {
      applyState((s) => ({ ...s, autoStartSecondsLeft: payload.secondsLeft }));
    });

    socket.on('match_countdown_cancelled', () => {
      applyState((s) => ({ ...s, autoStartSecondsLeft: null }));
    });

    socket.on(
      'turn_started',
      (payload: { leaderId: string; turnNumber: number; phase?: string }) => {
        const rt = getMessages(loadPrefs().locale).gameRuntime;
        enqueue({ kind: 'trick_start', turnNumber: payload.turnNumber, leaderId: payload.leaderId });
        applyState((s) =>
          withEvent(
            {
              ...s,
              statusMessage: `${rt.waitingLeaderTurnPrefix}${payload.turnNumber}${rt.waitingLeaderTurnSuffix}`,
              timerRemainingMs: null,
              timerEndsAt: null,
            },
            'turn_started',
            payload,
          ),
        );
      },
    );

    socket.on('card_played', (payload: CardPlayedEvent) => {
      // Le serveur masque déjà les cartes des suiveurs (`card: null`) ; on
      // n'affiche face visible que le meneur et soi-même.
      const visible =
        payload.isLeader || payload.playerId === playerIdRef.current ? (payload.card ?? null) : null;
      enqueue({
        kind: 'card_played',
        turnNumber: payload.turnNumber,
        playerId: payload.playerId,
        card: visible,
        isLeader: payload.isLeader,
        demandedSuit: payload.demandedSuit,
        auto: false,
        handSize: payload.handSize,
      });
      const m = getMessages(loadPrefs().locale);
      applyState((s) =>
        withEvent(
          {
            ...s,
            statusMessage: payload.isLeader
              ? `${m.gameRuntime.demandedSuitPrefix}${m.suits[payload.demandedSuit]}`
              : m.gameRuntime.cardPlayed,
          },
          'card_played',
          payload,
        ),
      );
    });

    socket.on(
      'card_auto_played',
      (payload: {
        playerId: string;
        card: Card | null;
        demandedSuit: Suit;
        turnNumber: number;
      }) => {
        const visible = payload.playerId === playerIdRef.current ? (payload.card ?? null) : null;
        enqueue({
          kind: 'card_played',
          turnNumber: payload.turnNumber,
          playerId: payload.playerId,
          card: visible,
          isLeader: false,
          demandedSuit: payload.demandedSuit,
          auto: true,
        });
        applyState((s) =>
          withEvent(
            { ...s, statusMessage: getMessages(loadPrefs().locale).gameRuntime.cardAutoPlayed },
            'card_auto_played',
            payload,
          ),
        );
      },
    );

    socket.on('timer_started', (payload: TimerStartedEvent) => {
      // Dérive d'horloge (§5.12) : `endsAt - durationMs` est l'instant SERVEUR
      // du démarrage ; l'écart avec Date.now() donne le décalage à corriger.
      const serverStart = payload.endsAt - payload.durationMs;
      clockOffsetRef.current = serverStart - Date.now();
      const endsAt = payload.endsAt - clockOffsetRef.current;
      const rt = getMessages(loadPrefs().locale).gameRuntime;
      applyState((s) =>
        withEvent(
          {
            ...s,
            timerRemainingMs: payload.durationMs,
            timerDurationMs: payload.durationMs,
            timerEndsAt: endsAt,
            clockOffsetMs: clockOffsetRef.current,
            statusMessage: `${rt.othersTimerPrefix}${Math.round(payload.durationMs / 1000)}${rt.othersTimerSuffix}`,
          },
          'timer_started',
          payload,
        ),
      );
    });

    socket.on('timer_tick', (payload: TimerTickEvent) => {
      applyState((s) => ({ ...s, timerRemainingMs: payload.remainingMs }));
    });

    socket.on('turn_resolved', (payload: TurnResolvedEvent) => {
      enqueue(...expandTurnResolved(payload, playerOrderRef.current));
      const rt = getMessages(loadPrefs().locale).gameRuntime;
      applyState((s) =>
        withEvent(
          {
            ...s,
            statusMessage: `${rt.trickWonTurnPrefix}${payload.turnNumber}`,
            timerRemainingMs: null,
            timerEndsAt: null,
            lastTrick: payload,
          },
          'turn_resolved',
          payload,
        ),
      );
    });

    // Kora / Rafale / Carnage — arrive JUSTE AVANT `game_over` (ordre serveur).
    socket.on('special_move', (payload: SpecialMoveView) => {
      enqueue({ kind: 'special_move', move: payload });
      const rt = getMessages(loadPrefs().locale).gameRuntime;
      const penaltyWord = payload.penalties > 1 ? rt.penaltyPlural : rt.penaltySingular;
      applyState((s) =>
        withEvent(
          {
            ...s,
            statusMessage: `${payload.label} — ${payload.penalties} ${penaltyWord} !`,
          },
          'special_move',
          payload,
        ),
      );
    });

    socket.on('game_over', (payload: GameOverEvent) => {
      // Une fin de partie ne doit jamais attendre derrière un gros backlog
      // (tout en préservant les animations finales dump_all / triple_7 / special_move).
      if (qRef.current.pending.length > QUEUE_LIMITS.GAME_OVER_MAX_BACKLOG) {
        hardResync('game_over');
      }
      enqueue({
        kind: 'game_over',
        winnerId: payload.winnerId,
        reason: payload.reason,
        specialMove: payload.specialMove ?? null,
        seriesTarget: payload.seriesTarget,
        seriesRound: payload.seriesRound,
        seriesScores: payload.seriesScores,
        isSeriesFinished: payload.isSeriesFinished,
        seriesWinnerId: payload.seriesWinnerId,
        postMatchInsights: payload.postMatchInsights,
      });
      const rt = getMessages(loadPrefs().locale).gameRuntime;
      applyState((s) =>
        withEvent(
          {
            ...s,
            gameOver: payload,
            statusMessage:
              payload.seriesTarget === 2 && !payload.isSeriesFinished
                ? `${rt.roundEndedPrefix}${payload.seriesRound ?? 1}${rt.roundEndedSuffix}`
                : rt.matchEnded,
            timerRemainingMs: null,
            timerEndsAt: null,
          },
          'game_over',
          payload,
        ),
      );
    });

    socket.on('game_replayed', () => {
      resetTrickLog();
      hardResync('replay');
      applyDisplay((d) => ({
        ...d,
        gameOver: null,
        slots: [],
        winnerId: null,
        phase: 'idle',
        flash: null,
        revealStep: -1,
        revealCount: 0,
      }));
      enqueueDeal(roomRef.current);
      applyState((s) =>
        withEvent(
          {
            ...s,
            gameOver: null,
            lastTrick: null,
            trophyAward: null,
            xpAward: null,
            coinAward: null,
            mysteryPackAward: null,
            seatEmotes: {},
            statusMessage: getMessages(loadPrefs().locale).gameRuntime.newGame,
            timerRemainingMs: null,
            timerEndsAt: null,
          },
          'game_replayed',
          null,
        ),
      );
    });

    socket.on(
      'dump_all',
      (payload: {
        playerId: string;
        sum: number;
        won?: boolean;
        eliminated?: boolean;
        cards?: Card[];
      }) => {
        enqueue({
          kind: 'dump_all',
          playerId: payload.playerId,
          sum: payload.sum,
          won: Boolean(payload.won),
          cards: Array.isArray(payload.cards) ? payload.cards : undefined,
        });
        const rt = getMessages(loadPrefs().locale).gameRuntime;
        applyState((s) =>
          withEvent(
            {
              ...s,
              statusMessage: payload.won
                ? `${rt.dumpSuccessPrefix} (${rt.sumWord} ${payload.sum})`
                : `${rt.dumpFailPrefix} (${rt.sumWord} ${payload.sum})`,
            },
            'dump_all',
            payload,
          ),
        );
      },
    );

    socket.on(
      'triple_7_win',
      (payload: { winnerId?: string; cards?: Card[] } | undefined) => {
        enqueue({
          kind: 'triple_7',
          winnerId: payload?.winnerId ?? '',
          cards: Array.isArray(payload?.cards) ? payload.cards : undefined,
        });
        applyState((s) =>
          withEvent(
            { ...s, statusMessage: getMessages(loadPrefs().locale).gameRuntime.triple7Win },
            'triple_7_win',
            payload ?? null,
          ),
        );
      },
    );

    // Trophées de fin de partie. HORS de la file d'animation : une récompense
    // ne doit jamais dépendre du rattrapage d'une chorégraphie.
    socket.on('trophies_awarded', (payload: TrophyAward) => {
      applyState((s) =>
        withEvent(
          { ...s, trophyAward: payload, rank: payload.rank },
          'trophies_awarded',
          payload,
        ),
      );
    });

    // Gain d'XP & niveaux débloqués en fin de partie (lot H).
    socket.on('xp_awarded', (payload: XpAward) => {
      if (payload.leveledUp) sfx.play('level-up');
      applyState((s) =>
        withEvent(
          {
            ...s,
            xpAward: payload,
            progression: payload.progression,
            stats: s.stats ? { ...s.stats, xp: payload.xp, level: payload.level } : s.stats,
          },
          'xp_awarded',
          payload,
        ),
      );
      void flushCloudSyncNow();
      if (payload.unlocked.length > 0) {
        socket.emit('get_cosmetics', {}, (res: CosmeticCatalogueAck) => {
          if (!res?.ok) return;
          applyState((s) => ({
            ...s,
            cosmetics: res,
            progression: res.progression ?? s.progression,
          }));
          void flushCloudSyncNow({ cosmetics: res });
        });
      }
    });

    socket.on('coins_awarded', (payload: CoinAward) => {
      applyState((s) =>
        withEvent(
          {
            ...s,
            coinAward: payload,
            stats: s.stats ? { ...s.stats, coins: payload.coins } : s.stats,
            cosmetics: s.cosmetics ? { ...s.cosmetics, coins: payload.coins } : s.cosmetics,
          },
          'coins_awarded',
          payload,
        ),
      );
      void flushCloudSyncNow();
    });

    socket.on('mystery_packs_earned', (payload: MysteryPacksEarnedEvent) => {
      if (payload.newlyEarned.length > 0) {
        sfx.play('pack-upgrade');
      }
      applyState((s) =>
        withEvent(
          {
            ...s,
            mysteryPackAward: payload,
            stats: s.stats ? { ...s.stats, economy: payload.economy } : s.stats,
            cosmetics: s.cosmetics
              ? {
                  ...s.cosmetics,
                  economy: payload.economy,
                  packShop: s.cosmetics.packShop
                    ? { ...s.cosmetics.packShop, pendingCount: payload.totalPending }
                    : s.cosmetics.packShop,
                }
              : s.cosmetics,
          },
          'mystery_packs_earned',
          payload,
        ),
      );
      void flushCloudSyncNow();
    });

    // Emotes reçues en direct autour de la table.
    socket.on('emote_received', (payload: EmoteBroadcast) => {
      if (roomCodeRef.current !== payload.roomCode) return;
      const meta = EMOTE_META.get(payload.emote);
      if (!meta) return;
      const localizedLabel =
        getMessages(loadPrefs().locale).gameplayExtras.emoteWheel.emotes[payload.emote] ??
        meta.label;
      emoteSeqRef.current += 1;
      const seq = emoteSeqRef.current;
      if (payload.userId !== playerIdRef.current) sfx.play('emote');
      applyState((s) => ({
        ...s,
        seatEmotes: {
          ...s.seatEmotes,
          [payload.userId]: { glyph: meta.glyph, label: localizedLabel, seq },
        },
      }));
      const timerId = window.setTimeout(() => {
        applyState((s) => {
          const cur = s.seatEmotes[payload.userId];
          if (!cur || cur.seq !== seq) return s;
          const next = { ...s.seatEmotes };
          delete next[payload.userId];
          return { ...s, seatEmotes: next };
        });
      }, EMOTE_DISPLAY_MS);
      timeoutsRef.current.push(timerId);
    });

    /**
     * Un joueur vient de perdre sa connexion : la fenêtre de grâce s'ouvre. La
     * partie CONTINUE — son siège affiche un compte à rebours.
     *
     * Cet écouteur ne sert QU'au message : la liste `reconnectingPlayers` est
     * reconstruite depuis le snapshot dans `room_state` (source unique), qui
     * suit systématiquement cet événement.
     */
    socket.on('player_disconnected', (payload: PlayerDisconnectedEvent) => {
      const rt = getMessages(loadPrefs().locale).gameRuntime;
      applyState((s) =>
        withEvent(
          {
            ...s,
            graceMs: payload.graceMs || s.graceMs,
            statusMessage: `${payload.name}${rt.playerDisconnectedSuffix}`,
          },
          'player_disconnected',
          payload,
        ),
      );
    });

    socket.on('player_reconnected', (payload: { userId: string; name?: string }) => {
      const rt = getMessages(loadPrefs().locale).gameRuntime;
      applyState((s) => {
        const nextReconnecting = { ...s.reconnectingPlayers };
        delete nextReconnecting[payload.userId];
        const nextRoom =
          s.room && s.room.players[payload.userId]
            ? {
                ...s.room,
                players: {
                  ...s.room.players,
                  [payload.userId]: {
                    ...s.room.players[payload.userId],
                    connected: true,
                    graceEndsAt: null,
                  },
                },
              }
            : s.room;
        const name = payload.name ?? s.room?.players?.[payload.userId]?.name;
        return withEvent(
          {
            ...s,
            room: nextRoom,
            reconnectingPlayers: nextReconnecting,
            statusMessage: name ? `${name}${rt.playerReconnectedSuffix}` : rt.unknownPlayerReconnected,
          },
          'player_reconnected',
          payload,
        );
      });
    });

    socket.on('player_timed_out', (payload: PlayerTimedOutEvent) => {
      const rt = getMessages(loadPrefs().locale).gameRuntime;
      applyState((s) => {
        const name =
          payload?.name ?? (payload?.userId ? s.room?.players?.[payload.userId]?.name : undefined);
        const nextReconnecting = { ...s.reconnectingPlayers };
        if (payload?.userId) delete nextReconnecting[payload.userId];
        return withEvent(
          {
            ...s,
            reconnectingPlayers: nextReconnecting,
            statusMessage: name
              ? `${name}${rt.playerTimedOutSuffix}`
              : rt.unknownPlayerTimedOut,
          },
          'player_timed_out',
          payload,
        );
      });
    });

    /**
     * Resynchronisation complète après une coupure.
     *
     * On saute TOUT ce qui restait en file : rejouer des plis vieux de trente
     * secondes n'a aucun intérêt, le joueur veut voir la table telle qu'elle est
     * MAINTENANT. Le décalage d'horloge est recalé au passage pour que le chrono
     * du tour en cours soit juste dès la première frame.
     */
    socket.on('game_state_sync', (payload: GameStateSyncEvent) => {
      const room = payload.room;
      clockOffsetRef.current = payload.serverTime - Date.now();

      if (room) {
        roomRef.current = room;
        roomCodeRef.current = room.code;
        playerOrderRef.current = room.playerOrder;
        setSnapshot(room);
      }
      hardResync('reconnect');

      applyState((s) => {
        const nextView: ExtendedAppView = !room
          ? s.appView
          : s.appView === 'profile' || s.appView === 'shop'
            ? s.appView
            : room.gamePhase === 'lobby'
              ? 'waiting'
              : 'game';
        appViewRef.current = nextView;
        const endsAt =
          room?.turn?.timerEndsAt != null ? room.turn.timerEndsAt - clockOffsetRef.current : null;
        const reconnectingPlayers: Record<string, number> = {};
        if (room) {
          for (const p of Object.values(room.players)) {
            if (!p.connected && !p.eliminated && p.graceEndsAt != null) {
              reconnectingPlayers[p.id] = p.graceEndsAt - clockOffsetRef.current;
            }
          }
        }
        if (payload.tournament) currentTournamentIdRef.current = payload.tournament.tournamentId;
        return withEvent(
          {
            ...s,
            room: room ?? s.room,
            roomCode: room?.code ?? s.roomCode,
            appView: nextView,
            reconnecting: false,
            reconnectingPlayers,
            disconnectedAt: null,
            graceMs: payload.graceMs || s.graceMs,
            clockOffsetMs: clockOffsetRef.current,
            timerEndsAt: endsAt,
            timerRemainingMs: endsAt != null ? Math.max(0, endsAt - Date.now()) : null,
            currentTournament: payload.tournament?.snapshot ?? s.currentTournament,
            statusMessage: getMessages(loadPrefs().locale).gameRuntime.gameResynced,
          },
          'game_state_sync',
          payload,
        );
      });
    });

    // L'organisateur a annulé : la session serveur n'existe plus, on rentre.
    socket.on('tournament_cancelled', (payload: TournamentCancelledEvent) => {
      const rt = getMessages(loadPrefs().locale).gameRuntime;
      currentTournamentIdRef.current = null;
      roomRef.current = null;
      roomCodeRef.current = null;
      playerOrderRef.current = [];
      appViewRef.current = 'home';
      resetTable();
      applyState((s) =>
        withEvent(
          {
            ...resetToLobbyState(s),
            error: `${rt.tournamentCancelledErrorPrefix}${payload.name}${rt.tournamentCancelledErrorSuffix}`,
            statusMessage: `${rt.tournamentCancelledStatusPrefix}${payload.name}${rt.tournamentCancelledStatusSuffix}`,
          },
          'tournament_cancelled',
          payload,
        ),
      );
    });

    socket.on('room_full', (payload: RoomFullEvent) => {
      roomRef.current = null;
      roomCodeRef.current = null;
      playerOrderRef.current = [];
      appViewRef.current = 'home';
      resetTable();
      applyState((s) =>
        withEvent({ ...resetToLobbyState(s), error: payload.message }, 'room_full', payload),
      );
    });

    // ── Phase 3: tournament listeners ────────────────────────────────────────

    socket.on('tournament_state', (snapshot: TournamentSnapshot) => {
      // Only adopt updates for the tournament the user is currently viewing.
      if (currentTournamentIdRef.current !== snapshot.tournament.id) return;
      applyState((s) => ({ ...s, currentTournament: snapshot }));
    });

    socket.on('tournament_match_ready', (payload: TournamentMatchReadyEvent) => {
      currentTournamentIdRef.current = payload.tournamentId;
      sfx.play('your-turn');
      try {
        if (
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted' &&
          typeof document !== 'undefined' &&
          document.hidden
        ) {
          const rt = getMessages(loadPrefs().locale).gameRuntime;
          new Notification(rt.notifMatchReadyTitle, {
            body: `${rt.notifTablePrefix}${payload.roomCode}${rt.notifTableSuffix}`,
          });
        }
      } catch {
        /* notifications indisponibles */
      }
      const wasInGame = appViewRef.current === 'game';
      applyState((s) => ({ ...s, pendingMatch: payload }));
      // Auto-enter unless the user is mid-game (showing a finished overlay); in
      // that case stash it and surface a "next match" button.
      if (wasInGame) return;
      socket.emit(
        'join_tournament_match',
        { roomCode: payload.roomCode },
        (res: { ok: boolean; room?: RoomView; roomCode?: string }) => {
          if (!res?.ok || !res.room) return;
          const room = res.room;
          resetTable();
          roomRef.current = room;
          roomCodeRef.current = res.roomCode ?? payload.roomCode;
          playerOrderRef.current = room.playerOrder;
          setSnapshot(room);
          applyState((s) => {
            const nextView: ExtendedAppView =
              s.appView === 'profile' || s.appView === 'shop' ? s.appView : 'waiting';
            appViewRef.current = nextView;
            return {
              ...s,
              room,
              roomCode: res.roomCode ?? payload.roomCode,
              pendingMatch: null,
              joinedViaQuickMatch: false,
              lobbyChatMessages: [],
              appView: nextView,
            };
          });
        },
      );
    });

    socket.on('tournament_completed', (payload: TournamentCompletedEvent) => {
      if (currentTournamentIdRef.current !== payload.tournamentId) return;
      applyState((s) => ({ ...s, tournamentChampion: payload }));
    });

    socket.on('lobby_chat', (payload: LobbyChatBroadcast) => {
      if (roomCodeRef.current !== payload.roomCode) return;
      applyState((s) => ({
        ...s,
        lobbyChatMessages: [...s.lobbyChatMessages.slice(-29), payload],
      }));
    });

    socket.on('kicked_from_room', () => {
      roomRef.current = null;
      roomCodeRef.current = null;
      playerOrderRef.current = [];
      appViewRef.current = 'home';
      resetTable();
      applyState((s) =>
        withEvent(
          {
            ...resetToLobbyState(s),
            error: getMessages(loadPrefs().locale).gameRuntime.kickedFromRoom,
          },
          'kicked_from_room',
          null,
        ),
      );
    });

    socket.on('friends_updated', () => {
      socket.emit('list_friends', {}, (res: { ok?: boolean } & Partial<FriendsOverview>) => {
        if (!res?.ok) return;
        const nextFriends: FriendsOverview = {
          friends: res.friends ?? [],
          incoming: res.incoming ?? [],
          outgoing: res.outgoing ?? [],
        };
        applyState((s) => ({
          ...s,
          friends: nextFriends,
        }));
        void flushCloudSyncNow({ friends: nextFriends });
      });
    });

    socket.on('room_invite', (payload: RoomInviteEvent) => {
      sfx.play('emote');
      applyState((s) => withEvent({ ...s, roomInvite: payload }, 'room_invite', payload));
    });

    socket.on('daily_quests_updated', (payload: DailyQuestAward) => {
      const hasBonus = payload.firstWinTriggered || payload.completedQuests.length > 0;
      applyState((s) =>
        withEvent(
          {
            ...s,
            dailyQuestBanner: hasBonus ? payload : s.dailyQuestBanner,
            stats: s.stats ? { ...s.stats, dailyQuests: payload.dailyQuests } : s.stats,
          },
          'daily_quests_updated',
          payload,
        ),
      );
      void flushCloudSyncNow();
    });

    };

    const syncToken = readLocalDeviceToken();
    if (syncToken) {
      connectWithToken(syncToken);
    } else {
      void loadPersistedDeviceToken().then((recoveredToken) => {
        if (!cancelled) connectWithToken(recoveredToken);
      });
    }

    let resumeProbeTimer: number | null = null;
    const recoverSocketOnResume = () => {
      if (cancelled) return;
      const s = socketRef.current;
      if (!s) return;
      if (!s.connected) {
        s.connect();
        return;
      }
      if (stateRef.current.room !== null) {
        if (resumeProbeTimer !== null) window.clearTimeout(resumeProbeTimer);
        let settled = false;
        resumeProbeTimer = window.setTimeout(() => {
          if (settled || cancelled) return;
          settled = true;
          if (socketRef.current === s) {
            s.disconnect();
            s.connect();
          }
        }, 3500);
        s.emit('rejoin_game', {}, (res: RejoinGameAck | undefined) => {
          if (settled) return;
          settled = true;
          if (resumeProbeTimer !== null) {
            window.clearTimeout(resumeProbeTimer);
            resumeProbeTimer = null;
          }
          if (res?.ok && res.active) return;
          roomRef.current = null;
          roomCodeRef.current = null;
          playerOrderRef.current = [];
          appViewRef.current = 'home';
          resetTable();
          applyState((cur) => ({
            ...resetToLobbyState(cur),
            statusMessage: getMessages(loadPrefs().locale).gameRuntime.previousGameGone,
          }));
        });
      }
    };

    const unsubApp = subscribeAppLifecycle({
      onActive: () => {
        hardResync('visibility');
        recoverSocketOnResume();
      },
    });
    const unsubNet = subscribeNativeNetwork((online) => {
      if (online) recoverSocketOnResume();
    });
    const onBrowserOnline = () => recoverSocketOnResume();
    const onVisibilityResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        recoverSocketOnResume();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onBrowserOnline);
      document.addEventListener('visibilitychange', onVisibilityResume);
    }

    return () => {
      cancelled = true;
      if (resumeProbeTimer !== null) window.clearTimeout(resumeProbeTimer);
      unsubApp();
      unsubNet();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onBrowserOnline);
        document.removeEventListener('visibilitychange', onVisibilityResume);
      }
      // StrictMode double-monte cet effet en dev : on détache TOUT avant de
      // couper, sinon deux sockets alimenteraient la même file (audit §5.11).
      if (activeSocket) {
        activeSocket.removeAllListeners();
        activeSocket.disconnect();
        if (socketRef.current === activeSocket) socketRef.current = null;
      }
    };
  }, [
    applyDisplay,
    applyState,
    enqueue,
    enqueueDeal,
    flushCloudSyncNow,
    hardResync,
    resetTable,
    resetTrickLog,
    setSnapshot,
  ]);

  // ═════════════════════════════════════════════════════════════════════════
  //  Emit avec délai de garde
  // ═════════════════════════════════════════════════════════════════════════

  const emit = useCallback(
    <T,>(event: string, payload: unknown, timeoutMs: number = EMIT_TIMEOUT_MS): Promise<T> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket) {
          resolve({ ok: false, error: getMessages(loadPrefs().locale).gameRuntime.notConnected } as T);
          return;
        }
        let settled = false;
        // Sans ce garde-fou, un ack perdu laisse la promesse pendante à vie et
        // fige le bouton appelant (audit §5.22).
        const timer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          resolve({ ok: false, error: getMessages(loadPrefs().locale).gameRuntime.serverTimeout } as T);
        }, timeoutMs);
        try {
          socket.emit(event, payload, (res: T) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            if (res && typeof res === 'object' && (res as { ok?: boolean }).ok === false) {
              const errObj = res as { code?: string; error?: string };
              if (errObj.code) {
                const localized = translateServerError(errObj, loadPrefs().locale, errObj.error);
                resolve({ ...res, error: localized });
                return;
              }
            }
            resolve(res);
          });
        } catch {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve({ ok: false, error: 'Envoi impossible.' } as T);
        }
      }),
    [],
  );

  /** Adopte une salle rejointe via un ack (create/join/quick/random/bots). */
  const adoptJoinedRoom = useCallback(
    (
      playerId: string | undefined,
      roomCode: string,
      room: RoomView | null,
      viaQuickMatch: boolean,
    ) => {
      resetTable();
      if (playerId) playerIdRef.current = playerId;
      roomCodeRef.current = roomCode;
      roomRef.current = room;
      playerOrderRef.current = room?.playerOrder ?? [];
      appViewRef.current = 'waiting';
      if (room) setSnapshot(room);
      applyState((s) => ({
        ...s,
        playerId: playerId ?? s.playerId,
        roomCode,
        room,
        appView: 'waiting',
        joinedViaQuickMatch: viaQuickMatch,
        autoStartSecondsLeft: room?.autoStart?.secondsLeft ?? null,
        optimisticPlayedCardId: null,
        gameOver: null,
        lastTrick: null,
        trophyAward: null,
        xpAward: null,
        coinAward: null,
        mysteryPackAward: null,
        seatEmotes: {},
        lobbyChatMessages: roomCode !== s.roomCode ? [] : s.lobbyChatMessages,
      }));
    },
    [applyState, resetTable, setSnapshot],
  );

  /** Déverrouille l'AudioContext — à appeler depuis un vrai geste utilisateur. */
  const unlockAudio = useCallback(() => {
    sfx.unlock();
    ambientMusic.unlock();
  }, []);

  // ═════════════════════════════════════════════════════════════════════════
  //  Actions
  // ═════════════════════════════════════════════════════════════════════════

  const createRoom = useCallback(
    async (
      playerName: string,
      visibility: RoomVisibility = 'private',
      seriesTarget: 1 | 2 = 1,
    ) => {
      sfx.unlock();
      ambientMusic.unlock();
      applyState((s) => ({ ...s, error: null, gameOver: null }));
      const res = await emit<{
        ok: boolean;
        error?: string;
        playerId?: string;
        roomCode?: string;
        room?: RoomView;
      }>('create_room', { playerName, visibility, seriesTarget });

      if (!res.ok || !res.roomCode) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.createRoomFailed,
        }));
        return false;
      }

      adoptJoinedRoom(res.playerId, res.roomCode, res.room ?? null, false);
      return true;
    },
    [adoptJoinedRoom, applyState, emit],
  );

  const quickMatch = useCallback(
    async (playerName: string) => {
      sfx.unlock();
      ambientMusic.unlock();
      applyState((s) => ({ ...s, error: null, gameOver: null }));
      const res = await emit<QuickMatchAck>('quick_match', { playerName });

      if (!res.ok || !res.roomCode) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.quickMatchFailed,
        }));
        return false;
      }

      adoptJoinedRoom(res.playerId, res.roomCode, res.room ?? null, true);
      return true;
    },
    [adoptJoinedRoom, applyState, emit],
  );

  const playVsBots = useCallback(
    async (
      playerName: string,
      botCount: 1 | 2 | 3,
      difficulty: BotDifficulty = 'normal',
      seriesTarget: 1 | 2 = 1,
    ) => {
      sfx.unlock();
      ambientMusic.unlock();
      applyState((s) => ({ ...s, error: null, gameOver: null }));
      const res = await emit<{
        ok: boolean;
        error?: string;
        playerId?: string;
        roomCode?: string;
        room?: RoomView;
      }>('play_vs_bots', { playerName, botCount, difficulty, seriesTarget });

      if (!res.ok || !res.roomCode) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.soloStartFailed,
        }));
        return false;
      }

      adoptJoinedRoom(res.playerId, res.roomCode, res.room ?? null, false);
      return true;
    },
    [adoptJoinedRoom, applyState, emit],
  );

  const joinRoom = useCallback(
    async (roomCode: string, playerName: string) => {
      sfx.unlock();
      applyState((s) => ({ ...s, error: null, gameOver: null }));
      const code = roomCode.toUpperCase();
      const res = await emit<{
        ok: boolean;
        error?: string;
        code?: string;
        playerId?: string;
        roomCode?: string;
        room?: RoomView;
      }>('join_room', { roomCode: code, playerName });

      if (!res.ok) {
        const m = getMessages(loadPrefs().locale);
        const message =
          res.code === 'room_full'
            ? (res.error ?? m.serverErrors.ROOM_FULL)
            : res.code === 'room_not_found'
              ? (res.error ?? m.serverErrors.ROOM_NOT_FOUND)
              : (res.error ?? m.gameRuntime.joinRoomFailed);
        roomRef.current = null;
        roomCodeRef.current = null;
        applyState((s) => ({
          ...s,
          error: message,
          room: null,
          roomCode: null,
          playerId: null,
        }));
        return false;
      }

      adoptJoinedRoom(res.playerId, res.roomCode ?? code, res.room ?? null, false);
      return true;
    },
    [adoptJoinedRoom, applyState, emit],
  );

  const startGame = useCallback(async () => {
    const roomCode = roomCodeRef.current;
    if (!roomCode) return;
    sfx.unlock();
    const res = await emit<{ ok: boolean; error?: string }>('start_game', { roomCode });
    if (!res.ok) {
      applyState((s) => ({
        ...s,
        error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.startGameFailed,
      }));
    }
  }, [applyState, emit]);

  const playCard = useCallback(
    async (card: Card) => {
      const roomCode = roomCodeRef.current;
      if (!roomCode) return;
      sfx.unlock();

      // 1) Réaction immédiate : la carte quitte l'éventail sans attendre l'ack.
      applyState((s) => ({ ...s, optimisticPlayedCardId: card.id, error: null }));

      // 2) Le joueur a repris la main : on ne lui impose pas la fin du pli
      //    précédent, on saute à l'état serveur (audit §3.7).
      const q = qRef.current;
      if (q.current !== null || q.pending.length > 0) hardResync('user_action');

      const res = await emit<{ ok: boolean; error?: string }>('play_card', {
        roomCode,
        card: serializeCardForSocket(card),
        clientActionId: nextClientActionId(),
      });

      if (!res.ok) {
        sfx.play('invalid');
        haptics.buzz('invalid');
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.invalidMove,
          optimisticPlayedCardId: null,
        }));
      } else {
        applyState((s) => ({ ...s, error: null, optimisticPlayedCardId: null }));
      }
    },
    [applyState, emit, hardResync],
  );

  const dumpAll = useCallback(async () => {
    const roomCode = roomCodeRef.current;
    if (!roomCode) return;
    sfx.unlock();
    const res = await emit<{ ok: boolean; error?: string }>('dump_all', {
      roomCode,
      clientActionId: nextClientActionId(),
    });
    if (!res.ok) {
      sfx.play('invalid');
      haptics.buzz('invalid');
      applyState((s) => ({
        ...s,
        error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.actionFailed,
      }));
    }
  }, [applyState, emit]);

  const declareTriple7 = useCallback(async () => {
    const roomCode = roomCodeRef.current;
    if (!roomCode) return;
    sfx.unlock();
    const res = await emit<{ ok: boolean; error?: string }>('declare_triple_7', {
      roomCode,
      clientActionId: nextClientActionId(),
    });
    if (!res.ok) {
      sfx.play('invalid');
      haptics.buzz('invalid');
      applyState((s) => ({
        ...s,
        error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.actionFailed,
      }));
    }
  }, [applyState, emit]);

  const clearError = useCallback(() => {
    applyState((s) => (s.error === null ? s : { ...s, error: null }));
  }, [applyState]);

  const leaveRoom = useCallback(async () => {
    const socket = socketRef.current;
    const roomCode = roomCodeRef.current;
    if (socket && roomCode) {
      await emit<{ ok: boolean; error?: string }>('leave_room', { roomCode });
    }
    roomRef.current = null;
    roomCodeRef.current = null;
    playerOrderRef.current = [];
    appViewRef.current = 'home';
    resetTable();
    applyState((s) => resetToLobbyState(s));
  }, [applyState, emit, resetTable]);

  const cancelQuickMatch = useCallback(async () => {
    await emit<{ ok: boolean }>('cancel_quick_match', {});
    roomRef.current = null;
    roomCodeRef.current = null;
    playerOrderRef.current = [];
    appViewRef.current = 'home';
    resetTable();
    applyState((s) => resetToLobbyState(s));
  }, [applyState, emit, resetTable]);

  const setAppView = useCallback(
    (view: ExtendedAppView) => {
      appViewRef.current = view;
      applyState((s) => (s.appView === view ? s : { ...s, appView: view }));
    },
    [applyState],
  );

  // ── Navigateur de tables publiques ────────────────────────────────────────

  const listPublicRooms = useCallback(async (): Promise<void> => {
    applyState((s) => (s.publicRoomsLoading ? s : { ...s, publicRoomsLoading: true }));
    const res = await emit<Partial<ListPublicRoomsAck> & { error?: string }>(
      'list_public_rooms',
      {},
    );
    if (res?.ok) {
      applyState((s) => ({
        ...s,
        publicRooms: res.rooms ?? [],
        publicRoomsUpdatedAt: res.generatedAt ?? Date.now(),
        publicRoomsLoading: false,
      }));
      return;
    }
    applyState((s) => ({
      ...s,
      publicRoomsLoading: false,
      error: res?.error ?? s.error,
    }));
  }, [applyState, emit]);

  const joinRandomRoom = useCallback(
    async (playerName: string): Promise<boolean> => {
      sfx.unlock();
      applyState((s) => ({ ...s, error: null, gameOver: null }));
      const res = await emit<JoinRandomRoomAck>('join_random_room', { playerName });
      if (!res.ok || !res.roomCode) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.noOpenRoom,
        }));
        return false;
      }
      adoptJoinedRoom(res.playerId, res.roomCode, res.room ?? null, false);
      return true;
    },
    [adoptJoinedRoom, applyState, emit],
  );

  const openTableBrowser = useCallback(() => {
    appViewRef.current = 'tables';
    applyState((s) => ({ ...s, appView: 'tables', error: null }));
    void listPublicRooms();
  }, [applyState, listPublicRooms]);

  const closeTableBrowser = useCallback(() => {
    appViewRef.current = 'home';
    applyState((s) => ({ ...s, appView: 'home', error: null }));
  }, [applyState]);

  // ── Profil / classement ───────────────────────────────────────────────────

  const listLeaderboard = useCallback(
    async (limit = 20) => {
      const res = await emit<{
        ok: boolean;
        leaderboard?: LeaderboardEntry[];
        season?: SeasonSummary;
        seasonTiers?: SeasonRewardTierPreview[];
        seasonState?: UserSeasonStateView | null;
        trophies?: number;
      }>('list_leaderboard', { limit });
      if (res.ok) {
        applyState((s) => ({
          ...s,
          leaderboard: res.leaderboard ?? [],
          season: res.season ?? s.season,
          seasonTiers: res.seasonTiers ?? s.seasonTiers,
          stats:
            s.stats && res.seasonState !== undefined
              ? {
                  ...s.stats,
                  trophies: typeof res.trophies === 'number' ? res.trophies : s.stats.trophies,
                  seasonState: res.seasonState ?? s.stats.seasonState,
                }
              : s.stats,
        }));
      }
    },
    [applyState, emit],
  );

  const claimSeasonReward = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    claimedReward?: PendingSeasonRewardView;
    awardedPacks?: PendingPackView[];
  }> => {
    const res = await emit<{
      ok: boolean;
      error?: string;
      claimedReward?: PendingSeasonRewardView;
      coins?: number;
      shards?: number;
      economy?: PlayerEconomyStateView;
      seasonState?: UserSeasonStateView;
      awardedPacks?: PendingPackView[];
    }>('claim_season_reward', {});
    if (!res.ok) {
      applyState((s) => ({
        ...s,
        error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.seasonRewardUnavailable,
      }));
      return { ok: false, error: res.error };
    }
    sfx.play('level-up');
    applyState((s) => ({
      ...s,
      error: null,
      stats: s.stats
        ? {
            ...s.stats,
            coins: typeof res.coins === 'number' ? res.coins : s.stats.coins,
            shards: typeof res.shards === 'number' ? res.shards : s.stats.shards,
            economy: res.economy ?? s.stats.economy,
            seasonState: res.seasonState ?? s.stats.seasonState,
          }
        : s.stats,
      cosmetics: s.cosmetics
        ? {
            ...s.cosmetics,
            coins: typeof res.coins === 'number' ? res.coins : s.cosmetics.coins,
            shards: typeof res.shards === 'number' ? res.shards : s.cosmetics.shards,
            economy: res.economy ?? s.cosmetics.economy,
          }
        : s.cosmetics,
    }));
    await flushCloudSyncNow();
    return {
      ok: true,
      claimedReward: res.claimedReward,
      awardedPacks: res.awardedPacks ?? [],
    };
  }, [applyState, emit, flushCloudSyncNow]);

  const openLeaderboard = useCallback(() => {
    appViewRef.current = 'leaderboard';
    applyState((s) => ({ ...s, appView: 'leaderboard', error: null }));
    void listLeaderboard();
  }, [applyState, listLeaderboard]);

  const refreshProfile = useCallback(async () => {
    const res = await emit<{
      ok: boolean;
      account?: AccountStatus | null;
      stats?: UserStats | null;
      progression?: XpProgress;
      rank?: RankInfo;
      rankLadder?: RankTierSummary[];
      seasonSummary?: SeasonSummary;
      seasonTiers?: SeasonRewardTierPreview[];
    }>('get_profile', {});
    if (res.ok) {
      applyState((s) => ({
        ...s,
        account: res.account ?? s.account,
        stats: res.stats ?? s.stats,
        progression: res.progression ?? s.progression,
        rank: res.rank ?? s.rank,
        rankLadder: res.rankLadder ?? s.rankLadder,
        season: res.seasonSummary ?? s.season,
        seasonTiers: res.seasonTiers ?? s.seasonTiers,
      }));
    }
  }, [applyState, emit]);

  /**
   * « Rejoindre ma partie » — reprise manuelle.
   *
   * Le serveur rattache déjà le socket automatiquement à la reconnexion ; ce
   * bouton couvre le cas où le client a rechargé vers l'accueil alors que sa
   * table tourne toujours. Renvoie `false` s'il n'y a rien à reprendre.
   */
  const rejoinGame = useCallback(async (): Promise<boolean> => {
    const res = await emit<RejoinGameAck>('rejoin_game', {});
    if (!res.ok || !res.active || !res.room) {
      applyState((s) => ({ ...s, error: res.error ?? null }));
      return false;
    }

    const room = res.room;
    resetTable();
    if (typeof res.serverTime === 'number') {
      clockOffsetRef.current = res.serverTime - Date.now();
    }
    roomRef.current = room;
    roomCodeRef.current = room.code;
    playerOrderRef.current = room.playerOrder;
    const nextView: ExtendedAppView = room.gamePhase === 'lobby' ? 'waiting' : 'game';
    appViewRef.current = nextView;
    setSnapshot(room);
    if (res.tournament) currentTournamentIdRef.current = res.tournament.tournamentId;

    applyState((s) => ({
      ...s,
      room,
      roomCode: room.code,
      appView: nextView,
      error: null,
      reconnecting: false,
      clockOffsetMs: clockOffsetRef.current,
      currentTournament: res.tournament?.snapshot ?? s.currentTournament,
      statusMessage: getMessages(loadPrefs().locale).gameRuntime.gameResumed,
    }));
    return true;
  }, [applyState, emit, resetTable, setSnapshot]);

  // ── Cosmétiques (dos, décors, skins) ─────────────────────────────────────

  const getCosmetics = useCallback(async (): Promise<void> => {
    const res = await emit<CosmeticCatalogueAck>('get_cosmetics', {});
    if (res.ok) {
      applyState((s) => ({
        ...s,
        cosmetics: res,
        progression: res.progression ?? s.progression,
        dailyGiftStatus: res.dailyGiftStatus ?? s.dailyGiftStatus,
      }));
    }
  }, [applyState, emit]);

  const claimDailyGift = useCallback(async (): Promise<{
    ok: boolean;
    reward?: DailyGiftClaimOutcome;
    dailyGiftStatus?: DailyGiftStatusSummary;
    error?: string;
  }> => {
    const res = await emit<{
      ok: boolean;
      error?: string;
      reward?: DailyGiftClaimOutcome;
      dailyRewards?: UserStats['dailyRewards'];
      dailyGiftStatus?: DailyGiftStatusSummary;
      coins?: number;
      shards?: number;
      economy?: PlayerEconomyStateView;
    }>('claim_daily_gift', {});
    if (!res.ok) {
      const message = res.error ?? getMessages(loadPrefs().locale).gameRuntime.dailyGiftUnavailable;
      applyState((s) => ({ ...s, error: message }));
      return { ok: false, error: message };
    }
    sfx.play(res.reward?.awardedPack ? 'pack-upgrade' : 'level-up');
    applyState((s) => ({
      ...s,
      dailyGiftStatus: res.dailyGiftStatus ?? s.dailyGiftStatus,
      stats: s.stats
        ? {
            ...s.stats,
            coins: typeof res.coins === 'number' ? res.coins : s.stats.coins,
            shards: typeof res.shards === 'number' ? res.shards : s.stats.shards,
            economy: res.economy ?? s.stats.economy,
            dailyRewards: res.dailyRewards ?? s.stats.dailyRewards,
          }
        : s.stats,
      cosmetics: s.cosmetics
        ? {
            ...s.cosmetics,
            coins: typeof res.coins === 'number' ? res.coins : s.cosmetics.coins,
            shards: typeof res.shards === 'number' ? res.shards : s.cosmetics.shards,
            economy: res.economy ?? s.cosmetics.economy,
            dailyGiftStatus: res.dailyGiftStatus ?? s.cosmetics.dailyGiftStatus,
          }
        : s.cosmetics,
      error: null,
    }));
    await flushCloudSyncNow();
    return {
      ok: true,
      reward: res.reward,
      dailyGiftStatus: res.dailyGiftStatus,
    };
  }, [applyState, emit, flushCloudSyncNow]);

  /**
   * Équipe un cosmétique. Le serveur revalide le déblocage et renvoie le
   * catalogue à jour — on n'applique jamais un choix côté client sans son aval.
   */
  const selectCosmetic = useCallback(
    async (kind: CosmeticKind, id: string | null): Promise<boolean> => {
      // Les 30 textures du skin sont décodées EN PARALLÈLE de l'aller-retour :
      // ainsi, dès que le serveur valide le choix, chaque carte est prête.
      const preloadPromise =
        kind === 'skin' && id && id !== 'aucun' ? preloadSkinPack(id) : null;

      const res = await emit<CosmeticCatalogueAck>('select_cosmetic', { kind, id });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.cosmeticUnavailable,
        }));
        return false;
      }
      if (preloadPromise) {
        await Promise.race([
          preloadPromise,
          new Promise<void>((resolve) => window.setTimeout(resolve, 350)),
        ]);
      }
      applyState((s) => ({
        ...s,
        cosmetics: res,
        progression: res.progression ?? s.progression,
        account: s.account
          ? {
              ...s.account,
              cardBack: (res.selectedCardBack as AccountStatus['cardBack']) ?? s.account.cardBack,
              preferredTableTheme:
                res.preferredTableTheme !== undefined
                  ? (res.preferredTableTheme as AccountStatus['preferredTableTheme'])
                  : s.account.preferredTableTheme,
              skin: (res.selectedSkin as AccountStatus['skin']) ?? s.account.skin,
              nameStyle: res.selectedNameStyle ?? s.account.nameStyle,
              playerTitle: res.selectedPlayerTitle ?? s.account.playerTitle,
              avatarFrame: res.selectedAvatarFrame ?? s.account.avatarFrame,
              battleBanner: res.selectedBattleBanner ?? s.account.battleBanner,
              battleStat: res.selectedBattleStat ?? s.account.battleStat,
              trickFx: res.selectedTrickFx ?? s.account.trickFx,
              purchasedCosmetics: res.purchasedCosmetics ?? s.account.purchasedCosmetics,
              achievements: res.achievements ?? s.account.achievements,
            }
          : s.account,
        error: null,
      }));
      await flushCloudSyncNow();
      return true;
    },
    [applyState, emit, flushCloudSyncNow],
  );

  const purchaseCosmetic = useCallback(
    async (
      kind: CosmeticKind,
      id: string,
      currency: 'coins' | 'shards' = 'coins',
    ): Promise<{ ok: boolean; error?: string }> => {
      const res = await emit<CosmeticCatalogueAck>('purchase_cosmetic', { kind, id, currency });
      if (!res.ok) {
        const message = res.error ?? getMessages(loadPrefs().locale).gameRuntime.purchaseFailed;
        applyState((s) => ({
          ...s,
          error: message,
          stats: s.stats
            ? {
                ...s.stats,
                coins: typeof res.coins === 'number' ? res.coins : s.stats.coins,
                shards: typeof res.shards === 'number' ? res.shards : s.stats.shards,
              }
            : s.stats,
          cosmetics: s.cosmetics
            ? {
                ...s.cosmetics,
                coins: typeof res.coins === 'number' ? res.coins : s.cosmetics.coins,
                shards: typeof res.shards === 'number' ? res.shards : s.cosmetics.shards,
              }
            : s.cosmetics,
        }));
        return { ok: false, error: message };
      }

      if (kind === 'skin' && id !== 'aucun') {
        void preloadSkinPack(id);
      }
      sfx.play('level-up');
      applyState((s) => ({
        ...s,
        cosmetics: res,
        progression: res.progression ?? s.progression,
        stats: s.stats
          ? {
              ...s.stats,
              coins: typeof res.coins === 'number' ? res.coins : s.stats.coins,
              shards: typeof res.shards === 'number' ? res.shards : s.stats.shards,
              economy: res.economy ?? s.stats.economy,
            }
          : s.stats,
        account:
          Array.isArray(res.purchasedCosmetics) && s.account
            ? { ...s.account, purchasedCosmetics: res.purchasedCosmetics }
            : s.account,
        error: null,
      }));
      await flushCloudSyncNow();
      return { ok: true };
    },
    [applyState, emit, flushCloudSyncNow],
  );

  const purchaseMysteryPack = useCallback(
    async (kind: PackKind): Promise<{ ok: boolean; error?: string }> => {
      const res = await emit<CosmeticCatalogueAck>('purchase_mystery_pack', { kind });
      if (!res.ok) {
        const message = res.error ?? getMessages(loadPrefs().locale).gameRuntime.packPurchaseFailed;
        applyState((s) => ({
          ...s,
          error: message,
          stats: s.stats
            ? {
                ...s.stats,
                coins: typeof res.coins === 'number' ? res.coins : s.stats.coins,
                shards: typeof res.shards === 'number' ? res.shards : s.stats.shards,
                economy: res.economy ?? s.stats.economy,
              }
            : s.stats,
          cosmetics: s.cosmetics
            ? {
                ...s.cosmetics,
                coins: typeof res.coins === 'number' ? res.coins : s.cosmetics.coins,
                shards: typeof res.shards === 'number' ? res.shards : s.cosmetics.shards,
                economy: res.economy ?? s.cosmetics.economy,
              }
            : s.cosmetics,
        }));
        return { ok: false, error: message };
      }
      sfx.play('pack-tap');
      applyState((s) => ({
        ...s,
        cosmetics: res,
        progression: res.progression ?? s.progression,
        stats: s.stats
          ? {
              ...s.stats,
              coins: typeof res.coins === 'number' ? res.coins : s.stats.coins,
              shards: typeof res.shards === 'number' ? res.shards : s.stats.shards,
              economy: res.economy ?? s.stats.economy,
            }
          : s.stats,
        error: null,
      }));
      await flushCloudSyncNow();
      return { ok: true };
    },
    [applyState, emit, flushCloudSyncNow],
  );

  const openMysteryPack = useCallback(
    async (packId?: string): Promise<PackOpenOutcomeView | null> => {
      const res = await emit<CosmeticCatalogueAck>('open_mystery_pack', { packId });
      if (!res.ok || !res.outcome) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.packOpenFailed,
          stats: s.stats
            ? {
                ...s.stats,
                coins: typeof res.coins === 'number' ? res.coins : s.stats.coins,
                shards: typeof res.shards === 'number' ? res.shards : s.stats.shards,
                economy: res.economy ?? s.stats.economy,
              }
            : s.stats,
        }));
        return null;
      }

      const unlocked = res.outcome.reward.unlockedCosmetic;
      if (unlocked?.kind === 'skin' && unlocked.id !== 'aucun') {
        void preloadSkinPack(unlocked.id);
      }

      applyState((s) => ({
        ...s,
        cosmetics: res,
        progression: res.progression ?? s.progression,
        stats: s.stats
          ? {
              ...s.stats,
              coins: typeof res.coins === 'number' ? res.coins : s.stats.coins,
              shards: typeof res.shards === 'number' ? res.shards : s.stats.shards,
              xp: res.progression?.xp ?? s.stats.xp,
              level: res.level ?? res.progression?.level ?? s.stats.level,
              economy: res.economy ?? res.outcome?.nextEconomy ?? s.stats.economy,
            }
          : s.stats,
        account:
          Array.isArray(res.purchasedCosmetics) && s.account
            ? { ...s.account, purchasedCosmetics: res.purchasedCosmetics }
            : s.account,
        error: null,
      }));
      await flushCloudSyncNow();
      return res.outcome;
    },
    [applyState, emit, flushCloudSyncNow],
  );

  const openShop = useCallback(() => {
    appViewRef.current = 'shop';
    applyState((s) => ({ ...s, appView: 'shop', error: null }));
    void getCosmetics();
  }, [applyState, getCosmetics]);

  const setAvatar = useCallback(
    async (avatarUrl: string | null): Promise<boolean> => {
      const res = await emit<{
        ok: boolean;
        error?: string;
        account?: AccountStatus | null;
        stats?: UserStats | null;
        progression?: XpProgress;
        rank?: RankInfo;
        rankLadder?: RankTierSummary[];
      }>('set_avatar', { avatarUrl });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.avatarSaveFailed,
        }));
        return false;
      }
      applyState((s) => ({
        ...s,
        account: res.account ?? s.account,
        stats: res.stats ?? s.stats,
        progression: res.progression ?? s.progression,
        rank: res.rank ?? s.rank,
        rankLadder: res.rankLadder ?? s.rankLadder,
        error: null,
      }));
      await flushCloudSyncNow();
      return true;
    },
    [applyState, emit, flushCloudSyncNow],
  );

  const addBotToRoom = useCallback(
    async (difficulty?: BotDifficulty): Promise<boolean> => {
      const roomCode = roomCodeRef.current;
      if (!roomCode) return false;
      sfx.unlock();
      const res = await emit<{ ok: boolean; error?: string }>('add_bot_to_room', {
        roomCode,
        difficulty,
      });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.addBotFailed,
        }));
        return false;
      }
      return true;
    },
    [applyState, emit],
  );

  const sendEmote = useCallback((emote: EmoteId | string) => {
    const socket = socketRef.current;
    const roomCode = roomCodeRef.current;
    if (!socket || !roomCode) return;
    socket.emit('send_emote', { roomCode, emote });
  }, []);

  const clearXpAward = useCallback(() => {
    applyState((s) => (s.xpAward === null ? s : { ...s, xpAward: null }));
  }, [applyState]);

  const clearTrophyAward = useCallback(() => {
    applyState((s) => (s.trophyAward === null ? s : { ...s, trophyAward: null }));
  }, [applyState]);

  const clearCoinAward = useCallback(() => {
    applyState((s) => (s.coinAward === null ? s : { ...s, coinAward: null }));
  }, [applyState]);

  const clearMysteryPackAward = useCallback(() => {
    applyState((s) => (s.mysteryPackAward === null ? s : { ...s, mysteryPackAward: null }));
  }, [applyState]);

  const setDisplayName = useCallback(
    async (displayName: string): Promise<boolean> => {
      const res = await emit<{
        ok: boolean;
        error?: string;
        account?: AccountStatus | null;
        stats?: UserStats | null;
      }>('set_display_name', { displayName });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.displayNameFailed,
        }));
        return false;
      }
      applyState((s) => ({
        ...s,
        account: res.account ?? s.account,
        stats: res.stats ?? s.stats,
      }));
      if (res.account?.displayName) {
        persistLocalPlayerName(res.account.displayName);
      }
      await flushCloudSyncNow();
      return true;
    },
    [applyState, emit, flushCloudSyncNow],
  );

  const claimAccount = useCallback(
    async (username: string, password: string): Promise<boolean> => {
      const res = await emit<{
        ok: boolean;
        error?: string;
        account?: AccountStatus | null;
        stats?: UserStats | null;
        progression?: XpProgress;
        rank?: RankInfo;
        rankLadder?: RankTierSummary[];
      }>('claim_account', { username, password });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.accountCreateFailed,
        }));
        return false;
      }
      applyState((s) => ({
        ...s,
        account: res.account ?? s.account,
        stats: res.stats ?? s.stats,
        progression: res.progression ?? s.progression,
        rank: res.rank ?? s.rank,
        rankLadder: res.rankLadder ?? s.rankLadder,
        error: null,
      }));
      return true;
    },
    [applyState, emit],
  );

  const loginAccount = useCallback(
    async (username: string, password: string): Promise<boolean> => {
      const res = await emit<{
        ok: boolean;
        error?: string;
        userId?: string;
        deviceToken?: string;
        displayName?: string;
        account?: AccountStatus | null;
        stats?: UserStats | null;
        progression?: XpProgress;
        rank?: RankInfo;
        rankLadder?: RankTierSummary[];
      }>('login_account', { username, password });
      if (!res.ok || !res.userId || !res.deviceToken) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.loginFailed,
        }));
        return false;
      }

      // Le serveur réattache déjà le socket en direct (rebindSocket + game_state_sync) :
      // on met à jour `socket.auth` pour d'éventuelles reconnexions futures sans couper le lien actif.
      persistIdentityLocally(res.deviceToken, res.userId);
      void syncSessionCookie(SERVER_URL, res.deviceToken);
      const socket = socketRef.current;
      if (socket) {
        socket.auth = { token: res.deviceToken };
      }
      playerIdRef.current = res.userId;
      applyState((s) => ({
        ...s,
        playerId: res.userId ?? s.playerId,
        account: res.account ?? s.account,
        stats: res.stats ?? s.stats,
        progression: res.progression ?? s.progression,
        rank: res.rank ?? s.rank,
        rankLadder: res.rankLadder ?? s.rankLadder,
        cosmetics: null,
        friends: null,
        error: null,
      }));
      void emit<{ ok?: boolean } & Partial<FriendsOverview>>('list_friends', {}).then((fRes) => {
        if (!fRes?.ok) return;
        applyState((s) => ({
          ...s,
          friends: {
            friends: fRes.friends ?? [],
            incoming: fRes.incoming ?? [],
            outgoing: fRes.outgoing ?? [],
          },
        }));
      });
      return true;
    },
    [applyState, emit],
  );

  const authenticateWithFirebase = useCallback(
    async (idToken: string, silent = false): Promise<boolean> => {
      const res = await emit<{
        ok: boolean;
        error?: string;
        userId?: string;
        deviceToken?: string;
        displayName?: string;
        account?: AccountStatus | null;
        stats?: UserStats | null;
        progression?: XpProgress;
        rank?: RankInfo;
        rankLadder?: RankTierSummary[];
      }>('auth_firebase', { idToken });

      if (!res.ok || !res.userId || !res.deviceToken) {
        if (!silent) {
          applyState((s) => ({
            ...s,
            error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.loginFailed,
          }));
        }
        return false;
      }

      persistIdentityLocally(res.deviceToken, res.userId);
      if (res.account?.displayName) {
        persistLocalPlayerName(res.account.displayName);
      }
      void syncSessionCookie(SERVER_URL, res.deviceToken);
      const socket = socketRef.current;
      if (socket) {
        socket.auth = { token: res.deviceToken };
      }
      playerIdRef.current = res.userId;
      cloudHydratedUidRef.current = null;
      lastSyncedCloudHashRef.current = null;
      lastSyncedAvatarRef.current = undefined;
      applyState((s) => ({
        ...s,
        playerId: res.userId ?? s.playerId,
        account: res.account ?? s.account,
        stats: res.stats ?? s.stats,
        progression: res.progression ?? s.progression,
        rank: res.rank ?? s.rank,
        rankLadder: res.rankLadder ?? s.rankLadder,
        cosmetics: null,
        friends: null,
        error: null,
        statusMessage: silent
          ? s.statusMessage
          : getMessages(loadPrefs().locale).gameRuntime.accountSignedIn,
      }));
      void emit<{ ok?: boolean } & Partial<FriendsOverview>>('list_friends', {}).then((fRes) => {
        if (!fRes?.ok) return;
        applyState((s) => ({
          ...s,
          friends: {
            friends: fRes.friends ?? [],
            incoming: fRes.incoming ?? [],
            outgoing: fRes.outgoing ?? [],
          },
        }));
      });
      return true;
    },
    [applyState, emit],
  );

  const logoutAccount = useCallback(async (): Promise<boolean> => {
    loggingOutRef.current = true;
    silentFirebaseAttemptedRef.current = null;
    cloudHydratedUidRef.current = null;
    cloudHydratingUidRef.current = null;
    lastSyncedCloudHashRef.current = null;
    lastSyncedAvatarRef.current = undefined;
    cloudFriendsFallbackRef.current = [];
    if (pendingCloudSyncRef.current) {
      window.clearTimeout(pendingCloudSyncRef.current.timerId);
      pendingCloudSyncRef.current = null;
    }
    if (cloudRetryTimerRef.current !== null) {
      window.clearTimeout(cloudRetryTimerRef.current);
      cloudRetryTimerRef.current = null;
    }
    cloudRetryCountRef.current = 0;
    clearCloudProfileCache();
    try {
      await signOutFirebase();
      const res = await emit<{
        ok: boolean;
        error?: string;
        userId?: string;
        deviceToken?: string;
        displayName?: string;
        account?: AccountStatus | null;
        stats?: UserStats | null;
        progression?: XpProgress;
        rank?: RankInfo;
        rankLadder?: RankTierSummary[];
      }>('logout_account', {});

      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.logoutFailed,
        }));
        return false;
      }

      clearIdentityLocally();
      clearLocalPlayerName();
      await clearSessionCookie(SERVER_URL);
      currentTournamentIdRef.current = null;
      roomRef.current = null;
      roomCodeRef.current = null;
      playerOrderRef.current = [];
      appViewRef.current = 'home';
      resetTable();
      resetTrickLog();

      const socket = socketRef.current;
      if (res.userId && res.deviceToken) {
        persistIdentityLocally(res.deviceToken, res.userId);
        void syncSessionCookie(SERVER_URL, res.deviceToken);
        if (socket) socket.auth = { token: res.deviceToken };
        playerIdRef.current = res.userId;
      } else {
        playerIdRef.current = null;
      }

      applyState((s) => ({
        ...resetToLobbyState(s),
        playerId: res.userId ?? null,
        account: res.account ?? null,
        stats: res.stats ?? null,
        progression: res.progression ?? s.progression,
        rank: res.rank ?? s.rank,
        rankLadder: res.rankLadder ?? s.rankLadder,
        cosmetics: null,
        currentTournament: null,
        tournaments: [],
        pendingMatch: null,
        tournamentChampion: null,
        friends: null,
        matchHistory: [],
        publicProfile: null,
        roomInvite: null,
        dailyQuestBanner: null,
        dailyGiftStatus: null,
        lobbyChatMessages: [],
        appView: 'home',
        error: null,
        statusMessage: getMessages(loadPrefs().locale).gameRuntime.signedOutGuest,
      }));
      return true;
    } finally {
      loggingOutRef.current = false;
    }
  }, [applyState, emit, resetTable, resetTrickLog]);

  const exportMyData = useCallback(async (): Promise<Record<string, unknown> | null> => {
    try {
      const res = await emit<{
        ok: boolean;
        code?: string;
        error?: string;
        exportData?: Record<string, unknown>;
      }>('export_my_data', {});
      if (!res.ok || !res.exportData) {
        applyState((s) => ({
          ...s,
          error: translateServerError(
            res,
            loadPrefs().locale,
            getMessages(loadPrefs().locale).serverErrors.EXPORT_FAILED,
          ),
        }));
        return null;
      }
      return res.exportData;
    } catch {
      applyState((s) => ({
        ...s,
        error: getMessages(loadPrefs().locale).serverErrors.EXPORT_FAILED,
      }));
      return null;
    }
  }, [emit, applyState]);

  // [MODIF] Suppression complète du compte et réinitialisation propre vers l'accueil.
  const deleteAccount = useCallback(async (): Promise<boolean> => {
    loggingOutRef.current = true;
    silentFirebaseAttemptedRef.current = null;
    cloudHydratedUidRef.current = null;
    cloudHydratingUidRef.current = null;
    lastSyncedCloudHashRef.current = null;
    lastSyncedAvatarRef.current = undefined;
    cloudFriendsFallbackRef.current = [];
    if (pendingCloudSyncRef.current) {
      window.clearTimeout(pendingCloudSyncRef.current.timerId);
      pendingCloudSyncRef.current = null;
    }
    if (cloudRetryTimerRef.current !== null) {
      window.clearTimeout(cloudRetryTimerRef.current);
      cloudRetryTimerRef.current = null;
    }
    cloudRetryCountRef.current = 0;
    const cloudUidToDelete = firebaseAuth.currentUser?.uid ?? null;
    clearCloudProfileCache(cloudUidToDelete ?? undefined);
    try {
      const res = await emit<{
        ok: boolean;
        error?: string;
        userId?: string;
        deviceToken?: string;
        displayName?: string;
        account?: AccountStatus | null;
        stats?: UserStats | null;
        progression?: XpProgress;
        rank?: RankInfo;
        rankLadder?: RankTierSummary[];
      }>('delete_account', {});

      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.deleteAccountFailed,
        }));
        return false;
      }

      if (cloudUidToDelete) {
        await deleteCloudProfile(cloudUidToDelete).catch(() => undefined);
      }
      await deleteFirebaseAuthUser();
      clearIdentityLocally();
      clearLocalPlayerName();
      await clearSessionCookie(SERVER_URL);
      currentTournamentIdRef.current = null;
      roomRef.current = null;
      roomCodeRef.current = null;
      playerOrderRef.current = [];
      appViewRef.current = 'home';
      resetTable();
      resetTrickLog();

      const socket = socketRef.current;
      if (res.userId && res.deviceToken) {
        persistIdentityLocally(res.deviceToken, res.userId);
        void syncSessionCookie(SERVER_URL, res.deviceToken);
        if (socket) socket.auth = { token: res.deviceToken };
        playerIdRef.current = res.userId;
      } else {
        playerIdRef.current = null;
      }

      applyState((s) => ({
        ...resetToLobbyState(s),
        playerId: res.userId ?? null,
        account: res.account ?? null,
        stats: res.stats ?? null,
        progression: res.progression ?? s.progression,
        rank: res.rank ?? s.rank,
        rankLadder: res.rankLadder ?? s.rankLadder,
        cosmetics: null,
        currentTournament: null,
        tournaments: [],
        pendingMatch: null,
        tournamentChampion: null,
        friends: null,
        matchHistory: [],
        publicProfile: null,
        roomInvite: null,
        dailyQuestBanner: null,
        dailyGiftStatus: null,
        lobbyChatMessages: [],
        appView: 'home',
        error: null,
        statusMessage: getMessages(loadPrefs().locale).gameRuntime.accountDeleted,
      }));
      return true;
    } finally {
      loggingOutRef.current = false;
    }
  }, [applyState, emit, resetTable, resetTrickLog]);

  useEffect(() => {
    return subscribeFirebaseUser((user) => {
      const uid = user?.uid ?? null;
      firebaseUidRef.current = uid;
      setFirebaseUid(uid);
    });
  }, []);

  const hasLocalAccount = Boolean(state.account);
  const isAccountClaimed = Boolean(state.account?.claimed);
  const hasFirebaseAccount = Boolean(state.account?.hasFirebase);
  const accountUserId = state.account?.userId ?? null;

  // Restauration silencieuse du compte Firebase (Google / E-mail) au relancement :
  // si le navigateur ou l'application installée a effacé/isolé localStorage mais
  // que Firebase Auth conserve la session locale, on réassocie sans pop-up.
  useEffect(() => {
    if (!state.connected || !hasLocalAccount || isAccountClaimed) return;

    let cancelled = false;
    void getPendingRedirectToken().then((redirectToken) => {
      if (!cancelled && redirectToken && !stateRef.current.account?.claimed && !loggingOutRef.current) {
        void authenticateWithFirebase(redirectToken, true);
      }
    });

    const unsubscribe = subscribeFirebaseUser((user) => {
      if (cancelled || !user) return;
      if (loggingOutRef.current || stateRef.current.account?.claimed) return;
      if (silentFirebaseAttemptedRef.current === user.uid) return;
      silentFirebaseAttemptedRef.current = user.uid;

      void (async () => {
        try {
          const token = await user.getIdToken();
          if (cancelled || loggingOutRef.current || stateRef.current.account?.claimed) return;
          const ok = await authenticateWithFirebase(token, true);
          if (!ok && !cancelled && !loggingOutRef.current && !stateRef.current.account?.claimed) {
            const refreshed = await user.getIdToken(true);
            if (!cancelled && !loggingOutRef.current && !stateRef.current.account?.claimed) {
              await authenticateWithFirebase(refreshed, true);
            }
          }
        } catch {
          /* Mode silencieux : l'utilisateur reste connecté en invité en cas d'échec réseau */
        }
      })();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [state.connected, hasLocalAccount, isAccountClaimed, authenticateWithFirebase]);

  // Synchronisation bidirectionnelle Firestore : restaure stats, pseudo,
  // cosmétiques et avatar si le serveur a redémarré à neuf, puis garde le
  // profil cloud à jour après chaque partie ou changement de personnalisation.
  useEffect(() => {
    if (
      !state.connected ||
      !hasFirebaseAccount ||
      !accountUserId ||
      !firebaseUid ||
      loggingOutRef.current
    ) {
      return;
    }
    if (
      cloudHydratedUidRef.current === firebaseUid ||
      cloudHydratingUidRef.current === firebaseUid
    ) {
      return;
    }

    let cancelled = false;
    cloudHydratingUidRef.current = firebaseUid;

    const scheduleHydrationRetry = () => {
      if (cancelled || loggingOutRef.current || cloudRetryCountRef.current >= 3) return;
      const attempt = cloudRetryCountRef.current;
      cloudRetryCountRef.current += 1;
      const delayMs = 2000 * Math.pow(2, attempt);
      if (cloudRetryTimerRef.current !== null) {
        window.clearTimeout(cloudRetryTimerRef.current);
      }
      cloudRetryTimerRef.current = window.setTimeout(() => {
        cloudRetryTimerRef.current = null;
        setCloudSyncRetryTick((n) => n + 1);
      }, delayMs);
    };

    void (async () => {
      try {
        const [cloudProfile, cloudAvatar] = await Promise.all([
          loadCloudProfile(firebaseUid),
          loadCloudAvatar(firebaseUid).catch((err) => {
            console.warn('[cloud] avatar cloud indisponible :', err);
            return null;
          }),
        ]);
        if (cancelled || loggingOutRef.current) return;

        if (cloudProfile?.friends?.length) {
          cloudFriendsFallbackRef.current = cloudProfile.friends;
        }

        let friendsOverview = stateRef.current.friends;
        if (!friendsOverview) {
          const fRes = await emit<{ ok?: boolean } & Partial<FriendsOverview>>('list_friends', {});
          if (cancelled || loggingOutRef.current) return;
          if (fRes?.ok) {
            friendsOverview = {
              friends: fRes.friends ?? [],
              incoming: fRes.incoming ?? [],
              outgoing: fRes.outgoing ?? [],
            };
            if (friendsOverview.friends.length > 0) {
              cloudFriendsFallbackRef.current = friendsOverview.friends.map(
                (f) => `${f.playerTag}|${f.displayName}`,
              );
            }
            applyState((s) => ({ ...s, friends: s.friends ?? friendsOverview }));
          }
        } else if (friendsOverview.friends.length > 0) {
          cloudFriendsFallbackRef.current = friendsOverview.friends.map(
            (f) => `${f.playerTag}|${f.displayName}`,
          );
        }

        let cosmeticsState = stateRef.current.cosmetics;
        if (!cosmeticsState) {
          const cRes = await emit<CosmeticCatalogueAck>('get_cosmetics', {});
          if (cancelled || loggingOutRef.current) return;
          if (cRes?.ok) {
            cosmeticsState = cRes;
            applyState((s) => ({
              ...s,
              cosmetics: s.cosmetics ?? cRes,
              progression: cRes.progression ?? s.progression,
              dailyGiftStatus: cRes.dailyGiftStatus ?? s.dailyGiftStatus,
            }));
          }
        }

        const curState = stateRef.current;
        const serverSnapshot = buildCloudSnapshotFromState(
          firebaseUid,
          curState.account,
          curState.stats,
          cosmeticsState ?? curState.cosmetics,
          '',
          friendsOverview,
          cloudFriendsFallbackRef.current,
        );
        const serverAvatar = curState.account?.avatarUrl ?? null;

        let hydratedOk = false;

        if (!cloudProfile) {
          await saveCloudProfile(firebaseUid, serverSnapshot);
          if (serverAvatar) {
            await saveCloudAvatar(firebaseUid, serverAvatar, serverSnapshot);
            lastSyncedAvatarRef.current = serverAvatar;
          } else {
            lastSyncedAvatarRef.current = null;
          }
          lastSyncedCloudHashRef.current = computeCloudSnapshotHash(serverSnapshot);
          hydratedOk = true;
        } else if (
          shouldRestoreCloudToServer(serverSnapshot, cloudProfile, serverAvatar, cloudAvatar)
        ) {
          const idToken = await getCurrentFirebaseIdToken();
          if (cancelled || loggingOutRef.current) return;
          if (!idToken) {
            scheduleHydrationRetry();
            return;
          }

          const res = await emit<{
            ok: boolean;
            account?: AccountStatus | null;
            stats?: UserStats | null;
            dailyGiftStatus?: DailyGiftStatusSummary | null;
            progression?: XpProgress;
            rank?: RankInfo;
            rankLadder?: RankTierSummary[];
            cosmetics?: CosmeticCatalogueAck | null;
            friends?: FriendsOverview | null;
          }>('restore_firebase_profile', {
            idToken,
            profile: {
              ...cloudProfile,
              seasonMeta: expandCloudSeasonMetaToServer(cloudProfile.seasonMeta),
              dailyRewards: cloudProfile.dailyMeta,
            },
            avatarUrl: cloudAvatar ?? serverAvatar ?? null,
          });
          if (cancelled || loggingOutRef.current) return;

          if (!res?.ok) {
            scheduleHydrationRetry();
            return;
          }

          if (res.account?.displayName) {
            persistLocalPlayerName(res.account.displayName);
          }
          const resolvedFriends = res.friends ?? friendsOverview ?? null;
          if (resolvedFriends?.friends?.length) {
            cloudFriendsFallbackRef.current = resolvedFriends.friends.map(
              (f) => `${f.playerTag}|${f.displayName}`,
            );
          }
          applyState((s) => ({
            ...s,
            account: res.account ?? s.account,
            stats: res.stats ?? s.stats,
            dailyGiftStatus: res.dailyGiftStatus ?? s.dailyGiftStatus,
            progression: res.progression ?? s.progression,
            rank: res.rank ?? s.rank,
            rankLadder: res.rankLadder ?? s.rankLadder,
            cosmetics: res.cosmetics ?? s.cosmetics,
            friends: resolvedFriends ?? s.friends,
          }));

          const mergedSnapshot = buildCloudSnapshotFromState(
            firebaseUid,
            res.account ?? curState.account,
            res.stats ?? curState.stats,
            res.cosmetics ?? cosmeticsState ?? curState.cosmetics,
            '',
            resolvedFriends,
            cloudFriendsFallbackRef.current,
          );
          const cloudHash = computeCloudSnapshotHash(cloudProfile);
          const mergedHash = computeCloudSnapshotHash(mergedSnapshot);
          lastSyncedAvatarRef.current = res.account?.avatarUrl ?? cloudAvatar ?? null;
          if (mergedHash !== cloudHash) {
            await saveCloudProfile(firebaseUid, mergedSnapshot);
            lastSyncedCloudHashRef.current = mergedHash;
          } else {
            lastSyncedCloudHashRef.current = cloudHash;
          }
          hydratedOk = true;
        } else {
          const cloudHash = computeCloudSnapshotHash(cloudProfile);
          const serverHash = computeCloudSnapshotHash(serverSnapshot);
          lastSyncedAvatarRef.current = serverAvatar ?? cloudAvatar ?? null;
          if (serverHash !== cloudHash) {
            await saveCloudProfile(firebaseUid, serverSnapshot);
            lastSyncedCloudHashRef.current = serverHash;
          } else {
            lastSyncedCloudHashRef.current = cloudHash;
          }
          if (serverAvatar && serverAvatar !== cloudAvatar) {
            await saveCloudAvatar(firebaseUid, serverAvatar, serverSnapshot);
            lastSyncedAvatarRef.current = serverAvatar;
          }
          hydratedOk = true;
        }

        if (hydratedOk && !cancelled) {
          cloudHydratedUidRef.current = firebaseUid;
          cloudRetryCountRef.current = 0;
        }
      } catch (err) {
        console.error('[cloud] échec de synchronisation initiale :', err);
        scheduleHydrationRetry();
      } finally {
        if (cloudHydratingUidRef.current === firebaseUid) {
          cloudHydratingUidRef.current = null;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    accountUserId,
    applyState,
    cloudSyncRetryTick,
    emit,
    firebaseUid,
    hasFirebaseAccount,
    state.connected,
  ]);

  useEffect(() => {
    const flushPendingOnHide = () => {
      if (pendingCloudSyncRef.current) {
        window.clearTimeout(pendingCloudSyncRef.current.timerId);
        pendingCloudSyncRef.current.flush();
      } else {
        void flushCloudSyncNow();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingOnHide();
      }
    };
    window.addEventListener('pagehide', flushPendingOnHide);
    window.addEventListener('beforeunload', flushPendingOnHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushPendingOnHide);
      window.removeEventListener('beforeunload', flushPendingOnHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [flushCloudSyncNow]);

  useEffect(() => {
    if (
      !state.connected ||
      !state.account?.hasFirebase ||
      !firebaseUid ||
      loggingOutRef.current ||
      cloudHydratedUidRef.current !== firebaseUid
    ) {
      return;
    }

    if (state.friends) {
      cloudFriendsFallbackRef.current = state.friends.friends.map(
        (f) => `${f.playerTag}|${f.displayName}`,
      );
    }

    const nextSnapshot = buildCloudSnapshotFromState(
      firebaseUid,
      state.account,
      state.stats,
      state.cosmetics,
      '',
      state.friends,
      cloudFriendsFallbackRef.current,
    );
    const nextHash = computeCloudSnapshotHash(nextSnapshot);
    const nextAvatar = state.account.avatarUrl ?? null;
    const profileDirty = nextHash !== lastSyncedCloudHashRef.current;
    const avatarDirty =
      lastSyncedAvatarRef.current !== undefined && nextAvatar !== lastSyncedAvatarRef.current;

    if (!profileDirty && !avatarDirty) return;

    if (pendingCloudSyncRef.current) {
      window.clearTimeout(pendingCloudSyncRef.current.timerId);
    }

    const flush = () => {
      void flushCloudSyncNow();
    };

    const timerId = window.setTimeout(flush, 250);
    pendingCloudSyncRef.current = { uid: firebaseUid, timerId, flush };
  }, [
    cloudSyncRetryTick,
    firebaseUid,
    flushCloudSyncNow,
    state.account,
    state.connected,
    state.cosmetics,
    state.friends,
    state.stats,
  ]);

  const replayGame = useCallback(async () => {
    const roomCode = roomCodeRef.current;
    if (!roomCode) return;
    sfx.unlock();
    const res = await emit<{ ok: boolean; error?: string }>('replay_game', { roomCode });
    if (!res.ok) {
      applyState((s) => ({ ...s, error: res.error ?? 'Impossible de rejouer.' }));
    }
  }, [applyState, emit]);

  // ── Phase 3: tournament actions ────────────────────────────────────────────

  const listTournaments = useCallback(async () => {
    const res = await emit<{ ok: boolean; tournaments?: TournamentSummary[] }>(
      'list_tournaments',
      {},
    );
    if (res.ok) {
      applyState((s) => ({ ...s, tournaments: res.tournaments ?? [] }));
    }
  }, [applyState, emit]);

  const openTournaments = useCallback(() => {
    appViewRef.current = 'tournaments';
    applyState((s) => ({ ...s, appView: 'tournaments', error: null }));
    void listTournaments();
  }, [applyState, listTournaments]);

  const exitTournamentView = useCallback(() => {
    applyState((s) => ({
      ...s,
      currentTournament: null,
      tournamentChampion: null,
      error: null,
    }));
    void listTournaments();
  }, [applyState, listTournaments]);

  const createTournament = useCallback(
    async (
      name: string,
      format: TournamentFormat,
      maxPlayers: number,
      playersPerMatch: number,
    ): Promise<boolean> => {
      const res = await emit<{
        ok: boolean;
        error?: string;
        tournamentId?: string;
        tournament?: TournamentSnapshot;
      }>('create_tournament', { name, format, maxPlayers, playersPerMatch });
      if (!res.ok || !res.tournament) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.createTournamentFailed,
        }));
        return false;
      }
      currentTournamentIdRef.current = res.tournament.tournament.id;
      appViewRef.current = 'tournaments';
      applyState((s) => ({
        ...s,
        currentTournament: res.tournament ?? null,
        tournamentChampion: null,
        appView: 'tournaments',
        error: null,
      }));
      return true;
    },
    [applyState, emit],
  );

  const joinTournament = useCallback(
    async (tournamentId: string): Promise<boolean> => {
      const res = await emit<{ ok: boolean; error?: string; tournament?: TournamentSnapshot }>(
        'join_tournament',
        { tournamentId },
      );
      if (!res.ok || !res.tournament) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.joinTournamentFailed,
        }));
        return false;
      }
      currentTournamentIdRef.current = res.tournament.tournament.id;
      appViewRef.current = 'tournaments';
      applyState((s) => ({
        ...s,
        currentTournament: res.tournament ?? null,
        tournamentChampion: null,
        appView: 'tournaments',
        error: null,
      }));
      return true;
    },
    [applyState, emit],
  );

  const leaveTournament = useCallback(
    async (tournamentId: string): Promise<void> => {
      const res = await emit<{ ok: boolean; error?: string }>('leave_tournament', {
        tournamentId,
      });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.leaveTournamentFailed,
        }));
        return;
      }
      currentTournamentIdRef.current = null;
      applyState((s) => ({ ...s, currentTournament: null, error: null }));
      void listTournaments();
    },
    [applyState, emit, listTournaments],
  );

  /**
   * Annulation par l'organisateur. Le retour au menu n'est PAS fait ici : il
   * est piloté par l'événement `tournament_cancelled`, que le serveur diffuse à
   * tous les participants — organisateur compris. Un seul chemin de sortie,
   * donc aucun risque que l'hôte et les joueurs divergent.
   */
  const cancelTournament = useCallback(
    async (tournamentId: string): Promise<boolean> => {
      const res = await emit<{ ok: boolean; error?: string }>('cancel_tournament', {
        tournamentId,
      });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.cancelTournamentFailed,
        }));
        return false;
      }
      return true;
    },
    [applyState, emit],
  );

  const startTournament = useCallback(
    async (tournamentId: string): Promise<void> => {
      const res = await emit<{ ok: boolean; error?: string; tournament?: TournamentSnapshot }>(
        'start_tournament',
        { tournamentId },
      );
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.startTournamentFailed,
        }));
        return;
      }
      if (res.tournament) {
        applyState((s) => ({ ...s, currentTournament: res.tournament ?? s.currentTournament }));
      }
    },
    [applyState, emit],
  );

  const getTournament = useCallback(
    async (tournamentId: string): Promise<void> => {
      const res = await emit<{ ok: boolean; tournament?: TournamentSnapshot }>('get_tournament', {
        tournamentId,
      });
      if (res.ok && res.tournament) {
        currentTournamentIdRef.current = res.tournament.tournament.id;
        applyState((s) => ({ ...s, currentTournament: res.tournament ?? null }));
      }
    },
    [applyState, emit],
  );

  const restartTournamentMatch = useCallback(
    async (tournamentId: string, matchId: string): Promise<void> => {
      const res = await emit<{ ok: boolean; error?: string }>('restart_tournament_match', {
        tournamentId,
        matchId,
      });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.restartMatchFailed,
        }));
      }
    },
    [applyState, emit],
  );

  const joinTournamentMatch = useCallback(
    async (roomCode: string): Promise<void> => {
      const res = await emit<{ ok: boolean; error?: string; room?: RoomView; roomCode?: string }>(
        'join_tournament_match',
        { roomCode },
      );
      if (!res.ok || !res.room) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.joinMatchFailed,
        }));
        return;
      }
      const room = res.room;
      resetTable();
      roomRef.current = room;
      roomCodeRef.current = res.roomCode ?? roomCode;
      playerOrderRef.current = room.playerOrder;
      appViewRef.current = 'waiting';
      setSnapshot(room);
      applyState((s) => ({
        ...s,
        room,
        roomCode: res.roomCode ?? roomCode,
        pendingMatch: null,
        joinedViaQuickMatch: false,
        gameOver: null,
        lastTrick: null,
        xpAward: null,
        coinAward: null,
        mysteryPackAward: null,
        seatEmotes: {},
        lobbyChatMessages: [],
        appView: 'waiting',
      }));
    },
    [applyState, emit, resetTable, setSnapshot],
  );

  /** Leave a finished tournament match and return to the bracket/standings view. */
  const returnToTournament = useCallback(() => {
    const tournamentId = currentTournamentIdRef.current;
    roomRef.current = null;
    roomCodeRef.current = null;
    playerOrderRef.current = [];
    appViewRef.current = 'tournaments';
    resetTable();
    applyState((s) => ({
      ...s,
      room: null,
      roomCode: null,
      gameOver: null,
      lastTrick: null,
      xpAward: null,
      coinAward: null,
      mysteryPackAward: null,
      seatEmotes: {},
      lobbyChatMessages: [],
      appView: 'tournaments',
    }));
    if (tournamentId) void getTournament(tournamentId);
  }, [applyState, getTournament, resetTable]);

  // ── Spectateur, séries Bo3, salon & social ───────────────────────────────

  const spectateRoom = useCallback(
    async (roomCode: string): Promise<boolean> => {
      const code = roomCode.trim().toUpperCase();
      if (!code) return false;
      const res = await emit<{ ok: boolean; error?: string; roomCode?: string; room?: RoomView }>(
        'spectate_room',
        { roomCode: code },
      );
      if (!res.ok || !res.room) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.spectateFailed,
        }));
        return false;
      }
      const room = res.room;
      resetTable();
      roomRef.current = room;
      roomCodeRef.current = res.roomCode ?? code;
      playerOrderRef.current = room.playerOrder;
      const nextView: ExtendedAppView = room.gamePhase === 'lobby' ? 'waiting' : 'game';
      appViewRef.current = nextView;
      setSnapshot(room);
      applyState((s) => ({
        ...s,
        room,
        roomCode: res.roomCode ?? code,
        appView: nextView,
        joinedViaQuickMatch: false,
        gameOver: null,
        lastTrick: null,
        trophyAward: null,
        xpAward: null,
        coinAward: null,
        seatEmotes: {},
        lobbyChatMessages: [],
        error: null,
      }));
      return true;
    },
    [applyState, emit, resetTable, setSnapshot],
  );

  const setSeriesTarget = useCallback(
    async (seriesTarget: 1 | 2): Promise<boolean> => {
      const roomCode = roomCodeRef.current;
      if (!roomCode) return false;
      const res = await emit<{ ok: boolean; error?: string }>('set_series_target', {
        roomCode,
        seriesTarget,
      });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.updateFailed,
        }));
        return false;
      }
      return true;
    },
    [applyState, emit],
  );

  const setRoomVariants = useCallback(
    async (variants: {
      turnDurationSec?: TurnDurationSec;
      allowQuickWins?: boolean;
    }): Promise<boolean> => {
      const roomCode = roomCodeRef.current;
      if (!roomCode) return false;
      const res = await emit<{ ok: boolean; error?: string }>('set_room_variants', {
        roomCode,
        ...variants,
      });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.updateFailed,
        }));
        return false;
      }
      return true;
    },
    [applyState, emit],
  );

  const toggleRematchReady = useCallback(async (): Promise<boolean> => {
    const roomCode = roomCodeRef.current;
    if (!roomCode) return false;
    const res = await emit<{ ok: boolean; error?: string }>('toggle_rematch_ready', { roomCode });
    if (!res.ok) {
      applyState((s) => ({
        ...s,
        error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.actionFailed,
      }));
      return false;
    }
    return true;
  }, [applyState, emit]);

  const sendLobbyChat = useCallback(
    async (presetId: LobbyChatPresetId): Promise<boolean> => {
      const roomCode = roomCodeRef.current;
      if (!roomCode) return false;
      const res = await emit<{ ok: boolean; error?: string }>('send_lobby_chat', {
        roomCode,
        presetId,
      });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.sendFailed,
        }));
        return false;
      }
      return true;
    },
    [applyState, emit],
  );

  const kickPlayer = useCallback(
    async (targetUserId: string): Promise<boolean> => {
      const roomCode = roomCodeRef.current;
      if (!roomCode) return false;
      const res = await emit<{ ok: boolean; error?: string }>('kick_player', {
        roomCode,
        targetUserId,
      });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.kickFailed,
        }));
        return false;
      }
      return true;
    },
    [applyState, emit],
  );

  const loadMatchHistory = useCallback(
    async (limit = 20): Promise<void> => {
      const res = await emit<{ ok: boolean; matches?: MatchHistoryEntry[] }>(
        'get_match_history',
        { limit },
      );
      if (res.ok) {
        applyState((s) => ({ ...s, matchHistory: res.matches ?? [] }));
      }
    },
    [applyState, emit],
  );

  const openPublicProfile = useCallback(
    async (targetUserId: string): Promise<void> => {
      applyState((s) => ({ ...s, publicProfileLoading: true, error: null }));
      const res = await emit<{ ok: boolean; error?: string; profile?: PublicProfileView }>(
        'get_public_profile',
        { targetUserId },
      );
      if (!res.ok || !res.profile) {
        applyState((s) => ({
          ...s,
          publicProfileLoading: false,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.profileUnavailable,
        }));
        return;
      }
      applyState((s) => ({
        ...s,
        publicProfile: res.profile ?? null,
        publicProfileLoading: false,
      }));
    },
    [applyState, emit],
  );

  const closePublicProfile = useCallback(() => {
    applyState((s) => ({ ...s, publicProfile: null, publicProfileLoading: false }));
  }, [applyState]);

  const listFriends = useCallback(async (): Promise<void> => {
    const res = await emit<{ ok: boolean } & Partial<FriendsOverview>>('list_friends', {});
    if (res.ok) {
      const nextFriends: FriendsOverview = {
        friends: res.friends ?? [],
        incoming: res.incoming ?? [],
        outgoing: res.outgoing ?? [],
      };
      applyState((s) => ({
        ...s,
        friends: nextFriends,
      }));
      await flushCloudSyncNow({ friends: nextFriends });
    }
  }, [applyState, emit, flushCloudSyncNow]);

  const searchPlayers = useCallback(
    async (query: string, mode: FriendSearchMode = 'auto'): Promise<PlayerSearchEntry[]> => {
      const q = query.trim();
      if (!q) return [];
      const res = await emit<{
        ok: boolean;
        results?: PlayerSearchEntry[];
        players?: PlayerSearchEntry[];
        error?: string;
      }>('search_players', { query: q, mode });
      return res.ok ? (res.results ?? res.players ?? []) : [];
    },
    [emit],
  );

  const sendFriendRequest = useCallback(
    async (
      target: string,
      mode: FriendSearchMode = 'auto',
    ): Promise<{ ok: boolean; error?: string; code?: string }> => {
      const res = await emit<{ ok: boolean; error?: string; code?: string }>(
        'send_friend_request',
        { target, mode },
      );
      if (res.ok) {
        await listFriends();
        const curProfile = stateRef.current.publicProfile;
        if (
          curProfile &&
          (curProfile.userId === target ||
            curProfile.displayName === target ||
            curProfile.playerTag === target.toUpperCase())
        ) {
          void openPublicProfile(curProfile.userId);
        }
      }
      return res;
    },
    [emit, listFriends, openPublicProfile],
  );

  const respondFriendRequest = useCallback(
    async (
      targetUserId: string,
      action: 'accept' | 'decline' | 'remove',
    ): Promise<boolean> => {
      const res = await emit<{ ok: boolean; error?: string }>('respond_friend_request', {
        targetUserId,
        action,
      });
      if (!res.ok) {
        applyState((s) => ({
          ...s,
          error: res.error ?? getMessages(loadPrefs().locale).gameRuntime.actionFailed,
        }));
        return false;
      }
      await listFriends();
      if (stateRef.current.publicProfile?.userId === targetUserId) {
        void openPublicProfile(targetUserId);
      }
      return true;
    },
    [applyState, emit, listFriends, openPublicProfile],
  );

  const inviteFriendToRoom = useCallback(
    async (targetUserId: string, explicitRoomCode?: string): Promise<{ ok: boolean; error?: string }> => {
      const roomCode = explicitRoomCode ?? roomCodeRef.current ?? '';
      if (!roomCode) {
        return { ok: false, error: getMessages(loadPrefs().locale).gameRuntime.noActiveRoom };
      }
      return emit<{ ok: boolean; error?: string }>('invite_friend_to_room', {
        targetUserId,
        roomCode,
      });
    },
    [emit],
  );

  const acceptRoomInvite = useCallback(
    async (playerName: string): Promise<boolean> => {
      const invite = stateRef.current.roomInvite;
      if (!invite) return false;
      applyState((s) => ({ ...s, roomInvite: null }));
      return joinRoom(invite.roomCode, playerName);
    },
    [applyState, joinRoom],
  );

  const dismissRoomInvite = useCallback(() => {
    applyState((s) => ({ ...s, roomInvite: null }));
  }, [applyState]);

  const dismissDailyQuestBanner = useCallback(() => {
    applyState((s) => ({ ...s, dailyQuestBanner: null }));
  }, [applyState]);

  const reportPlayer = useCallback(
    async (targetUserId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      return emit<{ ok: boolean; error?: string }>('report_player', {
        targetUserId,
        reason,
        roomCode: roomCodeRef.current ?? undefined,
      });
    },
    [emit],
  );

  /** Saute la chorégraphie en cours et affiche immédiatement l'état serveur. */
  const flushAnimations = useCallback(() => {
    hardResync('user_action');
  }, [hardResync]);

  // ═════════════════════════════════════════════════════════════════════════
  //  Dérivés lus sur l'état SERVEUR (jamais sur l'affichage) — §3.7
  // ═════════════════════════════════════════════════════════════════════════

  const isMyTurn = useMemo(() => {
    const room = state.room;
    const me = state.playerId;
    const turn = room?.turn ?? null;
    if (!room || !turn || !me || room.isSpectator) return false;
    if (room.gamePhase !== 'playing') return false;
    if (room.players[me]?.eliminated) return false;
    if (turn.phase === 'waiting_leader') return turn.leaderId === me;
    if (turn.phase === 'others_responding') {
      return turn.leaderId !== me && !turn.playedPlayerIds.includes(me);
    }
    return false;
  }, [state.room, state.playerId]);

  /** Main réelle moins la carte jouée optimistiquement. */
  const handCards = useMemo(() => {
    const hand = state.room?.myHand ?? [];
    if (!state.optimisticPlayedCardId) return hand;
    return hand.filter((c) => c.id !== state.optimisticPlayedCardId);
  }, [state.room, state.optimisticPlayedCardId]);

  const playableCards = useMemo(() => {
    if (!isMyTurn) return [];
    const demanded = state.room?.turn?.demandedSuit ?? null;
    return demanded ? getValidPlays(handCards, demanded) : handCards;
  }, [handCards, isMyTurn, state.room]);

  // Son « c'est votre tour » — front montant uniquement.
  const wasMyTurnRef = useRef(false);
  useEffect(() => {
    if (isMyTurn && !wasMyTurnRef.current) {
      sfx.play('your-turn');
      haptics.buzz('your-turn');
    }
    wasMyTurnRef.current = isMyTurn;
  }, [isMyTurn]);

  // Tic-tac d'urgence : une impulsion par seconde entamée sous 5 s, à mon tour.
  const lastTickSecondRef = useRef<number | null>(null);
  useEffect(() => {
    const remaining = state.timerRemainingMs;
    if (!isMyTurn || remaining == null) {
      lastTickSecondRef.current = null;
      return;
    }
    const seconds = Math.ceil(remaining / 1000);
    if (seconds > 5 || seconds <= 0) return;
    if (lastTickSecondRef.current === seconds) return;
    lastTickSecondRef.current = seconds;
    sfx.play('tick');
    haptics.buzz('urgent');
  }, [state.timerRemainingMs, isMyTurn]);

  // Préchargement proactif du skin équipé dès l'ouverture / connexion au compte.
  const activeSkinId =
    state.cosmetics?.selectedSkin ??
    state.account?.skin ??
    (state.playerId ? state.room?.players?.[state.playerId]?.skin : null) ??
    null;

  useEffect(() => {
    if (activeSkinId && activeSkinId !== 'aucun') {
      void preloadSkinPack(activeSkinId);
    }
  }, [activeSkinId]);

  const roomVisualsKey = useMemo(() => {
    if (!state.room) return '';
    return state.room.playerOrder
      .map((id) => {
        const p = state.room?.players[id];
        return `${id}:${p?.skin ?? ''}:${p?.avatarUrl ?? ''}`;
      })
      .join('|');
  }, [state.room]);

  useEffect(() => {
    if (!state.room) return;
    preloadPlayerVisuals(state.room.players);
  }, [roomVisualsKey, state.room]);

  const display = useMemo<TableDisplayView>(
    () => ({
      ...displayState,
      isAnimating: displayState.stepKind !== null,
      tricks: trickLog,
    }),
    [displayState, trickLog],
  );

  /**
   * Une table tourne encore alors qu'on est revenu au menu — le bouton
   * « Rejoindre ma partie » s'affiche. Dérivé plutôt que stocké : impossible
   * qu'il se désynchronise de la présence réelle d'une salle.
   */
  const hasResumableGame = state.room !== null && state.appView === 'home';

  return {
    ...state,
    hasResumableGame,
    // ── Chorégraphie ────────────────────────────────────────────────────────
    display,
    trickLog,
    tricks: trickLog,
    animationBacklog: displayState.backlog,
    isAnimating: displayState.stepKind !== null,
    flushAnimations,
    // ── Dérivés serveur ─────────────────────────────────────────────────────
    isMyTurn,
    handCards,
    playableCards,
    unlockAudio,
    // ── Actions historiques (aucune n'a été retirée) ────────────────────────
    createRoom,
    joinRoom,
    quickMatch,
    playVsBots,
    addBotToRoom,
    sendEmote,
    cancelQuickMatch,
    setAppView,
    listLeaderboard,
    openLeaderboard,
    claimSeasonReward,
    startGame,
    playCard,
    dumpAll,
    declareTriple7,
    clearError,
    clearXpAward,
    clearTrophyAward,
    clearCoinAward,
    clearMysteryPackAward,
    leaveRoom,
    replayGame,
    refreshProfile,
    setDisplayName,
    claimAccount,
    loginAccount,
    authenticateWithFirebase,
    logoutAccount,
    exportMyData,
    deleteAccount,
    listTournaments,
    openTournaments,
    exitTournamentView,
    createTournament,
    joinTournament,
    leaveTournament,
    startTournament,
    cancelTournament,
    getTournament,
    restartTournamentMatch,
    joinTournamentMatch,
    returnToTournament,
    // ── Reconnexion à chaud ─────────────────────────────────────────────────
    rejoinGame,
    // ── Cosmétiques & boutique ──────────────────────────────────────────────
    getCosmetics,
    selectCosmetic,
    purchaseCosmetic,
    purchaseMysteryPack,
    openMysteryPack,
    openShop,
    setAvatar,
    // ── Navigateur de tables publiques ──────────────────────────────────────
    listPublicRooms,
    joinRandomRoom,
    openTableBrowser,
    closeTableBrowser,
    // ── Spectateur, séries, salon & social ──────────────────────────────────
    spectateRoom,
    setSeriesTarget,
    setRoomVariants,
    toggleRematchReady,
    sendLobbyChat,
    kickPlayer,
    loadMatchHistory,
    openPublicProfile,
    closePublicProfile,
    listFriends,
    searchPlayers,
    sendFriendRequest,
    respondFriendRequest,
    inviteFriendToRoom,
    acceptRoomInvite,
    dismissRoomInvite,
    dismissDailyQuestBanner,
    claimDailyGift,
    reportPlayer,
  };
}
