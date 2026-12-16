import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

export interface VerifiedFirebaseToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  picture?: string | null;
}

let cachedProjectId: string | null | undefined;

function resolveFirebaseProjectId(): string | null {
  if (cachedProjectId !== undefined) return cachedProjectId;

  const envId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (envId) {
    cachedProjectId = envId;
    return cachedProjectId;
  }

  const rawId =
    firebaseConfig && typeof firebaseConfig.projectId === 'string'
      ? firebaseConfig.projectId.trim()
      : '';
  if (rawId && rawId !== 'remixed-project-id') {
    cachedProjectId = rawId;
    return cachedProjectId;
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
