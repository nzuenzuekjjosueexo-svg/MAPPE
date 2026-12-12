import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getStore, type ProfileRestoreInput, type StoredStats, type StoredUser } from './db/index.js';
import type { VerifiedFirebaseToken } from './firebaseAuth.js';
import {
  DEFAULT_AVATAR_FRAME,
  DEFAULT_BATTLE_BANNER,
  DEFAULT_BATTLE_STAT,
  DEFAULT_CARD_BACK,
  DEFAULT_NAME_STYLE,
  DEFAULT_PLAYER_TITLE,
  DEFAULT_SKIN,
  DEFAULT_TRICK_FX,
  type AchievementId,
  type AvatarFrameId,
  type BattleBannerId,
  type BattleStatId,
  type CardBackId,
  type NameStyleId,
  type PlayerTitleId,
  type SkinId,
  type TableTheme,
  type TrickFxId,
} from './types/game.js';
import { validateAvatarUrl } from './utils/avatar.js';
import type { ServerErrorCode } from './utils/errors.js';
import { containsProfanity, isReservedDisplayName, validateCleanDisplayText } from './utils/profanity.js';
import { sanitizeDisplayText } from './utils/sanitize.js';

export function isUserBanned(
  user: Pick<StoredUser, 'bannedUntil'> | null | undefined,
  nowMs = Date.now(),
): boolean {
  return Boolean(user?.bannedUntil && Number(user.bannedUntil) > nowMs);
}

export function formatBanMessage(
  user: Pick<StoredUser, 'bannedUntil' | 'banReason'> | null | undefined,
  nowMs = Date.now(),
): string {
  if (!user?.bannedUntil || user.bannedUntil <= nowMs) {
    return 'Compte suspendu.';
  }
  const hoursLeft = Math.max(1, Math.ceil((user.bannedUntil - nowMs) / (60 * 60 * 1000)));
  const reason = user.banReason ? ` (${user.banReason})` : '';
  return `Compte temporairement suspendu pendant encore ${hoursLeft}h${reason}`;
}

/**
 * Gestion des identités et comptes pour La Mappe.
 *
 * Les enregistrements utilisateurs sont persistés en base (SQLite local ou
 * PostgreSQL externe selon `DATABASE_URL`) via des appels asynchrones.
 * Un cache mémoire léger accélère les lectures chaudes sans bloquer le jeu.
 */
export interface UserRecord {
  userId: string;
  deviceToken: string;
  displayName: string;
  lastSeen: number;
}

const BCRYPT_ROUNDS = 10;

/** Cache mémoire des utilisateurs persistés (userId -> record). */
const userCache = new Map<string, UserRecord>();

/** socketId -> userId */
const socketToUser = new Map<string, string>();
/** userId -> socketId (connexion active éventuelle) */
const userToSocket = new Map<string, string>();

function toRecord(user: StoredUser): UserRecord {
  return {
    userId: user.userId,
    deviceToken: user.deviceToken,
    displayName: user.displayName,
    lastSeen: user.lastSeen,
  };
}

function cache(record: UserRecord): UserRecord {
  userCache.set(record.userId, record);
  return record;
}

export interface AuthResult {
  user: UserRecord;
  /** Enregistrement complet en base (évite une deuxième requête lors de l'initialisation). */
  stored: StoredUser;
  /** Vrai lorsque cette connexion crée une toute nouvelle identité. */
  isNew: boolean;
}

/**
 * [MODIF] Résout un utilisateur à partir de son jeton d'appareil ou crée un compte invité (async).
 */
export async function authenticate(
  deviceToken: string | undefined,
  fallbackToken?: string,
): Promise<AuthResult> {
  const store = getStore();
  const cleanToken = typeof deviceToken === 'string' ? deviceToken.trim() : '';
  const cleanFallback = typeof fallbackToken === 'string' ? fallbackToken.trim() : '';

  if (cleanToken && cleanToken.length <= 128) {
    const existing = await store.getUserByToken(cleanToken);
    if (existing) {
      const isUnclaimed = !existing.username && !existing.firebaseUid;
      if (isUnclaimed && cleanFallback && cleanFallback !== cleanToken && cleanFallback.length <= 128) {
        const fallbackUser = await store.getUserByToken(cleanFallback);
        if (fallbackUser && (fallbackUser.username || fallbackUser.firebaseUid)) {
          await store.touchUser(fallbackUser.userId);
          const updated = { ...fallbackUser, lastSeen: Date.now() };
          return { user: cache(toRecord(updated)), stored: updated, isNew: false };
        }
      }
      await store.touchUser(existing.userId);
      const updated = { ...existing, lastSeen: Date.now() };
      const record = cache(toRecord(updated));
      return { user: record, stored: updated, isNew: false };
    }
  }

  if (cleanFallback && cleanFallback.length <= 128) {
    const fallbackUser = await store.getUserByToken(cleanFallback);
    if (fallbackUser) {
      await store.touchUser(fallbackUser.userId);
      const updated = { ...fallbackUser, lastSeen: Date.now() };
      return { user: cache(toRecord(updated)), stored: updated, isNew: false };
    }
  }

  const created = await store.createGuestUser({
    userId: randomUUID(),
    deviceToken: randomUUID(),
    displayName: '',
  });
  return { user: cache(toRecord(created)), stored: created, isNew: true };
}

/** [MODIF] Enregistre le pseudo du joueur après assainissement et modération (async). */
export async function setDisplayName(
  userId: string,
  displayName: string,
): Promise<{ ok: boolean; code?: ServerErrorCode; error?: string; displayName?: string }> {
  const check = validateCleanDisplayText(displayName, { maxLen: 20 });
  if (!check.ok) {
    return { ok: false, code: check.code, error: check.error };
  }
  const clean = check.value;
  const store = getStore();
  await store.setDisplayName(userId, clean);
  const cached = userCache.get(userId);
  if (cached) {
    cached.displayName = clean;
    cached.lastSeen = Date.now();
  }
  return { ok: true, displayName: clean };
}

export async function getUser(userId: string): Promise<UserRecord | undefined> {
  const cached = userCache.get(userId);
  if (cached) return cached;
  const stored = await getStore().getUserById(userId);
  return stored ? cache(toRecord(stored)) : undefined;
}

export interface AccountStatus {
  userId: string;
  playerTag: string;
  displayName: string;
  /** Vrai dès que l'utilisateur a défini un identifiant + mot de passe ou lié Google/E-mail. */
  claimed: boolean;
  username: string | null;
  email: string | null;
  hasFirebase: boolean;
  avatarUrl: string | null;
  cardBack: CardBackId;
  preferredTableTheme: TableTheme | null;
  skin: SkinId;
  nameStyle: NameStyleId;
  playerTitle: PlayerTitleId;
  avatarFrame: AvatarFrameId;
  battleBanner: BattleBannerId;
  battleStat: BattleStatId;
  trickFx: TrickFxId;
  achievements: AchievementId[];
  purchasedCosmetics: string[];
}

/** [MODIF] Résumé léger du compte pour l'écran de profil (async). */
export async function getAccountStatus(userId: string): Promise<AccountStatus | null> {
  const stored = await getStore().getUserById(userId);
  if (!stored) return null;
  return {
    userId: stored.userId,
    playerTag: stored.playerTag,
    displayName: stored.displayName,
    claimed: stored.username !== null || Boolean(stored.firebaseUid),
    username: stored.username,
    email: stored.email ?? null,
    hasFirebase: Boolean(stored.firebaseUid),
    avatarUrl: stored.avatarUrl ?? null,
    cardBack: stored.cardBack ?? DEFAULT_CARD_BACK,
    preferredTableTheme: stored.preferredTableTheme ?? null,
    skin: stored.skin ?? DEFAULT_SKIN,
    nameStyle: stored.nameStyle ?? DEFAULT_NAME_STYLE,
    playerTitle: stored.playerTitle ?? DEFAULT_PLAYER_TITLE,
    avatarFrame: stored.avatarFrame ?? DEFAULT_AVATAR_FRAME,
    battleBanner: stored.battleBanner ?? DEFAULT_BATTLE_BANNER,
    battleStat: stored.battleStat ?? DEFAULT_BATTLE_STAT,
    trickFx: stored.trickFx ?? DEFAULT_TRICK_FX,
    achievements: stored.achievements ?? [],
    purchasedCosmetics: stored.purchasedCosmetics ?? [],
  };
}

export async function getStats(userId: string): Promise<StoredStats> {
  return getStore().getStats(userId);
}

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,20}$/;

export interface ClaimResult {
  ok: boolean;
  code?: ServerErrorCode;
  error?: string;
  account?: AccountStatus;
}

/**
 * Associe un identifiant + mot de passe au compte invité courant.
 */
export async function claimAccount(
  userId: string,
  username: string,
  password: string,
): Promise<ClaimResult> {
  const store = getStore();
  const trimmed = username.trim();

  if (!USERNAME_RE.test(trimmed)) {
    return {
      ok: false,
      code: 'INVALID_ACTION',
      error: "Nom d'utilisateur invalide (3–20 caractères : lettres, chiffres, . _ -).",
    };
  }
  if (isReservedDisplayName(trimmed)) {
    return {
      ok: false,
      code: 'NAME_RESERVED',
      error: "Ce nom d'utilisateur est réservé par l’équipe.",
    };
  }
  if (containsProfanity(trimmed)) {
    return {
      ok: false,
      code: 'NAME_PROFANITY',
      error: "Ce nom d'utilisateur contient un terme inapproprié.",
    };
  }
  if (password.length < 8) {
    return { ok: false, code: 'INVALID_ACTION', error: 'Mot de passe trop court (8 caractères minimum).' };
  }
  if (password.length > 128) {
    return { ok: false, code: 'INVALID_ACTION', error: 'Mot de passe trop long (128 caractères maximum).' };
  }

  const current = await store.getUserById(userId);
  if (!current) {
    return { ok: false, code: 'AUTH_FAILED', error: 'Compte introuvable.' };
  }
  if (current.username) {
    return { ok: false, error: 'Ce compte possède déjà des identifiants.' };
  }

  const taken = await store.getUserByUsername(trimmed);
  if (taken && taken.userId !== userId) {
    return { ok: false, error: "Ce nom d'utilisateur est déjà pris." };
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    await store.setCredentials(userId, trimmed, passwordHash);
  } catch {
    return { ok: false, error: "Ce nom d'utilisateur est déjà pris." };
  }

  userCache.delete(userId);
  return { ok: true, account: (await getAccountStatus(userId)) ?? undefined };
}

export interface LoginResult {
  ok: boolean;
  code?: ServerErrorCode;
  error?: string;
  userId?: string;
  deviceToken?: string;
  displayName?: string;
  stored?: StoredUser;
  account?: AccountStatus;
}

/**
 * Connexion à un compte existant via identifiant + mot de passe.
 */
export async function loginAccount(
  username: string,
  password: string,
): Promise<LoginResult> {
  if (password.length > 128) {
    return { ok: false, code: 'AUTH_FAILED', error: 'Identifiants incorrects.' };
  }

  const store = getStore();
  const user = await store.getUserByUsername(username.trim());

  // Comparaison systématique pour éviter l'énumération des comptes par chronométrage.
  const hash = user?.passwordHash ?? '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv';
  const valid = await bcrypt.compare(password, hash);

  if (!user || !user.passwordHash || !valid) {
    return { ok: false, code: 'AUTH_FAILED', error: 'Identifiants incorrects.' };
  }

  if (isUserBanned(user)) {
    return {
      ok: false,
      code: 'ACCOUNT_BANNED',
      error: formatBanMessage(user),
    };
  }

  await store.touchUser(user.userId);
  userCache.delete(user.userId);

  return {
    ok: true,
    userId: user.userId,
    deviceToken: user.deviceToken,
    displayName: user.displayName,
    stored: user,
    account: (await getAccountStatus(user.userId)) ?? undefined,
  };
}

function candidateDisplayNameFromToken(decoded: VerifiedFirebaseToken): string {
  if (decoded.name) {
    const check = validateCleanDisplayText(decoded.name, { maxLen: 20 });
    if (check.ok) return check.value;
  }
  if (decoded.email) {
    const localPart = decoded.email.split('@')[0] ?? '';
    const check = validateCleanDisplayText(localPart, { maxLen: 20 });
    if (check.ok) return check.value;
  }
  return '';
}

async function finishFirebaseLogin(userId: string): Promise<LoginResult> {
  const store = getStore();
  const fresh = await store.getUserById(userId);
  if (!fresh) {
    return { ok: false, code: 'AUTH_FAILED', error: 'Compte introuvable.' };
  }
  if (isUserBanned(fresh)) {
    return {
      ok: false,
      code: 'ACCOUNT_BANNED',
      error: formatBanMessage(fresh),
    };
  }
  await store.touchUser(userId);
  userCache.delete(userId);
  return {
    ok: true,
    userId: fresh.userId,
    deviceToken: fresh.deviceToken,
    displayName: fresh.displayName,
    stored: fresh,
    account: (await getAccountStatus(fresh.userId)) ?? undefined,
  };
}

/**
 * Connecte un joueur via un jeton Firebase (Google ou E-mail/Mot de passe).
 * Préserve la session invitée courante si elle n'est liée à aucun autre compte Firebase.
 */
export async function loginOrLinkWithFirebase(
  currentUserId: string,
  decoded: VerifiedFirebaseToken,
): Promise<LoginResult> {
  const store = getStore();
  const cleanEmail = decoded.email ? decoded.email.trim().toLowerCase() : null;
  const candidateName = candidateDisplayNameFromToken(decoded);

  const candidateAvatar = (() => {
    if (!decoded.picture) return null;
    const res = validateAvatarUrl(decoded.picture);
    return res.ok ? res.value : null;
  })();

  const byUid = await store.getUserByFirebaseUid(decoded.uid);
  if (byUid) {
    if (cleanEmail && cleanEmail !== (byUid.email ?? null)) {
      const emailOwner = await store.getUserByEmail(cleanEmail);
      if (!emailOwner || emailOwner.userId === byUid.userId) {
        await store.setFirebaseIdentity(byUid.userId, decoded.uid, cleanEmail);
      }
    }
    if (!byUid.displayName && candidateName) {
      await store.setDisplayName(byUid.userId, candidateName);
    }
    if (!byUid.avatarUrl && candidateAvatar) {
      await store.setAvatarUrl(byUid.userId, candidateAvatar);
    }
    return finishFirebaseLogin(byUid.userId);
  }

  if (cleanEmail && decoded.emailVerified) {
    const byEmail = await store.getUserByEmail(cleanEmail);
    if (byEmail) {
      if (byEmail.firebaseUid && byEmail.firebaseUid !== decoded.uid) {
        return {
          ok: false,
          error: 'Cette adresse e-mail est déjà associée à un autre compte.',
        };
      }
      await store.setFirebaseIdentity(byEmail.userId, decoded.uid, cleanEmail);
      if (!byEmail.displayName && candidateName) {
        await store.setDisplayName(byEmail.userId, candidateName);
      }
      if (!byEmail.avatarUrl && candidateAvatar) {
        await store.setAvatarUrl(byEmail.userId, candidateAvatar);
      }
      return finishFirebaseLogin(byEmail.userId);
    }
  }

  if (cleanEmail) {
    const emailOwner = await store.getUserByEmail(cleanEmail);
    if (emailOwner && emailOwner.userId !== currentUserId) {
      return {
        ok: false,
        error: 'Cette adresse e-mail est déjà utilisée par un autre compte.',
      };
    }
  }

  const current = await store.getUserById(currentUserId);
  if (current && !current.firebaseUid) {
    try {
      await store.setFirebaseIdentity(current.userId, decoded.uid, cleanEmail);
    } catch {
      return { ok: false, error: 'Impossible de lier ce compte pour le moment.' };
    }
    if (!current.displayName && candidateName) {
      await store.setDisplayName(current.userId, candidateName);
    }
    if (!current.avatarUrl && candidateAvatar) {
      await store.setAvatarUrl(current.userId, candidateAvatar);
    }
    return finishFirebaseLogin(current.userId);
  }

  const created = await store.createGuestUser({
    userId: randomUUID(),
    deviceToken: randomUUID(),
    displayName: candidateName,
  });
  try {
    await store.setFirebaseIdentity(created.userId, decoded.uid, cleanEmail);
    if (candidateAvatar) {
      await store.setAvatarUrl(created.userId, candidateAvatar);
    }
  } catch {
    await store.deleteUser(created.userId);
    return { ok: false, error: 'Impossible de créer ce compte pour le moment.' };
  }
  return finishFirebaseLogin(created.userId);
}

/**
 * Restaure les stats, le pseudo, les cosmétiques et l'avatar d'un compte Firebase
 * depuis son snapshot Firestore vérifié (utile après redémarrage ou rotation DB).
 */
export async function restoreFirebaseProfile(
  userId: string,
  decoded: VerifiedFirebaseToken,
  snapshot: ProfileRestoreInput,
): Promise<{ user: StoredUser; stats: StoredStats } | null> {
  const store = getStore();
  const current = await store.getUserById(userId);
  if (!current || current.firebaseUid !== decoded.uid) {
    return null;
  }
  const restored = await store.restoreProfileSnapshot(userId, snapshot);
  if (restored) {
    cache(toRecord(restored.user));
  }
  return restored;
}

/**
 * [MODIF] Supprime définitivement le compte et toutes ses données persistées (droit à l'effacement).
 */
export async function deleteAccount(userId: string): Promise<boolean> {
  userCache.delete(userId);
  return getStore().deleteUser(userId);
}

/** Associe une connexion socket à un userId (dans les deux sens). */
export function bindSocket(socketId: string, userId: string): void {
  socketToUser.set(socketId, userId);
  userToSocket.set(userId, socketId);
}

/** Réaffecte une socket vers un autre userId (après login ou suppression). */
export function rebindSocket(socketId: string, newUserId: string): void {
  const previous = socketToUser.get(socketId);
  if (previous && userToSocket.get(previous) === socketId) {
    userToSocket.delete(previous);
  }
  bindSocket(socketId, newUserId);
}

/** Détache une socket à la déconnexion. */
export function unbindSocket(socketId: string): void {
  const userId = socketToUser.get(socketId);
  socketToUser.delete(socketId);
  if (userId && userToSocket.get(userId) === socketId) {
    userToSocket.delete(userId);
  }
}

export function getUserIdBySocket(socketId: string): string | undefined {
  return socketToUser.get(socketId);
}

export function getSocketIdByUser(userId: string): string | undefined {
  return userToSocket.get(userId);
}
