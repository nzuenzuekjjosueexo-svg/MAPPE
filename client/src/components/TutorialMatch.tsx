import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Card, RoomView, SpecialMoveView } from '../types';
import type { TableDisplayView, TrickRecord, TrickSlot } from '../hooks/useGame';
import { sfx } from '../audio/sfx';
import { haptics } from '../utils/haptics';
import { writeTutorialStatus } from '../utils/tutorialPrefs';
import {
  TUTORIAL_INITIAL_HANDS,
  TUTORIAL_PLAYER_IDS,
  TUTORIAL_TRICKS,
  getLocalizedTutorialCopy,
  getTutorialGuidedCards,
  type TutorialPlayerId,
  type TutorialTrickScript,
} from '../utils/tutorialScenario';
import { useI18n } from '../i18n';
import { GameTable, type TutorialTableConfig } from './GameTable';

export interface TutorialMatchProps {
  playerName: string;
  cardBack?: string;
  skin?: string;
  canStartVsBots: boolean;
  onExit: () => void;
  onStartVsBots: () => void;
}

type TutorialStage =
  | 'intro'
  | 'playing'
  | 'resolving'
  | 'trick_recap'
  | 'special_move'
  | 'over';

const TUTORIAL_KORA_MOVE: SpecialMoveView = {
  kind: 'kora',
  label: 'KORA',
  penalties: 1,
  authorBonus: 5,
  targetPenalty: -5,
  hint: 'Un 3 imbattu au 5e et dernier pli',
  authorUserId: 'self',
  targetUserIds: ['lea', 'nino'],
  turns: [5],
};

function makeInitialHands(): Record<TutorialPlayerId, Card[]> {
  return {
    self: [...TUTORIAL_INITIAL_HANDS.self],
    lea: [...TUTORIAL_INITIAL_HANDS.lea],
    nino: [...TUTORIAL_INITIAL_HANDS.nino],
  };
}

function playOrderForTrick(leaderId: TutorialPlayerId): TutorialPlayerId[] {
  const idx = TUTORIAL_PLAYER_IDS.indexOf(leaderId);
  return [
    ...TUTORIAL_PLAYER_IDS.slice(idx),
    ...TUTORIAL_PLAYER_IDS.slice(0, idx),
  ];
}

export function TutorialMatch({
  playerName,
  cardBack,
  skin,
  canStartVsBots,
  onExit,
  onStartVsBots,
}: TutorialMatchProps) {
  const { t, locale } = useI18n();
  const [trickIndex, setTrickIndex] = useState(0);
  const [stage, setStage] = useState<TutorialStage>('intro');
  const [hands, setHands] = useState<Record<TutorialPlayerId, Card[]>>(makeInitialHands);
  const [slots, setSlots] = useState<TrickSlot[]>([]);
  const [playedIds, setPlayedIds] = useState<TutorialPlayerId[]>([]);
  const [banqueSize, setBanqueSize] = useState(0);
  const [tricks, setTricks] = useState<TrickRecord[]>([]);
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [collecting, setCollecting] = useState(false);

  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }, []);

  const trick: TutorialTrickScript = TUTORIAL_TRICKS[Math.min(trickIndex, TUTORIAL_TRICKS.length - 1)];
  const trickCopy = getLocalizedTutorialCopy(trick, locale);

  const removeCardFromHand = useCallback((pid: TutorialPlayerId, cardId: string) => {
    setHands((prev) => ({
      ...prev,
      [pid]: prev[pid].filter((c) => c.id !== cardId),
    }));
  }, []);

  const revealAndResolveTrick = useCallback(
    (activeTrick: TutorialTrickScript) => {
      setStage('resolving');
      setErrorHint(null);
      schedule(() => {
        sfx.play('card-flip');
        setSlots((prev) =>
          prev.map((slot) => ({
            ...slot,
            faceUp: true,
            motion: slot.faceUp ? 'idle' : 'flipping',
            isWinner: slot.playerId === activeTrick.winnerId,
          })),
        );

        const nextRecord: TrickRecord = {
          turnNumber: activeTrick.turnNumber,
          demandedSuit: activeTrick.demandedSuit,
          leaderId: activeTrick.leaderId,
          winnerId: activeTrick.winnerId,
          winningCard: activeTrick.plays[activeTrick.winnerId],
          plays: playOrderForTrick(activeTrick.leaderId).map((pid) => {
            const card = activeTrick.plays[pid];
            return {
              playerId: pid,
              card,
              isLeader: pid === activeTrick.leaderId,
              isWinner: pid === activeTrick.winnerId,
              followed: card.suit === activeTrick.demandedSuit,
            };
          }),
          banqueSize: activeTrick.turnNumber * 3,
          at: Date.now(),
        };

        schedule(() => {
          sfx.play(activeTrick.winnerId === 'self' ? 'trick-win' : 'defeat');
          if (activeTrick.winnerId === 'self') haptics.buzz('trick-win');
          setTricks((prev) => [nextRecord, ...prev]);

          if (activeTrick.turnNumber === 5) {
            writeTutorialStatus('completed');
            setStage('special_move');
            sfx.play('level-up');
            schedule(() => {
              sfx.play('victory');
              haptics.buzz('game-over-win');
              setStage('over');
            }, 2100);
          } else {
            setStage('trick_recap');
          }
        }, 550);
      }, 420);
    },
    [schedule],
  );

  const runBotTurnsForTrick = useCallback(
    (activeTrick: TutorialTrickScript, afterSelf: boolean) => {
      const order = playOrderForTrick(activeTrick.leaderId);
      const selfPos = order.indexOf('self');
      const botsToRun = afterSelf ? order.slice(selfPos + 1) : order.slice(0, selfPos);

      if (botsToRun.length === 0) {
        if (afterSelf) revealAndResolveTrick(activeTrick);
        return;
      }

      botsToRun.forEach((botId, i) => {
        schedule(() => {
          const card = activeTrick.plays[botId];
          const isLeader = botId === activeTrick.leaderId;
          sfx.play('card-place');
          removeCardFromHand(botId, card.id);
          setPlayedIds((prev) => (prev.includes(botId) ? prev : [...prev, botId]));
          setSlots((prev) => [
            ...prev,
            {
              key: `${activeTrick.turnNumber}:${botId}`,
              playerId: botId,
              card,
              faceUp: isLeader,
              isWinner: false,
              isLeader,
              motion: 'landing',
              order: prev.length,
            },
          ]);

          if (afterSelf && i === botsToRun.length - 1) {
            revealAndResolveTrick(activeTrick);
          }
        }, 420 + i * 520);
      });
    },
    [removeCardFromHand, revealAndResolveTrick, schedule],
  );

  const startTrick = useCallback(
    (index: number) => {
      const nextTrick = TUTORIAL_TRICKS[index];
      if (!nextTrick) return;
      setTrickIndex(index);
      setSlots([]);
      setPlayedIds([]);
      setCollecting(false);
      setErrorHint(null);
      setStage('playing');
      runBotTurnsForTrick(nextTrick, false);
    },
    [runBotTurnsForTrick],
  );

  const handleStartFromIntro = useCallback(() => {
    sfx.unlock();
    sfx.play('deal');
    startTrick(0);
  }, [startTrick]);

  const handleNextTrick = useCallback(() => {
    if (stage !== 'trick_recap') return;
    sfx.play('collect');
    setCollecting(true);
    schedule(() => {
      setBanqueSize((b) => b + 3);
      setCollecting(false);
      startTrick(trickIndex + 1);
    }, 380);
  }, [schedule, stage, startTrick, trickIndex]);

  const handleReplayTutorial = useCallback(() => {
    clearTimers();
    setTrickIndex(0);
    setHands(makeInitialHands());
    setSlots([]);
    setPlayedIds([]);
    setBanqueSize(0);
    setTricks([]);
    setErrorHint(null);
    setCollecting(false);
    setStage('intro');
  }, [clearTimers]);

  const expectedBotCountBeforeSelf = useMemo(() => {
    const order = playOrderForTrick(trick.leaderId);
    return order.indexOf('self');
  }, [trick.leaderId]);

  const isMyTurn =
    stage === 'playing' &&
    !playedIds.includes('self') &&
    playedIds.length === expectedBotCountBeforeSelf;

  const playableCards = useMemo(() => {
    if (!isMyTurn) return [];
    return getTutorialGuidedCards(hands.self, trick);
  }, [hands.self, isMyTurn, trick]);

  const handlePlayCard = useCallback(
    (card: Card) => {
      if (!isMyTurn) return;
      const guided = getTutorialGuidedCards(hands.self, trick);
      if (!guided.some((c) => c.id === card.id)) {
        setErrorHint(trickCopy.wrongCardHint);
        return;
      }

      sfx.play('card-place');
      haptics.buzz('card-place');
      setErrorHint(null);
      removeCardFromHand('self', card.id);
      setPlayedIds((prev) => [...prev, 'self']);
      setSlots((prev) => [
        ...prev,
        {
          key: `${trick.turnNumber}:self`,
          playerId: 'self',
          card,
          faceUp: true,
          isWinner: false,
          isLeader: trick.leaderId === 'self',
          motion: 'landing',
          order: prev.length,
        },
      ]);

      runBotTurnsForTrick(trick, true);
    },
    [hands.self, isMyTurn, removeCardFromHand, runBotTurnsForTrick, trick, trickCopy.wrongCardHint],
  );

  const handleInvalidCard = useCallback(
    (card: Card) => {
      if (!isMyTurn) return;
      if (card.id === trick.plays.self.id) return;
      setErrorHint(trickCopy.wrongCardHint);
    },
    [isMyTurn, trick, trickCopy.wrongCardHint],
  );

  const cleanPlayerName = playerName.trim() || t.common.you;

  const room: RoomView = useMemo(() => {
    const hasLed = playedIds.includes(trick.leaderId);
    return {
      code: 'TUTO',
      hostId: 'self',
      visibility: 'private',
      tableTheme: 'felt-green',
      autoStart: null,
      gamePhase: stage === 'over' ? 'finished' : 'playing',
      leaderId: stage === 'trick_recap' ? trick.winnerId : trick.leaderId,
      winnerId: stage === 'over' ? 'self' : null,
      winReason: stage === 'over' ? 'last_trick' : null,
      specialMove: stage === 'special_move' || stage === 'over' ? TUTORIAL_KORA_MOVE : null,
      totalTurns: 5,
      banqueSize,
      maxPlayers: 3,
      playerOrder: [...TUTORIAL_PLAYER_IDS],
      myHand: hands.self,
      players: {
        self: {
          id: 'self',
          name: cleanPlayerName,
          handSize: hands.self.length,
          eliminated: false,
          connected: true,
          cardBack,
          skin,
        },
        lea: {
          id: 'lea',
          name: 'Léa',
          handSize: hands.lea.length,
          eliminated: false,
          connected: true,
          isBot: true,
        },
        nino: {
          id: 'nino',
          name: 'Nino',
          handSize: hands.nino.length,
          eliminated: false,
          connected: true,
          isBot: true,
        },
      },
      turn:
        stage === 'intro' || stage === 'over'
          ? null
          : {
              phase: !hasLed
                ? 'waiting_leader'
                : stage === 'resolving' || stage === 'trick_recap' || stage === 'special_move'
                  ? 'revealing'
                  : 'others_responding',
              leaderId: trick.leaderId,
              demandedSuit: hasLed ? trick.demandedSuit : null,
              turnNumber: trick.turnNumber,
              timerEndsAt: null,
              playedPlayerIds: playedIds,
              plays: {},
              revealEndsAt: null,
              trickWinnerId:
                stage === 'resolving' || stage === 'trick_recap' ? trick.winnerId : null,
            },
    };
  }, [banqueSize, cardBack, cleanPlayerName, hands, playedIds, skin, stage, trick]);

  const display: TableDisplayView = useMemo(() => {
    const hasLed = playedIds.includes(trick.leaderId);
    return {
      phase:
        stage === 'over'
          ? 'over'
          : collecting
            ? 'collecting'
            : stage === 'trick_recap'
              ? 'winner'
              : stage === 'resolving'
                ? 'revealing'
                : hasLed
                  ? 'responding'
                  : 'leading',
      turnNumber: stage === 'intro' ? 0 : trick.turnNumber,
      demandedSuit: stage === 'intro' || !hasLed ? null : trick.demandedSuit,
      leaderId: stage === 'trick_recap' ? trick.winnerId : trick.leaderId,
      slots,
      winnerId: stage === 'trick_recap' || stage === 'over' ? trick.winnerId : null,
      banqueSize,
      handSizes: {
        self: hands.self.length,
        lea: hands.lea.length,
        nino: hands.nino.length,
      },
      revealStep: -1,
      revealCount: 0,
      dealing: false,
      gameOver:
        stage === 'over'
          ? {
              winnerId: 'self',
              reason: 'last_trick',
              specialMove: TUTORIAL_KORA_MOVE,
            }
          : null,
      specialMove: stage === 'special_move' || stage === 'over' ? TUTORIAL_KORA_MOVE : null,
      specialMoment: null,
      flash: null,
      stepKind: stage === 'special_move' ? 'special_move' : null,
      stepSeq: trickIndex + 1,
      backlog: 0,
      isAnimating: stage === 'resolving' || collecting || stage === 'special_move',
      tricks,
    };
  }, [banqueSize, collecting, hands, playedIds, slots, stage, trick, trickIndex, tricks]);

  const tutorialConfig: TutorialTableConfig = useMemo(() => {
    if (stage === 'intro') {
      return {
        stepLabel: t.tutorial.introStep,
        title: t.tutorial.introTitle,
        body: t.tutorial.introBody,
        actionLabel: t.tutorial.introCta,
        onAction: handleStartFromIntro,
      };
    }

    if (stage === 'trick_recap') {
      return {
        stepLabel: `${t.tutorial.stepPrefix} ${trick.turnNumber} / 5`,
        title: trickCopy.recapTitle,
        body: trickCopy.recapText,
        actionLabel: trickCopy.nextButtonLabel,
        onAction: handleNextTrick,
      };
    }

    if (stage === 'special_move' || stage === 'over') {
      return {
        stepLabel: `${t.tutorial.stepPrefix} 5 / 5`,
        title: t.tutorial.koraTitle,
        body: t.tutorial.koraBody,
        completed: stage === 'over',
        canStartVsBots,
        onStartVsBots: () => {
          writeTutorialStatus('completed');
          onStartVsBots();
        },
      };
    }

    if (stage === 'resolving') {
      return {
        stepLabel: `${t.tutorial.stepPrefix} ${trick.turnNumber} / 5`,
        title: t.tutorial.resolvingTitle,
        body: t.tutorial.resolvingBody,
      };
    }

    if (!isMyTurn) {
      return {
        stepLabel: `${t.tutorial.stepPrefix} ${trick.turnNumber} / 5`,
        title: t.tutorial.opponentsTitle,
        body: t.tutorial.opponentsBody,
      };
    }

    return {
      stepLabel: `${t.tutorial.stepPrefix} ${trick.turnNumber} / 5`,
      title: trickCopy.playRuleTitle,
      body: trickCopy.playHint,
      onInvalidCard: handleInvalidCard,
    };
  }, [
    canStartVsBots,
    handleInvalidCard,
    handleNextTrick,
    handleStartFromIntro,
    isMyTurn,
    onStartVsBots,
    stage,
    t,
    trick,
    trickCopy,
  ]);

  return (
    <GameTable
      room={room}
      playerId="self"
      display={display}
      timerEndsAt={null}
      timerDurationMs={40_000}
      error={errorHint}
      handCards={hands.self}
      playableCards={playableCards}
      isMyTurn={isMyTurn}
      onPlayCard={handlePlayCard}
      onDumpAll={() => {}}
      onClearError={() => setErrorHint(null)}
      onLeave={onExit}
      onReplay={handleReplayTutorial}
      connected
      tutorial={tutorialConfig}
    />
  );
}
