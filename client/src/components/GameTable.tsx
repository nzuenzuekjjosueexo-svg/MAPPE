import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type {
  Card as CardType,
  CoinAward,
  MysteryPacksEarnedEvent,
  PostMatchInsight,
  RoomView,
  TrophyAward,
  XpAward,
} from '../types';
import type { TableDisplayView, TrickRecord } from '../hooks/useGame';
import { useTurnTimer } from '../hooks/useTurnTimer';
import {
  SUIT_COLORS_ON_DARK,
  SUIT_LABELS,
  WIN_REASON_LABELS,
  cardsEqual,
} from '../utils/cards';
import {
  placeTrickCard,
  rotateSeats,
  seatPositions,
  seatStyle,
  useLayoutMode,
  type SeatAnchor,
} from '../utils/seat';
import { formatTrophyDelta, rankStyle } from '../utils/rank';
import { SkinContext, cardFaceUrl, resolveSkin, skinProps } from '../utils/skins';
import { preloadPlayerVisuals, preloadSkinPack } from '../utils/skinPreloader';
import { registerBackHandler } from '../utils/native';
import { Card, CardBack } from './Card';
import { SpecialMoveOverlay, SpecialMoveRecap } from './SpecialMoveOverlay';
import { MatchIntro, type MatchIntroPlayer } from './MatchIntro';
import { SpecialMoment, type SpecialMomentData } from './SpecialMoment';
import { HandFan } from './HandFan';
import { SeatBadge, type SeatEmote } from './SeatBadge';
import { BankPile, DeckStub } from './BankPile';
import { Timer } from './Timer';
import { DealAnimation } from './DealAnimation';
import { TrickLogPanel } from './TrickLogPanel';
import { RulesPanel } from './RulesPanel';
import { SettingsPanel } from './SettingsPanel';
import { DEFAULT_EMOTES, EmoteWheel } from './EmoteWheel';
import { XpBar } from './XpBar';
import { BrandLogo } from './BrandLogo';
import { usePrefs } from '../prefs/PrefsContext';
import { centerOf, fx } from '../fx/engine';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';
import {
  IconBolt,
  IconCards,
  IconCoin,
  IconCrown,
  IconHelp,
  IconLog,
  IconPack,
  IconSliders,
  IconTrophy,
  SuitIcon,
} from './Icons';

export interface GameTableProps {
  room: RoomView;
  playerId: string;
  /** État AFFICHÉ — en retard sur le serveur, le temps de la chorégraphie. */
  display: TableDisplayView;
  /** Fin du chrono sur l'horloge client. */
  timerEndsAt: number | null;
  timerDurationMs: number;
  error: string | null;
  /** Main réelle moins la carte jouée optimistiquement. */
  handCards: CardType[];
  playableCards: CardType[];
  isMyTurn: boolean;
  onPlayCard: (card: CardType) => void;
  onDumpAll: () => void;
  onDeclareTriple7?: () => void;
  onClearError: () => void;
  onLeave: () => void;
  onReplay: () => void;
  isTournamentMatch?: boolean;
  nextMatchRoomCode?: string | null;
  onReturnToTournament?: () => void;
  onJoinNextMatch?: (roomCode: string) => void;
  /**
   * Joueurs en fenêtre de reconnexion : `userId -> échéance` sur l'horloge
   * CLIENT. Affiche un compte à rebours sur leur siège plutôt que de les
   * laisser figés sans explication.
   */
  reconnectingPlayers?: Record<string, number>;
  /** Variation de trophées de la partie qui vient de finir, ou null. */
  trophyAward?: TrophyAward | null;
  /** Gain d'XP et déblocages de la partie qui vient de finir, ou null. */
  xpAward?: XpAward | null;
  /** Gain de pièces d'or de la victoire qui vient de finir, ou null. */
  coinAward?: CoinAward | null;
  /** Paquets mystères gagnés lors de cette partie, ou null. */
  mysteryPackAward?: MysteryPacksEarnedEvent | null;
  /** Analyse tactique d'après-match par identifiant de joueur. */
  postMatchInsights?: Record<string, PostMatchInsight> | null;
  /** Emotes actives affichées sur les sièges. */
  seatEmotes?: Record<string, SeatEmote>;
  /** Envoi d'une emote via la roue radiale. */
  onSendEmote?: (id: string) => void;
  /** `false` quand NOTRE socket est tombé. */
  connected?: boolean;
  /** Instant (horloge client) de notre coupure, sinon null. */
  disconnectedAt?: number | null;
  /** Durée de la fenêtre de grâce, en ms. */
  graceMs?: number;
  /** Mode match tutoriel guidé (facultatif). */
  tutorial?: TutorialTableConfig;
  /** Vote « Prêt pour la revanche » en fin de partie multijoueur. */
  onToggleRematchReady?: () => Promise<boolean>;
  /** Ouvre le profil public d'un adversaire humain. */
  onInspectPlayer?: (userId: string) => void;
}

export interface TutorialTableConfig {
  stepLabel: string;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  onInvalidCard?: (card: CardType) => void;
  completed?: boolean;
  onStartVsBots?: () => void;
  canStartVsBots?: boolean;
}

type PanelId = 'none' | 'log' | 'rules' | 'settings';

const MAX_LEVEL = 60;
function xpForLevel(n: number): number {
  const level = Math.max(1, Math.min(MAX_LEVEL, Math.floor(n)));
  const k = level - 1;
  return 150 * k + 75 * k * k;
}
function levelBounds(level: number): { min: number; max: number } {
  const lv = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  if (lv >= MAX_LEVEL) {
    return { min: xpForLevel(MAX_LEVEL - 1), max: xpForLevel(MAX_LEVEL) };
  }
  return { min: xpForLevel(lv), max: xpForLevel(lv + 1) };
}

export function GameTable({
  room,
  playerId,
  display,
  timerEndsAt,
  timerDurationMs,
  error,
  handCards,
  playableCards,
  isMyTurn,
  onPlayCard,
  onDumpAll,
  onDeclareTriple7,
  onClearError,
  onLeave,
  onReplay,
  isTournamentMatch = false,
  nextMatchRoomCode = null,
  onReturnToTournament,
  onJoinNextMatch,
  reconnectingPlayers = {},
  trophyAward = null,
  xpAward = null,
  coinAward = null,
  mysteryPackAward = null,
  postMatchInsights = null,
  seatEmotes = {},
  onSendEmote,
  connected = true,
  disconnectedAt = null,
  graceMs = 40_000,
  tutorial,
  onToggleRematchReady,
  onInspectPlayer,
}: GameTableProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<PanelId>('none');
  const [dropActive, setDropActive] = useState(false);
  const [showIntro, setShowIntro] = useState(false);
  const [showDeal, setShowDeal] = useState(false);
  const [dismissedMomentSeq, setDismissedMomentSeq] = useState<number | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const introShownForRoomRef = useRef<string | null>(null);

  const trickZoneRef = useRef<HTMLDivElement | null>(null);
  const bankRef = useRef<HTMLDivElement | null>(null);
  const gameRootRef = useRef<HTMLDivElement | null>(null);
  const handBarRef = useRef<HTMLElement | null>(null);
  const lastTrickFxSeqRef = useRef<number | null>(null);

  const { fxMult, reducedMotion } = usePrefs();
  const layout = useLayoutMode();
  const isMobile = layout === 'mobile';
  const isHost = room.hostId === playerId;

  useEffect(() => {
    const root = gameRootRef.current;
    const bar = handBarRef.current;
    if (!root || !bar) return;
    const sync = () => {
      const h = Math.ceil(bar.getBoundingClientRect().height);
      if (h > 0) root.style.setProperty('--hand-bar-h', `${h}px`);
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(bar);
    return () => ro.disconnect();
  }, [layout]);

  /* ── Verrou de défilement : la table occupe l'écran, rien ne scrolle ─────── */
  useEffect(() => {
    document.body.dataset.inGame = 'true';
    return () => {
      delete document.body.dataset.inGame;
    };
  }, []);

  /* ── Fermer tout tiroir ouvert à l'apparition de la modale Fin de partie ── */
  const hasGameOver = Boolean(display.gameOver);
  useEffect(() => {
    if (hasGameOver) setPanel('none');
  }, [hasGameOver]);

  const backStateRef = useRef({
    panel,
    confirmLeave,
    isPlayingActive: !tutorial && room.gamePhase === 'playing' && !hasGameOver && !room.isSpectator,
    onLeave,
  });
  backStateRef.current = {
    panel,
    confirmLeave,
    isPlayingActive: !tutorial && room.gamePhase === 'playing' && !hasGameOver && !room.isSpectator,
    onLeave,
  };

  useEffect(() => {
    return registerBackHandler(() => {
      const s = backStateRef.current;
      if (s.panel !== 'none') {
        setPanel('none');
        return true;
      }
      if (s.confirmLeave) {
        setConfirmLeave(false);
        return true;
      }
      if (s.isPlayingActive) {
        setConfirmLeave(true);
        return true;
      }
      s.onLeave();
      return true;
    });
  }, []);

  /* ── Ouverture & distribution à chaque donne / manche BO3 ───────────────── */
  const introKey = `${room.code}:${room.seriesRound ?? 1}`;
  useEffect(() => {
    if (!display.dealing) return;
    setSelectedId(null);
    if (!tutorial && introShownForRoomRef.current !== introKey) {
      introShownForRoomRef.current = introKey;
      setShowIntro(true);
      setShowDeal(false);
      return;
    }
    setShowDeal(true);
  }, [display.dealing, introKey, tutorial]);

  /**
   * Références STABLES : passées en lambda inline, elles changeraient à chaque
   * rendu et relanceraient les minuteurs internes de `MatchIntro` / `DealAnimation`.
   */
  const handleIntroDone = useCallback(() => setShowIntro(false), []);
  const handleDealDone = useCallback(() => setShowDeal(false), []);

  /* ── Sièges : moi toujours en bas, sens horaire ──────────────────────────── */
  const seats = useMemo(
    () => rotateSeats(room.playerOrder, playerId),
    [room.playerOrder, playerId],
  );
  const introPlayers = useMemo<MatchIntroPlayer[]>(
    () =>
      seats.map((id) => {
        const p = room.players[id];
        return {
          id,
          name: p?.name ?? 'Joueur',
          isBot: Boolean(p?.isBot),
          isSelf: id === playerId,
          avatarUrl: p?.avatarUrl ?? null,
          nameStyle: p?.nameStyle,
          playerTitle: p?.playerTitle,
          avatarFrame: p?.avatarFrame,
          battleBanner: p?.battleBanner,
          battleStatLabel: p?.battleStatLabel ?? null,
        };
      }),
    [seats, room.players, playerId],
  );

  useEffect(() => {
    if (reducedMotion || fxMult <= 0) return;
    if (display.stepKind !== 'winner_highlight' || display.phase !== 'winner' || !display.winnerId) {
      return;
    }
    if (lastTrickFxSeqRef.current === display.stepSeq) return;
    lastTrickFxSeqRef.current = display.stepSeq;
    const winner = room.players[display.winnerId];
    const center = centerOf(trickZoneRef.current);
    const x = center?.x ?? window.innerWidth / 2;
    const y = center?.y ?? window.innerHeight * 0.45;
    fx.trickWin(winner?.trickFx, x, y, fxMult);
  }, [display.stepSeq, display.stepKind, display.phase, display.winnerId, fxMult, reducedMotion, room.players]);
  const positions = useMemo(() => seatPositions(seats.length, layout), [seats.length, layout]);

  const anchorOf = useCallback(
    (pid: string): SeatAnchor => {
      const k = seats.indexOf(pid);
      return positions[k]?.anchor ?? 'bottom';
    },
    [seats, positions],
  );

  /* ── Chrono : une seule source, partagée par le compteur et les anneaux ──── */
  const turn = room.turn;
  const timerActive = turn?.phase === 'others_responding';
  const clock = useTurnTimer(timerEndsAt, timerDurationMs, timerActive);

  /** On attend le coup de ce joueur (anneau de chrono). */
  const isAwaited = useCallback(
    (pid: string): boolean => {
      if (!turn || room.gamePhase !== 'playing') return false;
      if (room.players[pid]?.eliminated) return false;
      if (turn.phase === 'waiting_leader') return turn.leaderId === pid;
      if (turn.phase === 'others_responding') {
        return pid !== turn.leaderId && !turn.playedPlayerIds.includes(pid);
      }
      return false;
    },
    [turn, room.gamePhase, room.players],
  );

  /* ── Actions ─────────────────────────────────────────────────────────────── */
  const selectedCard = useMemo(
    () => handCards.find((c) => c.id === selectedId) ?? null,
    [handCards, selectedId],
  );

  const allowQuickWins = room.allowQuickWins !== false;

  const canDumpAll =
    allowQuickWins &&
    room.gamePhase === 'playing' &&
    handCards.length === 5 &&
    (turn === null || (turn.phase === 'waiting_leader' && turn.leaderId === playerId));

  const canDeclareTriple7 =
    allowQuickWins &&
    Boolean(onDeclareTriple7) &&
    !room.isSpectator &&
    !tutorial &&
    room.gamePhase === 'playing' &&
    !display.gameOver &&
    !room.players[playerId]?.eliminated &&
    handCards.filter((c) => c.rank === 7).length >= 3 &&
    (!turn ||
      (turn.phase !== 'resolving' &&
        turn.phase !== 'revealing' &&
        turn.phase !== 'ended' &&
        !turn.playedPlayerIds.includes(playerId)));

  const handlePlay = useCallback(
    (card: CardType) => {
      if (!playableCards.some((c) => cardsEqual(c, card))) return;
      onPlayCard(card);
      setSelectedId(null);
    },
    [onPlayCard, playableCards],
  );

  // La sélection retombe dès que la carte quitte la main.
  useEffect(() => {
    setSelectedId((id) => (id && handCards.some((c) => c.id === id) ? id : null));
  }, [handCards]);

  // Raccourcis clavier PC : flèches pour choisir, Entrée/Espace pour jouer, D pour tout déposer, L pour le journal.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (panel !== 'none') {
          e.preventDefault();
          setPanel('none');
          return;
        }
        if (confirmLeave) {
          e.preventDefault();
          setConfirmLeave(false);
          return;
        }
        if (selectedId) {
          e.preventDefault();
          setSelectedId(null);
          return;
        }
        if (!tutorial && room.gamePhase === 'playing' && !hasGameOver && !room.isSpectator) {
          if (document.querySelector('[role="dialog"]')) return;
          e.preventDefault();
          setConfirmLeave(true);
        }
        return;
      }

      if (panel !== 'none' || confirmLeave || hasGameOver) return;
      if (document.querySelector('[role="dialog"]')) return;

      if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        setPanel('log');
        return;
      }

      if (room.isSpectator) return;

      if ((e.key === 'd' || e.key === 'D') && canDumpAll) {
        e.preventDefault();
        onDumpAll();
        return;
      }

      if (!isMyTurn || playableCards.length === 0) return;

      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const curIdx = selectedId ? playableCards.findIndex((c) => c.id === selectedId) : -1;
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx =
          curIdx === -1
            ? delta > 0
              ? 0
              : playableCards.length - 1
            : (curIdx + delta + playableCards.length) % playableCards.length;
        const nextCard = playableCards[nextIdx];
        if (nextCard) setSelectedId(nextCard.id);
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        if (selectedCard && playableCards.some((c) => cardsEqual(c, selectedCard))) {
          e.preventDefault();
          handlePlay(selectedCard);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canDumpAll,
    confirmLeave,
    handlePlay,
    hasGameOver,
    isMyTurn,
    onDumpAll,
    panel,
    playableCards,
    room.gamePhase,
    room.isSpectator,
    selectedCard,
    selectedId,
    tutorial,
  ]);

  /* ── Zone de pli ─────────────────────────────────────────────────────────── */
  const [compactLandscape, setCompactLandscape] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px) and (orientation: landscape), (max-height: 500px)');
    const sync = () => setCompactLandscape(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const pushScale = isMobile ? 0.78 : compactLandscape ? 0.68 : 1;
  const demandedSuit = display.demandedSuit ?? turn?.demandedSuit ?? null;

  /** Delta px entre le centre du pli et la pile de Banque, mesuré à la volée. */
  const collectDelta = useCallback((): { dx: number; dy: number } => {
    const zone = trickZoneRef.current?.getBoundingClientRect();
    const bank = bankRef.current?.getBoundingClientRect();
    if (!zone || !bank) return { dx: 180, dy: 90 };
    return {
      dx: Math.round(bank.left + bank.width / 2 - zone.left),
      dy: Math.round(bank.top + bank.height / 2 - zone.top),
    };
  }, []);

  // La carte gagnante est rendue en dernier pour passer au-dessus, sans
  // toucher aux clés React (qui restent `slot.key`).
  const orderedSlots = useMemo(
    () => [...display.slots].sort((a, b) => Number(a.isWinner) - Number(b.isWinner)),
    [display.slots],
  );

  const collecting = display.phase === 'collecting';

  const isBo3 = (display.gameOver?.seriesTarget ?? room.seriesTarget) === 2;
  const bo3Scores = display.gameOver?.seriesScores ?? room.seriesScores ?? {};
  const maxSeriesScore = Math.max(0, ...Object.values(bo3Scores));
  const derivedSeriesFinished =
    !isBo3 ||
    display.gameOver?.isSeriesFinished === true ||
    (display.gameOver?.isSeriesFinished !== false && maxSeriesScore >= 2);
  const isIntermediateBo3Round = Boolean(display.gameOver && isBo3 && !derivedSeriesFinished);
  const effectiveWinnerId = display.gameOver
    ? (isBo3 && derivedSeriesFinished
        ? (display.gameOver.seriesWinnerId ??
            Object.entries(bo3Scores).find(([, s]) => s >= 2)?.[0] ??
            display.gameOver.winnerId)
        : display.gameOver.winnerId)
    : null;
  const winnerName = effectiveWinnerId
    ? (room.players[effectiveWinnerId]?.name ?? '—')
    : null;
  const roundWinnerName = display.gameOver
    ? (room.players[display.gameOver.winnerId]?.name ?? '—')
    : null;
  const iWon = effectiveWinnerId === playerId;

  const handHint = isMyTurn && !selectedId && !display.isAnimating;

  /* ── Coup spécial ────────────────────────────────────────────────────────── */
  const specialMove = display.specialMove;
  // L'overlay n'est monté QUE pendant son étape de file : c'est elle qui décide
  // de la durée. Le coup reste ensuite visible en rappel sous l'écran de fin.
  const showSpecialOverlay = specialMove !== null && display.stepKind === 'special_move';
  const specialAuthorName = specialMove
    ? (room.players[specialMove.authorUserId]?.name ?? '—')
    : '';
  const specialIsSelf = specialMove?.authorUserId === playerId;

  const activeSpecialMoment = useMemo<SpecialMomentData | null>(() => {
    const raw = display.specialMoment;
    if (!raw || dismissedMomentSeq === display.stepSeq) return null;
    const owner = room.players[raw.playerId];
    const who = owner?.name ?? 'Joueur';
    if (raw.kind === 'triple7') {
      return {
        kind: 'triple7',
        winnerName: who,
        cards: raw.cards,
        skin: owner?.skin,
        cardBack: owner?.cardBack,
      };
    }
    return {
      kind: raw.kind,
      playerName: who,
      sum: raw.sum,
      cards: raw.cards,
      skin: owner?.skin,
      cardBack: owner?.cardBack,
    };
  }, [display.specialMoment, display.stepSeq, dismissedMomentSeq, room.players]);

  const handleSpecialMomentDone = useCallback(() => {
    setDismissedMomentSeq(display.stepSeq);
  }, [display.stepSeq]);

  /* ── Reconnexions en cours ───────────────────────────────────────────────── */
  const reconnectingIds = useMemo(
    () =>
      Object.keys(reconnectingPlayers).filter((id) => {
        if (id === playerId) return false;
        const p = room.players[id];
        return Boolean(p && !p.connected && !p.eliminated);
      }),
    [reconnectingPlayers, playerId, room.players],
  );

  // Un tic par seconde, UNIQUEMENT quand quelqu'un est en train de revenir :
  // hors de ce cas, aucun minuteur ne tourne.
  const [, forceTick] = useState(0);
  const selfDropped = !connected && disconnectedAt !== null;
  const needsTick = reconnectingIds.length > 0 || selfDropped;
  useEffect(() => {
    if (!needsTick) return undefined;
    const id = window.setInterval(() => forceTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [needsTick]);

  /**
   * Secondes restantes AVANT NOTRE forfait.
   *
   * Calculées localement : hors ligne, plus aucun événement serveur n'arrive,
   * donc l'échéance ne peut venir que de l'instant de coupure + la durée de
   * grâce annoncée. C'est une estimation — d'où l'arrondi prudent vers le bas.
   */
  const selfGraceLeft = selfDropped
    ? Math.max(0, Math.floor((disconnectedAt + graceMs - Date.now()) / 1000))
    : 0;

  /**
   * Le skin du joueur LOCAL habille sa table (feutre, pioche, banque et sa
   * propre main), tandis que chaque carte déposée sur la table affiche le skin
   * équipé par son propriétaire.
   */
  const mySkin = room.players[playerId]?.skin ?? null;
  const handFacePriorityKey = useMemo(() => {
    if (!mySkin || mySkin === 'aucun') return '';
    return room.myHand.map((c) => c.id).join(',');
  }, [mySkin, room.myHand]);

  const playerVisualsKey = useMemo(
    () =>
      room.playerOrder
        .map((id) => {
          const p = room.players[id];
          return `${id}:${p?.skin ?? ''}:${p?.avatarUrl ?? ''}`;
        })
        .join('|'),
    [room.playerOrder, room.players],
  );

  useEffect(() => {
    if (!mySkin || mySkin === 'aucun') return;
    const priorityUrls = handFacePriorityKey
      ? handFacePriorityKey
          .split(',')
          .map((id) => cardFaceUrl(mySkin, id))
          .filter((u): u is string => Boolean(u))
      : undefined;
    void preloadSkinPack(mySkin, { priorityUrls });
  }, [mySkin, handFacePriorityKey]);

  useEffect(() => {
    if (playerVisualsKey) preloadPlayerVisuals(room.players);
  }, [playerVisualsKey, room.players]);

  /** Une table avec robots est un entraînement : elle ne compte pas au classement. */
  const hasBots = useMemo(
    () => room.playerOrder.some((id) => room.players[id]?.isBot),
    [room.playerOrder, room.players],
  );

  const handleQuitClick = useCallback(() => {
    if (!tutorial && room.gamePhase === 'playing' && !display.gameOver) {
      setConfirmLeave(true);
      return;
    }
    onLeave();
  }, [tutorial, room.gamePhase, display.gameOver, onLeave]);

  return (
    // Le contexte descend le skin jusqu'à chaque `Card`, qui résout elle-même
    // sa face illustrée. Aucun appelant intermédiaire n'a à le transporter.
    <SkinContext.Provider value={resolveSkin(mySkin).id}>
    <div
      ref={gameRootRef}
      className="game-root"
      onContextMenu={(e) => e.preventDefault()}
      data-tutorial={tutorial ? 'true' : undefined}
      data-table-theme={room.tableTheme}
      data-card-back={room.players[playerId]?.cardBack || undefined}
      data-game-over={hasGameOver ? 'true' : undefined}
      {...skinProps(mySkin)}
    >
      {showIntro && !tutorial && (
        <MatchIntro
          players={introPlayers}
          tableTheme={room.tableTheme}
          roomCode={room.code}
          seriesTarget={room.seriesTarget}
          seriesRound={room.seriesRound}
          onDone={handleIntroDone}
        />
      )}

      {showDeal && !showIntro && (
        <DealAnimation playerCount={room.playerOrder.length} onDone={handleDealDone} />
      )}

      {/* ── En-tête ──────────────────────────────────────────────────────── */}
      <header className="game-hud">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <BrandLogo className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg shrink-0" />
          <span className="hidden min-[420px]:inline font-display font-bold text-[#f8fafc] tracking-tight text-sm sm:text-xl whitespace-nowrap">
            La Mappe
          </span>
          <span className="px-1.5 sm:px-2 py-0.5 rounded-md text-[0.65rem] sm:text-[0.68rem] bg-[#1e212c] border border-white/10 font-mono tracking-[0.14em] sm:tracking-[0.18em] font-semibold text-[#9aa4b2]">
            {room.code}
          </span>
          {room.seriesTarget === 2 && (
            <span
              className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md text-[0.62rem] sm:text-[0.65rem] font-semibold bg-amber-500/15 border border-amber-400/35 text-amber-200 whitespace-nowrap"
              title="Série en 2 manches gagnantes (Best-of-3)"
            >
              M.{room.seriesRound ?? 1} · Bo3
              {room.seriesScores && (
                <span className="font-mono text-amber-100">
                  · {room.seriesScores[playerId] ?? 0}-
                  {Math.max(
                    0,
                    ...room.playerOrder
                      .filter((pid) => pid !== playerId)
                      .map((pid) => room.seriesScores?.[pid] ?? 0),
                  )}
                </span>
              )}
            </span>
          )}
          {room.turnDurationSec === 15 && (
            <span
              className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[0.65rem] font-semibold bg-[#00D4FF]/12 border border-[#00D4FF]/35 text-[#7CEBFF] whitespace-nowrap"
              title="Cadence rapide : 15 secondes par tour"
            >
              15s Blitz
            </span>
          )}
          {room.turnDurationSec === 60 && (
            <span
              className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[0.65rem] font-semibold bg-emerald-500/12 border border-emerald-400/35 text-emerald-200 whitespace-nowrap"
              title="Cadence détendue : 60 secondes par tour"
            >
              60s Détente
            </span>
          )}
          {room.allowQuickWins === false && (
            <span
              className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[0.65rem] font-semibold bg-violet-500/15 border border-violet-400/35 text-violet-200 whitespace-nowrap"
              title="Tout déposer et Triple 7 désactivés"
            >
              Plis purs
            </span>
          )}
          {(room.spectatorCount ?? 0) > 0 && (
            <span
              className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md text-[0.65rem] font-mono bg-[#00D4FF]/12 border border-[#00D4FF]/30 text-[#00D4FF] whitespace-nowrap"
              title={`${room.spectatorCount} spectateur(s)`}
            >
              {room.spectatorCount} spect.
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPanel('log')}
            title="Journal des plis"
            aria-label="Journal des plis"
            className="min-w-[34px] sm:min-w-[38px] min-h-[36px] sm:min-h-[38px] px-2 sm:px-2.5 rounded-xl flex items-center justify-center gap-1 bg-[#171922] border border-white/10 text-[#9aa4b2] transition hover:bg-[#1e212c] hover:text-white"
          >
            <IconLog className="w-4 h-4" />
            {display.tricks.length > 0 && (
              <span className="text-[0.68rem] font-mono text-[#9aa4b2]">{display.tricks.length}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setPanel('rules')}
            title="Les règles"
            aria-label="Les règles"
            className="min-w-[34px] sm:min-w-[38px] min-h-[36px] sm:min-h-[38px] px-1.5 sm:px-2 rounded-xl flex items-center justify-center bg-[#171922] border border-white/10 text-[#9aa4b2] transition hover:bg-[#1e212c] hover:text-white"
          >
            <IconHelp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setPanel('settings')}
            title="Réglages"
            aria-label="Réglages"
            className="min-w-[34px] sm:min-w-[38px] min-h-[36px] sm:min-h-[38px] px-1.5 sm:px-2 rounded-xl flex items-center justify-center bg-[#171922] border border-white/10 text-[#9aa4b2] transition hover:bg-[#1e212c] hover:text-white"
          >
            <IconSliders className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleQuitClick}
            className="min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 rounded-xl text-xs font-medium bg-[#171922] border border-white/10 text-[#9aa4b2] whitespace-nowrap shrink-0 transition hover:bg-[#1e212c] hover:text-white"
          >
            {tutorial ? (
              <>
                <span className="sm:hidden">Quitter</span>
                <span className="hidden sm:inline">Quitter le tutoriel</span>
              </>
            ) : (
              'Quitter'
            )}
          </button>
        </div>
      </header>

      {tutorial && !display.gameOver && (
        <section className="tutorial-coach-slot" aria-live="polite" aria-label="Guide du tutoriel">
          <div className="w-full max-w-2xl rounded-xl bg-[#121926] border border-[#00D4FF]/35 px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-[0.7rem] font-medium text-[#00D4FF]">
                {tutorial.stepLabel} · {tutorial.title}
              </div>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-100 leading-snug">
                {tutorial.body}
              </p>
            </div>
            {tutorial.actionLabel && tutorial.onAction && (
              <button
                type="button"
                onClick={tutorial.onAction}
                className="btn-primary min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm shrink-0 whitespace-nowrap"
              >
                {tutorial.actionLabel}
              </button>
            )}
          </div>
        </section>
      )}

      {room.isSpectator && (
        <div
          className="game-alert"
          role="status"
          style={{ borderColor: 'rgba(0, 212, 255, 0.35)' }}
        >
          <span className="text-xs text-[#00D4FF] font-medium">
            Mode spectateur — Vous observez cette table en direct ({room.spectatorCount ?? 1} spectateur{(room.spectatorCount ?? 1) > 1 ? 's' : ''}).
          </span>
        </div>
      )}

      {error && (
        <div role="alert" className="game-alert animate-pop-in">
          <span>{error}</span>
          <button
            type="button"
            onClick={onClearError}
            aria-label="Fermer l’alerte"
            className="text-rose-200/70 text-lg leading-none px-1"
          >
            ×
          </button>
        </div>
      )}

      {/*
        Reconnexion en cours — la partie CONTINUE pendant ce délai. Le compte à
        rebours évite que l'attente passe pour un plantage : on annonce
        explicitement ce qui se passera à l'expiration (forfait).
      */}
      {reconnectingIds.length > 0 && (
        <div className="game-alert animate-pop-in" role="status" style={{ borderColor: 'rgba(251,191,36,0.45)' }}>
          <span className="flex flex-wrap items-center gap-2 text-amber-100">
            {reconnectingIds.map((id) => {
              const left = Math.max(0, Math.ceil((reconnectingPlayers[id] - Date.now()) / 1000));
              return (
                <span key={id} className="reconnect-pill">
                  <span className="reconnect-pill__dot" aria-hidden />
                  {room.players[id]?.name ?? 'Joueur'} — reconnexion {left}s
                </span>
              );
            })}
            <span className="text-amber-200/60 text-xs">Forfait à l’expiration.</span>
          </span>
        </div>
      )}

      {/* ── Plateau ──────────────────────────────────────────────────────── */}
      <main className="game-board">
        <div className="table-frame">
          <div className="felt__rail" aria-hidden />
          <div
            className={[
              'table-surface drop-zone',
              isMyTurn ? 'drop-zone--armed' : '',
              dropActive ? 'drop-zone--active' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <div className="trick-ring" aria-hidden />
            <DeckStub />
            <BankPile size={display.banqueSize} ref={bankRef} />

            {/* Sièges */}
            {(() => {
              const nameCounts = new Map<string, number>();
              for (const pid of room.playerOrder) {
                const pl = room.players[pid];
                if (!pl || pl.isBot) continue;
                const key = pl.name.trim().toLowerCase();
                nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
              }
              return seats.map((id, k) => {
                const pos = positions[k];
                const player = room.players[id];
                if (!player || !pos || pos.hidden) return null;
                const hasDuplicateName =
                  !player.isBot && (nameCounts.get(player.name.trim().toLowerCase()) ?? 0) > 1;
                const mood =
                  display.winnerId === id
                    ? 'winner'
                    : isAwaited(id) && player.isBot
                      ? 'thinking'
                      : 'idle';
                return (
                  <SeatBadge
                    key={id}
                    player={player}
                    style={seatStyle(pos)}
                    isSelf={id === playerId}
                    showTag={hasDuplicateName}
                    isLeader={display.leaderId === id || room.leaderId === id}
                    awaited={isAwaited(id)}
                    hasPlayed={turn?.playedPlayerIds.includes(id) ?? false}
                    handSize={display.handSizes[id] ?? player.handSize}
                    timerProgress={timerActive ? clock.progress : 0}
                    urgent={clock.urgent}
                    mood={mood}
                    emote={seatEmotes[id] ?? null}
                    onClick={
                      !tutorial && !player.isBot && id !== playerId && onInspectPlayer
                        ? () => onInspectPlayer(id)
                        : undefined
                    }
                  />
                );
              });
            })()}

            {/* Couleur demandée */}
            {demandedSuit && (
              <div className="trick-suit-badge">
                <span className="lbl">Couleur</span>
                <span
                  className="text-base leading-none flex items-center"
                  style={{ color: SUIT_COLORS_ON_DARK[demandedSuit] }}
                >
                  <SuitIcon suit={demandedSuit} className="w-3.5 h-3.5" />
                </span>
                <span
                  className="font-semibold"
                  style={{ color: SUIT_COLORS_ON_DARK[demandedSuit] }}
                >
                  {SUIT_LABELS[demandedSuit]}
                </span>
              </div>
            )}

            {/* Cartes du pli */}
            <div className="trick-zone" ref={trickZoneRef}>
              {orderedSlots.map((slot) => {
                const anchor = anchorOf(slot.playerId);
                const cardId = slot.card?.id ?? slot.key;
                const place = placeTrickCard(cardId, anchor, pushScale);
                const delta = collecting ? collectDelta() : null;
                const style = {
                  '--tx': `${delta ? place.tx + delta.dx : place.tx}px`,
                  '--ty': `${delta ? place.ty + delta.dy : place.ty}px`,
                  '--rot': `${delta ? place.rot + 14 : place.rot}deg`,
                } as CSSProperties;

                return (
                  <div
                    key={slot.key}
                    className="trick-card"
                    style={style}
                    data-anchor={anchor}
                    data-winner={slot.isWinner ? 'true' : undefined}
                    data-collecting={collecting ? 'true' : undefined}
                  >
                    {slot.card && slot.faceUp ? (
                      <Card
                        card={slot.card}
                        size="md"
                        skin={room.players[slot.playerId]?.skin}
                        cardBack={room.players[slot.playerId]?.cardBack}
                        flipping={slot.motion === 'flipping'}
                        winner={slot.isWinner}
                      />
                    ) : (
                      <CardBack
                        size="md"
                        skin={room.players[slot.playerId]?.skin}
                        cardBack={room.players[slot.playerId]?.cardBack}
                        ariaLabel={null}
                      />
                    )}
                    <span className="trick-owner inline-flex items-center gap-1">
                      {slot.isWinner && (
                        <IconTrophy className="w-3 h-3 text-amber-300 shrink-0" />
                      )}
                      {room.players[slot.playerId]?.name ?? '—'}
                    </span>
                  </div>
                );
              })}

              {display.slots.length === 0 &&
                (turn?.phase === 'waiting_leader'
                  ? turn.leaderId !== playerId && (
                      <p className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-sm text-white/45 pointer-events-none">
                        {`${room.players[turn.leaderId]?.name ?? 'Le meneur'} ouvre le pli…`}
                      </p>
                    )
                  : (
                      <p className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-sm text-white/45 pointer-events-none">
                        Préparation du tour…
                      </p>
                    ))}
            </div>

            {display.turnNumber > 0 && (
              <div className="trick-turn-label">Tour {display.turnNumber}</div>
            )}

            <Timer endsAt={timerEndsAt} durationMs={timerDurationMs} active={timerActive} />

            {display.flash && (
              <div
                key={display.flash.seq}
                className={[
                  'absolute left-1/2 top-[22%] -translate-x-1/2 z-[7] px-4 py-2 rounded-xl text-sm font-semibold animate-pop-in whitespace-nowrap',
                  display.flash.tone === 'win'
                    ? 'bg-lime-500/20 border border-lime-400/50 text-lime-100'
                    : display.flash.tone === 'lose'
                      ? 'bg-rose-500/20 border border-rose-400/50 text-rose-100'
                      : 'bg-black/60 border border-white/15 text-white/85',
                ].join(' ')}
                role="status"
              >
                {display.flash.text}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* ── Main ─────────────────────────────────────────────────────────── */}
      <footer
        ref={handBarRef}
        className="hand-bar"
        data-awaited={isMyTurn ? 'true' : undefined}
        data-urgent={isMyTurn && timerActive && clock.urgent ? 'true' : undefined}
      >
        {room.isSpectator ? (
          <div className="w-full py-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#9aa4b2]">
            <span>
              Vous observez cette table en direct · Tour {display.turnNumber || 1}
            </span>
            <button
              type="button"
              onClick={onLeave}
              className="btn-secondary min-h-[38px] px-4 rounded-xl text-xs"
            >
              Quitter l’observation
            </button>
          </div>
        ) : (
          <>
            <div className="hand-meta">
              {isMobile && room.players[playerId] && (
                <span className="inline-flex items-center gap-1.5 max-w-full min-w-0 px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-xs font-semibold text-[#f8fafc]">
                  <PlayerAvatar
                    size="xs"
                    name={room.players[playerId].name}
                    avatarUrl={room.players[playerId].avatarUrl}
                    avatarFrame={room.players[playerId].avatarFrame}
                  />
                  <StyledPlayerName
                    name={room.players[playerId].name}
                    nameStyle={room.players[playerId].nameStyle}
                    suffix={<span className="text-white/45 font-normal shrink-0">(vous)</span>}
                    nameClassName="max-w-[14ch]"
                  />
                </span>
              )}
              <span className="flex items-center gap-1.5 font-semibold">
                {room.leaderId === playerId && (
                  <IconCrown className="w-3.5 h-3.5 text-amber-300" aria-hidden />
                )}
                Votre main
                <span className="text-[#9aa4b2] font-normal">({handCards.length})</span>
              </span>
              {isMyTurn && (
                <span className="text-[#00d4ff] font-medium animate-fade-in">
                  {turn?.phase === 'waiting_leader' ? 'À vous de mener' : 'À vous de suivre'}
                </span>
              )}
              {!isMyTurn && !display.gameOver && (
                <span className="text-white/45">
                  {turn?.leaderId === playerId && turn.phase === 'others_responding'
                    ? 'En attente des autres joueurs…'
                    : room.players[playerId]?.eliminated
                      ? 'Vous êtes éliminé'
                      : 'En attente de votre tour…'}
                </span>
              )}
            </div>

            <HandFan
              hand={handCards}
              playable={isMyTurn ? playableCards : []}
              selectedId={selectedId}
              onSelect={(card) => setSelectedId((id) => (id === card.id ? null : card.id))}
              onPlay={handlePlay}
              onInvalid={tutorial?.onInvalidCard}
              disabled={!isMyTurn}
              compact={isMobile}
              hint={handHint}
              dropZoneRef={trickZoneRef}
              onDropActiveChange={setDropActive}
            />

            <div className="hand-actions">
              {canDeclareTriple7 && (
                <button
                  type="button"
                  onClick={() => onDeclareTriple7?.()}
                  className="min-h-[44px] px-3.5 sm:px-5 rounded-xl font-semibold text-xs sm:text-sm text-amber-100 bg-amber-500/20 border border-amber-400/55 whitespace-nowrap transition hover:bg-amber-500/30 hover:-translate-y-0.5 cursor-pointer"
                >
                  Annoncer Triple 7
                </button>
              )}
              {canDumpAll && (
                <button
                  type="button"
                  onClick={onDumpAll}
                  className="min-h-[44px] px-3.5 sm:px-5 rounded-xl font-semibold text-xs sm:text-sm text-lime-100 bg-lime-500/15 border border-lime-400/40 whitespace-nowrap transition hover:bg-lime-500/25 hover:-translate-y-0.5"
                >
                  Tout déposer <span className="text-lime-300/70">(≤ 21)</span>
                </button>
              )}
              {isMyTurn && (
                <button
                  type="button"
                  onClick={() => selectedCard && handlePlay(selectedCard)}
                  disabled={!selectedCard}
                  aria-label={
                    selectedCard
                      ? `Jouer le ${selectedCard.rank} de ${SUIT_LABELS[selectedCard.suit]}`
                      : 'Jouer la carte'
                  }
                  className="btn-primary min-h-[44px] px-5 sm:px-7 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-1.5"
                >
                  {selectedCard ? (
                    <>
                      <span>Jouer · {selectedCard.rank}</span>
                      <span style={{ color: SUIT_COLORS_ON_DARK[selectedCard.suit] }}>
                        <SuitIcon suit={selectedCard.suit} className="w-3.5 h-3.5" />
                      </span>
                    </>
                  ) : (
                    'Jouer la carte'
                  )}
                </button>
              )}
            </div>
            <p className="hidden lg:block text-[0.64rem] text-white/35 mt-1 tracking-wide select-none">
              ←/→ Choisir · Entrée Jouer{allowQuickWins ? ' · D Tout déposer' : ''} · L Journal
            </p>
          </>
        )}
      </footer>

      {!tutorial && !room.isSpectator && (
        <EmoteWheel
          emotes={DEFAULT_EMOTES}
          onSend={(id) => onSendEmote?.(id)}
          disabled={!connected || Boolean(display.gameOver)}
        />
      )}

      {/* ── Panneaux ─────────────────────────────────────────────────────── */}
      <TrickLogPanel
        open={panel === 'log'}
        onClose={() => setPanel('none')}
        tricks={display.tricks as TrickRecord[]}
        players={room.players}
        selfId={playerId}
      />
      <RulesPanel open={panel === 'rules'} onClose={() => setPanel('none')} />
      <SettingsPanel open={panel === 'settings'} onClose={() => setPanel('none')} />

      {confirmLeave && !display.gameOver && (
        <div
          className="game-over-overlay animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-leave-title"
        >
          <div className="studio-card rounded-2xl p-6 max-w-xs w-full text-center animate-pop-in">
            <h2 id="confirm-leave-title" className="text-lg font-display font-bold text-[#f8fafc]">
              Quitter la partie en cours ?
            </h2>
            <p className="mt-2 text-xs text-[#9aa4b2] leading-relaxed">
              Vos cartes seront défaussées et vous quitterez immédiatement la table.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                className="btn-secondary flex-1 min-h-[44px] text-sm"
              >
                Rester
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLeave(false);
                  onLeave();
                }}
                className="flex-1 min-h-[44px] rounded-xl font-semibold text-sm text-white bg-rose-600 border border-rose-500/60 hover:bg-rose-500 transition"
              >
                Quitter
              </button>
            </div>
          </div>
        </div>
      )}

      {/*
        NOTRE connexion est tombée. Sans ce voile, le joueur voit une table
        figée sans explication pendant que son délai de forfait s'écoule — le
        pire moment possible pour ne rien dire. On annonce donc l'échéance ET
        le fait que la reconnexion se fait toute seule.
      */}
      {selfDropped && (
        <div className="reconnect-veil" role="alert">
          <div className="reconnect-veil__panel">
            <span className="reconnect-veil__spinner" aria-hidden />
            <h2 className="reconnect-veil__title">Connexion perdue</h2>
            <p className="reconnect-veil__body">
              Reconnexion automatique en cours. Votre main et votre place vous attendent.
            </p>
            <p
              className="reconnect-veil__count"
              data-urgent={selfGraceLeft <= 10 ? 'true' : undefined}
            >
              {selfGraceLeft > 0
                ? `${selfGraceLeft} s avant forfait`
                : 'Délai dépassé — vérification…'}
            </p>
          </div>
        </div>
      )}

      {/* ── Coup spécial : Kora / Rafale / Carnage ───────────────────────── */}
      {showSpecialOverlay && specialMove && (
        <SpecialMoveOverlay
          move={specialMove}
          authorName={specialAuthorName}
          isSelf={Boolean(specialIsSelf)}
        />
      )}

      {/* ── Moments rares : Triple 7 / Tout déposer ──────────────────────── */}
      <SpecialMoment moment={activeSpecialMoment} onDone={handleSpecialMomentDone} />

      {/* ── Fin de partie / Fin de manche BO3 ────────────────────────────── */}
      {display.gameOver && !activeSpecialMoment && !showSpecialOverlay && (
        <div className="game-over-overlay animate-fade-in">
          <div className="studio-card rounded-2xl p-6 sm:p-7 max-w-sm w-full max-h-[90dvh] overflow-y-auto no-scrollbar text-center animate-pop-in">
            {tutorial?.completed ? (
              <>
                <div className="mx-auto mb-3 w-12 h-12 rounded-xl bg-[#1e212c] border border-[#00D4FF]/35 flex items-center justify-center">
                  <IconTrophy className="w-6 h-6 text-[#00D4FF]" />
                </div>
                <h2 className="text-2xl font-display font-bold text-[#f8fafc] tracking-tight">
                  Vous savez jouer !
                </h2>
                <p className="mt-2 text-sm text-[#B4BECB] leading-relaxed">
                  Vous venez de gagner votre premier match sur La Mappe avec un <strong className="text-slate-50">Kora</strong>.
                </p>

                <ul className="mt-4 studio-subcard p-3.5 text-left text-xs text-[#C8D1DD] space-y-2">
                  <li>
                    <strong className="text-slate-50">Suivre ou dormir :</strong> jouez la couleur demandée si vous l’avez, sinon défaussez une carte faible.
                  </li>
                  <li>
                    <strong className="text-slate-50">Dernier pli &amp; Kora :</strong> gagner le 5<sup>e</sup> pli remporte la partie ; le gagner avec un 3 déclenche un Kora.
                  </li>
                  <li>
                    <strong className="text-slate-50">Victoires rapides :</strong> annoncez <em>Tout déposer</em> (somme ≤ 21) avant de mener, ou gagnez d’office avec un <em>Triple 7</em>.
                  </li>
                </ul>

                <div className="mt-5 flex flex-col gap-2.5">
                  {tutorial.canStartVsBots && tutorial.onStartVsBots && (
                    <button
                      type="button"
                      onClick={tutorial.onStartVsBots}
                      className="btn-primary w-full min-h-[46px] text-sm"
                    >
                      Jouer contre les robots
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onReplay}
                    className="btn-secondary w-full min-h-[44px] text-sm"
                  >
                    Revoir le tutoriel
                  </button>
                  <button
                    type="button"
                    onClick={onLeave}
                    className="btn-secondary w-full min-h-[44px] text-sm"
                  >
                    Retour à l’accueil
                  </button>
                </div>
              </>
            ) : isIntermediateBo3Round ? (
              <>
                <div className="mx-auto mb-3 w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center">
                  <IconCards className="w-6 h-6 text-amber-300" />
                </div>
                <span className="inline-block mb-2 px-2.5 py-0.5 rounded-full text-[0.68rem] font-semibold uppercase tracking-wider bg-amber-500/15 border border-amber-400/35 text-amber-200">
                  Best-of-3 · Premier à 2 manches
                </span>
                <h2 className="text-2xl font-display font-bold text-[#f8fafc] tracking-tight">
                  Manche {display.gameOver.seriesRound ?? room.seriesRound ?? 1} terminée
                </h2>
                <p className="mt-2 text-sm text-[#9aa4b2]">
                  Manche remportée par <strong className="text-[#f8fafc]">{roundWinnerName}</strong>
                </p>
                {display.gameOver.reason && (
                  <span className="inline-block mt-2 px-2.5 py-1 rounded-md text-xs bg-white/[0.06] border border-white/10 text-slate-200">
                    {WIN_REASON_LABELS[display.gameOver.reason] ?? display.gameOver.reason}
                  </span>
                )}

                <div className="mt-4 studio-subcard rounded-xl px-4 py-3 text-left">
                  <div className="flex items-center justify-between text-[0.7rem] uppercase tracking-wider text-amber-200/80 font-semibold mb-2">
                    <span>Score de la série</span>
                    <span>Objectif : 2 victoires</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {room.playerOrder.map((pid) => (
                      <span
                        key={pid}
                        className="px-2.5 py-1 rounded-lg text-xs bg-black/35 border border-white/10 text-slate-200 tabular-nums"
                      >
                        {room.players[pid]?.name ?? 'Joueur'} :{' '}
                        <strong className="text-amber-300">{bo3Scores[pid] ?? 0}/2</strong>
                      </span>
                    ))}
                  </div>
                </div>

                {xpAward && (
                  <div className="mt-4 studio-subcard rounded-xl border-[#00d4ff]/25 px-4 py-3 text-left">
                    <XpBar
                      fromXp={xpAward.previousXp}
                      toXp={xpAward.xp}
                      fromLevel={xpAward.previousLevel}
                      toLevel={xpAward.level}
                      levelBounds={levelBounds}
                    />
                  </div>
                )}

                <p className="mt-3 text-[0.72rem] text-[#8D98A8]">
                  Les récompenses finales (pièces, trophées, paquets) seront attribuées à la fin de la série.
                </p>

                <div className="mt-5 flex flex-col gap-2.5">
                  {(() => {
                    const humanIds = room.playerOrder.filter(
                      (id) => !room.players[id]?.isBot && room.players[id]?.connected,
                    );
                    const readyIds = room.rematchReadyIds ?? [];
                    const iAmReady = readyIds.includes(playerId);
                    const showNextVote = humanIds.length >= 2 && Boolean(onToggleRematchReady);
                    const nextRoundNumber = (display.gameOver.seriesRound ?? room.seriesRound ?? 1) + 1;
                    return (
                      <>
                        {showNextVote && (
                          <button
                            type="button"
                            onClick={() => void onToggleRematchReady?.()}
                            className={[
                              'w-full min-h-[44px] px-4 rounded-xl text-sm font-semibold border transition',
                              iAmReady
                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100'
                                : 'btn-secondary',
                            ].join(' ')}
                          >
                            {iAmReady
                              ? `Prêt pour la manche ${nextRoundNumber} ✓ (${readyIds.length}/${humanIds.length})`
                              : `Prêt pour la manche ${nextRoundNumber} (${readyIds.length}/${humanIds.length})`}
                          </button>
                        )}
                        {isHost ? (
                          <button
                            type="button"
                            onClick={onReplay}
                            className="btn-primary w-full min-h-[46px] text-sm"
                          >
                            Lancer la manche {nextRoundNumber}
                          </button>
                        ) : (
                          <p className="text-sm text-[#9aa4b2] py-1">
                            En attente de l’hôte pour lancer la manche {nextRoundNumber}…
                          </p>
                        )}
                      </>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => setPanel('log')}
                    className="btn-secondary w-full min-h-[44px] flex items-center justify-center gap-2 text-sm"
                  >
                    <IconLog className="w-4 h-4" />
                    Revoir les plis
                  </button>
                  <button
                    type="button"
                    onClick={onLeave}
                    className="btn-secondary w-full min-h-[44px] text-sm"
                  >
                    Quitter la série
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="mx-auto mb-3 w-12 h-12 rounded-xl bg-[#1e212c] border border-white/10 flex items-center justify-center">
                  {iWon ? (
                    <IconTrophy className="w-6 h-6 text-amber-300" />
                  ) : (
                    <IconCards className="w-6 h-6 text-[#00d4ff]" />
                  )}
                </div>
                <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#f8fafc] tracking-tight">
                  {iWon
                    ? isBo3
                      ? 'Série remportée !'
                      : 'Vous gagnez !'
                    : isBo3
                      ? 'Série terminée'
                      : 'Partie terminée'}
                </h2>
                <p className="mt-2.5 text-sm text-[#9aa4b2]">
                  {isBo3 ? 'Vainqueur de la série : ' : 'Victoire de '}
                  <strong className="text-[#f8fafc]">{winnerName}</strong>
                </p>
                {display.gameOver.reason && (
                  <span className="inline-block mt-2.5 px-2.5 py-1 rounded-md text-xs bg-amber-500/10 border border-amber-400/30 text-amber-200">
                    {WIN_REASON_LABELS[display.gameOver.reason] ?? display.gameOver.reason}
                  </span>
                )}

                {specialMove && (
                  <SpecialMoveRecap
                    move={specialMove}
                    authorName={specialAuthorName}
                    isSelf={Boolean(specialIsSelf)}
                  />
                )}

                {trophyAward ? (
                  <div className="mt-4 studio-subcard rounded-xl px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[0.7rem] uppercase tracking-wider text-white/50">
                        Trophées
                      </span>
                      <span
                        className={[
                          'font-display text-2xl font-bold leading-none',
                          trophyAward.delta > 0
                            ? 'text-lime-300'
                            : trophyAward.delta < 0
                              ? 'text-rose-300'
                              : 'text-white/60',
                        ].join(' ')}
                      >
                        {formatTrophyDelta(trophyAward.delta)}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-3 text-xs text-white/55">
                      <span className={`font-semibold ${rankStyle(trophyAward.rank).textClass}`}>
                        {trophyAward.rank.label}
                      </span>
                      <span className="tabular-nums">
                        {trophyAward.previousTrophies} → {trophyAward.trophies}
                      </span>
                    </div>

                    {trophyAward.specialDelta !== 0 && (
                      <p className="mt-1.5 text-[0.7rem] text-white/45">
                        dont {formatTrophyDelta(trophyAward.baseDelta)} de barème et{' '}
                        {formatTrophyDelta(trophyAward.specialDelta)} de coup spécial
                      </p>
                    )}

                    {trophyAward.rankChanged && (
                      <p
                        className={[
                          'mt-2 text-xs font-semibold',
                          trophyAward.promoted ? 'text-lime-200' : 'text-rose-200',
                        ].join(' ')}
                      >
                        {trophyAward.promoted
                          ? `Nouveau rang : ${trophyAward.rank.label} !`
                          : `Rang perdu : vous repassez ${trophyAward.rank.label}.`}
                      </p>
                    )}
                  </div>
                ) : (
                  hasBots && (
                    <p className="mt-4 text-xs text-white/40">
                      Partie d’entraînement : aucun trophée en jeu.
                    </p>
                  )
                )}

                {xpAward && (
                  <div className="mt-4 studio-subcard rounded-xl border-[#00d4ff]/25 px-4 py-3 text-left">
                    <XpBar
                      fromXp={xpAward.previousXp}
                      toXp={xpAward.xp}
                      fromLevel={xpAward.previousLevel}
                      toLevel={xpAward.level}
                      levelBounds={levelBounds}
                    />
                    {xpAward.leveledUp && (
                      <p className="mt-2 text-xs font-semibold text-cyan-200 text-center">
                        Niveau supérieur atteint : Niv. {xpAward.level} !
                      </p>
                    )}
                    {xpAward.unlocked.length > 0 && (
                      <div className="mt-2.5 pt-2.5 border-t border-white/10">
                        <div className="text-[0.65rem] uppercase tracking-wider text-amber-200/80 font-semibold text-center mb-1.5">
                          Débloqué
                        </div>
                        <div className="flex flex-wrap justify-center gap-1.5">
                          {xpAward.unlocked.map((item) => (
                            <span
                              key={`${item.kind}-${item.id}`}
                              className="px-2.5 py-1 rounded-lg text-[0.7rem] bg-amber-400/15 border border-amber-400/40 text-amber-100"
                            >
                              {item.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {coinAward && coinAward.coinsGained > 0 && (
                  <div className="mt-3 studio-subcard rounded-xl border-amber-400/30 px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <IconCoin className="w-4 h-4 text-amber-300 shrink-0" />
                      <span className="text-xs font-semibold text-amber-100 truncate">
                        Pièces d’or gagnées
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-display text-base font-extrabold text-amber-300 tabular-nums">
                        +{coinAward.coinsGained}
                      </span>
                      <span className="ml-2 text-[0.7rem] text-[#8D98A8] tabular-nums">
                        ({coinAward.coins} au total)
                      </span>
                    </div>
                  </div>
                )}

                {mysteryPackAward && mysteryPackAward.newlyEarned.length > 0 && (
                  <div className="mt-3 studio-subcard rounded-xl border-[#00D4FF]/40 bg-[#0F1B28] px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <IconPack className="w-4 h-4 text-[#00D4FF] shrink-0" />
                      <span className="text-xs font-semibold text-[#7CEBFF] truncate">
                        +{mysteryPackAward.newlyEarned.length} Paquet{mysteryPackAward.newlyEarned.length > 1 ? 's' : ''} Mystère{mysteryPackAward.newlyEarned.length > 1 ? 's' : ''} gagné{mysteryPackAward.newlyEarned.length > 1 ? 's' : ''}
                      </span>
                    </div>
                    <span className="text-[0.7rem] text-[#B4BECB] shrink-0 tabular-nums">
                      ({mysteryPackAward.totalPending} prêt{mysteryPackAward.totalPending > 1 ? 's' : ''})
                    </span>
                  </div>
                )}

                {isBo3 && (
                  <div className="mt-4 studio-subcard rounded-xl px-4 py-3 text-left">
                    <div className="flex items-center justify-between text-[0.7rem] uppercase tracking-wider text-amber-200/80 font-semibold mb-1.5">
                      <span>Bilan Best-of-3</span>
                      <span>Série terminée</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {room.playerOrder.map((pid) => (
                        <span
                          key={pid}
                          className="px-2.5 py-1 rounded-lg text-xs bg-black/35 border border-white/10 text-slate-200 tabular-nums"
                        >
                          {room.players[pid]?.name ?? 'Joueur'} :{' '}
                          <strong className="text-amber-300">
                            {bo3Scores[pid] ?? 0}/2
                          </strong>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {(() => {
                  const myInsight =
                    postMatchInsights?.[playerId] ??
                    display.gameOver?.postMatchInsights?.[playerId] ??
                    room.postMatchInsights?.[playerId];
                  if (!myInsight) return null;
                  return (
                    <div className="mt-4 studio-subcard rounded-xl border-[#00D4FF]/30 bg-[#101826]/90 px-4 py-3 text-left">
                      <div className="flex items-center gap-1.5 text-[0.66rem] uppercase tracking-wider font-bold text-[#00D4FF]">
                        <IconBolt className="w-3.5 h-3.5 shrink-0" />
                        <span>Conseil du coach</span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-100">
                        {myInsight.headline}
                      </div>
                      <p className="mt-0.5 text-[0.72rem] text-[#B4BECB] leading-relaxed">
                        {myInsight.tip}
                      </p>
                    </div>
                  );
                })()}

                <div className="mt-6 flex flex-col gap-2.5">
                  {room.isSpectator ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setPanel('log')}
                        className="btn-secondary w-full min-h-[44px] flex items-center justify-center gap-2 text-sm"
                      >
                        <IconLog className="w-4 h-4" />
                        Revoir les plis
                      </button>
                      <button
                        type="button"
                        onClick={onLeave}
                        className="btn-primary w-full min-h-[46px] text-sm"
                      >
                        Quitter l’observation
                      </button>
                    </>
                  ) : isTournamentMatch ? (
                    <>
                      {nextMatchRoomCode && onJoinNextMatch && (
                        <button
                          type="button"
                          onClick={() => onJoinNextMatch(nextMatchRoomCode)}
                          className="btn-primary w-full min-h-[46px] flex items-center justify-center gap-2 text-sm"
                        >
                          <IconBolt className="w-4 h-4" />
                          Match suivant
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onReturnToTournament}
                        className={[
                          'w-full min-h-[46px] flex items-center justify-center gap-2 text-sm',
                          nextMatchRoomCode ? 'btn-secondary' : 'btn-primary',
                        ].join(' ')}
                      >
                        <IconTrophy className="w-4 h-4" />
                        Retour au tournoi
                      </button>
                    </>
                  ) : (
                    <>
                      {(() => {
                        const humanIds = room.playerOrder.filter(
                          (id) => !room.players[id]?.isBot && room.players[id]?.connected,
                        );
                        const readyIds = room.rematchReadyIds ?? [];
                        const iAmReady = readyIds.includes(playerId);
                        const showRematchVote =
                          humanIds.length >= 2 && Boolean(onToggleRematchReady);
                        return (
                          <>
                            {showRematchVote && (
                              <button
                                type="button"
                                onClick={() => void onToggleRematchReady?.()}
                                className={[
                                  'w-full min-h-[44px] px-4 rounded-xl text-sm font-semibold border transition',
                                  iAmReady
                                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100'
                                    : 'btn-secondary',
                                ].join(' ')}
                              >
                                {iAmReady
                                  ? `Prêt pour la revanche ✓ (${readyIds.length}/${humanIds.length})`
                                  : `Prêt pour la revanche (${readyIds.length}/${humanIds.length})`}
                              </button>
                            )}
                            {isHost ? (
                              <button
                                type="button"
                                onClick={onReplay}
                                className="btn-primary w-full min-h-[46px] text-sm"
                              >
                                Rejouer
                              </button>
                            ) : (
                              <p className="text-sm text-[#9aa4b2] py-1">
                                En attente de l’hôte (ou vote unanime)…
                              </p>
                            )}
                          </>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => setPanel('log')}
                        className="btn-secondary w-full min-h-[44px] flex items-center justify-center gap-2 text-sm"
                      >
                        <IconLog className="w-4 h-4" />
                        Revoir les plis
                      </button>
                      <button
                        type="button"
                        onClick={onLeave}
                        className="btn-secondary w-full min-h-[44px] text-sm"
                      >
                        Quitter le salon
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
    </SkinContext.Provider>
  );
}
