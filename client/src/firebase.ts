import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { isNativePlatform } from './utils/native';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(app);
firebaseAuth.languageCode = 'fr';
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: firebaseAuth.currentUser?.uid,
      email: firebaseAuth.currentUser?.email,
      emailVerified: firebaseAuth.currentUser?.emailVerified,
      isAnonymous: firebaseAuth.currentUser?.isAnonymous,
      tenantId: firebaseAuth.currentUser?.tenantId,
      providerInfo:
        firebaseAuth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (!isNativePlatform() && error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

const persistenceReady: Promise<void> = setPersistence(firebaseAuth, indexedDBLocalPersistence)
  .catch(() => setPersistence(firebaseAuth, browserLocalPersistence))
  .catch(() => undefined);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Adresse e-mail invalide.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou mot de passe incorrect.';
    case 'auth/email-already-in-use':
      return 'Un compte existe déjà avec cette adresse e-mail.';
    case 'auth/weak-password':
      return 'Mot de passe trop court (6 caractères minimum).';
    case 'auth/user-disabled':
      return 'Ce compte a été désactivé.';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Patientez quelques minutes avant de réessayer.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Connexion Google annulée.';
    case 'auth/popup-blocked':
      return 'La fenêtre Google a été bloquée par votre navigateur. Autorisez les pop-ups pour continuer.';
    case 'auth/operation-not-allowed':
      return 'Ce mode de connexion n’est pas encore activé dans Firebase Console (Authentication → Sign-in method).';
    case 'auth/unauthorized-domain':
      return 'Ce domaine n’est pas encore autorisé dans Firebase Console (Authentication → Settings → Authorized domains).';
    case 'auth/network-request-failed':
      return 'Erreur réseau. Vérifiez votre connexion et réessayez.';
    default:
      if (err instanceof Error && err.message) {
        return err.message;
      }
      return 'Impossible de finaliser la connexion pour le moment.';
  }
}

export async function signInWithGoogle(): Promise<string> {
  try {
    await persistenceReady;
    if (isNativePlatform()) {
      const nativeResult = await FirebaseAuthentication.signInWithGoogle();
      const idToken = nativeResult.credential?.idToken;
      if (!idToken) {
        throw new Error(
          'Connexion Google native indisponible : ajoutez google-services.json et votre empreinte SHA-1 dans Firebase Console.',
        );
      }
      const credential = GoogleAuthProvider.credential(idToken);
      const userCredential = await signInWithCredential(firebaseAuth, credential);
      return await userCredential.user.getIdToken();
    }
    const credential = await signInWithPopup(firebaseAuth, googleProvider);
    return await credential.user.getIdToken();
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signInWithEmail(email: string, password: string): Promise<string> {
  try {
    await persistenceReady;
    const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
    return await credential.user.getIdToken();
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function registerWithEmail(email: string, password: string): Promise<string> {
  try {
    await persistenceReady;
    const credential = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
    return await credential.user.getIdToken();
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function resetPasswordByEmail(email: string): Promise<void> {
  try {
    await persistenceReady;
    await sendPasswordResetEmail(firebaseAuth, email.trim());
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function getPendingRedirectToken(): Promise<string | null> {
  try {
    await persistenceReady;
    const result = await getRedirectResult(firebaseAuth);
    if (!result?.user) return null;
    return await result.user.getIdToken();
  } catch {
    return null;
  }
}

export async function getCurrentFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  try {
    await persistenceReady;
    if (typeof firebaseAuth.authStateReady === 'function') {
      await firebaseAuth.authStateReady();
    }
    const user = firebaseAuth.currentUser;
    if (!user) return null;
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export function subscribeFirebaseUser(listener: (user: User | null) => void): () => void {
  let active = true;
  let unsubscribe: (() => void) | null = null;

  void persistenceReady.then(() => {
    if (!active) return;
    unsubscribe = onAuthStateChanged(firebaseAuth, listener);
  });

  return () => {
    active = false;
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };
}

export async function signOutFirebase(): Promise<void> {
  try {
    await persistenceReady;
    if (isNativePlatform()) {
      await FirebaseAuthentication.signOut().catch(() => {});
    }
    await signOut(firebaseAuth);
  } catch {
    /* Ignorer si déjà déconnecté */
  }
}

export async function deleteFirebaseAuthUser(): Promise<void> {
  await persistenceReady;
  const user = firebaseAuth.currentUser;
  if (!user) return;
  try {
    await deleteUser(user);
  } catch {
    await signOutFirebase();
  }
}
