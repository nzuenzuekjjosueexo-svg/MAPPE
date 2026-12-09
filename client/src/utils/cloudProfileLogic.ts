import type { AccountStatus, CosmeticCatalogueAck, UserStats } from '../types';

export const ALLOWED_ACHIEVEMENTS = [
  'triple_7_win',
  'dump_all_5',
  'special_move',
  'wins_25',
  'games_50',
] as const;

export interface CloudProfileSnapshot {
  ownerId: string;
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

  return {
    ownerId: uid,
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
  };
}

export function buildCloudSnapshotFromState(
  uid: string,
  account: AccountStatus | null,
  stats: UserStats | null,
  cosmetics: CosmeticCatalogueAck | null,
  fallbackDisplayName = '',
): CloudProfileSnapshot {
  return sanitizeCloudProfileInput(uid, {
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
    snapshot.achievements.length > 0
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
  if (cloud.elo !== server.elo && server.gamesPlayed === 0 && server.elo === 1000) return true;
  if (cloud.achievements.length > server.achievements.length) return true;

  if (cloud.displayName) {
    if (!server.displayName) return true;
    if (server.gamesPlayed === 0 && server.displayName !== cloud.displayName) {
      return true;
    }
  }

  if (
    server.gamesPlayed === 0 &&
    hasCustomCosmetics(cloud) &&
    !hasCustomCosmetics(server)
  ) {
    return true;
  }

  if (cloudAvatarUrl && !serverAvatarUrl) return true;

  return false;
}
