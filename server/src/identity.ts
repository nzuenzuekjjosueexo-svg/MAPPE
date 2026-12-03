import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getStore, type StoredStats, type StoredUser } from './db/index.js';

/**
 * Identity + account management for La Mappe.
 *
 * Phase 1: user records are now **persisted in SQLite** (see {@link getStore}),
 * so a returning device token restores the SAME userId AND displayName across
 * server restarts. A thin in-memory cache fronts the DB to keep the hot path
 * (every socket frame routes through `socket.data.userId`) allocation-light.
 *
 * Connection state — the socket<->user maps — stays in memory: it's inherently
 * volatile and rebuilt on every (re)connection.
 *
 * - `userId`     : stable identity across reconnects/reloads/restarts.
 * - `deviceToken`: opaque secret in browser localStorage; proves the device.
 * - `displayName`: last pseudo the user joined/created with (persisted).
 */
export interface UserRecord {
  userId: string;
  deviceToken: string;
  displayName: string;
  lastSeen: number;
}

const BCRYPT_ROUNDS = 10;

/** In-memory cache of persisted users (userId -> record). Write-through to DB. */
const userCache = new Map<string, UserRecord>();

/** socketId -> userId */
const socketToUser = new Map<string, string>();
/** userId -> socketId (current live connection, if any) */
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
  /** True when this connection minted a brand-new identity. */
  isNew: boolean;
}

/**
 * Resolves an existing user from a device token, or mints a fresh identity.
 * Persisted: a known token always restores the same userId + displayName, even
 * after a server restart. The caller persists `deviceToken`/`userId` client-side.
 */
export function authenticate(deviceToken: string | undefined): AuthResult {
  const store = getStore();

  if (deviceToken) {
    const existing = store.getUserByToken(deviceToken);
    if (existing) {
      store.touchUser(existing.userId);
      const record = cache(toRecord({ ...existing, lastSeen: Date.now() }));
      return { user: record, isNew: false };
    }
  }

  const created = store.createGuestUser({
    userId: randomUUID(),
    deviceToken: randomUUID(),
    displayName: '',
  });
  return { user: cache(toRecord(created)), isNew: true };
}

/** Records the pseudo the user last identified with (persisted). */
export function setDisplayName(userId: string, displayName: string): void {
  const store = getStore();
  store.setDisplayName(userId, displayName);
  const cached = userCache.get(userId);
  if (cached) {
    cached.displayName = displayName;
    cached.lastSeen = Date.now();
  }
}

export function getUser(userId: string): UserRecord | undefined {
  const cached = userCache.get(userId);
  if (cached) return cached;
  const stored = getStore().getUserById(userId);
  return stored ? cache(toRecord(stored)) : undefined;
}

export interface AccountStatus {
  userId: string;
  displayName: string;
  /** True once the user has set a username/password. */
  claimed: boolean;
  username: string | null;
}

/** Lightweight account summary for the client profile screen. */
export function getAccountStatus(userId: string): AccountStatus | null {
  const stored = getStore().getUserById(userId);
  if (!stored) return null;
  return {
    userId: stored.userId,
    displayName: stored.displayName,
    claimed: stored.username !== null,
    username: stored.username,
  };
}

export function getStats(userId: string): StoredStats {
  return getStore().getStats(userId);
}

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,20}$/;

export interface ClaimResult {
  ok: boolean;
  error?: string;
  account?: AccountStatus;
}

/**
 * Attaches a username + password to the CURRENT (guest) account. Optional —
 * guests keep working with zero friction. Validates format + uniqueness and
 * stores only a bcrypt hash (never the plaintext).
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
      error: "Nom d'utilisateur invalide (3–20 caractères : lettres, chiffres, . _ -).",
    };
  }
  if (password.length < 8) {
    return { ok: false, error: 'Mot de passe trop court (8 caractères minimum).' };
  }
  if (password.length > 128) {
    return { ok: false, error: 'Mot de passe trop long (128 caractères maximum).' };
  }

  const current = store.getUserById(userId);
  if (!current) {
    return { ok: false, error: 'Compte introuvable.' };
  }
  if (current.username) {
    return { ok: false, error: 'Ce compte possède déjà des identifiants.' };
  }

  const taken = store.getUserByUsername(trimmed);
  if (taken && taken.userId !== userId) {
    return { ok: false, error: "Ce nom d'utilisateur est déjà pris." };
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    store.setCredentials(userId, trimmed, passwordHash);
  } catch {
    return { ok: false, error: "Ce nom d'utilisateur est déjà pris." };
  }

  userCache.delete(userId);
  return { ok: true, account: getAccountStatus(userId) ?? undefined };
}

export interface LoginResult {
  ok: boolean;
  error?: string;
  /** Identity to adopt + persist client-side on success. */
  userId?: string;
  deviceToken?: string;
  displayName?: string;
  account?: AccountStatus;
}

/**
 * Logs into an existing claimed account from username + password. On success
 * the caller re-associates the current socket/device with the returned userId
 * (account recovery on a new device). Returns the userId + deviceToken so the
 * client can persist them and keep the identity across reloads.
 */
export async function loginAccount(
  username: string,
  password: string,
): Promise<LoginResult> {
  if (password.length > 128) {
    return { ok: false, error: 'Identifiants incorrects.' };
  }

  const store = getStore();
  const user = store.getUserByUsername(username.trim());

  // Constant-ish path: always run a hash compare to avoid trivial user enumeration.
  const hash = user?.passwordHash ?? '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv';
  const valid = await bcrypt.compare(password, hash);

  if (!user || !user.passwordHash || !valid) {
    return { ok: false, error: 'Identifiants incorrects.' };
  }

  store.touchUser(user.userId);
  userCache.delete(user.userId);

  return {
    ok: true,
    userId: user.userId,
    deviceToken: user.deviceToken,
    displayName: user.displayName,
    account: getAccountStatus(user.userId) ?? undefined,
  };
}

/** Binds a socket connection to a userId (both directions). */
export function bindSocket(socketId: string, userId: string): void {
  socketToUser.set(socketId, userId);
  userToSocket.set(userId, socketId);
}

/**
 * Re-points a socket at a different userId (used after login_account, when a
 * connection adopts a recovered identity). Clears any stale reverse mapping.
 */
export function rebindSocket(socketId: string, newUserId: string): void {
  const previous = socketToUser.get(socketId);
  if (previous && userToSocket.get(previous) === socketId) {
    userToSocket.delete(previous);
  }
  bindSocket(socketId, newUserId);
}

/**
 * Unbinds a socket. Only clears the userId->socket entry if it still points at
 * this socket (a newer connection may have already taken over).
 */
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
