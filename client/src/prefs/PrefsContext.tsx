import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ambientMusic } from '../audio/ambient';
import { sfx } from '../audio/sfx';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { haptics } from '../utils/haptics';
import {
  DEFAULT_PREFS,
  INTENSITY_MULT,
  PACE_MULT,
  PREFS_STORAGE_KEY,
  loadPrefs,
  savePrefs,
  type Prefs,
} from './prefs';

interface PrefsContextValue {
  prefs: Prefs;
  /** Fusion partielle : `setPrefs({ pace: 'cinema' })`. */
  setPrefs: (patch: Partial<Prefs>) => void;
  /** Remet tous les réglages à leur valeur par défaut. */
  resetPrefs: () => void;
  /** true si le système demande moins d'animations — court-circuite `pace`. */
  reducedMotion: boolean;
  /** Multiplicateur de durée effectif : 0 en mode animations réduites. */
  paceMult: number;
  /**
   * Multiplicateur d'effets festifs : 0 en mode animations réduites ou en
   * réglage « Sobre ». Les composants d'effets multiplient leur nombre de
   * particules par cette valeur ; à 0 ils ne montent tout simplement pas.
   */
  fxMult: number;
}

const PrefsContext = createContext<PrefsContextValue | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  // Initialiseur paresseux : le stockage n'est lu qu'une fois.
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const reducedMotion = useReducedMotion();

  // Persistance : un seul effet, déclenché par toute mutation.
  useEffect(() => {
    savePrefs(prefs);
  }, [prefs]);

  // Synchronise les autres onglets ouverts.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === PREFS_STORAGE_KEY) setPrefsState(loadPrefs());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Expose le rythme et la langue au document HTML (`html[lang]`, `html[data-pace]`).
  useEffect(() => {
    const root = document.documentElement;
    root.lang = prefs.locale;
    root.setAttribute('data-pace', prefs.pace);
    root.setAttribute('data-reduced-motion', reducedMotion ? 'true' : 'false');
    root.setAttribute('data-intensity', reducedMotion ? 'sober' : prefs.intensity);
    root.setAttribute('data-colorblind', prefs.fourColorSuits ? 'true' : 'false');
  }, [prefs.locale, prefs.pace, prefs.intensity, prefs.fourColorSuits, reducedMotion]);

  // Synchronisation vers les moteurs non-React.
  useEffect(() => {
    sfx.setEnabled(prefs.sound);
  }, [prefs.sound]);

  useEffect(() => {
    sfx.setVolume(prefs.volume);
  }, [prefs.volume]);

  useEffect(() => {
    ambientMusic.setEnabled(prefs.music);
  }, [prefs.music]);

  useEffect(() => {
    ambientMusic.setVolume(prefs.musicVolume);
  }, [prefs.musicVolume]);

  useEffect(() => {
    haptics.setEnabled(prefs.haptics);
  }, [prefs.haptics]);

  const setPrefs = useCallback((patch: Partial<Prefs>) => {
    setPrefsState((p) => {
      const next = { ...p, ...patch };
      const unchanged = (Object.keys(patch) as Array<keyof Prefs>).every((k) => p[k] === next[k]);
      return unchanged ? p : next;
    });
  }, []);

  const resetPrefs = useCallback(() => setPrefsState({ ...DEFAULT_PREFS }), []);

  const paceMult = reducedMotion ? 0 : PACE_MULT[prefs.pace];
  const fxMult = reducedMotion ? 0 : INTENSITY_MULT[prefs.intensity];

  const value = useMemo<PrefsContextValue>(
    () => ({ prefs, setPrefs, resetPrefs, reducedMotion, paceMult, fxMult }),
    [prefs, setPrefs, resetPrefs, reducedMotion, paceMult, fxMult],
  );

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

/**
 * Accès aux réglages. Hors `<PrefsProvider>`, renvoie les valeurs par défaut
 * en lecture seule plutôt que de jeter : aucun écran ne doit crasher pour un
 * réglage (utile aussi pour les vues montées avant le provider).
 */
export function usePrefs(): PrefsContextValue {
  const ctx = useContext(PrefsContext);
  return ctx ?? FALLBACK;
}

const FALLBACK: PrefsContextValue = {
  prefs: DEFAULT_PREFS,
  setPrefs: () => {},
  resetPrefs: () => {},
  reducedMotion: false,
  paceMult: PACE_MULT[DEFAULT_PREFS.pace],
  fxMult: INTENSITY_MULT[DEFAULT_PREFS.intensity],
};
