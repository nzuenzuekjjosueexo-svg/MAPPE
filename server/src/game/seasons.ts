import { randomUUID } from 'node:crypto';
import {
  MAX_PENDING_PACKS,
  normalizeEconomyState,
  type PackKind,
  type PendingPack,
  type PlayerEconomyState,
} from './economy.js';
import { currentSeasonSummary } from './quests.js';
import { rankForTrophies, TROPHY_FLOOR } from './trophies.js';

export type SeasonTierKey =
  | 'bois'
  | 'bronze'
  | 'argent'
  | 'or'
  | 'prestige_1'
  | 'prestige_2';

export interface SeasonRewardTierPreview {
  tierKey: SeasonTierKey;
  label: string;
  minTrophies: number;
  coins: number;
  shards: number;
  packKinds: PackKind[];
  badgeLabel: string;
}

export interface PendingSeasonReward {
  seasonId: string;
  seasonLabel: string;
  tierKey: SeasonTierKey;
  tierLabel: string;
  peakTrophies: number;
  coins: number;
  shards: number;
  packKinds: PackKind[];
  badgeLabel: string;
}

export interface SeasonClaimedBadge {
  seasonId: string;
  seasonLabel: string;
  tierKey: SeasonTierKey;
  tierLabel: string;
  peakTrophies: number;
  claimedAt: number;
}

export interface UserSeasonState {
  seasonId: string;
  seasonPeakTrophies: number;
  seasonGamesPlayed: number;
  pendingReward: PendingSeasonReward | null;
  badges: SeasonClaimedBadge[];
}

export const SEASON_REWARD_TIERS: readonly SeasonRewardTierPreview[] = [
  {
    tierKey: 'bois',
    label: 'Bois',
    minTrophies: 0,
    coins: 75,
    shards: 10,
    packKinds: [],
    badgeLabel: 'Saison · Bois',
  },
  {
    tierKey: 'bronze',
    label: 'Bronze',
    minTrophies: 250,
    coins: 150,
    shards: 25,
    packKinds: ['standard'],
    badgeLabel: 'Saison · Bronze',
  },
  {
    tierKey: 'argent',
    label: 'Argent',
    minTrophies: 500,
    coins: 275,
    shards: 50,
    packKinds: ['standard'],
    badgeLabel: 'Saison · Argent',
  },
  {
    tierKey: 'or',
    label: 'Or',
    minTrophies: 750,
    coins: 450,
    shards: 90,
    packKinds: ['epic_plus'],
    badgeLabel: 'Saison · Or',
  },
  {
    tierKey: 'prestige_1',
    label: 'Prestige 1',
    minTrophies: 1000,
    coins: 700,
    shards: 140,
    packKinds: ['epic_plus', 'standard'],
    badgeLabel: 'Saison · Prestige 1',
  },
  {
    tierKey: 'prestige_2',
    label: 'Prestige 2+',
    minTrophies: 2000,
    coins: 1000,
    shards: 220,
    packKinds: ['epic_plus', 'epic_plus'],
    badgeLabel: 'Saison · Prestige 2+',
  },
];

const TIER_MAP = new Map<SeasonTierKey, SeasonRewardTierPreview>(
  SEASON_REWARD_TIERS.map((t) => [t.tierKey, t]),
);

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

export const MAX_SEASON_BADGES = 24;
export const SEASON_SOFT_RESET_FLOOR = 200;

export function formatSeasonLabelFromId(seasonId: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(seasonId);
  if (!m) return `Saison ${seasonId}`;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const monthName = FRENCH_MONTHS[monthIdx];
  if (!monthName) return `Saison ${seasonId}`;
  return `Saison ${monthName} ${year}`;
}

export function seasonTierForTrophies(trophies: number): SeasonTierKey {
  const rank = rankForTrophies(trophies);
  if (rank.tier === 'prestige') {
    return rank.prestige >= 2 ? 'prestige_2' : 'prestige_1';
  }
  return rank.tier;
}

export function rewardSpecForTrophies(peakTrophies: number): SeasonRewardTierPreview {
  const key = seasonTierForTrophies(peakTrophies);
  return TIER_MAP.get(key) ?? SEASON_REWARD_TIERS[0]!;
}

/**
 * Soft monthly trophy reset:
 * - Below 200 trophies: players keep 100% of their hard-earned trophies.
 * - >= 200 trophies: softened above 200 at 55% retention so every season starts fresh
 *   without wiping veteran progress.
 */
export function computeSoftSeasonReset(trophies: number): number {
  const safe = Number.isFinite(trophies) ? Math.max(TROPHY_FLOOR, Math.floor(trophies)) : 0;
  if (safe <= SEASON_SOFT_RESET_FLOOR) return safe;
  return Math.max(
    SEASON_SOFT_RESET_FLOOR,
    Math.round(SEASON_SOFT_RESET_FLOOR + (safe - SEASON_SOFT_RESET_FLOOR) * 0.55),
  );
}

export function createEmptyUserSeasonState(
  currentTrophies: number = 0,
  nowMs: number = Date.now(),
): UserSeasonState {
  const current = currentSeasonSummary(nowMs);
  const safeTrophies = Math.max(0, Math.floor(Number.isFinite(currentTrophies) ? currentTrophies : 0));
  return {
    seasonId: current.seasonId,
    seasonPeakTrophies: safeTrophies,
    seasonGamesPlayed: 0,
    pendingReward: null,
    badges: [],
  };
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function isSeasonId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^\d{4}-\d{2}$/.test(raw);
}

function isSeasonTierKey(raw: unknown): raw is SeasonTierKey {
  return (
    raw === 'bois' ||
    raw === 'bronze' ||
    raw === 'argent' ||
    raw === 'or' ||
    raw === 'prestige_1' ||
    raw === 'prestige_2'
  );
}

function sanitizePackKinds(raw: unknown): PackKind[] {
  if (!Array.isArray(raw)) return [];
  const out: PackKind[] = [];
  for (const item of raw) {
    if (out.length >= 3) break;
    if (item === 'standard' || item === 'epic_plus') out.push(item);
  }
  return out;
}

function sanitizePendingReward(raw: unknown): PendingSeasonReward | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!isSeasonId(obj.seasonId) || !isSeasonTierKey(obj.tierKey)) return null;
  const spec = TIER_MAP.get(obj.tierKey)!;
  return {
    seasonId: obj.seasonId,
    seasonLabel:
      typeof obj.seasonLabel === 'string' && obj.seasonLabel.trim()
        ? obj.seasonLabel.trim().slice(0, 48)
        : formatSeasonLabelFromId(obj.seasonId),
    tierKey: obj.tierKey,
    tierLabel:
      typeof obj.tierLabel === 'string' && obj.tierLabel.trim()
        ? obj.tierLabel.trim().slice(0, 32)
        : spec.label,
    peakTrophies: clampInt(obj.peakTrophies, 0, 1_000_000, 0),
    coins: clampInt(obj.coins, 0, 10_000, spec.coins),
    shards: clampInt(obj.shards, 0, 10_000, spec.shards),
    packKinds: sanitizePackKinds(obj.packKinds),
    badgeLabel:
      typeof obj.badgeLabel === 'string' && obj.badgeLabel.trim()
        ? obj.badgeLabel.trim().slice(0, 40)
        : spec.badgeLabel,
  };
}

function sanitizeBadges(raw: unknown): SeasonClaimedBadge[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SeasonClaimedBadge[] = [];
  for (const item of raw) {
    if (out.length >= MAX_SEASON_BADGES) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!isSeasonId(obj.seasonId) || !isSeasonTierKey(obj.tierKey)) continue;
    if (seen.has(obj.seasonId)) continue;
    seen.add(obj.seasonId);
    const spec = TIER_MAP.get(obj.tierKey)!;
    out.push({
      seasonId: obj.seasonId,
      seasonLabel:
        typeof obj.seasonLabel === 'string' && obj.seasonLabel.trim()
          ? obj.seasonLabel.trim().slice(0, 48)
          : formatSeasonLabelFromId(obj.seasonId),
      tierKey: obj.tierKey,
      tierLabel:
        typeof obj.tierLabel === 'string' && obj.tierLabel.trim()
          ? obj.tierLabel.trim().slice(0, 32)
          : spec.label,
      peakTrophies: clampInt(obj.peakTrophies, 0, 1_000_000, 0),
      claimedAt: clampInt(obj.claimedAt, 0, 9_999_999_999_999, 0),
    });
  }
  return out;
}

export function normalizeUserSeasonState(
  raw: unknown,
  currentTrophies: number = 0,
  nowMs: number = Date.now(),
): UserSeasonState {
  const fallback = createEmptyUserSeasonState(currentTrophies, nowMs);
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const safeTrophies = Math.max(0, Math.floor(Number.isFinite(currentTrophies) ? currentTrophies : 0));
  const seasonId = isSeasonId(obj.seasonId) ? obj.seasonId : fallback.seasonId;
  const rawPeak = clampInt(obj.seasonPeakTrophies, 0, 1_000_000, safeTrophies);
  return {
    seasonId,
    seasonPeakTrophies:
      seasonId === fallback.seasonId ? Math.max(rawPeak, safeTrophies) : rawPeak,
    seasonGamesPlayed: clampInt(obj.seasonGamesPlayed, 0, 1_000_000, 0),
    pendingReward: sanitizePendingReward(obj.pendingReward),
    badges: sanitizeBadges(obj.badges),
  };
}

/**
 * Checks whether the player's stored season has ended relative to `nowMs`.
 * If the calendar UTC month rolled over:
 * - Soft-resets `trophies` when transitioning out of a played season (or high peak).
 * - Creates a `pendingReward` for the ended season if the player participated (>= 1 game)
 *   and hasn't already claimed a badge for that ended season.
 */
export function evaluateSeasonRollover(
  rawState: unknown,
  currentTrophies: number,
  nowMs: number = Date.now(),
): {
  nextState: UserSeasonState;
  nextTrophies: number;
  rolledOver: boolean;
} {
  const safeTrophies = Math.max(0, Math.floor(Number.isFinite(currentTrophies) ? currentTrophies : 0));
  const current = normalizeUserSeasonState(rawState, safeTrophies, nowMs);
  const activeSeason = currentSeasonSummary(nowMs);

  if (current.seasonId === activeSeason.seasonId) {
    const peak = Math.max(current.seasonPeakTrophies, safeTrophies);
    if (peak !== current.seasonPeakTrophies) {
      return {
        nextState: { ...current, seasonPeakTrophies: peak },
        nextTrophies: safeTrophies,
        rolledOver: false,
      };
    }
    return {
      nextState: current,
      nextTrophies: safeTrophies,
      rolledOver: false,
    };
  }

  // Only grant a season reward if the player actually competed during the ended season
  // and does not already hold a claimed badge for that seasonId.
  const endedSeasonId = current.seasonId;
  const endedPeak = Math.max(current.seasonPeakTrophies, safeTrophies);
  const alreadyClaimedEnded = current.badges.some((b) => b.seasonId === endedSeasonId);
  let nextPending = current.pendingReward;

  if (current.seasonGamesPlayed > 0 && !alreadyClaimedEnded) {
    const spec = rewardSpecForTrophies(endedPeak);
    nextPending = {
      seasonId: endedSeasonId,
      seasonLabel: formatSeasonLabelFromId(endedSeasonId),
      tierKey: spec.tierKey,
      tierLabel: spec.label,
      peakTrophies: endedPeak,
      coins: spec.coins,
      shards: spec.shards,
      packKinds: [...spec.packKinds],
      badgeLabel: spec.badgeLabel,
    };
  }

  // Apply soft reset only if this player actually played in a previous season
  // (or holds trophies above the soft floor from previous ranked play).
  const nextTrophies =
    current.seasonGamesPlayed > 0 || safeTrophies > SEASON_SOFT_RESET_FLOOR
      ? computeSoftSeasonReset(safeTrophies)
      : safeTrophies;

  return {
    nextState: {
      seasonId: activeSeason.seasonId,
      seasonPeakTrophies: nextTrophies,
      seasonGamesPlayed: 0,
      pendingReward: nextPending,
      badges: current.badges,
    },
    nextTrophies,
    rolledOver: true,
  };
}

export function recordSeasonMatchResult(
  rawState: unknown,
  trophiesAfterMatch: number,
  isRankedMatch: boolean,
  nowMs: number = Date.now(),
): UserSeasonState {
  const rolled = evaluateSeasonRollover(rawState, trophiesAfterMatch, nowMs).nextState;
  const safeTrophies = Math.max(0, Math.floor(Number.isFinite(trophiesAfterMatch) ? trophiesAfterMatch : 0));
  if (!isRankedMatch) {
    return {
      ...rolled,
      seasonPeakTrophies: Math.max(rolled.seasonPeakTrophies, safeTrophies),
    };
  }
  return {
    ...rolled,
    seasonGamesPlayed: rolled.seasonGamesPlayed + 1,
    seasonPeakTrophies: Math.max(rolled.seasonPeakTrophies, safeTrophies),
  };
}

export interface ClaimSeasonRewardResult {
  ok: true;
  claimedReward: PendingSeasonReward;
  nextState: UserSeasonState;
  nextEconomy: PlayerEconomyState;
  awardedPacks: PendingPack[];
  coinsAdded: number;
  shardsAdded: number;
}

export function claimPendingSeasonReward(
  rawState: unknown,
  rawEconomy: unknown,
  currentTrophies: number,
  nowMs: number = Date.now(),
  idFactory: () => string = randomUUID,
): ClaimSeasonRewardResult | { ok: false; error: string } {
  const { nextState: rolled } = evaluateSeasonRollover(rawState, currentTrophies, nowMs);
  const pending = rolled.pendingReward;
  if (!pending) {
    return { ok: false, error: 'Aucune récompense de saison en attente.' };
  }

  const economy = normalizeEconomyState(rawEconomy, nowMs);
  const nextPacks = [...economy.pendingPacks];
  const awardedPacks: PendingPack[] = [];
  for (const kind of pending.packKinds) {
    if (nextPacks.length >= MAX_PENDING_PACKS) break;
    const pack: PendingPack = {
      id: idFactory(),
      kind,
      source: 'season_reward',
      createdAt: nowMs,
    };
    nextPacks.push(pack);
    awardedPacks.push(pack);
  }

  const badge: SeasonClaimedBadge = {
    seasonId: pending.seasonId,
    seasonLabel: pending.seasonLabel,
    tierKey: pending.tierKey,
    tierLabel: pending.tierLabel,
    peakTrophies: pending.peakTrophies,
    claimedAt: nowMs,
  };
  const nextBadges = [
    badge,
    ...rolled.badges.filter((b) => b.seasonId !== badge.seasonId),
  ].slice(0, MAX_SEASON_BADGES);

  return {
    ok: true,
    claimedReward: pending,
    nextState: {
      ...rolled,
      pendingReward: null,
      badges: nextBadges,
    },
    nextEconomy: {
      ...economy,
      pendingPacks: nextPacks,
    },
    awardedPacks,
    coinsAdded: pending.coins,
    shardsAdded: pending.shards,
  };
}
