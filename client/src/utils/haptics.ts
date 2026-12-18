/**
 * Retour haptique via @capacitor/haptics en mode natif ou `navigator.vibrate` sur le web.
 *
 * Aucun appel ne lève : sur les environnements sans moteur haptique, tout devient un no-op.
 */

import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNativePlatform } from './native';

export type HapticPattern =
  | 'your-turn'
  /** Chrono d'urgence — une impulsion par seconde des 5 dernières. */
  | 'urgent'
  /** Alias de `urgent`. */
  | 'timer-urgent'
  | 'trick-win'
  /** Alias de `trick-win`. */
  | 'trick-won'
  | 'invalid'
  /** Sélection / prise de carte. */
  | 'select'
  | 'card-place'
  | 'card-pick'
  | 'drop-ready'
  | 'game-over-win'
  | 'game-over-lose';

/** Motifs en ms : nombre = impulsion simple, tableau = [vibre, pause, vibre, …]. */
const PATTERNS: Record<HapticPattern, number | number[]> = {
  'your-turn': [18, 60, 18], // double tape brève, ne réveille pas la poche
  urgent: 10, // impulsion sèche
  'timer-urgent': 10,
  'trick-win': [12, 40, 12, 40, 26],
  'trick-won': [12, 40, 12, 40, 26],
  invalid: 45, // buzz plat unique = « non »
  select: 6,
  'card-place': 8,
  'card-pick': 6, // au franchissement du seuil de drag
  'drop-ready': 14, // à l'entrée dans la zone de dépôt
  'game-over-win': [30, 60, 30, 60, 90],
  'game-over-lose': 120,
};

const isNative = isNativePlatform();
const webVibrateSupported: boolean =
  typeof navigator !== 'undefined' &&
  typeof (navigator as Navigator & { vibrate?: unknown }).vibrate === 'function';
const supported: boolean = isNative || webVibrateSupported;

/** Activation pilotée par les préférences (`PrefsProvider`). */
let enabled = true;

/**
 * Chrome refuse `vibrate()` tant que l'utilisateur n'a pas touché le document,
 * et journalise une erreur de console à chaque tentative. On s'arme donc au
 * premier vrai geste — même logique que le déverrouillage de l'AudioContext.
 */
let armed = isNative;

if (typeof window !== 'undefined' && webVibrateSupported && !isNative) {
  const arm = (e: Event) => {
    if (!e.isTrusted) return;
    armed = true;
    window.removeEventListener('pointerdown', arm);
    window.removeEventListener('keydown', arm);
  };
  window.addEventListener('pointerdown', arm, { once: false, passive: true });
  window.addEventListener('keydown', arm, { once: false, passive: true });
}

let lastAt = 0;
const MIN_GAP_MS = 60;

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function triggerNative(pattern: HapticPattern): void {
  switch (pattern) {
    case 'select':
    case 'card-pick':
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      return;
    case 'card-place':
    case 'drop-ready':
    case 'urgent':
    case 'timer-urgent':
      void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
      return;
    case 'your-turn':
      void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
      return;
    case 'trick-win':
    case 'trick-won':
    case 'game-over-win':
      void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
      return;
    case 'invalid':
      void Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
      return;
    case 'game-over-lose':
      void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
      return;
  }
}

export const haptics = {
  /** false sur iOS web : afficher le réglage grisé plutôt que le masquer. */
  get supported(): boolean {
    return supported;
  },

  buzz(pattern: HapticPattern): void {
    if (!supported || !enabled || !armed) return;
    const t = now();
    // Évite l'empilement : Chrome tronque les motifs qui se chevauchent.
    if (t - lastAt < MIN_GAP_MS) return;
    lastAt = t;
    if (isNative) {
      triggerNative(pattern);
      return;
    }
    try {
      navigator.vibrate(PATTERNS[pattern]);
    } catch {
      /* certains navigateurs lèvent hors geste utilisateur — on ignore */
    }
  },

  setEnabled(value: boolean): void {
    enabled = value;
    if (!value) haptics.stop();
  },

  stop(): void {
    if (!webVibrateSupported || !armed || isNative) return;
    try {
      navigator.vibrate(0);
    } catch {
      /* ignore */
    }
  },
};
