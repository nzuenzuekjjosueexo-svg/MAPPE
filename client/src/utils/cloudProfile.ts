import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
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

export async function loadCloudProfile(uid: string): Promise<CloudProfileSnapshot | null> {
  if (!uid) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<Record<keyof CloudProfileSnapshot, unknown>>;
    return sanitizeCloudProfileInput(uid, data);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudProfile(
  uid: string,
  snapshot: CloudProfileSnapshot,
): Promise<void> {
  if (!uid) return;
  const clean = sanitizeCloudProfileInput(uid, snapshot);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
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
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudAvatar(uid: string): Promise<string | null> {
  if (!uid) return null;
  const path = `users/${uid}/media/avatar`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'media', 'avatar'));
    if (!snap.exists()) return null;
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
  const cleanUrl =
    typeof avatarUrl === 'string' ? avatarUrl.trim().slice(0, 80_000) : '';
  const path = `users/${uid}/media/avatar`;
  const userRef = doc(db, 'users', uid);
  const mediaRef = doc(db, 'users', uid, 'media', 'avatar');

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      const seed = sanitizeCloudProfileInput(uid, fallbackProfile ?? {});
      await setDoc(userRef, {
        ...seed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudProfile(uid: string): Promise<void> {
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'users', uid, 'media', 'avatar')).catch(() => undefined);
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}
