const DEVICE_TOKEN_KEY = 'lamappe_device_token';
const USER_ID_KEY = 'lamappe_user_id';
const PLAYER_NAME_KEY = 'lamappe_player_name';
const IDB_NAME = 'lamappe_identity_db';
const IDB_STORE = 'session';
const IDB_KEY = 'current';
const IDB_TIMEOUT_MS = 180;

export function readLocalPlayerName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(PLAYER_NAME_KEY) ?? '').slice(0, 20);
  } catch {
    return '';
  }
}

export function persistLocalPlayerName(name: string): void {
  if (typeof window === 'undefined') return;
  const clean = name.trim().slice(0, 20);
  try {
    if (clean) {
      window.localStorage.setItem(PLAYER_NAME_KEY, clean);
    } else {
      window.localStorage.removeItem(PLAYER_NAME_KEY);
    }
  } catch {
    /* stockage local indisponible */
  }
}

export function clearLocalPlayerName(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PLAYER_NAME_KEY);
  } catch {
    /* stockage local indisponible */
  }
}

interface StoredIdentityRecord {
  deviceToken: string;
  userId: string;
  updatedAt: number;
}

function openIdentityDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, IDB_TIMEOUT_MS);

    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(req.result);
      };
      req.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      };
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

async function readIdbIdentity(): Promise<StoredIdentityRecord | null> {
  const db = await openIdentityDb();
  if (!db) return null;
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      db.close();
      resolve(null);
    }, IDB_TIMEOUT_MS);

    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        const val = req.result as Partial<StoredIdentityRecord> | undefined;
        db.close();
        if (val && typeof val.deviceToken === 'string' && typeof val.userId === 'string') {
          resolve({
            deviceToken: val.deviceToken,
            userId: val.userId,
            updatedAt: typeof val.updatedAt === 'number' ? val.updatedAt : Date.now(),
          });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        db.close();
        resolve(null);
      };
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        db.close();
        resolve(null);
      }
    }
  });
}

async function writeIdbIdentity(deviceToken: string, userId: string): Promise<void> {
  const db = await openIdentityDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put({ deviceToken, userId, updatedAt: Date.now() }, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function deleteIdbIdentity(): Promise<void> {
  const db = await openIdentityDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function readLocalDeviceToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(DEVICE_TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function loadPersistedDeviceToken(): Promise<string | null> {
  const local = readLocalDeviceToken();
  if (local) return local;

  const idbRecord = await readIdbIdentity();
  if (!idbRecord?.deviceToken) return null;

  try {
    window.localStorage.setItem(DEVICE_TOKEN_KEY, idbRecord.deviceToken);
    window.localStorage.setItem(USER_ID_KEY, idbRecord.userId);
  } catch {
    /* stockage local indisponible */
  }
  return idbRecord.deviceToken;
}

export function persistIdentityLocally(deviceToken: string, userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEVICE_TOKEN_KEY, deviceToken);
    window.localStorage.setItem(USER_ID_KEY, userId);
  } catch {
    /* stockage local indisponible */
  }
  void writeIdbIdentity(deviceToken, userId);
}

export function clearIdentityLocally(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(DEVICE_TOKEN_KEY);
    window.localStorage.removeItem(USER_ID_KEY);
    window.localStorage.removeItem(PLAYER_NAME_KEY);
  } catch {
    /* stockage local indisponible */
  }
  void deleteIdbIdentity();
}

export async function syncSessionCookie(serverUrl: string, deviceToken: string): Promise<void> {
  if (typeof window === 'undefined' || !deviceToken) return;
  try {
    const endpoint = new URL('/api/session', serverUrl).toString();
    await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceToken }),
      keepalive: true,
    });
  } catch {
    /* La session reste persistée en localStorage / IndexedDB */
  }
}

export async function clearSessionCookie(serverUrl: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const endpoint = new URL('/api/session/clear', serverUrl).toString();
    await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
    });
  } catch {
    /* Ignorer si hors ligne */
  }
}
