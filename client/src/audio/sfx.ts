/**
 * Moteur d'effets sonores 100 % programmatique (Web Audio).
 *
 * Aucun fichier audio, aucune dépendance : tous les sons sont synthétisés.
 * L'`AudioContext` est créé PARESSEUSEMENT au premier geste utilisateur —
 * obligatoire sur iOS Safari, qui refuse toute création hors interaction.
 *
 * Aucune fonction ne lève jamais : si l'API est absente (SSR, vieux navigateur),
 * tout devient un no-op silencieux.
 */

import { subscribeAppLifecycle } from '../utils/native';

export type SfxName =
  | 'card-place'
  | 'card-flip'
  | 'shuffle'
  | 'deal'
  | 'trick-win'
  /** Alias historique de `trick-win`. */
  | 'trick-won'
  | 'victory'
  | 'defeat'
  | 'tick'
  | 'your-turn'
  | 'invalid'
  /* -- Stingers des moments forts -------------------------------------- */
  /** Triple 7 : le coup le plus rare du jeu. Roulement puis fanfare dorée. */
  | 'triple7'
  /** « Tout déposer » réussi : montée du compteur puis validation. */
  | 'dump-ok'
  /** « Tout déposer » raté : le compteur dépasse 21, buzzer descendant. */
  | 'dump-fail'
  /** Bip du décompte d'ouverture (3 · 2 · 1). */
  | 'countdown'
  /** Départ de la partie : souffle ascendant. */
  | 'go'
  /** Passage de niveau : arpège montant. */
  | 'level-up'
  /** Emote envoyée ou reçue : petit pop. */
  | 'emote'
  /** Série de plis remportés : ding dont la hauteur monte avec la série. */
  | 'streak'
  /** Cartes ramassées vers la Banque. */
  | 'collect'
  /** Clic sur un paquet mystère avant ouverture. */
  | 'pack-tap'
  /** Amélioration de rareté sur un paquet mystère. */
  | 'pack-upgrade'
  /** Ouverture d'un paquet Commun / Rare / Épique. */
  | 'pack-open-rare'
  /** Ouverture d'un paquet Mythique / Légendaire. */
  | 'pack-open-legendary'
  /** Coup spécial Kora (3 imbattu au dernier pli). */
  | 'special-kora'
  /** Coup spécial Rafale (deux derniers plis). */
  | 'special-rafale'
  /** Coup spécial Carnage (série finale de plis). */
  | 'special-carnage';

type Ctx = AudioContext;

let ctx: Ctx | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let bound = false;

/** État local, synchronisé depuis les préférences par `PrefsProvider`. */
let enabled = true;
let volume = 0.7;
let tickToggle = false;
/**
 * Marche courante de la série de plis : chaque `streak` monte d'un demi-ton.
 * Remis à zéro par `resetStreak()` dès qu'un pli est perdu ou qu'une partie
 * commence, sinon le son grimperait indéfiniment d'une partie à l'autre.
 */
let streakStep = 0;

function ctor(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

function makeNoise(c: Ctx, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(c.sampleRate * seconds));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** Crée (ou reprend) l'AudioContext. À n'appeler QUE depuis un geste utilisateur. */
function ensureContext(): void {
  try {
    const C = ctor();
    if (!C) return;
    if (!ctx) {
      ctx = new C();
      master = ctx.createGain();
      master.gain.value = enabled ? volume : 0;
      master.connect(ctx.destination);
      noiseBuffer = makeNoise(ctx, 1);
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* audio indisponible : on reste muet */
  }
}

/** Branche le déverrouillage au premier geste ET réveille l'AudioContext si suspendu. */
function bindFirstGesture(): void {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  const handler = (): void => {
    if (!ctx || ctx.state === 'suspended') {
      ensureContext();
    }
  };
  const opts: AddEventListenerOptions = { passive: true };
  window.addEventListener('pointerdown', handler, opts);
  window.addEventListener('touchstart', handler, opts);
  window.addEventListener('keydown', handler);

  subscribeAppLifecycle({
    onBackground: () => {
      if (ctx && ctx.state === 'running') {
        void ctx.suspend().catch(() => {});
      }
    },
    onActive: () => {
      if (ctx && enabled && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    },
  });
}

bindFirstGesture();

interface Env {
  /** attaque (s) */
  a: number;
  /** déclin (s) */
  d: number;
  /** niveau de maintien, 0..1 du pic */
  s: number;
  /** relâche (s) */
  r: number;
  /** amplitude crête */
  peak: number;
  /** maintien avant relâche (s) */
  hold?: number;
}

function applyEnv(g: GainNode, t0: number, e: Env): number {
  const hold = e.hold ?? 0;
  const p = g.gain;
  const sustain = Math.max(0.0001, e.peak * e.s);
  p.setValueAtTime(0.0001, t0);
  p.linearRampToValueAtTime(Math.max(0.0001, e.peak), t0 + e.a);
  p.exponentialRampToValueAtTime(sustain, t0 + e.a + e.d);
  const relStart = t0 + e.a + e.d + hold;
  p.setValueAtTime(sustain, relStart);
  p.exponentialRampToValueAtTime(0.0001, relStart + e.r);
  return relStart + e.r;
}

function tone(
  c: Ctx,
  dest: AudioNode,
  type: OscillatorType,
  freq: number,
  t0: number,
  env: Env,
  glideTo?: number,
  glideMs?: number,
): void {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (glideTo !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, glideTo), t0 + (glideMs ?? 100) / 1000);
  }
  osc.connect(g);
  g.connect(dest);
  const end = applyEnv(g, t0, env);
  osc.start(t0);
  osc.stop(end + 0.02);
}

interface NoiseFilter {
  type: BiquadFilterType;
  freq: number;
  q?: number;
  sweepTo?: number;
  sweepMs?: number;
}

function noise(c: Ctx, dest: AudioNode, t0: number, env: Env, filter: NoiseFilter): void {
  if (!noiseBuffer) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  const biq = c.createBiquadFilter();
  biq.type = filter.type;
  biq.frequency.setValueAtTime(filter.freq, t0);
  biq.Q.value = filter.q ?? 1;
  if (filter.sweepTo !== undefined) {
    biq.frequency.exponentialRampToValueAtTime(
      Math.max(20, filter.sweepTo),
      t0 + (filter.sweepMs ?? 60) / 1000,
    );
  }
  const g = c.createGain();
  src.connect(biq);
  biq.connect(g);
  g.connect(dest);
  const end = applyEnv(g, t0, env);
  src.start(t0);
  src.stop(end + 0.02);
}

function lowpass(c: Ctx, out: AudioNode, freq: number): BiquadFilterNode {
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = freq;
  lp.connect(out);
  return lp;
}

function render(name: SfxName, c: Ctx, out: AudioNode, t: number): void {
  switch (name) {
    case 'card-place': {
      // Frottement mat + petit « thud » grave.
      noise(c, out, t, { a: 0.002, d: 0.07, s: 0, r: 0.02, peak: 0.35 }, {
        type: 'bandpass',
        freq: 1800,
        q: 0.9,
      });
      tone(c, out, 'sine', 90, t, { a: 0.002, d: 0.06, s: 0, r: 0.02, peak: 0.18 }, 60, 80);
      break;
    }
    case 'card-flip': {
      const hp = c.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2500;
      hp.connect(out);
      noise(c, hp, t, { a: 0.001, d: 0.04, s: 0, r: 0.01, peak: 0.22 }, {
        type: 'bandpass',
        freq: 3000,
        q: 1.2,
        sweepTo: 1200,
        sweepMs: 45,
      });
      break;
    }
    case 'shuffle': {
      for (let i = 0; i < 9; i += 1) {
        const at = t + i * 0.07 + (Math.random() - 0.5) * 0.03;
        noise(c, out, Math.max(t, at), { a: 0.001, d: 0.03, s: 0, r: 0.008, peak: 0.12 }, {
          type: 'bandpass',
          freq: 1200 + Math.random() * 1400,
          q: 1.4,
        });
      }
      break;
    }
    case 'deal': {
      for (let i = 0; i < 5; i += 1) {
        noise(c, out, t + i * 0.09, { a: 0.002, d: 0.05, s: 0, r: 0.015, peak: 0.28 }, {
          type: 'bandpass',
          freq: 1500 + i * 150,
          q: 1,
        });
      }
      break;
    }
    case 'trick-win':
    case 'trick-won': {
      const lp = lowpass(c, out, 3000);
      [523.25, 659.25, 783.99].forEach((f, i) => {
        tone(c, lp, 'triangle', f, t + i * 0.07, {
          a: 0.008,
          d: 0.12,
          s: 0.35,
          r: 0.22,
          peak: 0.16,
          hold: 0.05,
        });
      });
      break;
    }
    case 'victory': {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(800, t);
      lp.frequency.exponentialRampToValueAtTime(2600, t + 0.6);
      lp.connect(out);
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        const last = i === notes.length - 1;
        const at = t + i * 0.11;
        tone(c, lp, 'sawtooth', f, at, {
          a: 0.01,
          d: last ? 0.2 : 0.09,
          s: last ? 0.4 : 0.2,
          r: last ? 0.6 : 0.12,
          peak: 0.2,
          hold: last ? 0.15 : 0,
        });
        tone(c, lp, 'sine', f / 2, at, { a: 0.01, d: 0.15, s: 0.2, r: 0.3, peak: 0.1 });
      });
      break;
    }
    case 'defeat': {
      const lp = lowpass(c, out, 900);
      [220, 174.61].forEach((f, i) => {
        const at = t + i * 0.24;
        tone(c, lp, 'sine', f, at, { a: 0.02, d: 0.24, s: 0.25, r: 0.18, peak: 0.18 });
        tone(c, lp, 'sawtooth', f * 1.004, at, { a: 0.02, d: 0.2, s: 0.15, r: 0.18, peak: 0.09 });
      });
      break;
    }
    case 'tick': {
      const lp = lowpass(c, out, 4000);
      const f = tickToggle ? 900 : 1200;
      tickToggle = !tickToggle;
      tone(c, lp, 'square', f, t, { a: 0.001, d: 0.018, s: 0, r: 0.005, peak: 0.12 });
      break;
    }
    case 'your-turn': {
      tone(c, out, 'sine', 783.99, t, { a: 0.004, d: 0.09, s: 0.2, r: 0.16, peak: 0.2 });
      tone(c, out, 'sine', 1046.5, t + 0.09, { a: 0.004, d: 0.1, s: 0.25, r: 0.26, peak: 0.2 });
      break;
    }
    case 'invalid': {
      const lp = lowpass(c, out, 700);
      tone(c, lp, 'square', 160, t, { a: 0.002, d: 0.11, s: 0, r: 0.03, peak: 0.18 });
      tone(c, lp, 'square', 155, t, { a: 0.002, d: 0.11, s: 0, r: 0.03, peak: 0.14 });
      break;
    }

    /* -- Stingers des moments forts ---------------------------------------- */

    case 'triple7': {
      // Roulement de tambour (bruit filtré pulsé) puis accord majeur ouvert :
      // le seul son du jeu qui a le droit de durer plus d'une seconde.
      for (let i = 0; i < 14; i += 1) {
        const at = t + i * 0.045;
        noise(c, out, at, { a: 0.001, d: 0.03, s: 0, r: 0.01, peak: 0.06 + i * 0.005 }, {
          type: 'bandpass',
          freq: 180,
          q: 1.4,
        });
      }
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, t + 0.6);
      lp.frequency.exponentialRampToValueAtTime(4200, t + 1.5);
      lp.connect(out);
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        const last = i === 4;
        const at = t + 0.62 + i * 0.1;
        tone(c, lp, 'sawtooth', f, at, {
          a: 0.008,
          d: last ? 0.25 : 0.1,
          s: last ? 0.45 : 0.25,
          r: last ? 0.9 : 0.16,
          peak: 0.19,
          hold: last ? 0.3 : 0,
        });
        tone(c, lp, 'sine', f * 2, at, { a: 0.008, d: 0.12, s: 0.2, r: 0.3, peak: 0.07 });
      });
      break;
    }

    case 'dump-ok': {
      // Cinq bips qui montent (le compteur qui grimpe) puis une quinte validée.
      const lp = lowpass(c, out, 5200);
      for (let i = 0; i < 5; i += 1) {
        tone(c, lp, 'triangle', 440 * Math.pow(2, i / 12), t + i * 0.075, {
          a: 0.002,
          d: 0.05,
          s: 0.1,
          r: 0.04,
          peak: 0.13,
        });
      }
      tone(c, lp, 'sine', 783.99, t + 0.42, { a: 0.006, d: 0.14, s: 0.4, r: 0.4, peak: 0.22 });
      tone(c, lp, 'sine', 1174.66, t + 0.42, { a: 0.006, d: 0.16, s: 0.35, r: 0.45, peak: 0.14 });
      break;
    }

    case 'dump-fail': {
      // Même montée, mais elle casse : glissando descendant + buzzer sourd.
      const lp = lowpass(c, out, 1400);
      for (let i = 0; i < 4; i += 1) {
        tone(c, lp, 'triangle', 440 * Math.pow(2, i / 12), t + i * 0.07, {
          a: 0.002,
          d: 0.05,
          s: 0.1,
          r: 0.04,
          peak: 0.11,
        });
      }
      tone(c, lp, 'sawtooth', 320, t + 0.34, { a: 0.004, d: 0.3, s: 0.2, r: 0.35, peak: 0.2 }, 90, 420);
      tone(c, lp, 'square', 118, t + 0.36, { a: 0.004, d: 0.26, s: 0.15, r: 0.3, peak: 0.13 });
      break;
    }

    case 'countdown': {
      const lp = lowpass(c, out, 5000);
      tone(c, lp, 'square', 660, t, { a: 0.002, d: 0.06, s: 0.1, r: 0.05, peak: 0.16 });
      break;
    }

    case 'go': {
      noise(c, out, t, { a: 0.02, d: 0.22, s: 0.1, r: 0.14, peak: 0.14 }, {
        type: 'bandpass',
        freq: 400,
        q: 0.9,
        sweepTo: 5200,
        sweepMs: 320,
      });
      tone(c, out, 'sawtooth', 392, t + 0.16, { a: 0.006, d: 0.16, s: 0.35, r: 0.3, peak: 0.2 }, 784, 220);
      break;
    }

    case 'level-up': {
      const lp = lowpass(c, out, 6000);
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
        const last = i === 5;
        tone(c, lp, 'triangle', f, t + i * 0.07, {
          a: 0.004,
          d: last ? 0.2 : 0.07,
          s: last ? 0.4 : 0.15,
          r: last ? 0.7 : 0.1,
          peak: 0.17,
          hold: last ? 0.2 : 0,
        });
      });
      break;
    }

    case 'emote': {
      tone(c, out, 'sine', 520, t, { a: 0.003, d: 0.06, s: 0.1, r: 0.07, peak: 0.14 }, 880, 70);
      break;
    }

    case 'streak': {
      const step = Math.min(6, streakStep);
      streakStep += 1;
      const lp = lowpass(c, out, 6000);
      tone(c, lp, 'triangle', 659.25 * Math.pow(2, step / 12), t, {
        a: 0.003,
        d: 0.09,
        s: 0.2,
        r: 0.18,
        peak: 0.18,
      });
      break;
    }

    case 'collect': {
      noise(c, out, t, { a: 0.01, d: 0.14, s: 0.08, r: 0.12, peak: 0.11 }, {
        type: 'bandpass',
        freq: 2400,
        q: 0.8,
        sweepTo: 500,
        sweepMs: 260,
      });
      break;
    }

    case 'pack-tap': {
      const lp = lowpass(c, out, 3200);
      tone(c, lp, 'triangle', 420, t, { a: 0.002, d: 0.06, s: 0.1, r: 0.05, peak: 0.2 }, 520, 60);
      break;
    }

    case 'pack-upgrade': {
      const lp = lowpass(c, out, 5000);
      tone(c, lp, 'triangle', 523.25, t, { a: 0.004, d: 0.09, s: 0.2, r: 0.14, peak: 0.18 });
      tone(c, lp, 'triangle', 783.99, t + 0.07, { a: 0.004, d: 0.12, s: 0.25, r: 0.22, peak: 0.2 });
      break;
    }

    case 'pack-open-rare': {
      const lp = lowpass(c, out, 5500);
      [523.25, 659.25, 987.77].forEach((f, i) => {
        tone(c, lp, 'triangle', f, t + i * 0.06, {
          a: 0.004,
          d: 0.12,
          s: 0.3,
          r: 0.28,
          peak: 0.18,
          hold: i === 2 ? 0.08 : 0,
        });
      });
      break;
    }

    case 'pack-open-legendary': {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1000, t);
      lp.frequency.exponentialRampToValueAtTime(5200, t + 0.55);
      lp.connect(out);
      [523.25, 659.25, 783.99, 1046.5, 1567.98].forEach((f, i) => {
        const last = i === 4;
        const at = t + i * 0.075;
        tone(c, lp, 'sawtooth', f, at, {
          a: 0.006,
          d: last ? 0.24 : 0.1,
          s: last ? 0.45 : 0.25,
          r: last ? 0.65 : 0.15,
          peak: 0.19,
          hold: last ? 0.22 : 0,
        });
        tone(c, lp, 'sine', f * 2, at, { a: 0.006, d: 0.12, s: 0.2, r: 0.25, peak: 0.08 });
      });
      break;
    }

    case 'special-kora': {
      // Kora : frappe feutrée puis arpège cristallin de kora dorée (quinte + octave).
      tone(c, out, 'sine', 110, t, { a: 0.004, d: 0.14, s: 0.1, r: 0.18, peak: 0.24 }, 73.4, 150);
      const lp = lowpass(c, out, 6400);
      [587.33, 880, 1174.66, 1760].forEach((f, i) => {
        const at = t + 0.05 + i * 0.065;
        const last = i === 3;
        tone(c, lp, 'triangle', f, at, {
          a: 0.003,
          d: 0.16,
          s: last ? 0.35 : 0.2,
          r: last ? 0.65 : 0.28,
          peak: 0.18,
          hold: last ? 0.12 : 0,
        });
        tone(c, lp, 'sine', f * 2, at, { a: 0.002, d: 0.08, s: 0.1, r: 0.18, peak: 0.07 });
      });
      break;
    }

    case 'special-rafale': {
      // Rafale : double rafale de vent filtrée + deux accords montants nerveux.
      [0, 0.14].forEach((offset, idx) => {
        noise(c, out, t + offset, { a: 0.004, d: 0.09, s: 0.05, r: 0.06, peak: 0.2 }, {
          type: 'bandpass',
          freq: 800 + idx * 400,
          q: 1.2,
          sweepTo: 3600 + idx * 800,
          sweepMs: 110,
        });
      });
      const lp = lowpass(c, out, 5000);
      [
        [440, 659.25],
        [587.33, 880, 1174.66],
      ].forEach((chord, idx) => {
        const at = t + 0.04 + idx * 0.16;
        const last = idx === 1;
        chord.forEach((f) => {
          tone(c, lp, 'sawtooth', f, at, {
            a: 0.004,
            d: last ? 0.16 : 0.08,
            s: last ? 0.3 : 0.15,
            r: last ? 0.45 : 0.12,
            peak: 0.13,
          });
        });
      });
      break;
    }

    case 'special-carnage': {
      // Carnage : impact lourd grave + accord puissant cuivré + craquement final.
      tone(c, out, 'sine', 130.81, t, { a: 0.003, d: 0.24, s: 0.2, r: 0.28, peak: 0.28 }, 52, 240);
      noise(c, out, t, { a: 0.005, d: 0.22, s: 0.12, r: 0.18, peak: 0.22 }, {
        type: 'bandpass',
        freq: 520,
        q: 0.85,
        sweepTo: 4200,
        sweepMs: 260,
      });
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, t + 0.08);
      lp.frequency.exponentialRampToValueAtTime(4800, t + 0.55);
      lp.connect(out);
      [261.63, 392, 523.25, 659.25, 783.99].forEach((f, i) => {
        const at = t + 0.08 + i * 0.055;
        const last = i === 4;
        tone(c, lp, 'sawtooth', f, at, {
          a: 0.006,
          d: last ? 0.24 : 0.11,
          s: last ? 0.45 : 0.25,
          r: last ? 0.6 : 0.18,
          peak: 0.16,
          hold: last ? 0.18 : 0,
        });
      });
      break;
    }
  }
}

/** Anti-spam : un même son ne peut pas se déclencher deux fois en moins de X ms. */
const lastPlayed = new Map<SfxName, number>();
const MIN_GAP_MS: Partial<Record<SfxName, number>> = {
  'card-place': 40,
  'card-flip': 40,
  emote: 120,
  countdown: 120,
  tick: 400,
  invalid: 200,
  'pack-tap': 70,
  'pack-upgrade': 90,
};

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export const sfx = {
  /** Joue un effet. Silencieux tant que l'audio n'a pas été déverrouillé. */
  play(name: SfxName): void {
    if (!enabled) return;
    try {
      if (!ctx || !master) return;
      if (ctx.state === 'suspended') void ctx.resume();

      const gap = MIN_GAP_MS[name];
      if (gap !== undefined) {
        const t = now();
        const prev = lastPlayed.get(name) ?? Number.NEGATIVE_INFINITY;
        if (t - prev < gap) return;
        lastPlayed.set(name, t);
      }

      master.gain.setTargetAtTime(volume, ctx.currentTime, 0.01);
      render(name, ctx, master, ctx.currentTime + 0.005);
    } catch {
      /* un nœud a été refusé : on n'interrompt jamais le jeu pour un son */
    }
  },

  /** À appeler depuis un geste utilisateur (bouton, tap) pour amorcer l'audio. */
  unlock(): void {
    ensureContext();
  },

  setEnabled(value: boolean): void {
    enabled = value;
    try {
      if (master && ctx) master.gain.setTargetAtTime(value ? volume : 0, ctx.currentTime, 0.02);
    } catch {
      /* ignore */
    }
  },

  setVolume(value: number): void {
    volume = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
    try {
      if (master && ctx) master.gain.setTargetAtTime(enabled ? volume : 0, ctx.currentTime, 0.02);
    } catch {
      /* ignore */
    }
  },

  /** Remet la série de plis à zéro (pli perdu, nouvelle partie). */
  resetStreak(): void {
    streakStep = 0;
  },

  /** true quand le contexte audio tourne réellement (post-geste utilisateur). */
  get ready(): boolean {
    return ctx !== null && ctx.state === 'running';
  },
};
