import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface VerifiedFirebaseToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  picture?: string | null;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.resolve(__dirname, '..', '..', 'firebase-applet-config.json');

let cachedProjectId: string | null | undefined;

function resolveFirebaseProjectId(): string | null {
  if (cachedProjectId !== undefined) return cachedProjectId;

  const envId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (envId) {
    cachedProjectId = envId;
    return cachedProjectId;
  }

  try {
    const raw = readFileSync(CONFIG_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as { projectId?: unknown };
    const id = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
    if (id && id !== 'remixed-project-id') {
      cachedProjectId = id;
      return cachedProjectId;
    }
  } catch {
    /* Config absente ou illisible */
  }

  cachedProjectId = null;
  return null;
}

function getFirebaseAdminApp(): App | null {
  const projectId = resolveFirebaseProjectId();
  if (!projectId) return null;
  return getApps().length ? getApp() : initializeApp({ projectId });
}

export async function verifyFirebaseIdToken(
  idToken: string,
): Promise<VerifiedFirebaseToken | null> {
  if (typeof idToken !== 'string') return null;
  const trimmed = idToken.trim();
  if (!trimmed || trimmed.length > 8192) return null;

  const app = getFirebaseAdminApp();
  if (!app) return null;

  try {
    const decoded = await getAuth(app).verifyIdToken(trimmed);
    if (!decoded.uid) return null;
    const rawEmail = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
    const rawName = typeof decoded.name === 'string' ? decoded.name.trim() : '';
    const rawPicture = typeof decoded.picture === 'string' ? decoded.picture.trim() : '';
    return {
      uid: decoded.uid,
      email: rawEmail || null,
      emailVerified: Boolean(decoded.email_verified),
      name: rawName || null,
      picture: rawPicture || null,
    };
  } catch {
    return null;
  }
}
