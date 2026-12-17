import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  sanitizeCloudProfileInput,
  type CloudProfileSnapshot,
} from './cloudProfileLogic';

export type { CloudProfileSnapshot, CloudSeasonMeta } from './cloudProfileLogic';
export {
  buildCloudSnapshotFromState,
  computeCloudSnapshotHash,
  expandCloudSeasonMetaToServer,
  hasCustomCosmetics,
  sanitizeCloudProfileInput,
  sanitizeDailyMeta,
  shouldRestoreCloudToServer,
} from './cloudProfileLogic';

const CURRENT_PROFILE_KEYS = new Set<string>([
  'ownerId',
  'playerTag',
  'displayName',
  'gamesPlayed',
  'wins',
  'losses',
  'triple7Wins',
  'dumpAllWins',
  'elo',
  'xp',
  'level',
  'trophies',
  'coins',
  'shards',
  'packMeta',
  'seasonMeta',
  'dailyMeta',
  'cardBack',
  'preferredTableTheme',
  'skin',
  'nameStyle',
  'playerTitle',
  'avatarFrame',
  'battleBanner',
  'battleStat',
  'trickFx',
  'achievements',
  'purchasedCosmetics',
  'friends',
  'createdAt',
  'updatedAt',
]);

const knownExistingProfiles = new Set<string>();
const knownCreatedAt = new Map<string, Timestamp>();
const schemaCleanProfiles = new Set<string>();
const knownExistingAvatars = new Set<string>();

// Single-flight write serialization per UID so rapid consecutive flushes never
// race or drop the latest snapshot.
const inFlightProfileSaves = new Map<string, Promise<void>>();
const queuedProfileSnapshots = new Map<string, CloudProfileSnapshot>();

function isNotFoundFirestoreError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  return code === 'not-found' || code.endsWith('/not-found');
}

function isPermissionDeniedFirestoreError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  return code === 'permission-denied' || code.endsWith('/permission-denied');
}

function extractValidTimestamp(value: unknown): Timestamp | null {
  if (value instanceof Timestamp) return value;
  if (
    value &&
    typeof value === 'object' &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return value as Timestamp;
  }
  return null;
}

function hasExactCurrentSchema(rawData: Record<string, unknown> | undefined): boolean {
  if (!rawData) return false;
  const keys = Object.keys(rawData);
  if (keys.length !== CURRENT_PROFILE_KEYS.size) return false;
  for (const k of keys) {
    if (!CURRENT_PROFILE_KEYS.has(k)) return false;
  }
  return extractValidTimestamp(rawData.createdAt) !== null;
}

export function clearCloudProfileCache(uid?: string): void {
  if (uid) {
    knownExistingProfiles.delete(uid);
    knownCreatedAt.delete(uid);
    schemaCleanProfiles.delete(uid);
    knownExistingAvatars.delete(uid);
    queuedProfileSnapshots.delete(uid);
    return;
  }
  knownExistingProfiles.clear();
  knownCreatedAt.clear();
  schemaCleanProfiles.clear();
  knownExistingAvatars.clear();
  queuedProfileSnapshots.clear();
}

function sanitizeAvatarUrlForCloud(avatarUrl: string | null): string {
  if (typeof avatarUrl !== 'string') return '';
  const trimmed = avatarUrl.trim().slice(0, 80_000);
  if (!trimmed) return '';
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  if (
    trimmed.startsWith('https://lh3.googleusercontent.com/') &&
    trimmed.length <= 512 &&
    !/[\s<>"'`\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

function buildProfileUpdateFields(clean: CloudProfileSnapshot) {
  return {
    playerTag: clean.playerTag,
    displayName: clean.displayName,
    gamesPlayed: clean.gamesPlayed,
    wins: clean.wins,
    losses: clean.losses,
    triple7Wins: clean.triple7Wins,
    dumpAllWins: clean.dumpAllWins,
    elo: clean.elo,
    xp: clean.xp,
    level: clean.level,
    trophies: clean.trophies,
    coins: clean.coins,
    shards: clean.shards,
    packMeta: clean.packMeta,
    seasonMeta: clean.seasonMeta,
    dailyMeta: clean.dailyMeta,
    cardBack: clean.cardBack,
    preferredTableTheme: clean.preferredTableTheme,
    skin: clean.skin,
    nameStyle: clean.nameStyle,
    playerTitle: clean.playerTitle,
    avatarFrame: clean.avatarFrame,
    battleBanner: clean.battleBanner,
    battleStat: clean.battleStat,
    trickFx: clean.trickFx,
    achievements: clean.achievements,
    purchasedCosmetics: clean.purchasedCosmetics,
    friends: clean.friends,
    updatedAt: serverTimestamp(),
  };
}

export async function loadCloudProfile(uid: string): Promise<CloudProfileSnapshot | null> {
  if (!uid) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) {
      knownExistingProfiles.delete(uid);
      knownCreatedAt.delete(uid);
      schemaCleanProfiles.delete(uid);
      return null;
    }
    const rawData = snap.data() as Record<string, unknown>;
    knownExistingProfiles.add(uid);
    const createdAtTs = extractValidTimestamp(rawData.createdAt);
    if (createdAtTs) {
      knownCreatedAt.set(uid, createdAtTs);
    } else {
      knownCreatedAt.delete(uid);
    }
    if (hasExactCurrentSchema(rawData)) {
      schemaCleanProfiles.add(uid);
    } else {
      schemaCleanProfiles.delete(uid);
    }
    return sanitizeCloudProfileInput(
      uid,
      rawData as Partial<Record<keyof CloudProfileSnapshot, unknown>>,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function performSaveCloudProfile(
  uid: string,
  snapshot: CloudProfileSnapshot,
): Promise<void> {
  const clean = sanitizeCloudProfileInput(uid, snapshot);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const writeFullCleanDoc = async (preservedCreatedAt: Timestamp | null) => {
    await setDoc(ref, {
      ...clean,
      createdAt: preservedCreatedAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    knownExistingProfiles.add(uid);
    schemaCleanProfiles.add(uid);
    if (preservedCreatedAt) {
      knownCreatedAt.set(uid, preservedCreatedAt);
    }
  };

  try {
    if (knownExistingProfiles.has(uid) && schemaCleanProfiles.has(uid)) {
      try {
        await updateDoc(ref, buildProfileUpdateFields(clean));
        return;
      } catch (err) {
        if (!isNotFoundFirestoreError(err) && !isPermissionDeniedFirestoreError(err)) {
          throw err;
        }
        knownExistingProfiles.delete(uid);
        schemaCleanProfiles.delete(uid);
      }
    }

    if (knownExistingProfiles.has(uid) && knownCreatedAt.has(uid)) {
      await writeFullCleanDoc(knownCreatedAt.get(uid) ?? null);
      return;
    }

    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await writeFullCleanDoc(null);
      return;
    }

    const existingCreatedAt = extractValidTimestamp(existing.data()?.createdAt);
    if (hasExactCurrentSchema(existing.data() as Record<string, unknown>)) {
      if (existingCreatedAt) knownCreatedAt.set(uid, existingCreatedAt);
      knownExistingProfiles.add(uid);
      schemaCleanProfiles.add(uid);
      await updateDoc(ref, buildProfileUpdateFields(clean));
      return;
    }

    // Legacy document or missing/invalid createdAt: perform full non-merged setDoc
    // to strip deprecated keys and migrate cleanly to the current schema.
    await writeFullCleanDoc(existingCreatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudProfile(
  uid: string,
  snapshot: CloudProfileSnapshot,
): Promise<void> {
  if (!uid) return;
  queuedProfileSnapshots.set(uid, snapshot);

  const active = inFlightProfileSaves.get(uid);
  if (active) {
    return active;
  }

  const runner = (async () => {
    try {
      while (queuedProfileSnapshots.has(uid)) {
        const nextSnapshot = queuedProfileSnapshots.get(uid)!;
        queuedProfileSnapshots.delete(uid);
        await performSaveCloudProfile(uid, nextSnapshot);
      }
    } finally {
      inFlightProfileSaves.delete(uid);
    }
  })();

  inFlightProfileSaves.set(uid, runner);
  return runner;
}

export async function loadCloudAvatar(uid: string): Promise<string | null> {
  if (!uid) return null;
  const path = `users/${uid}/media/avatar`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'media', 'avatar'));
    if (!snap.exists()) {
      knownExistingAvatars.delete(uid);
      return null;
    }
    knownExistingAvatars.add(uid);
    const raw = snap.data()?.avatarUrl;
    return typeof raw === 'string' && raw.length > 0 ? raw : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudAvatar(
  uid: string,
  avatarUrl: string | null,
  fallbackProfile?: CloudProfileSnapshot,
): Promise<void> {
  if (!uid) return;
  const cleanUrl = sanitizeAvatarUrlForCloud(avatarUrl);
  const path = `users/${uid}/media/avatar`;
  const userRef = doc(db, 'users', uid);
  const mediaRef = doc(db, 'users', uid, 'media', 'avatar');

  try {
    if (!knownExistingProfiles.has(uid)) {
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists()) {
        const seed = sanitizeCloudProfileInput(uid, fallbackProfile ?? {});
        await setDoc(userRef, {
          ...seed,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        schemaCleanProfiles.add(uid);
      }
      knownExistingProfiles.add(uid);
    }

    if (knownExistingAvatars.has(uid)) {
      try {
        await updateDoc(mediaRef, {
          avatarUrl: cleanUrl,
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (err) {
        if (!isNotFoundFirestoreError(err)) throw err;
        knownExistingAvatars.delete(uid);
      }
    }

    const existing = await getDoc(mediaRef);
    if (!existing.exists()) {
      await setDoc(mediaRef, {
        ownerId: uid,
        avatarUrl: cleanUrl,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(mediaRef, {
        avatarUrl: cleanUrl,
        updatedAt: serverTimestamp(),
      });
    }
    knownExistingAvatars.add(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudProfile(uid: string): Promise<void> {
  if (!uid) return;
  clearCloudProfileCache(uid);
  try {
    await deleteDoc(doc(db, 'users', uid, 'media', 'avatar')).catch(() => undefined);
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}
