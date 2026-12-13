import type { BotDifficulty, Card } from '../types/game.js';

export const RECENT_AI_RESULTS_WINDOW = 12;

export interface PlayerPlayProfile {
  userId: string;
  gamesAnalyzed: number;
  botGamesPlayed: number;
  botWins: number;
  botLosses: number;
  leadCount: number;
  leadHighCount: number;
  leadRankSum: number;
  followOpportunities: number;
  followWinCount: number;
  threePlaysCount: number;
  threeLateCount: number;
  threeLeadLateCount: number;
  dumpAllAttempts: number;
  dumpAllWins: number;
  koraCount: number;
  recentResults: number[];
  updatedAt: number;
}

export interface MatchPlayerTelemetry {
  leadCount: number;
  leadHighCount: number;
  leadRankSum: number;
  followOpportunities: number;
  followWinCount: number;
  threePlaysCount: number;
  threeLateCount: number;
  threeLeadLateCount: number;
  dumpAllAttempts: number;
  dumpAllWins: number;
}

export interface AdaptiveBotTuning {
  sampleGames: number;
  recentWinRate: number;
  leadHighRate: number;
  followWinRate: number;
  koraHunterScore: number;
  dumpAllRate: number;
  /** Pression stratégique [-1..+1] : négatif = temporiser/piéger, positif = forcer l'initiative. */
  aggressionPressure: number;
  /** Poids [0..1] d'anticipation des fins de manche au 3 (Kora/Rafale/Carnage). */
  counterKoraWeight: number;
  /** Poids [0..1] pour appâter les grosses cartes adverses (8/9) avant de lâcher ses maîtresses. */
  baitHighCardWeight: number;
  /** Probabilité de coup sous-optimal selon difficulté et niveau observé du joueur. */
  effectiveMistakeRate: number;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function clampInt(v: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function createEmptyPlayerPlayProfile(
  userId: string,
  nowMs: number = Date.now(),
): PlayerPlayProfile {
  return {
    userId,
    gamesAnalyzed: 0,
    botGamesPlayed: 0,
    botWins: 0,
    botLosses: 0,
    leadCount: 0,
    leadHighCount: 0,
    leadRankSum: 0,
    followOpportunities: 0,
    followWinCount: 0,
    threePlaysCount: 0,
    threeLateCount: 0,
    threeLeadLateCount: 0,
    dumpAllAttempts: 0,
    dumpAllWins: 0,
    koraCount: 0,
    recentResults: [],
    updatedAt: nowMs,
  };
}

export function normalizePlayerPlayProfile(
  userId: string,
  raw: unknown,
  nowMs: number = Date.now(),
): PlayerPlayProfile {
  const base = createEmptyPlayerPlayProfile(userId, nowMs);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const recentRaw = Array.isArray(obj.recentResults) ? obj.recentResults : [];
  const recentResults = recentRaw
    .map((v): number | null => (v === 1 || v === true ? 1 : v === 0 || v === false ? 0 : null))
    .filter((v): v is number => v !== null)
    .slice(-RECENT_AI_RESULTS_WINDOW);

  const botWins = clampInt(obj.botWins, 0, 1_000_000, 0);
  const botLosses = clampInt(obj.botLosses, 0, 1_000_000, 0);

  return {
    userId,
    gamesAnalyzed: clampInt(obj.gamesAnalyzed, 0, 1_000_000, 0),
    botGamesPlayed: Math.max(botWins + botLosses, clampInt(obj.botGamesPlayed, 0, 1_000_000, 0)),
    botWins,
    botLosses,
    leadCount: clampInt(obj.leadCount, 0, 5_000_000, 0),
    leadHighCount: clampInt(obj.leadHighCount, 0, 5_000_000, 0),
    leadRankSum: clampInt(obj.leadRankSum, 0, 50_000_000, 0),
    followOpportunities: clampInt(obj.followOpportunities, 0, 5_000_000, 0),
    followWinCount: clampInt(obj.followWinCount, 0, 5_000_000, 0),
    threePlaysCount: clampInt(obj.threePlaysCount, 0, 2_000_000, 0),
    threeLateCount: clampInt(obj.threeLateCount, 0, 2_000_000, 0),
    threeLeadLateCount: clampInt(obj.threeLeadLateCount, 0, 2_000_000, 0),
    dumpAllAttempts: clampInt(obj.dumpAllAttempts, 0, 1_000_000, 0),
    dumpAllWins: clampInt(obj.dumpAllWins, 0, 1_000_000, 0),
    koraCount: clampInt(obj.koraCount, 0, 1_000_000, 0),
    recentResults,
    updatedAt: clampInt(obj.updatedAt, 0, Number.MAX_SAFE_INTEGER, nowMs),
  };
}

export function createEmptyMatchTelemetry(): MatchPlayerTelemetry {
  return {
    leadCount: 0,
    leadHighCount: 0,
    leadRankSum: 0,
    followOpportunities: 0,
    followWinCount: 0,
    threePlaysCount: 0,
    threeLateCount: 0,
    threeLeadLateCount: 0,
    dumpAllAttempts: 0,
    dumpAllWins: 0,
  };
}

export function recordHumanCardDecision(
  telemetry: MatchPlayerTelemetry,
  params: {
    card: Card;
    isLeader: boolean;
    turnNumber: number;
    canBeatCurrentBest: boolean;
    beatsCurrentBest: boolean;
  },
): void {
  const { card, isLeader, turnNumber, canBeatCurrentBest, beatsCurrentBest } = params;

  if (isLeader) {
    telemetry.leadCount += 1;
    telemetry.leadRankSum += card.rank;
    if (card.rank >= 8) {
      telemetry.leadHighCount += 1;
    }
  } else if (canBeatCurrentBest) {
    telemetry.followOpportunities += 1;
    if (beatsCurrentBest) {
      telemetry.followWinCount += 1;
    }
  }

  if (card.rank === 3) {
    telemetry.threePlaysCount += 1;
    if (turnNumber >= 4) {
      telemetry.threeLateCount += 1;
      if (isLeader) {
        telemetry.threeLeadLateCount += 1;
      }
    }
  }
}

export function recordHumanDumpAllDecision(
  telemetry: MatchPlayerTelemetry,
  won: boolean,
): void {
  telemetry.dumpAllAttempts += 1;
  if (won) {
    telemetry.dumpAllWins += 1;
  }
}

export function mergeMatchTelemetry(
  existing: PlayerPlayProfile | null | undefined,
  telemetry: MatchPlayerTelemetry | null | undefined,
  outcome: {
    userId: string;
    won: boolean;
    isBotMatch: boolean;
    didSpecialMove: boolean;
    nowMs?: number;
  },
): PlayerPlayProfile {
  const now = outcome.nowMs ?? Date.now();
  const base = existing
    ? normalizePlayerPlayProfile(outcome.userId, existing, now)
    : createEmptyPlayerPlayProfile(outcome.userId, now);
  const t = telemetry ?? createEmptyMatchTelemetry();

  const recentResults = [...base.recentResults, outcome.won ? 1 : 0].slice(
    -RECENT_AI_RESULTS_WINDOW,
  );

  return {
    userId: outcome.userId,
    gamesAnalyzed: base.gamesAnalyzed + 1,
    botGamesPlayed: base.botGamesPlayed + (outcome.isBotMatch ? 1 : 0),
    botWins: base.botWins + (outcome.isBotMatch && outcome.won ? 1 : 0),
    botLosses: base.botLosses + (outcome.isBotMatch && !outcome.won ? 1 : 0),
    leadCount: base.leadCount + t.leadCount,
    leadHighCount: base.leadHighCount + t.leadHighCount,
    leadRankSum: base.leadRankSum + t.leadRankSum,
    followOpportunities: base.followOpportunities + t.followOpportunities,
    followWinCount: base.followWinCount + t.followWinCount,
    threePlaysCount: base.threePlaysCount + t.threePlaysCount,
    threeLateCount: base.threeLateCount + t.threeLateCount,
    threeLeadLateCount: base.threeLeadLateCount + t.threeLeadLateCount,
    dumpAllAttempts: base.dumpAllAttempts + t.dumpAllAttempts,
    dumpAllWins: base.dumpAllWins + t.dumpAllWins,
    koraCount: base.koraCount + (outcome.didSpecialMove ? 1 : 0),
    recentResults,
    updatedAt: now,
  };
}

/** Agrège plusieurs profils humains lorsqu'une table mixte contient plusieurs joueurs humains. */
export function mergePlayerProfiles(
  profiles: readonly PlayerPlayProfile[],
): PlayerPlayProfile | null {
  if (profiles.length === 0) return null;
  if (profiles.length === 1) return profiles[0];

  const out = createEmptyPlayerPlayProfile(profiles[0].userId, profiles[0].updatedAt);
  const allRecent: number[] = [];

  for (const p of profiles) {
    out.gamesAnalyzed += p.gamesAnalyzed;
    out.botGamesPlayed += p.botGamesPlayed;
    out.botWins += p.botWins;
    out.botLosses += p.botLosses;
    out.leadCount += p.leadCount;
    out.leadHighCount += p.leadHighCount;
    out.leadRankSum += p.leadRankSum;
    out.followOpportunities += p.followOpportunities;
    out.followWinCount += p.followWinCount;
    out.threePlaysCount += p.threePlaysCount;
    out.threeLateCount += p.threeLateCount;
    out.threeLeadLateCount += p.threeLeadLateCount;
    out.dumpAllAttempts += p.dumpAllAttempts;
    out.dumpAllWins += p.dumpAllWins;
    out.koraCount += p.koraCount;
    out.updatedAt = Math.max(out.updatedAt, p.updatedAt);
    allRecent.push(...p.recentResults);
  }
  out.recentResults = allRecent.slice(-RECENT_AI_RESULTS_WINDOW);
  return out;
}

/**
 * Traduit l'historique comportemental d'un joueur en réglages concrets pour
 * les trois niveaux d'IA (`easy`, `normal`, `hard` / Expert).
 */
export function deriveAdaptiveBotTuning(
  profile: PlayerPlayProfile | null | undefined,
  difficulty: BotDifficulty,
): AdaptiveBotTuning {
  const sampleGames = profile?.gamesAnalyzed ?? 0;
  const confidence = clamp(sampleGames / 6, 0, 1);

  const recentCount = profile?.recentResults.length ?? 0;
  const rawWinRate =
    recentCount > 0
      ? profile!.recentResults.reduce((sum, v) => sum + v, 0) / recentCount
      : 0.5;
  const winConfidence = clamp(recentCount / 4, 0, 1);
  const recentWinRate = 0.5 * (1 - winConfidence) + rawWinRate * winConfidence;

  const leadHighRate =
    profile && profile.leadCount >= 3
      ? clamp(profile.leadHighCount / profile.leadCount, 0, 1)
      : 0.35;

  const followWinRate =
    profile && profile.followOpportunities >= 3
      ? clamp(profile.followWinCount / profile.followOpportunities, 0, 1)
      : 0.55;

  const lateThreeRate =
    profile && profile.threePlaysCount >= 2
      ? clamp(
          (profile.threeLateCount * 0.55 + profile.threeLeadLateCount * 0.9) /
            profile.threePlaysCount,
          0,
          1,
        )
      : 0.25;
  const koraPerGame =
    profile && profile.gamesAnalyzed >= 2
      ? clamp(profile.koraCount / profile.gamesAnalyzed, 0, 1)
      : 0.15;
  const koraHunterScore = clamp(lateThreeRate * 0.7 + koraPerGame * 0.6, 0, 1);

  const dumpAllRate =
    profile && profile.gamesAnalyzed >= 1
      ? clamp(profile.dumpAllAttempts / profile.gamesAnalyzed, 0, 1)
      : 0.1;

  // Un joueur très agressif en défense/ouverture pousse l'IA à appâter ses 8/9 ;
  // un joueur passif pousse l'IA à prendre l'initiative plus tôt.
  const aggSignal = (followWinRate - 0.55) * 0.8 + (leadHighRate - 0.35) * 0.7;

  if (difficulty === 'easy') {
    // Facile reste accessible : s'assouplit si le joueur peine, se resserre légèrement s'il domine.
    const winAdjust = (recentWinRate - 0.5) * 0.28 * winConfidence;
    const effectiveMistakeRate = clamp(0.48 - winAdjust, 0.34, 0.62);
    return {
      sampleGames,
      recentWinRate,
      leadHighRate,
      followWinRate,
      koraHunterScore,
      dumpAllRate,
      aggressionPressure: clamp(winAdjust * 0.5, -0.25, 0.25),
      counterKoraWeight: clamp(0.05 + confidence * koraHunterScore * 0.22, 0.05, 0.28),
      baitHighCardWeight: clamp(0.05 + confidence * Math.max(0, aggSignal) * 0.2, 0.05, 0.22),
      effectiveMistakeRate,
    };
  }

  if (difficulty === 'normal') {
    const winAdjust = (recentWinRate - 0.5) * 0.2 * winConfidence;
    const effectiveMistakeRate = clamp(0.16 - winAdjust, 0.06, 0.26);
    return {
      sampleGames,
      recentWinRate,
      leadHighRate,
      followWinRate,
      koraHunterScore,
      dumpAllRate,
      aggressionPressure: clamp(-aggSignal * 0.65 * confidence, -0.6, 0.6),
      counterKoraWeight: clamp(0.25 + confidence * koraHunterScore * 0.52, 0.25, 0.78),
      baitHighCardWeight: clamp(0.2 + confidence * Math.max(0, aggSignal) * 0.75, 0.2, 0.72),
      effectiveMistakeRate,
    };
  }

  // 'hard' (Expert) : zéro erreur aléatoire + contre-stratégie complète selon le style du joueur.
  return {
    sampleGames,
    recentWinRate,
    leadHighRate,
    followWinRate,
    koraHunterScore,
    dumpAllRate,
    aggressionPressure: clamp(-aggSignal * confidence + (recentWinRate - 0.5) * 0.4, -1, 1),
    counterKoraWeight: clamp(0.45 + confidence * koraHunterScore * 0.55, 0.45, 1.0),
    baitHighCardWeight: clamp(0.35 + confidence * Math.max(0, aggSignal) * 1.1, 0.35, 1.0),
    effectiveMistakeRate: 0,
  };
}
