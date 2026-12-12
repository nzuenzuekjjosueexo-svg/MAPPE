/**
 * Réglages persistants du joueur.
 *
 * Source de vérité unique : ce module lit / écrit `localStorage` et n'a
 * AUCUNE dépendance React, pour rester utilisable hors composant
 * (moteur audio, file d'animation, vibrations).
 */

/** Langue de l'interface. */
export type Locale = 'fr' | 'en';

/** Rythme de la chorégraphie des plis, choisi par le joueur. */
export type Pace = 'fast' | 'normal' | 'cinema';

/**
 * Intensité des effets festifs (particules, confettis, secousses, mises en
 * scène). Volontairement INDÉPENDANTE de `pace` : on peut vouloir une table
 * calme mais rapide, ou lente et spectaculaire.
 */
export type Intensity = 'sober' | 'normal' | 'festive';

export interface Prefs {
  /** Langue de l'interface (`fr` ou `en`). */
  locale: Locale;
  /** Vitesse de la chorégraphie du pli : Rapide / Normal / Cinéma. */
  pace: Pace;
  /** Effets sonores activés. */
  sound: boolean;
  /** Musique d'ambiance activée. */
  music: boolean;
  /** Volume de la musique d'ambiance, 0..1. */
  musicVolume: number;
  /** Retour haptique activé (ignoré si `navigator.vibrate` est absent). */
  haptics: boolean;
  /** Volume global des effets, 0..1. */
  volume: number;
  /** Intensité des effets festifs. */
  intensity: Intensity;
  /** Jeu à 4 couleurs (accessibilité daltonisme : Carreau bleu, Trèfle vert). */
  fourColorSuits: boolean;
}

export function detectDefaultLocale(): Locale {
  if (typeof navigator === 'undefined') return 'fr';
  const lang = (navigator.language || '').toLowerCase();
  if (!lang || lang.startsWith('fr')) return 'fr';
  return 'en';
}

export const DEFAULT_PREFS: Prefs = {
  locale: 'fr',
  pace: 'normal',
  sound: true,
  music: false,
  musicVolume: 0.35,
  haptics: true,
  volume: 0.7,
  intensity: 'normal',
  fourColorSuits: false,
};

export const LOCALES: readonly Locale[] = ['fr', 'en'];

/**
 * Multiplicateur de durée appliqué à toutes les animations et à tous les
 * séquencements JS. Doit rester aligné sur `html[data-pace=…]` dans `styles.css`.
 */
export const PACE_MULT: Record<Pace, number> = {
  fast: 0.6,
  normal: 1,
  cinema: 1.6,
};

/** Libellés d'interface (français). */
export const PACE_LABELS: Record<Pace, string> = {
  fast: 'Rapide',
  normal: 'Normal',
  cinema: 'Cinéma',
};

export const PACES: readonly Pace[] = ['fast', 'normal', 'cinema'];

/**
 * Facteur appliqué au NOMBRE de particules et à l'amplitude des secousses.
 * 0 = aucun effet festif (mais les états restent lisibles : anneaux, badges).
 */
export const INTENSITY_MULT: Record<Intensity, number> = {
  sober: 0,
  normal: 1,
  festive: 1.8,
};

export const INTENSITY_LABELS: Record<Intensity, string> = {
  sober: 'Sobre',
  normal: 'Normal',
  festive: 'Festif',
};

export const INTENSITIES: readonly Intensity[] = ['sober', 'normal', 'festive'];

export const PREFS_STORAGE_KEY = 'lamappe_prefs_v1';

function isLocale(value: unknown): value is Locale {
  return value === 'fr' || value === 'en';
}

function isPace(value: unknown): value is Pace {
  return value === 'fast' || value === 'normal' || value === 'cinema';
}

function isIntensity(value: unknown): value is Intensity {
  return value === 'sober' || value === 'normal' || value === 'festive';
}

/** Valide champ par champ : une valeur corrompue retombe sur le défaut, sans jeter. */
export function sanitizePrefs(raw: unknown): Prefs {
  const fallbackLocale = detectDefaultLocale();
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS, locale: fallbackLocale };
  const o = raw as Record<string, unknown>;
  return {
    locale: isLocale(o.locale) ? o.locale : fallbackLocale,
    pace: isPace(o.pace) ? o.pace : DEFAULT_PREFS.pace,
    sound: typeof o.sound === 'boolean' ? o.sound : DEFAULT_PREFS.sound,
    music: typeof o.music === 'boolean' ? o.music : DEFAULT_PREFS.music,
    musicVolume:
      typeof o.musicVolume === 'number' && Number.isFinite(o.musicVolume)
        ? Math.min(1, Math.max(0, o.musicVolume))
        : DEFAULT_PREFS.musicVolume,
    haptics: typeof o.haptics === 'boolean' ? o.haptics : DEFAULT_PREFS.haptics,
    volume:
      typeof o.volume === 'number' && Number.isFinite(o.volume)
        ? Math.min(1, Math.max(0, o.volume))
        : DEFAULT_PREFS.volume,
    intensity: isIntensity(o.intensity) ? o.intensity : DEFAULT_PREFS.intensity,
    fourColorSuits:
      typeof o.fourColorSuits === 'boolean' ? o.fourColorSuits : DEFAULT_PREFS.fourColorSuits,
  };
}

/** Lecture tolérante : JSON invalide ou stockage indisponible (navigation privée) ⇒ défauts. */
export function loadPrefs(): Prefs {
  const fallbackLocale = detectDefaultLocale();
  if (typeof window === 'undefined') return { ...DEFAULT_PREFS, locale: fallbackLocale };
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    return raw ? sanitizePrefs(JSON.parse(raw)) : { ...DEFAULT_PREFS, locale: fallbackLocale };
  } catch {
    return { ...DEFAULT_PREFS, locale: fallbackLocale };
  }
}

/** Écriture tolérante : en cas de quota / mode privé, les réglages ne durent que la session. */
export function savePrefs(p: Prefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* quota dépassé ou stockage refusé : on ignore volontairement */
  }
}
