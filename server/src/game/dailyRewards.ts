import { randomInt, randomUUID } from 'node:crypto';
import {
  MAX_PENDING_PACKS,
  normalizeEconomyState,
  utcDayKey,
  type PackKind,
  type PendingPack,
  type PlayerEconomyState,
} from './economy.js';

export type DailyGiftRewardKind =
  | 'coins'
  | 'shards'
  | 'pack_standard'
  | 'pack_epic';

export const MAX_DAILY_GIFT_COINS = 100;
export const MAX_DAILY_GIFT_SHARDS = 50;
export const DAILY_GIFT_HISTORY_WINDOW = 4;

export interface DailyGiftHistoryEntry {
  dayKey: string;
  kind: DailyGiftRewardKind;
  amount: number;
  packKind?: PackKind;
  megaMilestone?: number | null;
  label: string;
}

export interface DailyRewardsState {
  lastGiftClaimUtcKey: string | null;
  giftStreakDays: number;
  recentGiftHistory: DailyGiftHistoryEntry[];
  activePlayDays: number;
  playStreakDays: number;
  lastPlayUtcKey: string | null;
}

export interface DailyGiftStatusSummary {
  todayUtcKey: string;
  canClaimToday: boolean;
  nextGiftStreakDay: number;
  nextIsMegaMilestone: boolean;
  nextMegaMilestoneDay: number;
  giftStreakDays: number;
  activePlayDays: number;
  playStreakDays: number;
  lastPlayUtcKey: string | null;
  playedToday: boolean;
  recentGiftHistory: DailyGiftHistoryEntry[];
}

export interface ClaimDailyGiftResult {
  ok: boolean;
  error?: string;
  reward?: {
    kind: DailyGiftRewardKind;
    coinsGained: number;
    shardsGained: number;
    xpGained: number;
    awardedPack: PendingPack | null;
    megaMilestone: number | null;
    giftStreakDays: number;
    label: string;
  };
  dailyRewards: DailyRewardsState;
  economy?: PlayerEconomyState;
}

export function yesterdayUtcKey(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export function createEmptyDailyRewardsState(): DailyRewardsState {
  return {
    lastGiftClaimUtcKey: null,
    giftStreakDays: 0,
    recentGiftHistory: [],
    activePlayDays: 0,
    playStreakDays: 0,
    lastPlayUtcKey: null,
  };
}

function isValidDayKey(raw: unknown): raw is string {
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw);
}

function isValidRewardKind(raw: unknown): raw is DailyGiftRewardKind {
  return (
    raw === 'coins' ||
    raw === 'shards' ||
    raw === 'pack_standard' ||
    raw === 'pack_epic'
  );
}

export function normalizeDailyRewardsState(raw: unknown): DailyRewardsState {
  const base = createEmptyDailyRewardsState();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const clampInt = (v: unknown, min: number, max: number): number => {
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : min;
    return Math.max(min, Math.min(max, n));
  };

  const recentGiftHistory: DailyGiftHistoryEntry[] = [];
  if (Array.isArray(obj.recentGiftHistory)) {
    for (const entry of obj.recentGiftHistory.slice(-DAILY_GIFT_HISTORY_WINDOW)) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      if (!isValidDayKey(e.dayKey) || !isValidRewardKind(e.kind)) continue;
      const maxAmt =
        e.kind === 'coins'
          ? MAX_DAILY_GIFT_COINS
          : e.kind === 'shards'
            ? MAX_DAILY_GIFT_SHARDS
            : 1;
      recentGiftHistory.push({
        dayKey: e.dayKey,
        kind: e.kind,
        amount: clampInt(e.amount, 1, maxAmt),
        ...(e.packKind === 'standard' || e.packKind === 'epic_plus'
          ? { packKind: e.packKind }
          : {}),
        megaMilestone:
          typeof e.megaMilestone === 'number' && Number.isFinite(e.megaMilestone)
            ? Math.max(7, Math.floor(e.megaMilestone))
            : null,
        label: typeof e.label === 'string' ? e.label.slice(0, 80) : '',
      });
    }
  }

  return {
    lastGiftClaimUtcKey: isValidDayKey(obj.lastGiftClaimUtcKey) ? obj.lastGiftClaimUtcKey : null,
    giftStreakDays: clampInt(obj.giftStreakDays, 0, 10_000),
    recentGiftHistory,
    activePlayDays: clampInt(obj.activePlayDays, 0, 10_000),
    playStreakDays: clampInt(obj.playStreakDays, 0, 10_000),
    lastPlayUtcKey: isValidDayKey(obj.lastPlayUtcKey) ? obj.lastPlayUtcKey : null,
  };
}

interface RewardCandidate {
  kind: DailyGiftRewardKind;
  coinsGained: number;
  shardsGained: number;
  packKind: PackKind | null;
  weight: number;
  label: string;
}

const STANDARD_DAILY_POOL: readonly RewardCandidate[] = [
  {
    kind: 'coins',
    coinsGained: 50,
    shardsGained: 0,
    packKind: null,
    weight: 22,
    label: '50 pièces d’or',
  },
  {
    kind: 'coins',
    coinsGained: 75,
    shardsGained: 0,
    packKind: null,
    weight: 18,
    label: '75 pièces d’or',
  },
  {
    kind: 'coins',
    coinsGained: 100,
    shardsGained: 0,
    packKind: null,
    weight: 12,
    label: '100 pièces d’or',
  },
  {
    kind: 'shards',
    coinsGained: 0,
    shardsGained: 15,
    packKind: null,
    weight: 20,
    label: '15 Éclats',
  },
  {
    kind: 'shards',
    coinsGained: 0,
    shardsGained: 25,
    packKind: null,
    weight: 18,
    label: '25 Éclats',
  },
  {
    kind: 'shards',
    coinsGained: 0,
    shardsGained: 35,
    packKind: null,
    weight: 14,
    label: '35 Éclats',
  },
  {
    kind: 'shards',
    coinsGained: 0,
    shardsGained: 50,
    packKind: null,
    weight: 8,
    label: '50 Éclats',
  },
  {
    kind: 'pack_standard',
    coinsGained: 0,
    shardsGained: 0,
    packKind: 'standard',
    weight: 9,
    label: '1 Paquet Mystère',
  },
];

function candidateAmount(c: RewardCandidate): number {
  if (c.kind === 'coins') return c.coinsGained;
  if (c.kind === 'shards') return c.shardsGained;
  return 1;
}

function candidateSignature(kind: DailyGiftRewardKind, amount: number): string {
  return `${kind}:${amount}`;
}

function pickWeightedCandidate(
  pool: readonly RewardCandidate[],
  rng: () => number,
): RewardCandidate {
  const totalWeight = pool.reduce((sum, item) => sum + Math.max(1, item.weight), 0);
  let r = rng() * totalWeight;
  for (const item of pool) {
    r -= Math.max(1, item.weight);
    if (r <= 0) return item;
  }
  return pool[pool.length - 1]!;
}

function cryptoRandomFloat(): number {
  return randomInt(0, 0x1_0000_0000) / 0x1_0000_0000;
}

export function selectNonRepeatingDailyCandidate(
  recentHistory: readonly DailyGiftHistoryEntry[],
  rng: () => number = cryptoRandomFloat,
): RewardCandidate {
  const window4 = recentHistory.slice(-DAILY_GIFT_HISTORY_WINDOW);
  const window3 = recentHistory.slice(-3);
  const lastEntry = recentHistory[recentHistory.length - 1] ?? null;
  const recentSignatures = new Set(
    window4.map((entry) => candidateSignature(entry.kind, entry.amount)),
  );
  const hadRecentPack = window3.some(
    (entry) => entry.kind === 'pack_standard' || entry.kind === 'pack_epic',
  );

  // Filtre strict : aucun doublon sur 4 jours, jamais deux fois le même type d'affilée,
  // et pas de drop de paquet bonus si un paquet est déjà tombé dans les 3 derniers jours.
  let eligible = STANDARD_DAILY_POOL.filter((candidate) => {
    const sig = candidateSignature(candidate.kind, candidateAmount(candidate));
    if (recentSignatures.has(sig)) return false;
    if (lastEntry && lastEntry.kind === candidate.kind) return false;
    if (candidate.packKind && hadRecentPack) return false;
    return true;
  });

  // Fallback progressif si la fenêtre est inhabituellement contrainte
  if (eligible.length === 0) {
    eligible = STANDARD_DAILY_POOL.filter((candidate) => {
      const sig = candidateSignature(candidate.kind, candidateAmount(candidate));
      if (recentSignatures.has(sig)) return false;
      if (candidate.packKind && hadRecentPack) return false;
      return true;
    });
  }
  if (eligible.length === 0) {
    eligible = STANDARD_DAILY_POOL.filter(
      (candidate) => !lastEntry || lastEntry.kind !== candidate.kind,
    );
  }
  if (eligible.length === 0) {
    eligible = [...STANDARD_DAILY_POOL];
  }

  return pickWeightedCandidate(eligible, rng);
}

export function computeDailyGiftStatus(
  rawState: unknown,
  nowMs: number = Date.now(),
): DailyGiftStatusSummary {
  const state = normalizeDailyRewardsState(rawState);
  const today = utcDayKey(nowMs);
  const yesterday = yesterdayUtcKey(today);
  const canClaimToday = state.lastGiftClaimUtcKey !== today;

  const effectiveGiftStreak =
    state.lastGiftClaimUtcKey === today || state.lastGiftClaimUtcKey === yesterday
      ? state.giftStreakDays
      : 0;

  const nextGiftStreakDay = canClaimToday
    ? state.lastGiftClaimUtcKey === yesterday
      ? state.giftStreakDays + 1
      : 1
    : state.giftStreakDays;

  const nextIsMegaMilestone =
    canClaimToday && nextGiftStreakDay >= 7 && nextGiftStreakDay % 7 === 0;
  const nextMegaMilestoneDay =
    effectiveGiftStreak > 0 && effectiveGiftStreak % 7 === 0 && !canClaimToday
      ? effectiveGiftStreak + 7
      : Math.ceil(Math.max(1, nextGiftStreakDay) / 7) * 7;

  const effectivePlayStreak =
    state.lastPlayUtcKey === today || state.lastPlayUtcKey === yesterday
      ? state.playStreakDays
      : 0;

  return {
    todayUtcKey: today,
    canClaimToday,
    nextGiftStreakDay,
    nextIsMegaMilestone,
    nextMegaMilestoneDay,
    giftStreakDays: effectiveGiftStreak,
    activePlayDays: state.activePlayDays,
    playStreakDays: effectivePlayStreak,
    lastPlayUtcKey: state.lastPlayUtcKey,
    playedToday: state.lastPlayUtcKey === today,
    recentGiftHistory: state.recentGiftHistory,
  };
}

export function claimDailyGift(params: {
  dailyRewards: unknown;
  economy: unknown;
  nowMs?: number;
  rng?: () => number;
  idFactory?: () => string;
}): ClaimDailyGiftResult {
  const nowMs = params.nowMs ?? Date.now();
  const rng = params.rng ?? cryptoRandomFloat;
  const idFactory = params.idFactory ?? randomUUID;

  const state = normalizeDailyRewardsState(params.dailyRewards);
  const econ = normalizeEconomyState(params.economy, nowMs);
  const today = utcDayKey(nowMs);

  if (state.lastGiftClaimUtcKey === today) {
    return {
      ok: false,
      error: 'Cadeau quotidien déjà réclamé aujourd’hui. Revenez demain !',
      dailyRewards: state,
      economy: econ,
    };
  }

  const yesterday = yesterdayUtcKey(today);
  const nextGiftStreakDays =
    state.lastGiftClaimUtcKey === yesterday ? state.giftStreakDays + 1 : 1;

  const isMega = nextGiftStreakDays >= 7 && nextGiftStreakDays % 7 === 0;
  let kind: DailyGiftRewardKind;
  let coinsGained = 0;
  let shardsGained = 0;
  const xpGained = 0;
  let packKind: PackKind | null = null;
  let megaMilestone: number | null = null;
  let label = '';

  if (isMega) {
    megaMilestone = nextGiftStreakDays;
    const isEpicMilestone = nextGiftStreakDays % 14 === 0;
    packKind = isEpicMilestone ? 'epic_plus' : 'standard';
    kind = isEpicMilestone ? 'pack_epic' : 'pack_standard';
    if (isEpicMilestone) {
      shardsGained = 50;
      label = `Méga Palier J${nextGiftStreakDays} · Paquet Épique+ & 50 Éclats`;
    } else {
      coinsGained = 100;
      label = `Palier J${nextGiftStreakDays} · Paquet Mystère & 100 pièces`;
    }
  } else {
    const picked = selectNonRepeatingDailyCandidate(state.recentGiftHistory, rng);
    kind = picked.kind;
    coinsGained = Math.min(MAX_DAILY_GIFT_COINS, Math.max(0, picked.coinsGained));
    shardsGained = Math.min(MAX_DAILY_GIFT_SHARDS, Math.max(0, picked.shardsGained));
    packKind = picked.packKind;
    label = picked.label;
  }

  // Plafonds stricts garantis
  coinsGained = Math.min(MAX_DAILY_GIFT_COINS, Math.max(0, Math.floor(coinsGained)));
  shardsGained = Math.min(MAX_DAILY_GIFT_SHARDS, Math.max(0, Math.floor(shardsGained)));

  let awardedPack: PendingPack | null = null;
  const pendingPacks = [...econ.pendingPacks];
  if (packKind) {
    if (pendingPacks.length < MAX_PENDING_PACKS) {
      awardedPack = {
        id: idFactory(),
        kind: packKind,
        source: 'daily_gift',
        createdAt: nowMs,
      };
      pendingPacks.push(awardedPack);
    } else {
      // Compensation bornée si la file de paquets est pleine
      coinsGained = Math.min(MAX_DAILY_GIFT_COINS, coinsGained + 75);
      shardsGained = Math.min(MAX_DAILY_GIFT_SHARDS, shardsGained + 25);
    }
  }

  const historyEntry: DailyGiftHistoryEntry = {
    dayKey: today,
    kind,
    amount: kind === 'coins' ? coinsGained : kind === 'shards' ? shardsGained : 1,
    ...(packKind ? { packKind } : {}),
    megaMilestone,
    label,
  };

  const nextDailyRewards: DailyRewardsState = {
    ...state,
    lastGiftClaimUtcKey: today,
    giftStreakDays: nextGiftStreakDays,
    recentGiftHistory: [...state.recentGiftHistory, historyEntry].slice(
      -DAILY_GIFT_HISTORY_WINDOW,
    ),
  };

  const nextEconomy: PlayerEconomyState = {
    ...econ,
    pendingPacks,
  };

  return {
    ok: true,
    reward: {
      kind,
      coinsGained,
      shardsGained,
      xpGained,
      awardedPack,
      megaMilestone,
      giftStreakDays: nextGiftStreakDays,
      label,
    },
    dailyRewards: nextDailyRewards,
    economy: nextEconomy,
  };
}

export function recordDailyActivePlay(
  rawState: unknown,
  nowMs: number = Date.now(),
): { nextState: DailyRewardsState; incremented: boolean } {
  const state = normalizeDailyRewardsState(rawState);
  const today = utcDayKey(nowMs);
  if (state.lastPlayUtcKey === today) {
    return { nextState: state, incremented: false };
  }

  const yesterday = yesterdayUtcKey(today);
  const nextPlayStreak = state.lastPlayUtcKey === yesterday ? state.playStreakDays + 1 : 1;

  return {
    incremented: true,
    nextState: {
      ...state,
      activePlayDays: state.activePlayDays + 1,
      playStreakDays: nextPlayStreak,
      lastPlayUtcKey: today,
    },
  };
}
