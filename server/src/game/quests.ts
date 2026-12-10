/**
 * Quêtes quotidiennes, séries de victoires et saisons classées pour La Mappe.
 *
 * Module PUR (aucun accès base / socket) : toutes les valeurs sont dérivées
 * déterministement d'une date UTC `YYYY-MM-DD`, ce qui garantit l'identique
 * des quêtes du jour côté SQLite, PostgreSQL et UI sans stockage supplémentaire
 * de catalogue.
 */

import type {
  DailyQuestItem,
  DailyQuestKind,
  DailyQuestState,
  SeasonSummary,
  WinReason,
} from '../types/game.js';

export const DAILY_QUEST_CATALOGUE: ReadonlyArray<{
  kind: DailyQuestKind;
  title: string;
  description: string;
  target: number;
  rewardXp: number;
  rewardTrophies: number;
}> = [
  {
    kind: 'play_games',
    title: 'Habitué du tapis',
    description: 'Terminer 3 parties multijoueur',
    target: 3,
    rewardXp: 40,
    rewardTrophies: 4,
  },
  {
    kind: 'win_games',
    title: 'Main gagnante',
    description: 'Remporter 2 parties multijoueur',
    target: 2,
    rewardXp: 55,
    rewardTrophies: 6,
  },
  {
    kind: 'win_with_3',
    title: 'Coup du 3',
    description: 'Réussir un Kora, Rafale ou Carnage',
    target: 1,
    rewardXp: 70,
    rewardTrophies: 8,
  },
  {
    kind: 'dump_all_win',
    title: 'Pari ≤ 21',
    description: 'Gagner en déposant toute sa main',
    target: 1,
    rewardXp: 65,
    rewardTrophies: 7,
  },
  {
    kind: 'win_streak_2',
    title: 'Double enchaîné',
    description: 'Enchaîner 2 victoires d’affilée',
    target: 1,
    rewardXp: 60,
    rewardTrophies: 6,
  },
];

export const FIRST_WIN_OF_DAY_XP = 30;
export const FIRST_WIN_OF_DAY_TROPHIES = 3;

export function utcDateKey(epochMs: number = Date.now()): string {
  return new Date(epochMs).toISOString().slice(0, 10);
}

/** Génère 3 quêtes quotidiennes déterministes pour un jour UTC donné. */
export function buildDefaultDailyQuests(dateKey: string = utcDateKey()): DailyQuestState {
  // Toujours inclure "play_games" + "win_games" et faire tourner le 3e objectif selon le jour.
  let dayHash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    dayHash = (dayHash * 33 + dateKey.charCodeAt(i)) >>> 0;
  }
  const rotatingPool = DAILY_QUEST_CATALOGUE.slice(2);
  const third = rotatingPool[dayHash % rotatingPool.length];
  const selected = [DAILY_QUEST_CATALOGUE[0], DAILY_QUEST_CATALOGUE[1], third];

  const quests: DailyQuestItem[] = selected.map((def) => ({
    kind: def.kind,
    title: def.title,
    description: def.description,
    target: def.target,
    progress: 0,
    completed: false,
    rewardXp: def.rewardXp,
    rewardTrophies: def.rewardTrophies,
  }));

  return {
    dateKey,
    firstWinClaimed: false,
    quests,
  };
}

/** Normalise / réinitialise l'état des quêtes si la date UTC a changé. */
export function normalizeDailyQuests(
  raw: unknown,
  nowMs: number = Date.now(),
): DailyQuestState {
  const today = utcDateKey(nowMs);
  const fresh = buildDefaultDailyQuests(today);
  if (!raw || typeof raw !== 'object') return fresh;

  const parsed = raw as Partial<DailyQuestState>;
  if (parsed.dateKey !== today || !Array.isArray(parsed.quests)) {
    return fresh;
  }

  const byKind = new Map<string, Partial<DailyQuestItem>>();
  for (const item of parsed.quests) {
    if (item && typeof item === 'object' && typeof item.kind === 'string') {
      byKind.set(item.kind, item);
    }
  }

  return {
    dateKey: today,
    firstWinClaimed: Boolean(parsed.firstWinClaimed),
    quests: fresh.quests.map((template) => {
      const saved = byKind.get(template.kind);
      const rawProgress =
        typeof saved?.progress === 'number' && Number.isFinite(saved.progress)
          ? Math.max(0, Math.floor(saved.progress))
          : 0;
      const progress = Math.min(template.target, rawProgress);
      const completed = Boolean(saved?.completed) || progress >= template.target;
      return {
        ...template,
        progress: completed ? template.target : progress,
        completed,
      };
    }),
  };
}

export interface QuestEvaluationInput {
  currentState: DailyQuestState;
  isWinner: boolean;
  winReason: WinReason | null;
  didSpecialMove: boolean;
  newWinStreak: number;
  nowMs?: number;
}

export interface QuestEvaluationResult {
  nextState: DailyQuestState;
  bonusXp: number;
  bonusTrophies: number;
  firstWinTriggered: boolean;
  completedQuests: DailyQuestItem[];
}

export function evaluateDailyQuestsForGame(
  input: QuestEvaluationInput,
): QuestEvaluationResult {
  const normalized = normalizeDailyQuests(input.currentState, input.nowMs);
  let bonusXp = 0;
  let bonusTrophies = 0;
  let firstWinTriggered = false;
  let firstWinClaimed = normalized.firstWinClaimed;

  if (input.isWinner && !firstWinClaimed) {
    firstWinClaimed = true;
    firstWinTriggered = true;
    bonusXp += FIRST_WIN_OF_DAY_XP;
    bonusTrophies += FIRST_WIN_OF_DAY_TROPHIES;
  }

  const completedQuests: DailyQuestItem[] = [];
  const nextQuests = normalized.quests.map((q) => {
    if (q.completed) return q;

    let increment = 0;
    if (q.kind === 'play_games') {
      increment = 1;
    } else if (q.kind === 'win_games' && input.isWinner) {
      increment = 1;
    } else if (q.kind === 'win_with_3' && input.didSpecialMove) {
      increment = 1;
    } else if (q.kind === 'dump_all_win' && input.isWinner && input.winReason === 'dump_all') {
      increment = 1;
    } else if (q.kind === 'win_streak_2' && input.isWinner && input.newWinStreak >= 2) {
      increment = 1;
    }

    if (increment === 0) return q;
    const nextProgress = Math.min(q.target, q.progress + increment);
    const justCompleted = nextProgress >= q.target;
    const updated: DailyQuestItem = {
      ...q,
      progress: nextProgress,
      completed: justCompleted,
    };
    if (justCompleted) {
      bonusXp += q.rewardXp;
      bonusTrophies += q.rewardTrophies;
      completedQuests.push(updated);
    }
    return updated;
  });

  return {
    nextState: {
      dateKey: normalized.dateKey,
      firstWinClaimed,
      quests: nextQuests,
    },
    bonusXp,
    bonusTrophies,
    firstWinTriggered,
    completedQuests,
  };
}

const FRENCH_MONTHS = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
] as const;

export function currentSeasonSummary(nowMs: number = Date.now()): SeasonSummary {
  const now = new Date(nowMs);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const nextReset = Date.UTC(month === 11 ? year + 1 : year, (month + 1) % 12, 1, 0, 0, 0);
  const daysLeft = Math.max(1, Math.ceil((nextReset - nowMs) / (24 * 60 * 60 * 1000)));
  return {
    seasonId: `${year}-${String(month + 1).padStart(2, '0')}`,
    label: `Saison ${FRENCH_MONTHS[month]} ${year}`,
    endsAt: nextReset,
    daysLeft,
  };
}
