import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(app);
firebaseAuth.languageCode = 'fr';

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
    const credential = await signInWithPopup(firebaseAuth, googleProvider);
    return await credential.user.getIdToken();
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signInWithEmail(email: string, password: string): Promise<string> {
  try {
    const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
    return await credential.user.getIdToken();
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function registerWithEmail(email: string, password: string): Promise<string> {
  try {
    const credential = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
    return await credential.user.getIdToken();
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function resetPasswordByEmail(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(firebaseAuth, email.trim());
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signOutFirebase(): Promise<void> {
  try {
    await signOut(firebaseAuth);
  } catch {
    /* Ignorer si déjà déconnecté */
  }
}

export async function deleteFirebaseAuthUser(): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!user) return;
  try {
    await deleteUser(user);
  } catch {
    await signOutFirebase();
  }
}
