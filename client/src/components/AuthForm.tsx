import { FormEvent, useState } from 'react';
import {
  registerWithEmail,
  resetPasswordByEmail,
  signInWithEmail,
  signInWithGoogle,
} from '../firebase';
import { IconGoogle, IconMail } from './Icons';

interface AuthFormProps {
  connected: boolean;
  isClaimed: boolean;
  serverError: string | null;
  onClearServerError: () => void;
  onFirebaseIdToken: (idToken: string) => Promise<boolean>;
  onClaimLegacy?: (username: string, password: string) => Promise<boolean>;
  onLoginLegacy?: (username: string, password: string) => Promise<boolean>;
  onSuccess?: (message: string) => void;
  onCancel?: () => void;
}

type EmailMode = 'login' | 'register';
type LegacyMode = 'login' | 'claim';

export function AuthForm({
  connected,
  isClaimed,
  serverError,
  onClearServerError,
  onFirebaseIdToken,
  onClaimLegacy,
  onLoginLegacy,
  onSuccess,
  onCancel,
}: AuthFormProps) {
  const [emailMode, setEmailMode] = useState<EmailMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'google' | 'email' | 'reset' | 'legacy' | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [showLegacy, setShowLegacy] = useState(false);
  const [legacyMode, setLegacyMode] = useState<LegacyMode>('login');
  const [legacyUsername, setLegacyUsername] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');

  const disabled = !connected || busy !== null;
  const shownError = localError || serverError;

  const clearFeedback = () => {
    setLocalError(null);
    setInfo(null);
    onClearServerError();
  };

  const handleGoogle = async () => {
    if (disabled) return;
    clearFeedback();
    setBusy('google');
    try {
      const idToken = await signInWithGoogle();
      const ok = await onFirebaseIdToken(idToken);
      if (ok) {
        onSuccess?.('Compte Google connecté. Votre progression est synchronisée.');
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Connexion Google impossible.');
    } finally {
      setBusy(null);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) return;
    if (emailMode === 'register' && password.length < 6) {
      setLocalError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    clearFeedback();
    setBusy('email');
    try {
      const idToken =
        emailMode === 'register'
          ? await registerWithEmail(cleanEmail, password)
          : await signInWithEmail(cleanEmail, password);
      const ok = await onFirebaseIdToken(idToken);
      if (ok) {
        setPassword('');
        onSuccess?.(
          emailMode === 'register'
            ? 'Compte créé et connecté. Votre progression est sauvegardée.'
            : 'Compte connecté sur cet appareil.',
        );
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Connexion par e-mail impossible.');
    } finally {
      setBusy(null);
    }
  };

  const handlePasswordReset = async () => {
    if (disabled) return;
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setLocalError('Saisissez d’abord votre adresse e-mail ci-dessus.');
      return;
    }
    clearFeedback();
    setBusy('reset');
    try {
      await resetPasswordByEmail(cleanEmail);
      setInfo(`Un e-mail de réinitialisation a été envoyé à ${cleanEmail}.`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setBusy(null);
    }
  };

  const handleLegacySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    const trimmedUser = legacyUsername.trim();
    if (!trimmedUser || !legacyPassword) return;
    clearFeedback();
    setBusy('legacy');
    try {
      const fn = legacyMode === 'claim' ? onClaimLegacy : onLoginLegacy;
      if (!fn) return;
      const ok = await fn(trimmedUser, legacyPassword);
      if (ok) {
        setLegacyPassword('');
        onSuccess?.(
          legacyMode === 'claim'
            ? 'Identifiant enregistré sur ce compte.'
            : 'Compte restauré sur cet appareil.',
        );
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-3.5 animate-fade-in">
      {info && (
        <div
          role="status"
          className="px-3.5 py-2.5 rounded-xl text-xs bg-emerald-500/12 border border-emerald-400/35 text-emerald-200 animate-pop-in"
        >
          {info}
        </div>
      )}

      {shownError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-xs bg-rose-500/12 border border-rose-500/35 text-rose-200 animate-pop-in"
        >
          <span>{shownError}</span>
          <button
            type="button"
            onClick={clearFeedback}
            className="shrink-0 underline hover:text-white"
          >
            Fermer
          </button>
        </div>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={() => void handleGoogle()}
        className="w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold bg-white text-slate-900 hover:bg-slate-100 transition flex items-center justify-center gap-2.5 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <IconGoogle className="w-4 h-4 shrink-0" />
        <span>{busy === 'google' ? 'Connexion avec Google…' : 'Continuer avec Google'}</span>
      </button>

      <div className="flex items-center gap-3 text-[0.7rem] uppercase tracking-wider text-[#8D98A8]">
        <span className="h-px flex-1 bg-white/10" aria-hidden />
        <span>ou par e-mail</span>
        <span className="h-px flex-1 bg-white/10" aria-hidden />
      </div>

      <div className="grid grid-cols-2 gap-1 seg-track">
        {(
          [
            ['login', 'Connexion'],
            ['register', 'Créer un compte'],
          ] as const
        ).map(([modeId, label]) => (
          <button
            key={modeId}
            type="button"
            data-active={emailMode === modeId}
            onClick={() => {
              clearFeedback();
              setEmailMode(modeId);
            }}
            className="seg-btn min-h-[38px] py-1.5 px-2 text-xs"
          >
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={handleEmailSubmit} className="flex flex-col gap-2.5">
        <label className="flex flex-col gap-1">
          <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-[#8D98A8]">
            Adresse e-mail
          </span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            placeholder="vous@exemple.com"
            className="px-4 py-2.5 rounded-xl bg-[#11131B] border border-white/10 text-sm text-slate-50 placeholder:text-slate-500 outline-none focus:border-[#00D4FF]"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-[#8D98A8]">
            Mot de passe
          </span>
          <input
            type="password"
            required
            minLength={emailMode === 'register' ? 6 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={emailMode === 'register' ? 'new-password' : 'current-password'}
            placeholder={
              emailMode === 'register' ? '6 caractères minimum' : 'Votre mot de passe'
            }
            className="px-4 py-2.5 rounded-xl bg-[#11131B] border border-white/10 text-sm text-slate-50 placeholder:text-slate-500 outline-none focus:border-[#00D4FF]"
          />
        </label>

        {emailMode === 'login' && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={disabled}
              onClick={() => void handlePasswordReset()}
              className="text-[0.72rem] text-[#00D4FF] hover:underline disabled:opacity-40"
            >
              {busy === 'reset' ? 'Envoi…' : 'Mot de passe oublié ?'}
            </button>
          </div>
        )}

        <div className="flex gap-2.5 pt-1">
          {onCancel && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={onCancel}
              className="btn-secondary min-h-[44px] px-4 rounded-xl text-sm"
            >
              Annuler
            </button>
          )}
          <button
            type="submit"
            disabled={disabled || !email.trim() || !password}
            className="btn-primary flex-1 min-h-[44px] px-4 rounded-xl text-sm"
          >
            <IconMail className="w-4 h-4 shrink-0" />
            <span>
              {busy === 'email'
                ? 'Patientez…'
                : emailMode === 'register'
                  ? 'Créer avec cet e-mail'
                  : 'Se connecter'}
            </span>
          </button>
        </div>
      </form>

      {(onClaimLegacy || onLoginLegacy) && (
        <div className="pt-2 border-t border-white/8">
          <button
            type="button"
            onClick={() => {
              clearFeedback();
              setShowLegacy((v) => !v);
            }}
            className="text-xs text-[#8D98A8] hover:text-slate-100 underline-offset-4 hover:underline"
          >
            {showLegacy
              ? 'Masquer l’identifiant classique'
              : 'Connexion par identifiant classique (@pseudo)'}
          </button>

          {showLegacy && (
            <form
              onSubmit={handleLegacySubmit}
              className="mt-3 studio-subcard p-3.5 flex flex-col gap-2.5 animate-fade-in"
            >
              {!isClaimed && onClaimLegacy && onLoginLegacy && (
                <div className="grid grid-cols-2 gap-1 seg-track">
                  {(
                    [
                      ['login', 'Se connecter'],
                      ['claim', 'Créer @pseudo'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      data-active={legacyMode === id}
                      onClick={() => setLegacyMode(id)}
                      className="seg-btn py-1.5 text-xs"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <input
                value={legacyUsername}
                onChange={(e) => setLegacyUsername(e.target.value)}
                maxLength={20}
                autoComplete="username"
                placeholder="Identifiant (3 à 20 caractères)"
                className="px-3.5 py-2.5 rounded-xl bg-[#11131B] border border-white/10 text-sm text-slate-50 placeholder:text-slate-500 outline-none focus:border-[#00D4FF]"
              />
              <input
                type="password"
                value={legacyPassword}
                onChange={(e) => setLegacyPassword(e.target.value)}
                minLength={legacyMode === 'claim' ? 8 : undefined}
                autoComplete={legacyMode === 'claim' ? 'new-password' : 'current-password'}
                placeholder={
                  legacyMode === 'claim' ? 'Mot de passe (8 car. min.)' : 'Mot de passe'
                }
                className="px-3.5 py-2.5 rounded-xl bg-[#11131B] border border-white/10 text-sm text-slate-50 placeholder:text-slate-500 outline-none focus:border-[#00D4FF]"
              />
              <button
                type="submit"
                disabled={
                  disabled ||
                  !legacyUsername.trim() ||
                  !legacyPassword ||
                  (legacyMode === 'claim' && legacyPassword.length < 8)
                }
                className="btn-secondary min-h-[40px] rounded-xl text-xs"
              >
                {busy === 'legacy'
                  ? 'Patientez…'
                  : legacyMode === 'claim'
                    ? 'Enregistrer cet identifiant'
                    : 'Connexion classique'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
