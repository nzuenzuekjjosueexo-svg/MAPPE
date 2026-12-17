import type {
  AccountStatus,
  CosmeticCatalogueAck,
  DailyGiftHistoryEntry,
  DailyGiftRewardKind,
  DailyRewardsState,
  FriendsOverview,
  PendingPackView,
  PendingSeasonRewardView,
  PlayerEconomyStateView,
  SeasonClaimedBadgeView,
  SeasonTierKey,
  UserSeasonStateView,
  UserStats,
} from '../types';

export const ALLOWED_ACHIEVEMENTS = [
  'triple_7_win',
  'dump_all_5',
  'special_move',
  'wins_25',
  'games_50',
] as const;

export interface CloudSeasonMeta {
  seasonId: string;
  seasonPeakTrophies: number;
  seasonGamesPlayed: number;
  pendingReward: PendingSeasonRewardView | null;
  badges: string[];
}

export interface CloudProfileSnapshot {
  ownerId: string;
  playerTag: string;
  displayName: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  triple7Wins: number;
  dumpAllWins: number;
  elo: number;
  xp: number;
  level: number;
  trophies: number;
  coins: number;
  shards: number;
  packMeta: PlayerEconomyStateView;
  seasonMeta: CloudSeasonMeta;
  dailyMeta: DailyRewardsState;
  cardBack: string;
  preferredTableTheme: string;
  skin: string;
  nameStyle: string;
  playerTitle: string;
  avatarFrame: string;
  battleBanner: string;
  battleStat: string;
  trickFx: string;
  achievements: string[];
  purchasedCosmetics: string[];
  friends: string[];
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function cleanSlug(value: unknown, fallback: string, allowEmpty = false): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 40);
  if (!trimmed) return allowEmpty ? '' : fallback;
  if (!/^[a-zA-Z0-9\-]+$/.test(trimmed)) return fallback;
  return trimmed;
}

export function cleanDisplayName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, 20);
}

export function sanitizePlayerTag(value: unknown): string {
  if (typeof value !== 'string') return '';
  const compact = value.replace(/\s+/g, '').replace(/^#+/, '').toUpperCase();
  return /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(compact) ? `#${compact}` : '';
}

export function extractFriendTagFromCloudEntry(entry: string): string {
  const sep = entry.indexOf('|');
  return sanitizePlayerTag(sep >= 0 ? entry.slice(0, sep) : entry);
}

export function sanitizeFriendsList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const byTag = new Map<string, string>();
  for (const item of value) {
    if (byTag.size >= 100) break;
    let rawTag = '';
    let rawName = '';
    if (typeof item === 'string') {
      const sep = item.indexOf('|');
      rawTag = sep >= 0 ? item.slice(0, sep) : item;
      rawName = sep >= 0 ? item.slice(sep + 1) : '';
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      rawTag = typeof obj.playerTag === 'string' ? obj.playerTag : '';
      rawName = typeof obj.displayName === 'string' ? obj.displayName : '';
    }
    const tag = sanitizePlayerTag(rawTag);
    if (!tag) continue;
    const cleanName = cleanDisplayName(rawName.replace(/\|/g, ' '));
    const encoded = cleanName ? `${tag}|${cleanName}` : tag;
    if (!byTag.has(tag) || (cleanName && byTag.get(tag) === tag)) {
      byTag.set(tag, encoded);
    }
  }
  return Array.from(byTag.values()).sort((a, b) => a.localeCompare(b));
}

function utcDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function utcWeekKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const utcDate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function sanitizePackMeta(raw: unknown): PlayerEconomyStateView {
  const today = utcDayKey();
  const thisWeek = utcWeekKey();
  if (!raw || typeof raw !== 'object') {
    return {
      dailyUtcKey: today,
      dailyWins: 0,
      dailyMilestonesClaimed: [],
      dailyBotCoinWins: 0,
      dailyShopPacksBought: 0,
      weeklyUtcKey: thisWeek,
      weeklyPrestigePacksBought: 0,
      questPackUtcKey: null,
      pityMythic: 0,
      pityLegendary: 0,
      pendingPacks: [],
    };
  }
  const obj = raw as Record<string, unknown>;
  const dailyUtcKey =
    typeof obj.dailyUtcKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dailyUtcKey)
      ? obj.dailyUtcKey.slice(0, 16)
      : today;
  const weeklyUtcKey =
    typeof obj.weeklyUtcKey === 'string' &&
    (/^\d{4}-W\d{2}$/.test(obj.weeklyUtcKey) || /^\d{4}-\d{2}-\d{2}$/.test(obj.weeklyUtcKey))
      ? obj.weeklyUtcKey.slice(0, 16)
      : thisWeek;

  const sameDay = dailyUtcKey === today;
  const sameWeek = weeklyUtcKey === thisWeek;

  const dailyMilestonesClaimed =
    sameDay && Array.isArray(obj.dailyMilestonesClaimed)
      ? Array.from(
          new Set(
            obj.dailyMilestonesClaimed
              .map((m) => Number(m))
              .filter((m): m is 1 | 3 | 6 => m === 1 || m === 3 || m === 6),
          ),
        ).sort((a, b) => a - b)
      : [];

  const pendingPacks: PendingPackView[] = [];
  if (Array.isArray(obj.pendingPacks)) {
    for (const item of obj.pendingPacks) {
      if (pendingPacks.length >= 20) break;
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      if (typeof p.id !== 'string' || !p.id.trim()) continue;
      const kind = p.kind === 'epic_plus' ? 'epic_plus' : p.kind === 'standard' ? 'standard' : null;
      const source =
        p.source === 'daily_win_1' ||
        p.source === 'daily_win_3' ||
        p.source === 'daily_win_6' ||
        p.source === 'daily_quests' ||
        p.source === 'daily_gift' ||
        p.source === 'shop' ||
        p.source === 'season_reward'
          ? p.source
          : null;
      if (!kind || !source) continue;
      pendingPacks.push({
        id: p.id.slice(0, 64),
        kind,
        source,
        createdAt: clampInt(p.createdAt, 0, 9_999_999_999_999, Date.now()),
      });
    }
  }

  return {
    dailyUtcKey: today,
    dailyWins: sameDay ? clampInt(obj.dailyWins, 0, 500, 0) : 0,
    dailyMilestonesClaimed,
    dailyBotCoinWins: sameDay ? clampInt(obj.dailyBotCoinWins, 0, 5, 0) : 0,
    dailyShopPacksBought: sameDay ? clampInt(obj.dailyShopPacksBought, 0, 2, 0) : 0,
    weeklyUtcKey: thisWeek,
    weeklyPrestigePacksBought: sameWeek ? clampInt(obj.weeklyPrestigePacksBought, 0, 1, 0) : 0,
    questPackUtcKey:
      typeof obj.questPackUtcKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.questPackUtcKey)
        ? obj.questPackUtcKey.slice(0, 16)
        : null,
    pityMythic: clampInt(obj.pityMythic, 0, 15, 0),
    pityLegendary: clampInt(obj.pityLegendary, 0, 40, 0),
    pendingPacks,
  };
}

const SEASON_TIER_LABELS: Record<SeasonTierKey, string> = {
  bois: 'Bois',
  bronze: 'Bronze',
  argent: 'Argent',
  or: 'Or',
  prestige_1: 'Prestige 1',
  prestige_2: 'Prestige 2+',
};

const FRENCH_MONTH_NAMES = [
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

function utcMonthKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 7);
}

function isSeasonTierKey(value: unknown): value is SeasonTierKey {
  return (
    value === 'bois' ||
    value === 'bronze' ||
    value === 'argent' ||
    value === 'or' ||
    value === 'prestige_1' ||
    value === 'prestige_2'
  );
}

function formatSeasonLabel(seasonId: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(seasonId);
  if (!m) return `Saison ${seasonId}`.slice(0, 48);
  const monthIdx = Number(m[2]) - 1;
  const monthName = FRENCH_MONTH_NAMES[monthIdx];
  if (!monthName) return `Saison ${seasonId}`.slice(0, 48);
  return `Saison ${monthName} ${m[1]}`.slice(0, 48);
}

export function sanitizeSeasonMeta(raw: unknown): CloudSeasonMeta {
  const currentSeasonId = utcMonthKey();
  if (!raw || typeof raw !== 'object') {
    return {
      seasonId: currentSeasonId,
      seasonPeakTrophies: 0,
      seasonGamesPlayed: 0,
      pendingReward: null,
      badges: [],
    };
  }
  const obj = raw as Record<string, unknown>;
  const seasonId =
    typeof obj.seasonId === 'string' && /^\d{4}-\d{2}$/.test(obj.seasonId)
      ? obj.seasonId
      : currentSeasonId;

  let pendingReward: PendingSeasonRewardView | null = null;
  if (obj.pendingReward && typeof obj.pendingReward === 'object') {
    const p = obj.pendingReward as Record<string, unknown>;
    if (
      typeof p.seasonId === 'string' &&
      /^\d{4}-\d{2}$/.test(p.seasonId) &&
      isSeasonTierKey(p.tierKey)
    ) {
      const packKinds: Array<'standard' | 'epic_plus'> = [];
      if (Array.isArray(p.packKinds)) {
        for (const k of p.packKinds) {
          if (packKinds.length >= 3) break;
          if (k === 'standard' || k === 'epic_plus') packKinds.push(k);
        }
      }
      const tierLabel =
        typeof p.tierLabel === 'string' && p.tierLabel.trim()
          ? p.tierLabel.trim().slice(0, 32)
          : SEASON_TIER_LABELS[p.tierKey];
      pendingReward = {
        seasonId: p.seasonId,
        seasonLabel:
          typeof p.seasonLabel === 'string' && p.seasonLabel.trim()
            ? p.seasonLabel.trim().slice(0, 48)
            : formatSeasonLabel(p.seasonId),
        tierKey: p.tierKey,
        tierLabel,
        peakTrophies: clampInt(p.peakTrophies, 0, 1_000_000, 0),
        coins: clampInt(p.coins, 0, 10_000, 0),
        shards: clampInt(p.shards, 0, 10_000, 0),
        packKinds,
        badgeLabel:
          typeof p.badgeLabel === 'string' && p.badgeLabel.trim()
            ? p.badgeLabel.trim().slice(0, 40)
            : `Saison · ${tierLabel}`.slice(0, 40),
      };
    }
  }

  const badges: string[] = [];
  const seenBadgeSeasons = new Set<string>();
  if (Array.isArray(obj.badges)) {
    for (const item of obj.badges) {
      if (badges.length >= 24) break;
      let encoded = '';
      let bSeasonId = '';
      if (typeof item === 'string') {
        const m = /^(\d{4}-\d{2})\|([a-z0-9_]+)\|(\d+)\|(\d+)$/.exec(item.trim());
        if (m && isSeasonTierKey(m[2]) && item.trim().length <= 48) {
          bSeasonId = m[1];
          encoded = item.trim();
        }
      } else if (item && typeof item === 'object') {
        const b = item as Record<string, unknown>;
        if (
          typeof b.seasonId === 'string' &&
          /^\d{4}-\d{2}$/.test(b.seasonId) &&
          isSeasonTierKey(b.tierKey)
        ) {
          const peak = clampInt(b.peakTrophies, 0, 1_000_000, 0);
          const claimedAt = clampInt(b.claimedAt, 0, 9_999_999_999_999, 0);
          const candidate = `${b.seasonId}|${b.tierKey}|${peak}|${claimedAt}`;
          if (candidate.length <= 48) {
            bSeasonId = b.seasonId;
            encoded = candidate;
          }
        }
      }
      if (!encoded || !bSeasonId || seenBadgeSeasons.has(bSeasonId)) continue;
      seenBadgeSeasons.add(bSeasonId);
      badges.push(encoded);
    }
  }

  return {
    seasonId,
    seasonPeakTrophies: clampInt(obj.seasonPeakTrophies, 0, 1_000_000, 0),
    seasonGamesPlayed: clampInt(obj.seasonGamesPlayed, 0, 1_000_000, 0),
    pendingReward,
    badges,
  };
}

export function expandCloudSeasonMetaToServer(meta: CloudSeasonMeta): UserSeasonStateView {
  const badges: SeasonClaimedBadgeView[] = [];
  for (const raw of meta.badges) {
    const m = /^(\d{4}-\d{2})\|([a-z0-9_]+)\|(\d+)\|(\d+)$/.exec(raw);
    if (!m || !isSeasonTierKey(m[2])) continue;
    badges.push({
      seasonId: m[1],
      seasonLabel: formatSeasonLabel(m[1]),
      tierKey: m[2],
      tierLabel: SEASON_TIER_LABELS[m[2]],
      peakTrophies: clampInt(Number(m[3]), 0, 1_000_000, 0),
      claimedAt: clampInt(Number(m[4]), 0, 9_999_999_999_999, 0),
    });
  }
  return {
    seasonId: meta.seasonId,
    seasonPeakTrophies: meta.seasonPeakTrophies,
    seasonGamesPlayed: meta.seasonGamesPlayed,
    pendingReward: meta.pendingReward,
    badges,
  };
}

export function sanitizeDailyMeta(raw: unknown): DailyRewardsState {
  if (!raw || typeof raw !== 'object') {
    return {
      lastGiftClaimUtcKey: null,
      giftStreakDays: 0,
      recentGiftHistory: [],
      activePlayDays: 0,
      playStreakDays: 0,
      lastPlayUtcKey: null,
    };
  }
  const obj = raw as Record<string, unknown>;
  const isDay = (v: unknown): v is string =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const isKind = (v: unknown): v is DailyGiftRewardKind =>
    v === 'coins' || v === 'shards' || v === 'pack_standard' || v === 'pack_epic';

  const recentGiftHistory: DailyGiftHistoryEntry[] = [];
  if (Array.isArray(obj.recentGiftHistory)) {
    for (const item of obj.recentGiftHistory.slice(-4)) {
      if (!item || typeof item !== 'object') continue;
      const e = item as Record<string, unknown>;
      if (!isDay(e.dayKey) || !isKind(e.kind)) continue;
      const maxAmt = e.kind === 'coins' ? 100 : e.kind === 'shards' ? 50 : 1;
      recentGiftHistory.push({
        dayKey: e.dayKey,
        kind: e.kind,
        amount: clampInt(e.amount, 1, maxAmt, 1),
        ...(e.packKind === 'standard' || e.packKind === 'epic_plus'
          ? { packKind: e.packKind }
          : {}),
        megaMilestone:
          typeof e.megaMilestone === 'number' && Number.isFinite(e.megaMilestone)
            ? clampInt(e.megaMilestone, 7, 10_000, 7)
            : null,
        label: typeof e.label === 'string' ? e.label.slice(0, 80) : '',
      });
    }
  }

  return {
    lastGiftClaimUtcKey: isDay(obj.lastGiftClaimUtcKey) ? obj.lastGiftClaimUtcKey : null,
    giftStreakDays: clampInt(obj.giftStreakDays, 0, 10_000, 0),
    recentGiftHistory,
    activePlayDays: clampInt(obj.activePlayDays, 0, 10_000, 0),
    playStreakDays: clampInt(obj.playStreakDays, 0, 10_000, 0),
    lastPlayUtcKey: isDay(obj.lastPlayUtcKey) ? obj.lastPlayUtcKey : null,
  };
}

export function sanitizeCloudProfileInput(
  uid: string,
  raw: Partial<Record<keyof CloudProfileSnapshot, unknown>>,
): CloudProfileSnapshot {
  const rawAchievements = Array.isArray(raw.achievements) ? raw.achievements : [];
  const allowedSet = new Set<string>(ALLOWED_ACHIEVEMENTS);
  const achievements = Array.from(
    new Set(
      rawAchievements.filter(
        (id): id is string => typeof id === 'string' && allowedSet.has(id),
      ),
    ),
  ).slice(0, 20);

  const rawPurchased = Array.isArray(raw.purchasedCosmetics) ? raw.purchasedCosmetics : [];
  const purchasedCosmetics = Array.from(
    new Set(
      rawPurchased
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim().toLowerCase())
        .filter((k) => /^[a-z_]+:[a-z0-9\-]+$/.test(k) && k.length <= 64),
    ),
  ).slice(0, 200);

  const friends = sanitizeFriendsList(raw.friends);

  return {
    ownerId: uid,
    playerTag: sanitizePlayerTag(raw.playerTag),
    displayName: cleanDisplayName(raw.displayName),
    gamesPlayed: clampInt(raw.gamesPlayed, 0, 1_000_000, 0),
    wins: clampInt(raw.wins, 0, 1_000_000, 0),
    losses: clampInt(raw.losses, 0, 1_000_000, 0),
    triple7Wins: clampInt(raw.triple7Wins, 0, 1_000_000, 0),
    dumpAllWins: clampInt(raw.dumpAllWins, 0, 1_000_000, 0),
    elo: clampInt(raw.elo, 100, 10_000, 1000),
    xp: clampInt(raw.xp, 0, 100_000_000, 0),
    level: clampInt(raw.level, 1, 60, 1),
    trophies: clampInt(raw.trophies, 0, 1_000_000, 0),
    coins: clampInt(raw.coins, 0, 100_000_000, 0),
    shards: clampInt(raw.shards, 0, 10_000_000, 0),
    packMeta: sanitizePackMeta(raw.packMeta),
    seasonMeta: sanitizeSeasonMeta(raw.seasonMeta),
    dailyMeta: sanitizeDailyMeta(raw.dailyMeta),
    cardBack: cleanSlug(raw.cardBack, 'classique').toLowerCase(),
    preferredTableTheme: cleanSlug(raw.preferredTableTheme, '', true).toLowerCase(),
    skin: cleanSlug(raw.skin, 'aucun').toLowerCase(),
    nameStyle: cleanSlug(raw.nameStyle, 'classique').toLowerCase(),
    playerTitle: cleanSlug(raw.playerTitle, 'aucun').toLowerCase(),
    avatarFrame: cleanSlug(raw.avatarFrame, 'aucun').toLowerCase(),
    battleBanner: cleanSlug(raw.battleBanner, 'classique').toLowerCase(),
    battleStat: cleanSlug(raw.battleStat, 'trophies'),
    trickFx: cleanSlug(raw.trickFx, 'classique').toLowerCase(),
    achievements,
    purchasedCosmetics,
    friends,
  };
}

export function buildCloudSnapshotFromState(
  uid: string,
  account: AccountStatus | null,
  stats: UserStats | null,
  cosmetics: CosmeticCatalogueAck | null,
  fallbackDisplayName = '',
  friendsOverview: FriendsOverview | null = null,
  fallbackFriends?: string[],
): CloudProfileSnapshot {
  return sanitizeCloudProfileInput(uid, {
    playerTag: account?.playerTag ?? '',
    displayName: account?.displayName || fallbackDisplayName,
    gamesPlayed: stats?.gamesPlayed ?? 0,
    wins: stats?.wins ?? 0,
    losses: stats?.losses ?? 0,
    triple7Wins: stats?.triple7Wins ?? 0,
    dumpAllWins: stats?.dumpAllWins ?? 0,
    elo: stats?.elo ?? 1000,
    xp: stats?.xp ?? 0,
    level: stats?.level ?? cosmetics?.level ?? 1,
    trophies: stats?.trophies ?? 0,
    coins: stats?.coins ?? cosmetics?.coins ?? 0,
    shards: stats?.shards ?? cosmetics?.shards ?? 0,
    packMeta: stats?.economy ?? cosmetics?.economy,
    seasonMeta: stats?.seasonState as unknown as CloudSeasonMeta | undefined,
    dailyMeta: stats?.dailyRewards,
    cardBack: cosmetics?.selectedCardBack ?? account?.cardBack ?? 'classique',
    preferredTableTheme:
      cosmetics?.preferredTableTheme ?? account?.preferredTableTheme ?? '',
    skin: cosmetics?.selectedSkin ?? account?.skin ?? 'aucun',
    nameStyle: cosmetics?.selectedNameStyle ?? account?.nameStyle ?? 'classique',
    playerTitle: cosmetics?.selectedPlayerTitle ?? account?.playerTitle ?? 'aucun',
    avatarFrame: cosmetics?.selectedAvatarFrame ?? account?.avatarFrame ?? 'aucun',
    battleBanner: cosmetics?.selectedBattleBanner ?? account?.battleBanner ?? 'classique',
    battleStat: cosmetics?.selectedBattleStat ?? account?.battleStat ?? 'trophies',
    trickFx: cosmetics?.selectedTrickFx ?? account?.trickFx ?? 'classique',
    achievements: cosmetics?.achievements ?? account?.achievements ?? [],
    purchasedCosmetics:
      cosmetics?.purchasedCosmetics ?? account?.purchasedCosmetics ?? [],
    friends: friendsOverview ? friendsOverview.friends : (fallbackFriends ?? []),
  });
}

export function computeCloudSnapshotHash(snapshot: CloudProfileSnapshot): string {
  return JSON.stringify(snapshot);
}

export function hasCustomCosmetics(snapshot: CloudProfileSnapshot): boolean {
  return (
    snapshot.cardBack !== 'classique' ||
    snapshot.preferredTableTheme !== '' ||
    snapshot.skin !== 'aucun' ||
    snapshot.nameStyle !== 'classique' ||
    snapshot.playerTitle !== 'aucun' ||
    snapshot.avatarFrame !== 'aucun' ||
    snapshot.battleBanner !== 'classique' ||
    snapshot.battleStat !== 'trophies' ||
    snapshot.trickFx !== 'classique' ||
    snapshot.achievements.length > 0 ||
    snapshot.purchasedCosmetics.length > 0
  );
}

export function shouldRestoreCloudToServer(
  server: CloudProfileSnapshot,
  cloud: CloudProfileSnapshot,
  serverAvatarUrl: string | null | undefined,
  cloudAvatarUrl: string | null | undefined,
): boolean {
  if (cloud.gamesPlayed > server.gamesPlayed) return true;
  if (cloud.wins > server.wins) return true;
  if (cloud.losses > server.losses) return true;
  if (cloud.triple7Wins > server.triple7Wins) return true;
  if (cloud.dumpAllWins > server.dumpAllWins) return true;
  if (cloud.xp > server.xp) return true;
  if (cloud.level > server.level) return true;
  if (cloud.trophies > server.trophies) return true;
  if (cloud.coins > server.coins) return true;
  if (cloud.shards > server.shards) return true;
  if (cloud.elo !== server.elo && server.gamesPlayed === 0 && server.elo === 1000) return true;

  const serverAchievements = new Set(server.achievements);
  if (cloud.achievements.some((a) => !serverAchievements.has(a))) return true;

  const serverPurchased = new Set(server.purchasedCosmetics);
  if (cloud.purchasedCosmetics.some((k) => !serverPurchased.has(k))) return true;

  const serverBadges = new Set(server.seasonMeta.badges);
  if (cloud.seasonMeta.badges.some((b) => !serverBadges.has(b))) return true;

  if (cloud.dailyMeta.activePlayDays > server.dailyMeta.activePlayDays) return true;
  if (cloud.dailyMeta.playStreakDays > server.dailyMeta.playStreakDays) return true;
  if (cloud.dailyMeta.giftStreakDays > server.dailyMeta.giftStreakDays) return true;
  if (cloud.dailyMeta.lastGiftClaimUtcKey && !server.dailyMeta.lastGiftClaimUtcKey) return true;

  const cloudIsRicher =
    server.gamesPlayed === 0 || cloud.gamesPlayed > server.gamesPlayed || cloud.xp > server.xp;
  const serverPackIds = new Set(server.packMeta.pendingPacks.map((p) => p.id));
  if (
    cloudIsRicher &&
    (cloud.packMeta.pendingPacks.some((p) => !serverPackIds.has(p.id)) ||
      cloud.packMeta.pityMythic > server.packMeta.pityMythic ||
      cloud.packMeta.pityLegendary > server.packMeta.pityLegendary ||
      cloud.seasonMeta.seasonGamesPlayed > server.seasonMeta.seasonGamesPlayed ||
      (cloud.seasonMeta.pendingReward !== null && server.seasonMeta.pendingReward === null))
  ) {
    return true;
  }

  if (cloud.displayName) {
    if (!server.displayName) return true;
    if (server.gamesPlayed === 0 && server.displayName !== cloud.displayName) {
      return true;
    }
  }

  if (
    (cloud.cardBack !== 'classique' && server.cardBack === 'classique') ||
    (cloud.preferredTableTheme !== '' && server.preferredTableTheme === '') ||
    (cloud.skin !== 'aucun' && server.skin === 'aucun') ||
    (cloud.nameStyle !== 'classique' && server.nameStyle === 'classique') ||
    (cloud.playerTitle !== 'aucun' && server.playerTitle === 'aucun') ||
    (cloud.avatarFrame !== 'aucun' && server.avatarFrame === 'aucun') ||
    (cloud.battleBanner !== 'classique' && server.battleBanner === 'classique') ||
    (cloud.battleStat !== 'trophies' && server.battleStat === 'trophies') ||
    (cloud.trickFx !== 'classique' && server.trickFx === 'classique') ||
    (server.gamesPlayed === 0 &&
      (cloud.cardBack !== server.cardBack ||
        cloud.preferredTableTheme !== server.preferredTableTheme ||
        cloud.skin !== server.skin ||
        cloud.nameStyle !== server.nameStyle ||
        cloud.playerTitle !== server.playerTitle ||
        cloud.avatarFrame !== server.avatarFrame ||
        cloud.battleBanner !== server.battleBanner ||
        cloud.battleStat !== server.battleStat ||
        cloud.trickFx !== server.trickFx))
  ) {
    return true;
  }

  if (cloud.playerTag && server.gamesPlayed === 0 && server.playerTag !== cloud.playerTag) {
    return true;
  }

  if (cloud.friends.length > 0) {
    const serverFriendTags = new Set(server.friends.map(extractFriendTagFromCloudEntry));
    for (const entry of cloud.friends) {
      const tag = extractFriendTagFromCloudEntry(entry);
      if (tag && !serverFriendTags.has(tag)) {
        return true;
      }
    }
  }

  if (cloudAvatarUrl && !serverAvatarUrl) return true;

  return false;
}
